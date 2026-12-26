import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { basename, join, resolve } from "node:path"
import { stripVTControlCharacters } from "node:util"
import { createSignal } from "solid-js"
import { toolRoot } from "../../tools/catalog.mjs"
import { changeMethod, creatorState, creativeOptions, methods, outputs } from "../../tools/studio/creative.mjs"
import { outputMode, renderCommand } from "../../tools/studio/render.mjs"
import { checkRenderers } from "../../tools/studio/render-check.mjs"
import { active } from "../context/tabs"
import { openCommand } from "../context/platform"
import { pairedInspection } from "./rea-animation"
import { openToolSetup } from "./tool-setup"
import { dialog, DialogConfirm, DialogPrompt, DialogSelect } from "../ui/dialog"
import { toast } from "../ui/toast"

// Per-tab source and last result are local. Neither is copied to the
// creative profile, session direction, provider prompt or automatic retry.
const takes=new WeakMap()
const [revision,update]=createSignal(0)
let running
const changed=()=>update(n=>n+1)
const fresh=()=>({source:"",status:"",folder:"",detail:""})

export function productionChoice(key,state,save,fromVideo=false) {
  const labels=key==="renderer"?methods:key==="output"?outputs:key==="cppView"
    ? {orbit:"Track across the subject",front:"Lock a head-on camera",high:"Check depth from above"}:{}
  const choices=creativeOptions[key]
  const title={cppView:"Vulkan camera",cppTempo:"Action speed · camera time stays fixed",renderer:"Production method",output:"Delivery",renderSamples:"Render samples",resolution:"Master size",seconds:"Study length",fps:"Frames per second"}[key]
  dialog.push(()=><DialogSelect title={title} filter={false} current={String(state()[key])}
    options={choices.map(choice=>({title:String(choice),value:String(choice),description:labels[choice],choice}))}
    onSelect={option=>{save(changeMethod(state(),key,option.choice,fromVideo));dialog.pop()}}/>,undefined,"xlarge")
}

function driverLines(report) {
  return [report.summary,...report.checks.map(r=>"## "+r.label+" · "+r.status+"\n\n"+r.detail+(r.hint?"\n\n"+r.hint:""))].join("\n\n")
}

let diagnosis
export async function inspectRenderers(show) {
  const tab=active()
  if(!diagnosis) {
    toast.show({variant:"info",message:"Checking Blender, encoding and Vulkan…"})
    diagnosis=checkRenderers().finally(()=>{diagnosis=undefined})
  }
  try {
    const report=await diagnosis
    if(active()===tab && !tab.disposed)show("Rendering checks",driverLines(report))
  } catch(error) {toast.error(error)}
}

function stop() {
  if(running?.inspection){
    running.inspection.abort()
    return
  }
  const child=running?.child
  if(!child?.pid || child.exitCode!==null)return
  running.stopping=true
  if(process.platform==="win32")spawn("taskkill",["/PID",String(child.pid),"/T","/F"],{stdio:"ignore",windowsHide:true}).on("error",()=>child.kill())
  else try {process.kill(-child.pid,"SIGTERM")}catch{child.kill()}
  changed()
}
export function disposeRender() {
  if(running)stop()
}

function start(job,tab,out,args,inspect) {
  if(running || active()!==tab || tab.disposed)return toast.error("Check the active tab and running render.")
  const proc=spawn(process.execPath,[join(toolRoot,"studio.mjs"),...args],{
    cwd:tab.store.cwd,stdio:["ignore","pipe","pipe"],detached:process.platform!=="win32",windowsHide:true,
  })
  const task=running={child:proc,job,sessionId:tab.store.sessionID,stopping:false}
  job.status="Rendering…"
  job.folder=""
  job.detail=""
  changed()
  let log=""
  const append=chunk=>{log=(log+chunk.toString()).slice(-4000)}
  proc.stdout.on("data",append)
  proc.stderr.on("data",append)
  proc.once("error",error=>append(error.message))
  proc.once("close",async code=>{
    if(running!==task)return
    const ok=code===0 && !task.stopping
    job.status=ok?"Finished":task.stopping?"Cancelled":"Render failed"
    if(ok)job.folder=out
    let inspection=""
    if(ok && inspect && !tab.disposed && tab.store.sessionID===task.sessionId){
      task.inspection=new AbortController()
      job.status="Inspecting motion…"
      changed()
      try {
        inspection=await inspect.run(join(out,"final","take.mp4"),tab,task.inspection.signal)
        job.status="Finished"
      } catch(error) {
        inspection=error.message
        job.status="Rendered · inspection incomplete"
      }
    }
    running=undefined
    const tail=stripVTControlCharacters(log).replace(/[\x00-\x09\x0b-\x1f\x7f]/g," ").trim()
    job.detail=[job.status,out,tail,inspection].filter(Boolean).join("\n\n")
    toast.show({variant:job.status==="Finished"?"success":"warning",message:job.status+" · "+basename(out)+" · /animation"})
    changed()
  })
}

