#!/usr/bin/env node
import { clankerEnv } from "../env.mjs"
import {spawn} from "node:child_process"
import {mkdtemp, rm, stat, writeFile} from "node:fs/promises"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {parseArgs, stripVTControlCharacters} from "node:util"
import {toolRoot} from "../catalog.mjs"

const labels = {
  blender:"Blender CPU Cycles", ffmpeg:"FFmpeg libx264", ffprobe:"ffprobe",
  compiler:"C++23", glslc:"glslc", "spirv-val":"spirv-val",
  vulkaninfo:"Vulkan devices", vulkan:"Vulkan render"
}
const row = (id,status,detail,hint="")=>({id,label:labels[id],status,detail,hint})
const clean = value=>stripVTControlCharacters(value).replace(/[\p{Cc}\p{Cf}]+/gu," ").trim().slice(0,320)
const first = value=>clean(value.trim().split("\n")[0])
const usable = check=>["ok","warning"].includes(check.status)

function execute(cmd,args,options,timeout) {
  return new Promise((resolve,reject)=>{
    const group = process.platform !== "win32"
    const child = spawn(cmd,args,{...options,detached:group,windowsHide:true,stdio:["ignore","pipe","pipe"]})
    let stdout="", stderr=""
    child.stdout.on("data",chunk=>{ stdout=(stdout+chunk).slice(-65536) })
    child.stderr.on("data",chunk=>{ stderr=(stderr+chunk).slice(-8192) })
    const timer=setTimeout(()=>{
      // The bundled Vulkan process may be waiting for a compiler, driver or encoder.
      try { group ? process.kill(-child.pid,"SIGKILL") : child.kill("SIGKILL") } catch {}
      child.stdout.destroy()
      child.stderr.destroy()
      child.unref()
      reject(Error(`${cmd} timed out after ${timeout} ms`))
    },timeout)
    child.on("error",error=>{ clearTimeout(timer); reject(error) })
    child.on("close",(code,signal)=>{
      clearTimeout(timer)
      if(code===0) resolve(cmd===process.execPath ? stdout+"\n"+stderr : stdout||stderr)
      else reject(Error(clean((stderr||stdout).slice(-1000)) || `${cmd} exited with ${signal||code}`))
    })
  })
}

async function probe(id,hint,test) {
  try {
    const detail=await test()
    return row(id,"ok",detail)
  } catch(error) {
    const missing=error.code==="ENOENT" && error.syscall?.startsWith("spawn")
    return row(id,missing?"missing":"failed",missing?`${error.path} missing from PATH`:clean(error.message),hint)
  }
}

function deviceType(name,type="") {
  if(/CPU|llvmpipe|lavapipe|swiftshader|softpipe|software/i.test(type+" "+name)) return "software"
  if(/DISCRETE_GPU|INTEGRATED_GPU/.test(type)) return "hardware"
  return "unknown"
}

function devicesFrom(output) {
  return output.split(/^\s*GPU\s*\d+\s*:/im).slice(1).flatMap(block=>{
    const values=Object.fromEntries([...block.matchAll(/^\s*(\w+)\s*=\s*(.+)$/gm)].map(([,k,v])=>[k,clean(v)]))
    const {deviceName:name,deviceType:type,driverName:driver="",driverVersion:version=""}=values
    return name?[{name,type:deviceType(name,type),driver,version}]:[]
  })
}

