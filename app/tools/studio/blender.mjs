#!/usr/bin/env node
import {spawnSync} from "node:child_process"
import {mkdirSync, readFileSync, writeFileSync} from "node:fs"
import {join, resolve} from "node:path"
import {fileURLToPath} from "node:url"
import {parseArgs} from "node:util"
import {input} from "./assets.mjs"

const help = `blender (INPUT | --demo) --out NEW_FOLDER [--mode model|still|turntable|animation] [--glb]
  [--size WIDTHxHEIGHT --samples N --fps N --start N --end N] [--preview]
Try --demo for Meridian, a clockwork orrery with a 96-frame orbit at 24 fps.
Use trusted local .blend, .glb, .gltf, .obj, .stl or .ply files with their dependencies.
Every mode saves scene.blend. Add --glb to export the source scene as model.glb.
  model       Save without rendering.
  still       Render a lit model portrait at --start or the current frame (default).
  turntable   Orbit that pose once over the inclusive range (default 3 seconds at 24 fps).
  animation   Render the scene camera, lights and animation. Defaults to scene range and fps.
  --preview   For animation, render the first second at scene fps, limited to the scene range.
Presentation defaults to 960x960. Animation uses scene dimensions. Use even video sizes.
Rendering uses CPU Cycles with 16 samples. Video keeps PNG frames and a silent H.264 MP4.
Requires Blender 4.2+ and, for video, FFmpeg with libx264. Script auto-run is disabled.
Use trusted scenes only. Blender can read linked files and runs without a sandbox.`

function integer(value, min, max) {
  const n = Number(value)
  if (!Number.isInteger(n) || n < min || n > max) throw Error(`Choose an integer from ${min} to ${max}.`)
  return n
}

function run(cmd, args, cwd) {
  const result = spawnSync(cmd, args, {cwd, stdio:"inherit"})
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(cmd+" failed. Inspect the output above.")
}

function main() {
  const str = {type:"string"}, flag = {type:"boolean"}
  const {values:v, positionals:files} = parseArgs({allowPositionals:true, options:{
    out:str, mode:str, glb:flag, demo:flag, preview:flag, size:str, samples:str, fps:str, start:str, end:str, help:flag
  }})
  if (v.help) return console.log(help)
  const mode = v.mode ?? "still"
  if (files.length !== (v.demo ? 0 : 1) || !v.out?.trim() || !["model","still","turntable","animation"].includes(mode))
    throw Error(help)
  if (v.preview && (mode !== "animation" || v.start != null || v.end != null || v.fps != null))
    throw Error("--preview requires animation mode and uses the scene range and fps.")
  const source = v.demo ? null : input(files[0],[".blend",".glb",".gltf",".obj",".stl",".ply"])
  const out = resolve(v.out)
  const video = mode === "turntable" || mode === "animation"
  if (!video && (v.end != null || v.fps != null)) throw Error("--end and --fps require video mode.")
  if (mode === "model" && (v.size != null || v.start != null || v.samples != null))
    throw Error("Render options require still, turntable or animation mode.")
  const job = {source,out,mode,glb:!!v.glb,preview:!!v.preview}
  if (v.size != null) {
    if (!/^\d+x\d+$/.test(v.size)) throw Error("Use --size WIDTHxHEIGHT.")
    job.size = v.size.split("x").map(n=>integer(n,16,8192))
    if (video && job.size.some(n=>n%2)) throw Error("Use even dimensions for video.")
  }
  if (mode !== "model") job.samples = integer(v.samples ?? 16,1,4096)
  if (v.fps != null) job.fps = integer(v.fps,1,240)
  for (const key of ["start","end"]) if (v[key] != null) job[key] = integer(v[key],0,1048574)
  if (job.end != null && job.end < (job.start ?? (mode==="turntable" ? 1 : 0)))
    throw Error("End frame precedes start.")
  mkdirSync(out,{mode:0o700})
  const file = join(out,"job.json")
  writeFileSync(file,JSON.stringify(job,null,2)+"\n",{flag:"wx"})
  run("blender",["--background","--factory-startup","--disable-autoexec","--offline-mode","-noaudio",
    "-t","6","--python-exit-code","1","--python",fileURLToPath(new URL("blender.py",import.meta.url)),"--",file],out)
  if (video) {
    const {fps,start,end} = JSON.parse(readFileSync(join(out,"render.json"),"utf8"))
    run("ffmpeg",["-v","error","-nostdin","-n","-framerate",String(fps),"-start_number",String(start),
      "-i",join("frames","%06d.png"),"-frames:v",String(end-start+1),"-an","-c:v","libx264",
      "-crf","16","-pix_fmt","yuv420p","-movflags","+faststart","video.mp4"],out)
  }
  console.log(out)
}

try { main() } catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