export function openProduction(mix,change,show) {
  const tab=active()
  if(!takes.has(tab))takes.set(tab,fresh())
  const job=takes.get(tab)
  const state=()=>creatorState(mix())
  const blender=()=>state().renderer==="Blender"
  const vulkan=()=>state().renderer==="C++ / Vulkan"
  const mode=()=>outputMode(state())
  const usesFile=()=>blender() && !!job.source
  const canRender=()=>blender()||vulkan()
  function confirm(action) {
    const paired=action==="paired",draft=action==="preview"||paired
    const pass=["depth","ids","guide"].includes(action)?action:undefined
    if(!canRender()||running)return
    if(tab!==active()||tab.disposed)return toast.error("Reopen /animation in the selected tab.")
    const dir=resolve(tab.store.cwd,"Studio-"+(blender()?"Blender":"Vulkan")+"-"+randomUUID().slice(0,8))
    const source=usesFile()?job.source:undefined
    const args=renderCommand(state(),{out:dir,draft,pass,paired,source,demo:!source})
    const inspect=paired && pairedInspection()
    const message=[
      source?"Trusted local input · "+source:"Included exercise · "+(blender()?"Meridian orrery":"Exchange pendulum"),
      blender()?"Blender runs locally with auto-run disabled. Linked files remain accessible.":"The bundled C++23 host and shader will compile and run locally.",
      ...(paired?["Matched guide, finish and frame review"+(inspect?" · REA-Animation "+inspect.mode:"")]:[]),
      "New folder · "+dir,
      "Options · "+args.slice(4).join(" "),
    ].join("\n")
    dialog.push(()=><DialogConfirm title={"Create "+(paired?"paired study":pass??(draft?"preview":"output"))+" · "+mode()+"?"} message={message}
      onConfirm={()=>{dialog.pop();start(job,tab,dir,args,inspect)}}/>,undefined,"xlarge")
  }
  function options() {
    revision()
    const q=state()
    const clip=mode()==="turntable"||vulkan()
    return [
      {value:"renderer",title:"Production method",description:methods[q.renderer],footer:q.renderer},
      {value:"output",title:"Delivery",description:outputs[q.output],footer:q.output},
      ...(blender()?[{value:"input",title:"Source file…",description:job.source||"Using the included Meridian exercise",category:"Input"},
        ...(job.source?[{value:"demo",title:"Use Meridian exercise",category:"Input"}]:[])]:[]),
      ...(canRender() && !running?[
        ...(mode()!=="model"?[{value:"preview",title:"Render preview…",description:"Up to 480 px · one second for motion",category:"Local output"}]:[]),
        ...(vulkan()?[{value:"paired",title:"Compare guide and finish…",description:"Full duration · 480 px preview · frame pairs",category:"Local output"},
          {value:"passes",title:"Render diagnostic pass…",description:"Motion guide, depth or object IDs",category:"Local output"}]:[]),
        {value:"render",title:mode()==="model"?"Create model…":"Render take…",description:usesFile()?basename(job.source):blender()?"Meridian · Blender demo":"Exchange · C++ demo and editable sources",category:"Local output"},
      ]:[]),
      ...(running?.job===job?[{value:"stop",title:running.inspection?"Stop inspection":running.stopping?"Stopping…":"Stop render",category:"Local output"}]:[]),
      ...(job.detail?[{value:"result",title:job.status,description:job.folder||"View details",category:"Local output"}]:[]),
      ...(job.folder?[{value:"folder",title:"Open output folder",category:"Local output"}]:[]),
      ...(vulkan()?[
        {value:"cppView",title:"Vulkan camera",description:"Change view at fixed action",footer:q.cppView,category:"Rehearsal"},
        {value:"cppTempo",title:"Action speed",description:"Preserve camera timing",footer:q.cppTempo+"×",category:"Rehearsal"},
      ]:[]),
      {value:"blender",title:"Blender · 3D model",description:"Editable .blend and portable .glb",category:"Quick choices"},
      {value:"turntable",title:"Blender · turntable",description:"Orbit a fixed pose with a separate camera",category:"Quick choices"},
      {value:"animation",title:"Blender · animation",description:"Render the scene’s camera, lights and timeline",category:"Quick choices"},
      {value:"cpp",title:"C++23 · Vulkan animation",description:"Procedural geometry and a repeatable frame clock",category:"Quick choices"},
      ...(canRender() && mode()!=="model"?[
        {value:"resolution",title:"Master size",footer:q.resolution,category:"Render"},
        {value:"renderSamples",title:"Render samples",footer:String(q.renderSamples),category:"Render"},
        ...(clip?[{value:"fps",title:"Frames per second",footer:String(q.fps),category:"Render"},
          {value:"seconds",title:"Study length",footer:q.seconds+"s · "+q.seconds*q.fps+" frames",category:"Render"}]:[]),
      ]:[]),
      {value:"check",title:"Check renderers and drivers",description:"Compile, render and verify small temporary examples",category:"Tools"},
      {value:"setup",title:"Set up missing tools…",description:"Review local requirements and configuration",category:"Tools"},
      {value:"guide",title:"Workflow and commands",description:"Models, keyframes, shader sources and video",category:"Tools"},
    ]
  }
  function select({value}) {
    if(active()!==tab)return toast.error("Open /animation again in the selected tab.")
    if(value==="blender")return change(changeMethod(state(),"output","model"))
    if(value==="cpp")return change(changeMethod(state(),"renderer","C++ / Vulkan"))
    if(["turntable","animation"].includes(value))return change(changeMethod({...state(),renderer:"Blender"},"output",value))
    if(value==="setup")return openToolSetup("creator")
    if(value==="check")return inspectRenderers(show)
    if(value==="passes")return dialog.push(()=><DialogSelect title="Diagnostic pass" filter={false} options={[
      {value:"guide",title:"Motion guide",description:"Color blocks for timing, staging and silhouette"},
      {value:"depth",title:"Depth",description:"Near surfaces appear brighter"},
      {value:"ids",title:"Object IDs",description:"Flat colors for separation and occlusion"},
    ]} onSelect={row=>{dialog.pop();confirm(row.value)}}/>,undefined,"xlarge")
    if(["preview","render","paired"].includes(value))return confirm(value)
    if(value==="result")return show("Studio · "+job.status,job.detail)
    if(value==="stop" && running?.job===job)return stop()
    if(value==="folder" && job.folder){
      const [cmd,args]=openCommand(job.folder)
      return spawn(cmd,args,{stdio:"ignore",detached:true}).on("error",toast.error).unref()
    }
    if(value==="demo"){job.source="";changed();return}
    if(value==="input")return dialog.push(()=><DialogPrompt title="Trusted Blender or mesh file" value={job.source}
      placeholder=".blend, .glb, .gltf, .obj, .stl or .ply" onConfirm={file=>{
        if(!/\.(blend|glb|gltf|obj|ply|stl)$/i.test(file.trim()))return toast.error("Choose a supported local model or scene.")
        job.source=resolve(tab.store.cwd,file.trim())
        changed()
        dialog.pop()
      }}/>,undefined,"large")
    if(value==="guide")return show("3D & animation",[
      "Choose a quick method to enable Creative mode. No render starts until you confirm it.",
      "## Blender","Choose a trusted model or the Meridian exercise. Model saves an editable scene and GLB. Still and turntable freeze one pose. Animation keeps the scene’s timeline and frame rate. Animation needs a camera.",
      "node tools/studio.mjs blender --demo --mode model --glb --out Meridian01",
      "## C++23 and Vulkan","The Linux runner compiles the bundled Newton’s cradle exercise. Edit frames.cpp and scene.comp in the new take, then run node run.mjs render --out NEXT inside that trusted copy. The film skill remains optional.",
      "Compare guide and finish uses one compile for two matched renders. Inspect review/pairs.png and review/review.md. With REA-Animation on, the selected inspection also runs on the finished clip.",
      "node tools/studio.mjs film guide --demo --out Starter01",
      "node tools/studio.mjs rehearse --demo --out Study01 --at 11",
      "node tools/studio.mjs vulkan check","node tools/studio.mjs vulkan render --out Exchange01",
      "Both paths produce silent picture. Inspect motion and contact at full speed before delivery."
    ].join("\n\n"))
    if(Object.hasOwn(creativeOptions,value))productionChoice(value,state,change)
  }
  dialog.replace(()=><DialogSelect title="3D & animation" options={options()} memoryKey="creator-production"
    onSelect={select} footer={<text>{running?"Render in progress · reopen /animation for status":"Select a method · local outputs always use a fresh folder"}</text>}/>,undefined,"xlarge")
}