async function diagnose(cwd,env,timeoutMs) {
  const local={...env,TMPDIR:cwd,TMP:cwd,TEMP:cwd,XDG_CACHE_HOME:cwd,LC_ALL:"C"}
  delete local.FORCE_COLOR
  const run=(cmd,args,ms=5000)=>execute(cmd,args,{
    cwd,env:cmd==="blender"?{...local,XDG_CONFIG_HOME:cwd,BLENDER_USER_RESOURCES:cwd}:local
  },Math.min(ms,timeoutMs))
  const path=name=>join(cwd,name)
  let devices=[]

  async function blender() {
    const version=(await run("blender",["--version"],10000)).match(/Blender (\d+)\.(\d+)(?:\.\d+)?/)
    if(!version || +version[1]<4 || (+version[1]===4 && +version[2]<2))
      throw Error((version?.[0]??"Unknown Blender version")+" · use Blender 4.2 or newer")
    const job={source:path("probe.obj"),out:cwd,mode:"still",size:[32,32],samples:1,glb:false}
    await writeFile(job.source,"v 0 0 0\nv 1 0 0\nv 0 1 0\nv 0 0 1\nf 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4\n")
    await writeFile(path("job.json"),JSON.stringify(job))
    await run("blender",["--background","--factory-startup","--disable-autoexec","--offline-mode","-noaudio",
      "-t","2","--python-exit-code","1","--python",join(toolRoot,"studio/blender.py"),"--",path("job.json")],30000)
    for(const file of ["scene.blend","still.png"]) if(!(await stat(path(file))).size) throw Error("Empty "+file)
    return version[0]+" rendered a 32×32 PNG and saved a scene"
  }

  async function video() {
    const encoder=await probe("ffmpeg","Use an FFmpeg build with the libx264 encoder on PATH.",async()=>{
      await writeFile(path("sample.rgba"),Buffer.alloc(16*16*4))
      await run("ffmpeg",["-nostdin","-v","error","-f","rawvideo","-pix_fmt","rgba","-s","16x16","-i","sample.rgba",
        "-an","-c:v","libx264","-pix_fmt","yuv420p","sample.mp4"],10000)
      if(!(await stat(path("sample.mp4"))).size) throw Error("No video encoded")
      return "Encoded a silent H.264 MP4"
    })
    const decoder=await probe("ffprobe","Use ffprobe from the same FFmpeg build on PATH.",async()=>{
      if(!usable(encoder)) return first(await run("ffprobe",["-version"]))+" · no sample to inspect"
      const result=await run("ffprobe",["-v","error","-count_frames","-show_streams","-of","json","sample.mp4"])
      const {streams}=JSON.parse(result)
      if(streams.length!==1 || streams[0].codec_name!=="h264" || +streams[0].nb_read_frames!==1)
        throw Error("Expected one H.264 frame")
      return "Verified the H.264 frame"
    })
    return [encoder,decoder]
  }

  async function compiler() {
    let version, cmd="g++"
    try { version=await run(cmd,["--version"]) }
    catch(gccError) {
      cmd="clang++"
      try { version=await run(cmd,["--version"]) }
      catch(clangError) {
        if(clangError.code!=="ENOENT") throw clangError
        if(gccError.code==="ENOENT") gccError.path="g++ and clang++"
        throw gccError
      }
    }
    await writeFile(path("probe.cpp"),"#include <vulkan/vulkan.h>\nint main() {}\n")
    await run(cmd,["-std=c++23","-fsyntax-only","probe.cpp"])
    return first(version)+" · Vulkan headers found"
  }

  async function enumerate() {
    devices=devicesFrom(await run("vulkaninfo",["--summary"],10000))
    if(!devices.length) throw Error("No Vulkan devices reported")
    return devices.map(d=>[d.name,d.type,d.driver,d.version].filter(Boolean).join(" ")).join(" · ")
  }

  const [cycles,media,cpp,shader,validator,info]=await Promise.all([
    probe("blender","Check Blender 4.2+ on PATH, CPU Cycles and temporary storage.",blender),
    video(),
    probe("compiler","Check g++ or clang++ with -std=c++23 and Vulkan development headers.",compiler),
    ...["glslc","spirv-val"].map(cmd=>probe(cmd,`Check the Vulkan SDK and ${cmd} on PATH.`,async()=>first(await run(cmd,["--version"])))),
    probe("vulkaninfo","Check Vulkan tools, the loader and the GPU driver's Vulkan ICD. Enumeration is optional.",enumerate)
  ])
  const deps=[...media,cpp,shader,validator]
  const missing=deps.filter(item=>!usable(item)).map(item=>item.label)
  let vulkan, selected
  if(process.platform!=="linux") {
    vulkan=row("vulkan","unsupported","The bundled C++ renderer targets Linux.","Run the Vulkan check on Linux.")
  } else if(missing.length) {
    vulkan=row("vulkan","skipped","Fix "+missing.join(", ")+" first.","Retry after resolving the checks above.")
  } else {
    vulkan=await probe("vulkan","Check the Vulkan loader, compute driver, device access and an executable temporary directory.",async()=>{
      const output=await run(process.execPath,[join(toolRoot,"studio/vulkan/run.mjs"),"check"],40000)
      if(!output.includes("Vulkan check passed")) throw Error("No verified Vulkan output")
      selected=clean(output.match(/^Vulkan · (.+)$/m)?.[1]??"")
      return (selected?selected+" · ":"")+"rendered and verified two frames"
    })
    if(vulkan.status==="failed") {
      if(/Vulkan error -9\b|no drivers|incompatible.driver/i.test(vulkan.detail))
        vulkan.hint="No compatible Vulkan driver. Check the GPU driver and any VK_DRIVER_FILES or VK_ICD_FILENAMES overrides."
      else if(/Vulkan error -4\b/.test(vulkan.detail))
        vulkan.hint="Device lost. Check for GPU resets in the system log and retry with other GPU jobs stopped."
      else if(/EACCES|permission denied/i.test(vulkan.detail))
        vulkan.hint="Check that the temporary directory allows running compiled programs."
    }
    if(selected && (devices.find(d=>d.name===selected)?.type??deviceType(selected))==="software")
      vulkan=row("vulkan","warning",vulkan.detail+" in software","For GPU rendering check the hardware driver and device access.")
  }
  const checks=[cycles,...deps,info,vulkan]
  const ok=usable(cycles) && media.every(usable) && usable(vulkan)
  const summary=["Blender "+(usable(cycles)?"ready":cycles.status),"H.264 "+(media.every(usable)?"ready":"unavailable"),
    "Vulkan "+(vulkan.status==="warning"?"software":usable(vulkan)?"ready":vulkan.status)].join(" · ")
  return {ok,summary,checks,devices}
}

export async function checkRenderers({env=process.env,timeoutMs=40000}={}) {
  let cwd
  try {
    cwd=await mkdtemp(join(clankerEnv("BOX_SCRATCH", env)||tmpdir(),"studio-check-"))
  } catch(error) {
    const hint="Check temporary directory permissions and free space."
    return {ok:false,summary:"Temporary storage unavailable",devices:[],
      checks:Object.keys(labels).map(id=>row(id,"skipped",clean(error.message),hint))}
  }
  try { return await diagnose(cwd,env,timeoutMs) }
  finally { await rm(cwd,{recursive:true,force:true,maxRetries:3}) }
}

async function main() {
  const flag={type:"boolean"}
  const {values}=parseArgs({options:{json:flag,help:flag}})
  if(values.help) return console.log("render-check [--json]\nTest Blender CPU Cycles, H.264 and the bundled Linux Vulkan renderer in temporary storage.")
  const report=await checkRenderers()
  if(values.json) console.log(JSON.stringify(report,null,2))
  else {
    console.log(report.summary)
    for(const {label,status,detail,hint} of report.checks) console.log(`[${status}] ${label} · ${detail}${hint?"\n  "+hint:""}`)
  }
  if(!report.ok) process.exitCode=1
}

if(import.meta.main && import.meta.url.endsWith("/studio/render-check.mjs")) {
  main().catch(error=>{ console.error(error.message); process.exitCode=1 })
}
