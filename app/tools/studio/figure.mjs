#!/usr/bin/env node
import {spawnSync} from "node:child_process"
import {mkdirSync, writeFileSync} from "node:fs"
import {resolve, join} from "node:path"
import {fileURLToPath} from "node:url"
import {parseArgs} from "node:util"

const help = "figure --out NEW_FOLDER [--size HEIGHT --samples N --render]\nBuild the Alpine courier rig and a pose sheet. --render also makes a silent two-second acting study."
const str = {type:"string"}, flag = {type:"boolean"}
function integer(value, min, max) {
  const n = Number(value)
  if (!Number.isInteger(n) || n < min || n > max) throw Error(`Choose an integer from ${min} to ${max}.`)
  return n
}
function run(command, args) {
  const result = spawnSync(command, args, {stdio:"inherit"})
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(command+" failed. Inspect the output above.")
}
function main() {
  const {values:v} = parseArgs({options:{out:str,size:str,samples:str,render:flag,help:flag}})
  if (v.help) return console.log(help)
  if (!v.out?.trim()) throw Error(help)
  const out = resolve(v.out)
  const height = integer(v.size ?? 800, 240, 2160)
  if (height % 8) throw Error("Choose a height divisible by eight.")
  const job = {out,height,samples:integer(v.samples ?? 8, 1, 128),render:!!v.render,
    fps:24, frames:48, poses:{"Watch":1,"Brace":17,"Signal":29,"Recover":48}}
  mkdirSync(out, {mode:0o700})
  mkdirSync(join(out,"frames"))
  const file = join(out,"job.json")
  writeFileSync(file, JSON.stringify(job,null,2)+"\n",{flag:"wx"})
  run("blender",["-b","--factory-startup","--disable-autoexec","-t","6","--python-exit-code","1",
    "-P",fileURLToPath(new URL("figure.py",import.meta.url)),"--",file])
  const encode = ["-v","error","-nostdin","-n"]
  const frame = name => join(out,"frames",name+".png")
  const inputs = Object.values(job.poses).flatMap(f=>["-i",frame(String(f).padStart(4,"0"))])
  run("ffmpeg",[...encode,...inputs,"-filter_complex","hstack=inputs=4","-frames:v","1",join(out,"poses.png")])
  if (job.render) run("ffmpeg",[...encode,"-framerate",String(job.fps),"-start_number","1","-i",frame("%04d"),
    "-c:v","libx264","-crf","16","-pix_fmt","yuv420p","-movflags","+faststart",join(out,"figure.mp4")])
  console.log(out)
}

try { main() } catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
