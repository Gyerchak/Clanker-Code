import {openSync,closeSync,readSync,fstatSync} from "node:fs"

function need(ok,message) {
  if(!ok) throw Error(message)
}
const uint=n=>Number.isSafeInteger(n)&&n>=0
const at=(array,id)=>Array.isArray(array)&&uint(id)&&array[id]

// Only inspect embedded, uncompressed triangle meshes. Skip texture bytes and
// never resolve links, execute importers or load extensions.
export function inspectModel(path) {
  const fd=openSync(path,"r")
  try {
    const size=fstatSync(fd).size
    function bytes(offset,length) {
      const data=Buffer.alloc(length)
      need(readSync(fd,data,0,length,offset)===length,"Truncated GLB")
      return data
    }
    const header=bytes(0,20)
    need(header.readUInt32LE(0)===0x46546c67 && header.readUInt32LE(4)===2 &&
      header.readUInt32LE(8)===size,"Invalid GLB 2.0 header or length")
    const jsonSize=header.readUInt32LE(12)
    need(header.readUInt32LE(16)===0x4e4f534a && jsonSize%4===0 && jsonSize<=16*1024*1024 &&
      28+jsonSize<=size,"Expected GLB JSON chunk up to 16 MiB")
    let doc
    try { doc=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes(20,jsonSize))) }
    catch { throw Error("Invalid GLB JSON") }
    need(doc?.asset?.version==="2.0","Expected glTF 2.0")
    const bin=bytes(20+jsonSize,8), start=28+jsonSize, length=bin.readUInt32LE()
    const buffer=at(doc.buffers,0)
    need(bin.readUInt32LE(4)===0x004e4942 && length%4===0 && start+length===size &&
      doc.buffers?.length===1 && uint(buffer?.byteLength) && length>=buffer.byteLength &&
      length-buffer.byteLength<=3,"Expected a single embedded GLB binary chunk")
    need(buffer.uri===undefined && (doc.images??[]).every(image=>image.uri===undefined),
      "External buffers and image URIs are unsupported. Embed all assets in the GLB.")
    for(const view of doc.bufferViews??[]) {
      const offset=view.byteOffset??0
      need(view.buffer===0 && uint(offset) && uint(view.byteLength) && view.byteLength>0 &&
        offset+view.byteLength<=buffer.byteLength,"Invalid GLB buffer view range")
    }
    const scene=at(doc.scenes,doc.scene??0)
    need(Array.isArray(scene?.nodes),"Missing GLB scene")
    const todo=scene.nodes.slice(), seen=new Set(), meshes=new Set()
    while(todo.length) {
      const id=todo.pop(), node=at(doc.nodes,id)
      need(node && !seen.has(id),"Invalid or repeated GLB scene node")
      seen.add(id)
      if(node.mesh!==undefined) meshes.add(node.mesh)
      for(const child of node.children??[]) todo.push(child)
    }
    need(meshes.size,"No mesh in GLB scene")
    let budget=512*1024*1024
    function accessor(id,position) {
      const a=at(doc.accessors,id), view=at(doc.bufferViews,a?.bufferView)
      need(view && !a.sparse && uint(a.count) && a.count>=3,"Expected dense geometry accessors with at least three entries")
      const unit=position?4:new Map([[5121,1],[5123,2],[5125,4]]).get(a.componentType)
      need(position?a.type==="VEC3" && a.componentType===5126:a.type==="SCALAR" && unit,
        "Expected float VEC3 positions and unsigned scalar indices")
      const width=position?12:unit, step=view.byteStride??width, offset=a.byteOffset??0
      const begin=(view.byteOffset??0)+offset, span=(a.count-1)*step+width
      need(uint(offset) && uint(step) && step>=width && step<=252 && step%unit===0 &&
        begin%unit===0 && span<=view.byteLength-offset,"Invalid GLB geometry range or alignment")
      budget-=span
      need(budget>=0,"Geometry exceeds the 512 MiB inspection budget")
      const data=bytes(start+begin,span)
      return {a,step,data,unit}
    }
    let triangles=0, primitives=0
    const min=[Infinity,Infinity,Infinity], max=min.map(x=>-x)
    for(const id of meshes) {
      const mesh=at(doc.meshes,id)
      need(Array.isArray(mesh?.primitives) && mesh.primitives.length,"Missing GLB mesh primitives")
      for(const p of mesh.primitives) {
        need((p.mode??4)===4 && !p.extensions?.KHR_draco_mesh_compression,"Expected uncompressed triangles")
        const {a,data,step}=accessor(p.attributes?.POSITION,true)
        const low=[Infinity,Infinity,Infinity], high=low.map(x=>-x)
        for(let i=0;i<a.count;i++) for(let k=0;k<3;k++) {
          const value=data.readFloatLE(i*step+4*k)
          need(Number.isFinite(value),"Nonfinite GLB position")
          low[k]=Math.min(low[k],value)
          high[k]=Math.max(high[k],value)
        }
        for(const [key,actual] of [["min",low],["max",high]]) {
          const declared=a[key]
          need(Array.isArray(declared) && declared.length===3 &&
            actual.every((x,k)=>Number.isFinite(declared[k]) && Math.fround(declared[k])===x),"Incorrect GLB position bounds")
        }
        let count=a.count
        if(p.indices!==undefined) {
          const index=accessor(p.indices,false)
          count=index.a.count
          for(let i=0;i<count;i++) need(index.data.readUIntLE(i*index.step,index.unit)<a.count,"GLB index outside vertex range")
        }
        need(count%3===0,"Incomplete GLB triangle")
        for(let k=0;k<3;k++) {
          min[k]=Math.min(min[k],low[k])
          max[k]=Math.max(max[k],high[k])
        }
        triangles+=count/3
        primitives++
      }
    }
    need(min.filter((x,k)=>x<max[k]).length>=2,"Collapsed GLB position bounds")
    return {meshes:meshes.size,primitives,triangles,localPositionBounds:{min,max}}
  } finally { closeSync(fd) }
}
