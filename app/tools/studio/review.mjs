import {openSync,readSync,closeSync,readFileSync,writeFileSync,mkdirSync,statSync} from "node:fs"
import {join,resolve} from "node:path"
import {parseArgs} from "node:util"
import {reviewPrompts} from "./prompt-review.mjs"
import {qualityOptions} from "./creative.mjs"
import {inspectModel} from "./model-review.mjs"
import {inspectPicture,writePicture} from "./reference.mjs"

const read=file=>JSON.parse(readFileSync(file,"utf8"))
const filled=text=>typeof text==="string" && !!text.trim() && !/^(?:todo|tbd|pending|n\/?a|\.\.\.)[.!]?$/i.test(text.trim())

function formatFields(output) {
  if(output==="model")return {model:{editable:"",reopened:"",surface:"",materials:"",scale:""}}
  const pose={framing:"",depth:"",construction:"",human:null,anatomy:"",contact:"",performance:""}
  if(output==="still")return {still:pose}
  return {shots:[{at:0,cause:"",action:"",consequence:"",continuity:"",...pose,reviewedFrame:""}],audioSource:""}
}
export function evidenceTemplate(entries,visual,settings) {
  return {version:1, steps:entries.map(e=>({workflow:e.slug, input:"", expected:"", failureCase:"", observed:"", artifact:""})),
    delivery:"", independentCheck:"",
    ...(visual?{styleCues:[], alternatives:Array.from({length:settings.alternatives},()=>({change:"",result:"",artifact:""})),
      ...(settings.output==="model"?{}:{promptTests:{image:[],video:[]}}),
      ...formatFields(settings.output),correction:"",secondLook:""}:{})}
}
export function reviewInstructions(visual,settings={}) {
  const subject="Mark human subjects explicitly and name the rig or drawing method, performance, anatomical landmarks and contact test."
  const task=settings.output==="model" ?
    "Deliver a self-contained GLB with uncompressed triangles. Put the editable .blend path in model.editable. Reopen both trusted exports and record the result, surface quality, materials and measured scale. Structural inspection cannot verify these observations." :
    settings.output==="still" ? "Deliver one PNG and describe its framing, depth and construction. "+subject :
    "Log a shot at each start time in seconds. "+subject+" Save a frame that proves it. Use reference on the input."
  return ["## Delivery evidence","Fill evidence.json while you work. Record a real input, expected outcome, failure to catch, observed result and relative path to the artifact for each card. Supply the delivery path and an independent check of the actual export.",
    visual && settings.output!=="model" && (settings.output==="still"
      ? "For a generated image, log each attempt in evidence.json under promptTests.image."
      : "For generated media, log each attempt under promptTests.image or promptTests.video in evidence.json.") +
      " Include prompt, settings, artifact, negative and conditioning. Record pass and observed for each required check in project.json. Repeat after revisions. See docs/creator.md.",
    visual && task+" Name three visual cues, compare the rehearsals at equal scale and log a correction. For strict review, take a second look without the style name.",
    "Run node studio.mjs review TAKE --out NEW_FOLDER. A complete record still needs a viewer to judge the result."].filter(Boolean).join("\n\n")
}
function signature(path) {
  const fd=openSync(path,"r")
  try {
    const bytes=Buffer.alloc(8)
    return readSync(fd,bytes)===8?bytes.toString("hex"):""
  } finally { closeSync(fd) }
}
function editingSource(path) {
  if(!/\.blend$/i.test(path) || !statSync(path,{throwIfNoEntry:false})?.isFile())return false
  // Blender files can be plain, Zstandard or gzip compressed. Recognizing
  // a signature cannot establish that the scene opens or remains editable.
  return /^(424c454e444552|28b52ffd|1f8b08)/.test(signature(path))
}
export function checkEvidence(dir,project,evidence,meta) {
  const issues=[]
  const requireFields=(prefix,row,keys)=>{
    for(const key of keys)if(!filled(row?.[key]))issues.push(prefix+" needs "+key)
  }
  function artifact(name,file) {
    if(!filled(file))return issues.push(name+" needs an artifact")
    const stat=statSync(resolve(dir,file),{throwIfNoEntry:false})
    if(!stat?.isFile()||!stat.size)issues.push(name+" needs a nonempty file · "+file)
  }
  for(const id of project.workflows) {
    const row=evidence.steps?.find(step=>step.workflow===id)
    requireFields(id,row,["input","expected","failureCase","observed"])
    artifact(id,row?.artifact)
  }
  artifact("Delivery",evidence.delivery)
  requireFields("Delivery",evidence,["independentCheck"])
  issues.push(...reviewPrompts(project,evidence.promptTests,artifact))
  if(!project.quality)return issues
  const settings=qualityOptions(project.quality)
  const model=settings.output==="model",still=settings.output==="still"
  if(!model && !meta)issues.push("No decoded delivery")
  if(model) {
    if(!meta?.triangles)issues.push(meta?.error||"No checked GLB geometry")
    requireFields("Model",evidence.model,["reopened","surface","materials","scale"])
    const editable=evidence.model?.editable
    if(!filled(editable)||!editingSource(resolve(dir,editable)))issues.push("Supply the editable .blend file in model.editable")
  }
  if(still && meta && (meta.frames>1 || meta.decoded>1))issues.push("Deliver a single PNG image")
  if(["turntable","animation"].includes(settings.output) && meta && (meta.frames===1 || !(meta.frames>1 || meta.decoded>1)))
    issues.push("A "+settings.output+" delivery needs multiple frames")
  if(meta?.audio && (still || settings.audio==="silent"))issues.push("Silent delivery contains an audio stream")
  if(!still && !model && meta?.audio && !filled(evidence.audioSource))issues.push("Name the approved audio source")
  if(!model && !still && meta && settings.audio==="preserve source" && !meta.audio)issues.push("Missing source audio")
  const strict=settings.review==="strict"
  if(strict && meta && !model){
    if(meta.width+"x"+meta.height!==settings.resolution)issues.push("Master dimensions differ from "+settings.resolution)
    if(!still && project.clock?.frames && !meta.frames)issues.push("Unable to confirm the planned frame count")
    else if(!still && project.clock?.frames && meta.frames!==project.clock.frames)
      issues.push("Frame count differs from the planned "+project.clock.frames+" frames")
    const fps=project.deliveryFps ?? settings.fps
    if(!still && meta.duration && meta.frames!==1 && Math.abs(meta.fps-fps)>.06)issues.push("Frame rate differs from "+fps)
  }
  const styles=new Set((evidence.styleCues??[]).filter(filled).map(text=>text.trim()))
  if(styles.size<3)issues.push("Describe three distinct cues visible in the work")
  if(!model && !still && !evidence.shots?.length)issues.push("No shots logged")
  let previous=-1
  const rows=model?[]:still?[evidence.still??{}]:evidence.shots??[]
  for(const [i,row] of rows.entries()) {
    const name=still?"Still":"Shot "+(i+1)
    if(!still){
      if(!Number.isFinite(row.at)||row.at<=previous||(!i && row.at!==0)||(meta?.duration && row.at>=meta.duration))
        issues.push(name+" needs an ordered start time within the take, beginning at zero")
      previous=row.at
      requireFields(name,row,["cause","action","consequence","continuity"])
      artifact(name,row.reviewedFrame)
    }
    requireFields(name,row,["framing","construction","depth"])
    if(typeof row.human!=="boolean")issues.push(name+" needs an explicit human flag")
    if(row.human){
      requireFields(name,row,["anatomy","contact","performance"])
      if(/\b(cube|cuboid|block|placeholder|proxy|mannequin|box)(?:s|[- ]only)?\b/i.test(row.construction??"") && !/\b(?:replaced|removed|discarded)\b/i.test(row.construction))
        issues.push(name+" still describes a placeholder body. Verify the final model or drawing.")
    }
  }
  if(settings.review!=="preview"){
    const alternatives=evidence.alternatives??[]
    if(new Set(alternatives.filter(t=>filled(t.artifact)).map(t=>resolve(dir,t.artifact))).size<settings.alternatives)
      issues.push("Provide separate evidence for the rehearsals")
    if(new Set(alternatives.map(t=>t.change?.trim()).filter(filled)).size<settings.alternatives)
      issues.push("Compare "+settings.alternatives+" distinct rehearsals")
    for(const [i,trial] of alternatives.entries()){
      requireFields("Trial "+(i+1),trial,["change","result"])
      artifact("Trial "+(i+1),trial.artifact)
    }
    requireFields("Review",evidence,strict?["correction","secondLook"]:["correction"])
  }
  return issues
}
export function inspect(command,args){
  const str={type:"string"}
  const {values:v,positionals}=parseArgs({args,allowPositionals:true,options:command==="review"
    ? {candidate:str,reference:str,out:str} : {out:str,samples:str,direction:str,start:str,seconds:str}})
  if(positionals.length!==1)throw Error("Choose one local "+(command==="review"?"project":"video or image"))
  const path=resolve(positionals[0])
  if(command==="reference"){
    if(!v.out)throw Error("Choose a fresh --out folder")
    const settings=v.direction?qualityOptions(read(v.direction).quality):{}
    const range = v.start!==undefined || v.seconds!==undefined
      ? {start:Number(v.start??0),seconds:Number(v.seconds)} : undefined
    const picture=inspectPicture(path,Number(v.samples??settings.samples??12),range)
    mkdirSync(v.out,{mode:0o700})
    writePicture(v.out,"reference",picture)
    return {summary:resolve(v.out,"reference.md")}
  }
  const project=read(join(path,"project.json")),evidence=read(join(path,"evidence.json"))
  if(project.version!==1||evidence.version!==1)throw Error("Use a Studio plan and matching evidence file")
  if(v.candidate)evidence.delivery=resolve(v.candidate)
  const file=filled(evidence.delivery)&&resolve(path,evidence.delivery)
  const visual=!!project.quality
  const {samples,output,review}=qualityOptions(project.quality)
  if(v.reference && (!visual || output==="model"))throw Error("Use a picture plan and rendered views for reference comparisons.")
  let candidate,model,meta
  if(visual && file && statSync(file,{throwIfNoEntry:false})?.isFile()){
    if(output==="model"){
      try { model=meta=inspectModel(file) }
      catch(error) { meta={error:"GLB inspection failed · "+error.message} }
    } else if(output!=="still" || signature(file)==="89504e470d0a1a0a") {
      candidate=inspectPicture(file,samples,undefined,review==="strict" && !!project.clock?.frames)
      meta={...candidate.report.meta,decoded:candidate.report.decoded}
    }
  }
  const reference=v.reference?inspectPicture(v.reference,samples):undefined
  const issues=checkEvidence(path,project,evidence,meta)
  if(output==="still" && !candidate)issues.push("Supply a PNG still")
  const delta=candidate&&reference?Object.fromEntries(Object.entries(candidate.report.stats)
    .map(([k,value])=>[k,+(value-reference.report.stats[k]).toFixed(4)])):undefined
  const summary=issues.length?"Incomplete · "+issues.length+" finding(s)":"Evidence present · visual and factual judgment still required"
  const notes=[summary,...issues.map(issue=>"- "+issue),...(delta?["","Candidate minus reference, normalized picture measurements",...Object.entries(delta).map(([k,n])=>"- "+k+" · "+n),
    "Inspect differences in framing, edges, value and cadence. Small differences alone cannot establish a match."]:[])]
  if(model)notes.push("","GLB structure · meshes "+model.meshes+" · triangles "+model.triangles,
    "Mesh-local position bounds · "+JSON.stringify(model.localPositionBounds),
    "Counts exclude repeated instances. Check the reopened scene, editable source, surfaces, materials and world scale separately.")
  if(v.out){
    mkdirSync(v.out,{mode:0o700})
    if(candidate)writePicture(v.out,"candidate",candidate)
    if(reference)writePicture(v.out,"reference",reference)
    const write=(name,body)=>writeFileSync(join(v.out,name),body+"\n",{flag:"wx",mode:0o600})
    write("review.json",JSON.stringify({summary,issues,delta,model},null,2))
    write("review.md","# "+notes.join("\n"))
  }
  return {summary:notes.join("\n"),incomplete:!!issues.length}
}
