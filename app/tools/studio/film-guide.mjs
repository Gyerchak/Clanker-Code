#!/usr/bin/env node
import {spawn,spawnSync} from "node:child_process"
import {constants,copyFileSync,lstatSync,mkdirSync,mkdtempSync,rmSync,statSync,writeFileSync} from "node:fs"
import {homedir,tmpdir} from "node:os"
import {isAbsolute,join,resolve} from "node:path"
import {pipeline} from "node:stream/promises"
import {parseArgs} from "node:util"

const modes=new Map([["guide",0],["wire",1],["depth",2],["ids",3],["clean",0]])
const help=`C++ motion guide · cth9191/cpp-motion-guide CPU renderer
  film guide --demo --out NEW_FOLDER [--first 46 --frames 4]
  film guide --trusted-source FILE.cpp --out NEW_FOLDER [--pass guide|wire|depth|ids|clean]

Both forms accept --first (zero-based), --frames (default through film end)
and --pass (default guide). The starter cuts from Wide to Track at frame 48.
Keep the same range for each pass. Clean sets Scene.empty for your stage.
Writes silent 1920×1080 guide.mp4 and settings.json with absolute shot starts.

Requires clang++, FFmpeg with libx264, ffprobe and a trusted kit installed
at ~/ai-tools/cpp-motion-guide or an absolute GUIDE_HOME. The kit and film
run as native code with your permissions. Review all source and includes
before running. No film is selected from a project file.`

function options(args) {
  if(!args.length || args.includes("--help")) return
  const str={type:"string"}
  const {values:v,tokens}=parseArgs({args,tokens:true,options:{
    demo:{type:"boolean"},"trusted-source":str,out:str,pass:str,first:str,frames:str
  }})
  if(new Set(tokens.map(t=>t.name)).size!==tokens.length) throw Error("Specify each option only once")
  if(Boolean(v.demo)===(v["trusted-source"]!==undefined))
    throw Error("Choose exactly one of --demo or --trusted-source FILE.cpp")
  if(!v.out?.trim()) throw Error("Choose --out NEW_FOLDER")
  const out=resolve(v.out)
  if(lstatSync(out,{throwIfNoEntry:false})) throw Error("EEXIST · choose a fresh output folder")
  const pass=v.pass??"guide"
  if(!modes.has(pass)) throw Error("Choose --pass "+[...modes.keys()].join("|"))
  function frameNumber(key,min,max) {
    const value=v[key]
    if(!/^\d+$/.test(value) || +value<min || +value>max) throw Error(`Choose --${key} ${min}–${max}`)
    return +value
  }
  const first=v.first===undefined ? 0 : frameNumber("first",0,9999999)
  const frames=v.frames===undefined ? undefined : frameNumber("frames",1,10000000-first)
  const home=process.env.GUIDE_HOME || join(homedir(),"ai-tools/cpp-motion-guide")
  if(!isAbsolute(home)) throw Error("Set GUIDE_HOME to an absolute path to the trusted kit")
  const engine=join(home,"engine")
  const source=v.demo ? join(home,"films/starter/film.cpp") : resolve(v["trusted-source"])
  if(!source.endsWith(".cpp")) throw Error("Choose --trusted-source FILE.cpp")
  for(const file of [source,...["cpu.cpp","film.hpp","scene.hpp","api.hpp"].map(name=>join(engine,name))])
    if(!statSync(file,{throwIfNoEntry:false})?.isFile()) throw Error("Missing file "+file+" · check the source and GUIDE_HOME")
  return {out,engine,source,pass,first,frames}
}

function run(cmd,args,cwd) {
  const result=spawnSync(cmd,args,{cwd,encoding:"utf8",stdio:["ignore","pipe","inherit"]})
  if(result.error) throw result.error
  if(result.status!==0) throw Error(cmd+" failed "+(result.signal??result.status))
  return result.stdout
}

