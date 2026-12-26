import {lstatSync, mkdirSync, mkdtempSync, rmSync, unlinkSync} from "node:fs"
import {join,resolve} from "node:path"
import {tmpdir} from "node:os"
import {parseArgs} from "node:util"
import {options,buildScene,renderTake} from "./vulkan/run.mjs"
import {reviewTake} from "./take-review.mjs"

const help=`rehearse (--demo | --trusted-scene DIR) --out NEW_FOLDER
  [--size 960x540 --frames 72 --fps 24 --samples 4 --first 0 --camera orbit --tempo 1 --at 9,11,13]
Compile once. Render a silent guide and a final with the same clock, then compare them.
The sample is Exchange. --trusted-scene compiles and executes the specified local frames.cpp
and scene.comp with your permissions. Use only a trusted edit of the Vulkan kit.
Comparison marks are relative to the start of the selected range.`

export function pairOptions(args){
  const str={type:"string"}
  const {values:v}=parseArgs({args,options:{demo:{type:"boolean"},"trusted-scene":str,
    out:str,size:str,frames:str,first:str,fps:str,camera:str,tempo:str,samples:str,at:str}})
  if(!!v.demo===!!v["trusted-scene"]?.trim())throw Error(help)
  const source=v.demo?undefined:resolve(v["trusted-scene"])
  if(source && !lstatSync(source).isDirectory())throw Error("Choose a trusted source folder without links.")
  const settings=options(["render",...Object.entries(v).filter(([key])=>!["demo","trusted-scene","at"].includes(key))
    .flatMap(([key,value])=>["--"+key,value])])
  if(!settings || settings.frames>7200)throw Error("Choose a range of up to 7200 frames.")
  if(v.at!==undefined && (!/^\d+(,\d+){0,11}$/.test(v.at)||v.at.split(",").some(n=>+n>=settings.frames)))
    throw Error("Use up to twelve --at marks within this take, starting at frame 0.")
  return {settings,source,at:v.at}
}

export async function rehearse(args) {
  if(args.length===1 && args[0]==="--help")return help
  const {settings,source,at}=pairOptions(args)
  const {out}=settings
  if(lstatSync(out,{throwIfNoEntry:false}))throw Error("Choose a fresh output folder.")
  const cwd=mkdtempSync(join(tmpdir(),"studio-pair-"))
  try {
    const compiler=buildScene(cwd,source)
    mkdirSync(out,{mode:0o700})
    const guide=join(out,"guide"), final=join(out,"final")
    await renderTake({...settings,out:guide,pass:"guide",samples:Math.min(2,settings.samples)},cwd,compiler)
    unlinkSync(join(cwd,"take.mp4"))
    await renderTake({...settings,out:final,pass:"beauty"},cwd,compiler)
    return reviewTake([join(guide,"take.mp4"),join(final,"take.mp4"),"--out",join(out,"review"),...(at?["--at",at]:[])])
  } finally { rmSync(cwd,{recursive:true,force:true}) }
}
