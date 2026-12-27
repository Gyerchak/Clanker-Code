// An inspector may ask for a thumbnail by its row number only. Descriptors
// are process-local and never enter a browser snapshot or a transcript.
import { spawn } from "node:child_process"
import { realpath } from "node:fs/promises"
import path from "node:path"
import { findBinary } from "./platform.js"

const max=12*1024*1024
const w=544,h=306
export const screenSources=Symbol("session screenshots")
const imageFile=name=>/\.(?:png|jpe?g|webp)$/i.test(name??"")
export function screenCandidates(messages, files=[], root) {
  const sources=[]
  for(let m=messages.length-1;m>=0&&sources.length<8;--m) {
    const row=messages[m]
    if(row.type!=="user" || row.queued || row.unsent || row.fromChain || row.id==null)continue
    for(const item of row.attachments??[]) {
      if(item.kind!=="image" || !(imageFile(item.name)||imageFile(item.path)||/^image\/(?:png|jpeg|webp)$/.test(item.mime)))continue
      sources.push({name:path.basename(item.name || item.path || "Chat image"),item})
      if(sources.length>=8)break
    }
  }
  for(const entry of files) {
    if(!root || sources.length>=8)break
    if(!imageFile(entry.name) || entry.size>max)continue
    const file=path.resolve(root,entry.name)
    if(!file.startsWith(path.resolve(root)+path.sep))continue
    sources.push({name:path.basename(file),item:{kind:"image",path:file},root})
  }
  return sources
}
function codec(bytes) {
  if(bytes.length<16)return
  if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return "png"
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return "mjpeg"
  if(bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP")return "webp"
}
export async function thumbnail(source, signal) {
  const exe=findBinary("ffmpeg")
  if(!exe||!source||signal?.aborted)return
  const {item,root}=source
  if(root && await realpath(item.path).catch(()=>null)!==item.path)return
  if(!item.path && item.data?.length>max*1.35)return
  const {openChatImage}=await import("./originalimage.js")
  const opened=await openChatImage([{id:"screen",type:"user",attachments:[item]}],new URLSearchParams({image:"screen",index:"0"}),true)
  if(!opened)return
  const {handle,size}=opened
  let bytes
  try {
    if(size>max)return
    bytes=Buffer.alloc(size)
    let offset=0
    while(offset<size) {
      const {bytesRead}=await handle.read(bytes,offset,size-offset,offset)
      if(!bytesRead || signal?.aborted)return
      offset+=bytesRead
    }
  } finally {await handle.close()}
  const type=codec(bytes)
  if(!type || signal?.aborted)return
  return new Promise(resolve=>{
    const child=spawn(exe,["-v","error","-nostdin","-max_alloc","67108864","-protocol_whitelist","pipe",
      "-f","image2pipe","-c:v",type,"-threads","1","-i","pipe:0","-frames:v","1","-filter_threads","1",
      "-vf","scale=544:306:force_original_aspect_ratio=decrease:flags=lanczos,pad=544:306:(ow-iw)/2:(oh-ih)/2:color=0x101924",
      "-an","-threads","1","-f","rawvideo","-pix_fmt","rgba","pipe:1"],
      {stdio:["pipe","pipe","ignore"],windowsHide:true,timeout:6000,killSignal:"SIGKILL"})
    const chunks=[]
    let length=0
    const abort=()=>child.kill("SIGKILL")
    signal?.addEventListener("abort",abort,{once:true})
    child.stdout.on("data",chunk=>{
      length+=chunk.length
      if(length>w*h*4)return abort()
      chunks.push(chunk)
    })
    child.stdin.on("error",()=>{})
    child.on("error",()=>resolve())
    child.on("close",code=>{
      signal?.removeEventListener("abort",abort)
      resolve(!signal?.aborted && code===0 && length===w*h*4 ? Buffer.concat(chunks,length):undefined)
    })
    child.stdin.end(bytes)
  })
}
