// The CLI and terminal generate the same argument vectors. Never evaluate
// an instruction, command or source path stored inside a project file.
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { parseArgs } from "node:util"
import { qualityOptions } from "./creative.mjs"

export function outputMode(q) {
  if(q.renderer==="C++ / Vulkan")return "animation"
  if(q.output==="match brief")return "still"
  return q.output
}

export function renderCommand(input, {out,source,demo=false,draft=false,mode,pass,paired=false,clock}={}) {
  const q=qualityOptions(input)
  if(!out?.trim())throw Error("Choose a fresh --out folder.")
  if(!demo && !source)throw Error("Select a trusted local --input file, or explicitly choose --demo.")
  if(demo && source)throw Error("Choose an input or a demo, not both.")
  if(source && (source.startsWith("-") || !/\.(blend|gltf|glb|obj|stl|ply)$/i.test(source)))
    throw Error("Use a trusted local Blender or mesh path. Prefix a leading dash with ./")
  const renderer=q.renderer==="match medium" && source?"Blender":q.renderer
  const result=mode ?? outputMode(q)
  if(!["model","still","turntable","animation"].includes(result))throw Error("Unknown output mode.")
  if((pass!==undefined||paired) && renderer!=="C++ / Vulkan")throw Error("Choose C++ / Vulkan for guide passes.")
  if(pass!==undefined && (!["beauty","guide","depth","ids"].includes(pass)||paired))throw Error("Use one --pass or --paired.")
  const preview=draft || (pass && pass!=="beauty")
  const size=preview ? ({ "1080x1920":"270x480","2160x2160":"480x480" }[q.resolution] ?? "480x270") : q.resolution
  const samples=String(preview?Math.min(2,q.renderSamples):q.renderSamples)
  const fps=clock?.fps??q.fps
  const frames=clock?.frames??q.fps*q.seconds
  if(!Number.isInteger(fps)||fps<1||fps>240||!Number.isInteger(frames)||frames<2||frames>7200)
    throw Error("Use an integer film clock of 1–240 fps and 2–7200 frames.")
  const count=draft && !paired && (!pass || pass==="beauty")?Math.min(fps,frames):frames
  if(renderer==="C++ / Vulkan"){
    if(!demo || source)throw Error("C++ renders a procedural scene. Use Blender to import a model.")
    if(result!=="animation")throw Error("C++ / Vulkan produces animation. Choose Blender for other formats.")
    return [...(paired?["rehearse","--demo"]:["vulkan","render"]),"--out",out,"--size",size,"--fps",String(fps),"--frames",String(count),"--samples",samples,
      ...(pass?["--pass",pass]:[]),...(q.cppView!=="orbit"?["--camera",q.cppView]:[]),...(q.cppTempo!==1?["--tempo",String(q.cppTempo)]:[])]
  }
  if(renderer!=="Blender")throw Error("Select Blender or C++ / Vulkan as the production method first.")
  const args=["blender",demo?"--demo":source,"--out",out,"--mode",result]
  if(result==="model")return [...args,"--glb"]
  args.push("--size",size,"--samples",samples)
  if(result==="turntable")args.push("--fps",String(q.fps),"--start","1","--end",String(count))
  // Retain the source's native timing. A preview should never extend the
  // authored range or change playback speed.
  if(result==="animation" && draft)args.push("--preview")
  return args
}

export function renderArgs(args) {
  const str={type:"string"},flag={type:"boolean"}
  const {values:v}=parseArgs({args,options:{direction:str,project:str,input:str,out:str,mode:str,draft:flag,demo:flag,pass:str,paired:flag}})
  if(Boolean(v.direction)===Boolean(v.project))throw Error("Use one --direction file or --project folder.")
  const document=JSON.parse(readFileSync(v.direction || join(v.project,"project.json"),"utf8"))
  if(document?.version!==1 || document.paused || !document.quality)throw Error("A current, active Creative direction is required.")
  return renderCommand(document.quality,{out:v.out,mode:v.mode,source:v.input,demo:v.demo,draft:v.draft,pass:v.pass,paired:v.paired,clock:document.clock})
}
