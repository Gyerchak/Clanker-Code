#!/usr/bin/env node
import {spawn,spawnSync} from "node:child_process"
import {copyFileSync,lstatSync,mkdirSync,mkdtempSync,rmSync,writeFileSync,constants} from "node:fs"
import {tmpdir} from "node:os"
import {join,resolve} from "node:path"
import {pipeline} from "node:stream/promises"
import {parseArgs} from "node:util"

const passes=["beauty","guide","depth","ids"]
const cameras=["orbit","front","high"]
const defaults={pass:passes[0],camera:cameras[0],tempo:1}
const help=`Vulkan animation · C++23 and headless compute
  vulkan check
  vulkan render --out NEW_FOLDER [--size 960x540 --fps 24 --frames 72 --first 0 --samples 4]
    [--pass ${passes.join("|")}] [--camera ${cameras.join("|")}] [--tempo 1]

Defaults to beauty with an orbiting camera. Tempo scales only the swing
(0.25–4). Use 2 samples for rehearsal and 16 for a smoother finish.

Check builds and encodes a tiny take in temporary storage. Render writes silent
take.mp4, settings.json and editable sources. Only this script's adjacent
frames.cpp and scene.comp are compiled. Run trusted copies only.
Needs g++ or clang++, Vulkan headers, loader and compute driver, glslc,
spirv-val, FFmpeg with libx264 and ffprobe.`

export function options([command,...args]) {
  if(!command || command==="--help" || args.includes("--help")) return
  if(command==="check" && !args.length) return {...defaults,width:96,height:54,fps:24,first:0,frames:2,samples:1}
  if(command!=="render") throw Error(help)
  const str={type:"string"}
  const {values:v}=parseArgs({args,options:{out:str,size:str,fps:str,frames:str,first:str,samples:str,pass:str,camera:str,tempo:str}})
  if(!v.out?.trim()) throw Error("Choose --out NEW_FOLDER")
  const size=v.size??"960x540"
  if(!/^\d+x\d+$/.test(size)) throw Error("Use --size WIDTHxHEIGHT")
  const [width,height]=size.split("x").map(Number)
  if([width,height].some(x=>x<16 || x>8192 || x%2) || width*height>16777216)
    throw Error("Choose even dimensions 16–8192 up to 16 megapixels")
  function integer(key,fallback,min,max) {
    const value=v[key]??String(fallback)
    if(!/^\d+$/.test(value) || +value<min || +value>max) throw Error(`Choose --${key} ${min}–${max}`)
    return +value
  }
  const {pass,camera,tempo}={...defaults,...v}
  if(!passes.includes(pass)) throw Error("Choose --pass "+passes.join("|"))
  if(!cameras.includes(camera)) throw Error("Choose --camera "+cameras.join("|"))
  if(!/^\d*\.?\d+$/.test(tempo) || +tempo<.25 || +tempo>4) throw Error("Choose --tempo 0.25–4")
  return {out:resolve(v.out),width,height,pass,camera,tempo:+tempo,fps:integer("fps",24,1,240),frames:integer("frames",72,1,1000000),
    first:integer("first",0,0,10000000),samples:integer("samples",4,1,64)}
}

function run(cmd,args,cwd) {
  const result=spawnSync(cmd,args,{cwd,encoding:"utf8",stdio:["ignore","pipe","inherit"]})
  if(result.error) throw result.error
  if(result.status!==0) throw Error(cmd+" failed")
  return result.stdout
}

function done(proc) {
  return new Promise((ok,fail)=>{
    proc.once("error",fail)
    proc.once("close",(status,signal)=>status===0?ok():fail(Error(proc.spawnfile+" failed "+(signal??status))))
  })
}

export function buildScene(cwd,source=import.meta.dirname) {
  // Build in a private directory even when the working directory is a shared project.
  for(const name of ["frames.cpp","scene.comp","run.mjs","README.md"]) {
    const file=join(["frames.cpp","scene.comp"].includes(name)?source:import.meta.dirname,name)
    if(!lstatSync(file).isFile())throw Error("Choose regular source files · "+name)
    copyFileSync(file,join(cwd,name),constants.COPYFILE_EXCL)
  }
  const candidates=process.env.CXX==="clang++" ? ["clang++","g++"] : ["g++","clang++"]
  const compiler=candidates.find(cmd=>spawnSync(cmd,["--version"],{cwd}).status===0)
  if(!compiler) throw Error("Install g++ or clang++ with C++23 support")
  run(compiler,["-std=c++23","-O2","frames.cpp","-lvulkan","-o","frames"],cwd)
  run("glslc",["-O","scene.comp","-o","scene.spv"],cwd)
  run("spirv-val",["scene.spv"],cwd)
  return compiler
}

export async function renderTake({out,...settings},cwd,compiler) {
  const {width,height,fps,frames,first,samples,pass,camera,tempo}=settings
  if(out && lstatSync(out,{throwIfNoEntry:false})) throw Error("EEXIST · choose a fresh output folder")
  compiler ??= buildScene(cwd)
  const start=performance.now()
  const encode=spawn("ffmpeg",["-nostdin","-v","error","-f","rawvideo","-pix_fmt","rgba","-s",width+"x"+height,
    "-framerate",fps,"-i","pipe:0","-an","-c:v","libx264","-crf","16","-pix_fmt","yuv420p",
    "-g",Math.ceil(fps/2),"-movflags","+faststart","take.mp4"],{cwd,stdio:["pipe","ignore","inherit"]})
  const render=spawn(join(cwd,"frames"),["scene.spv",width,height,fps,first,frames,passes.indexOf(pass),samples,
    cameras.indexOf(camera),tempo],{cwd,stdio:["ignore","pipe","inherit"]})
  const jobs=[done(encode),done(render),pipeline(render.stdout,encode.stdin)]
  try { await Promise.all(jobs) }
  catch(e) {
    render.kill()
    encode.kill()
    await Promise.allSettled(jobs)
    throw e
  }
  const elapsedMs=Math.round(performance.now()-start)
  const {streams}=JSON.parse(run("ffprobe",["-v","error","-count_frames","-show_streams","-of","json","take.mp4"],cwd))
  const [video]=streams
  if(streams.length!==1 || video.codec_name!=="h264" || video.width!==width || video.height!==height ||
      video.avg_frame_rate!==fps+"/1" || Number(video.nb_read_frames)!==frames) throw Error("Encoded take failed verification")
  if(out) {
    mkdirSync(out)
    for(const name of ["frames.cpp","scene.comp","run.mjs","README.md","take.mp4"])
      copyFileSync(join(cwd,name),join(out,name),constants.COPYFILE_EXCL)
    writeFileSync(join(out,"settings.json"),JSON.stringify({...settings,compiler,elapsedMs},null,2)+"\n",{flag:"wx"})
  }
  console.log(`${out?join(out,"take.mp4"):"Vulkan check passed"} · ${frames} frames · render and encode ${elapsedMs} ms`)
}

if(import.meta.main)try {
  const settings=options(process.argv.slice(2))
  if(!settings) console.log(help)
  else {
    const cwd=mkdtempSync(join(tmpdir(),"studio-vulkan-"))
    try { await renderTake(settings,cwd) }
    finally { rmSync(cwd,{recursive:true,force:true}) }
  }
} catch(e) {
  console.error(e.message)
  process.exitCode=1
}