// The kit reports fps, then one tab-separated length and title per shot.
function timeline(manifest) {
  const [rate,...lines]=manifest.replace(/\r?\n$/,"").split(/\r?\n/)
  if(!/^\d+$/.test(rate) || +rate<1 || +rate>240 || !lines.length) throw Error("Invalid film fps or empty shot list")
  let totalFrames=0
  const shots=lines.map(line=>{
    const parts=/^(\d+)\t([^\t]+)$/.exec(line)
    if(!parts || +parts[1]<1 || +parts[1]>10000000-totalFrames) throw Error("Invalid film shot length or title")
    const shot={name:parts[2],first:totalFrames,frames:+parts[1]}
    totalFrames+=shot.frames
    return shot
  })
  return {fps:+rate,totalFrames,shots}
}

function done(proc) {
  return new Promise((ok,fail)=>{
    proc.once("error",fail)
    proc.once("close",(code,signal)=>code===0?ok():fail(Error(proc.spawnfile+" failed "+(signal??code))))
  })
}

async function make({out,engine,source,pass,first,frames},cwd) {
  const film=join(cwd,"film")
  const start=performance.now()
  run("clang++",["-std=c++23","-O3","-fdeclspec","-Wno-ignored-attributes","-pthread",
    "-I",engine,join(engine,"cpu.cpp"),source,"-o",film],cwd)
  const compileMs=Math.round(performance.now()-start)
  const {fps,totalFrames,shots}=timeline(run(film,[],cwd))
  frames??=totalFrames-first
  if(first>=totalFrames || first+frames>totalFrames) throw Error(`Choose a range within film frames 0–${totalFrames-1}`)
  const renderStart=performance.now()
  const encode=spawn("ffmpeg",["-nostdin","-v","error","-n","-f","rawvideo","-pix_fmt","rgb24","-s","1920x1080",
    "-framerate",fps,"-i","pipe:0","-an","-vf","scale=out_color_matrix=bt709,format=yuv420p",
    "-colorspace","bt709","-color_trc","bt709","-color_primaries","bt709","-c:v","libx264",
    "-crf",16,"-g",Math.ceil(fps/2),"-movflags","+faststart","guide.mp4"],{cwd,stdio:["pipe","ignore","inherit"]})
  const render=spawn(film,[first,frames,modes.get(pass),Number(pass==="clean")],{cwd,stdio:["ignore","pipe","inherit"]})
  const jobs=[done(encode),done(render),pipeline(render.stdout,encode.stdin)]
  try { await Promise.all(jobs) }
  catch(e) {
    render.kill()
    encode.kill()
    await Promise.allSettled(jobs)
    throw e
  }
  const renderMs=Math.round(performance.now()-renderStart)
  const {streams}=JSON.parse(run("ffprobe",["-v","error","-count_frames","-show_streams","-of","json","guide.mp4"],cwd))
  const [video]=streams
  if(streams.length!==1 || video.codec_name!=="h264" || video.width!==1920 || video.height!==1080 ||
      video.color_space!=="bt709" || video.avg_frame_rate!==fps+"/1" || Number(video.nb_read_frames)!==frames)
    throw Error("Encoded guide failed verification")
  const settings={source,engine,pass,first,frames,fps,totalFrames,shots,width:1920,height:1080,compileMs,renderMs}
  mkdirSync(out)
  const movie=join(out,"guide.mp4")
  copyFileSync(join(cwd,"guide.mp4"),movie,constants.COPYFILE_EXCL)
  writeFileSync(join(out,"settings.json"),JSON.stringify(settings,null,2)+"\n",{flag:"wx"})
  console.log(`${movie} · ${pass} · ${frames} frames at ${fps} fps · compile ${compileMs} ms · render and encode ${renderMs} ms`)
}

try {
  const settings=options(process.argv.slice(2))
  if(!settings) console.log(help)
  else {
    const cwd=mkdtempSync(join(tmpdir(),"studio-guide-"))
    try { await make(settings,cwd) }
    finally { rmSync(cwd,{recursive:true,force:true}) }
  }
} catch(e) {
  console.error(e.message)
  process.exitCode=1
}
