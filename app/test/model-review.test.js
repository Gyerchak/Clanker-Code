import test from "node:test"
import assert from "node:assert/strict"
import {join} from "node:path"
import {tmpdir} from "node:os"
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs"
import {spawnSync} from "node:child_process"
import {checkEvidence,evidenceTemplate,inspect,reviewInstructions} from "../tools/studio/review.mjs"

function fixture(t,output) {
  const dir=mkdtempSync(join(tmpdir(),"studio-review-"))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const put=(name,data)=>writeFileSync(join(dir,name),Buffer.isBuffer(data)?data:JSON.stringify(data))
  const quality={output,alternatives:1,review:"preview",audio:"preserve source"}
  const project={version:1,workflows:[],quality}
  const evidence=evidenceTemplate([],true,quality)
  evidence.independentCheck="Opened the export in another viewer"
  evidence.styleCues=["bevel","blue enamel","copper pin"]
  put("project.json",project)
  const review=(...args)=>{
    put("evidence.json",evidence)
    return inspect("review",[dir,...args])
  }
  return {dir,put,project,evidence,review}
}

function triangle(change=()=>{}) {
  const binary=Buffer.alloc(40)
  binary.writeFloatLE(1,12)
  binary.writeFloatLE(1,28)
  binary.set([0,1,2],36)
  const doc={asset:{version:"2.0"},scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0},indices:1}]}],
    accessors:[{type:"VEC3",componentType:5126,count:3,min:[0,0,0],max:[1,1,0],bufferView:0},
      {type:"SCALAR",componentType:5121,count:3,bufferView:1}],
    buffers:[{byteLength:39}],bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:3}]}
  change(doc,binary)
  const json=JSON.stringify(doc)
  const size=Math.ceil(json.length/4)*4
  const glb=Buffer.alloc(28+size+binary.length,32)
  glb.write("glTF")
  glb.writeUInt32LE(2,4)
  glb.writeUInt32LE(glb.length,8)
  glb.writeUInt32LE(size,12)
  glb.write("JSON",16)
  glb.write(json,20)
  glb.writeUInt32LE(binary.length,20+size)
  glb.write("BIN\0",24+size)
  binary.copy(glb,28+size)
  return glb
}

test("model review reports local geometry separately from editable source and observations",t=>{
  const {dir,evidence,put,review}=fixture(t,"model")
  assert.ok(!evidence.shots && !("audioSource" in evidence))
  evidence.delivery="part.glb"
  put("part.glb",triangle())
  assert.match(review().summary,/reopened.*\n.*surface.*\n.*materials.*\n.*scale.*\n.*editable/)
  Object.assign(evidence.model,{editable:"source.blend",reopened:"Both loaded",surface:"Clean edges",materials:"Flat",scale:"1 m wide"})
  put("source.blend",Buffer.from("BLENDER-v402"))
  const out=join(dir,"review")
  assert.equal(review("--out",out).incomplete,false)
  const report=JSON.parse(readFileSync(join(out,"review.json")))
  assert.deepEqual(report.model,{meshes:1,primitives:1,triangles:1,localPositionBounds:{min:[0,0,0],max:[1,1,0]}})
  assert.throws(()=>review("--reference","part.glb"),/rendered views/)
  put("source.blend",Buffer.from("wrong signature"))
  assert.match(review().summary,/editable/)
  for(const broken of [triangle().subarray(0,40),triangle(d=>d.buffers[0].uri="file:///ignored"),
    triangle(d=>d.scenes[0].nodes=[]),triangle(d=>d.bufferViews[1].byteLength=4),
    triangle(d=>d.accessors[0].max[0]=42),triangle((d,b)=>b.writeFloatLE(NaN,0)),triangle((d,b)=>b[38]=3)]){
    put("part.glb",broken)
    assert.match(review().summary,/GLB inspection failed/)
  }
})

test("still evidence has one pose and explicit video needs multiple frames",t=>{
  const {dir,project,evidence,put,review}=fixture(t,"still")
  assert.doesNotMatch(reviewInstructions(true,project.quality),/shot|seconds|audio/i)
  assert.ok(!evidence.shots && !("audioSource" in evidence))
  evidence.delivery="frame.png"
  Object.assign(evidence.still,{framing:"Close",construction:"Ceramic",human:false,depth:"Layered"})
  put("frame.png",Buffer.from("invalid image"))
  assert.match(review().summary,/PNG still/)
  assert.deepEqual(checkEvidence(dir,project,evidence,{frames:1}),[])
  for(const output of ["turntable","animation"]){
    project.quality.output=output
    assert.match(checkEvidence(dir,project,evidence,{frames:1}).join(" "),/multiple frames/)
    assert.doesNotMatch(checkEvidence(dir,project,evidence,{decoded:2}).join(" "),/multiple frames/)
  }
})

test("still review decodes a real PNG",t=>{
  for(const cmd of ["ffmpeg","ffprobe"])if(spawnSync(cmd,["-version"]).status!==0)return t.skip(cmd+" unavailable")
  const {dir,evidence,review}=fixture(t,"still")
  evidence.delivery="frame.png"
  Object.assign(evidence.still,{framing:"Close",construction:"Paint",human:false,depth:"Flat"})
  const run=spawnSync("ffmpeg",["-v","error","-f","lavfi","-i","color=red:s=64x64","-frames:v","1",join(dir,evidence.delivery)])
  assert.equal(run.status,0,run.stderr.toString())
  assert.equal(review().incomplete,false)
})
