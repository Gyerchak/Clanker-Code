// An inspector may ask for a thumbnail by its row number only. Descriptors
// are process-local and never enter a browser snapshot or a transcript.
import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { openScreen, projectScreens } from "./workscope.js"
import path from "node:path"
import { findBinary } from "./platform.js"

const max=12*1024*1024
const w=544,h=306
export const screenSources=Symbol("session screenshots")
export async function screenCandidates(projects, root, signal) {
  root ??= projects[0]?.root
  if (!root || !projects.length) return []
  const files=await projectScreens(root,projects,signal)
  return files.map(entry=>{
    const time=new Date(entry.mtime).toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"})
    const key=createHash("sha256").update(root+"\0"+entry.name+"\0"+entry.stamp).digest("hex").slice(0,16)
    return {name:time+" · "+path.basename(entry.name),key,entry,root,kind:entry.kind,mtime:entry.mtime}
  })
}
function codec(bytes) {
  if(bytes.length<16)return
  if(bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return "png"
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return "mjpeg"
  if(bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP")return "webp"
}
export async function thumbnail(source, signal, jpeg=false) {
  const exe=findBinary("ffmpeg")
  if(!exe||!source||signal?.aborted)return
  const opened=await openScreen(source.root,source.entry)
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
      "-an","-threads","1",...(jpeg?["-f","image2pipe","-c:v","mjpeg","-q:v","3"]:["-f","rawvideo","-pix_fmt","rgba"]),"pipe:1"],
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
      resolve(!signal?.aborted && code===0 && (jpeg ? length>0 && length<=w*h*4 : length===w*h*4) ? Buffer.concat(chunks,length):undefined)
    })
    child.stdin.end(bytes)
  })
}
