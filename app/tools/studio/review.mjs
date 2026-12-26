import {readFileSync,writeFileSync,mkdirSync,statSync} from "node:fs"
import {join,resolve} from "node:path"
import {parseArgs} from "node:util"
import {qualityOptions} from "./creative.mjs"
import {inspectPicture,writePicture} from "./reference.mjs"

const read=file=>JSON.parse(readFileSync(file,"utf8"))
const filled=text=>typeof text==="string" && !!text.trim() && !/^(?:todo|tbd|pending|n\/?a|\.\.\.)[.!]?$/i.test(text.trim())

export function evidenceTemplate(entries,visual,settings) {
  return {version:1, steps:entries.map(e=>({workflow:e.slug, input:"", expected:"", failureCase:"", observed:"", artifact:""})),
    delivery:"", independentCheck:"",
    ...(visual?{styleCues:[], alternatives:Array.from({length:settings.alternatives},()=>({change:"",result:"",artifact:""})),
      shots:[{at:0, cause:"",action:"",consequence:"",framing:"",continuity:"",depth:"",human:null,
        anatomy:"",contact:"",performance:"",construction:"",reviewedFrame:""}],
      audioSource:"", correction:"", secondLook:""}:{})}
}
export function reviewInstructions(visual) {
  return ["## Delivery evidence","Fill evidence.json while you work. Record a real input, expected outcome, failure to catch, observed result and relative path to the artifact for each card. Supply the delivery path and an independent check of the actual export.",
    visual && "Log a shot at each start time in seconds. Mark human subjects explicitly and name the rig or drawing method, acting change, anatomical landmarks and contact test. Save a frame that proves it. Name three visual cues, compare the rehearsals at equal scale and log a correction. For strict review, take a second look without the style name. Use reference on the input and review on the plan folder.",
    "Run node studio.mjs review TAKE --out NEW_FOLDER. A complete record still needs a viewer to judge the result."].filter(Boolean).join("\n\n")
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
  if(!project.quality)return issues
  const settings=qualityOptions(project.quality)
  if(!meta)issues.push("No decoded delivery")
  if(meta?.audio && settings.audio==="silent")issues.push("Silent delivery contains an audio stream")
  if(meta?.audio && !filled(evidence.audioSource))issues.push("Name the approved audio source")
  if(meta && settings.audio==="preserve source" && !meta.audio)issues.push("Missing source audio")
  const strict=settings.review==="strict"
  if(strict && meta){
    if(meta.width+"x"+meta.height!==settings.resolution)issues.push("Master dimensions differ from "+settings.resolution)
    const fps=project.deliveryFps ?? settings.fps
    if(meta.duration && meta.frames!==1 && Math.abs(meta.fps-fps)>.06)issues.push("Frame rate differs from "+fps)
  }
  const styles=new Set((evidence.styleCues??[]).filter(filled).map(text=>text.trim()))
  if(styles.size<3)issues.push("Describe three distinct cues visible in the work")
  if(!evidence.shots?.length)issues.push("No shots logged")
  let previous=-1
  for(const [i,row] of (evidence.shots??[]).entries()) {
    const name="Shot "+(i+1)
    if(!Number.isFinite(row.at)||row.at<=previous||(!i && row.at!==0)||(meta?.duration && row.at>=meta.duration))
      issues.push(name+" needs an ordered start time within the take, beginning at zero")
    previous=row.at
    requireFields(name,row,["cause","action","consequence","framing","continuity","construction","depth"])
    if(typeof row.human!=="boolean")issues.push(name+" needs an explicit human flag")
    if(row.human){
      requireFields(name,row,["anatomy","contact","performance"])
      if(/\b(cube|cuboid|block|placeholder|proxy|mannequin|box)(?:s|[- ]only)?\b/i.test(row.construction??"") && !/\b(?:replaced|removed|discarded)\b/i.test(row.construction))
        issues.push(name+" still describes a placeholder body. Verify the final model or drawing.")
    }
    artifact(name,row.reviewedFrame)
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
    ? {candidate:str,reference:str,out:str} : {out:str,samples:str,direction:str}})
  if(positionals.length!==1)throw Error("Choose one local "+(command==="review"?"project":"video or image"))
  const path=resolve(positionals[0])
  if(command==="reference"){
    if(!v.out)throw Error("Choose a fresh --out folder")
    const settings=v.direction?qualityOptions(read(v.direction).quality):{}
    const picture=inspectPicture(path,Number(v.samples??settings.samples??12))
    mkdirSync(v.out,{mode:0o700})
    writePicture(v.out,"reference",picture)
    return {summary:resolve(v.out,"reference.md")}
  }
  const project=read(join(path,"project.json")),evidence=read(join(path,"evidence.json"))
  if(project.version!==1||evidence.version!==1)throw Error("Use a Studio plan and matching evidence file")
  if(v.candidate)evidence.delivery=resolve(v.candidate)
  const file=filled(evidence.delivery)&&resolve(path,evidence.delivery)
  const visual=!!project.quality
  const samples=qualityOptions(project.quality).samples
  if(v.reference&&!visual)throw Error("Use a visual plan for picture comparisons.")
  const candidate=visual&&file&&statSync(file,{throwIfNoEntry:false})?.isFile()?inspectPicture(file,samples):undefined
  const reference=v.reference?inspectPicture(v.reference,samples):undefined
  const issues=checkEvidence(path,project,evidence,candidate?.report.meta)
  const delta=candidate&&reference?Object.fromEntries(Object.entries(candidate.report.stats)
    .map(([k,value])=>[k,+(value-reference.report.stats[k]).toFixed(4)])):undefined
  const summary=issues.length?"Incomplete · "+issues.length+" finding(s)":"Evidence present · visual and factual judgment still required"
  const notes=[summary,...issues.map(issue=>"- "+issue),...(delta?["","Candidate minus reference, normalized picture measurements",...Object.entries(delta).map(([k,n])=>"- "+k+" · "+n),
    "Inspect differences in framing, edges, value and cadence. Small differences alone cannot establish a match."]:[])]
  if(v.out){
    mkdirSync(v.out,{mode:0o700})
    if(candidate)writePicture(v.out,"candidate",candidate)
    if(reference)writePicture(v.out,"reference",reference)
    const write=(name,body)=>writeFileSync(join(v.out,name),body+"\n",{flag:"wx",mode:0o600})
    write("review.json",JSON.stringify({summary,issues,delta},null,2))
    write("review.md","# "+notes.join("\n"))
  }
  return {summary:notes.join("\n"),incomplete:!!issues.length}
}
