import { analyze, filters, optimize } from "./index.mjs"

export const allFilters=filters.map(filter=>filter.id)
export const presets=[
  {id:"all",title:"Everything",enabled:allFilters},
  {id:"writing",title:"Writing",enabled:["prose","evidence","structure"]},
  {id:"engineering",title:"Engineering",enabled:["code","evidence"]},
  {id:"interface",title:"Interfaces",enabled:["design","motion","code","prose"]},
  {id:"media",title:"Creative direction",enabled:["motion","design","structure","evidence"]},
]
export const levels=[
  {id:"light",title:"Light",description:"High-confidence patterns only"},
  {id:"balanced",title:"Balanced",description:"Check writing, structure and implementation in context"},
  {id:"strict",title:"Strict",description:"Also flag judgment calls for manual inspection"},
]
export function policy(value) {
  const saved=value ?? {}
  return {on:saved.on===true, auto:saved.auto!==false, guidance:saved.guidance!==false, agent:saved.agent===true,
    level:levels.some(l=>l.id===saved.level)?saved.level:"balanced",
    enabled:Array.isArray(saved.enabled)?allFilters.filter(id=>saved.enabled.includes(id)):[...allFilters]}
}
export function presetTitle(enabled) {
  return presets.find(p=>p.enabled.length===enabled.length && p.enabled.every(id=>enabled.includes(id)))?.title || "Custom"
}

// Deduplicate by stable ID. Neither checks nor full rule lists enter context.
export function instructions(input) {
  const options=policy(input)
  if(!options.on || !options.guidance || !options.enabled.length)return
  const prefix=options.level==="strict"?"Check the strongest alternative and one counterexample before finalizing.":
    options.level==="light"?"Fix only clear issues.":"Review the result once before delivery."
  return ["# Anti-slop · "+options.level,prefix,
    ...filters.filter(f=>options.enabled.includes(f.id)).map(f=>"- "+f.guidance)].join("\n")
}

export function inspect(text,settings,filename="",limit=30) {
  const {level,enabled}=policy(settings)
  const report=optimize(text,{level,enabled,filename,codeBlocks:true,limit})
  const after = report.changes.length ? analyze(report.text,{level,enabled,filename,codeBlocks:true,limit:0}).total : report.total
  return {...report,after}
}

export function summary(result) {
  const warning=result.partial||result.skippedLines?" · partial":""
  return result.total+" flag"+(result.total===1?"":"s")+
    (result.changes.length?" · "+result.changes.length+" edits proposed · "+result.after+" remaining":"")+warning
}

export function reviewText(report) {
  const details=report.findings.map(f=>"L"+f.line+":"+f.column+" · "+f.filter+" · "+f.id+"\n"+f.message+" "+f.fix)
  if(report.total>report.findings.length)details.push((report.total-report.findings.length)+" more findings omitted from this view.")
  if(report.skippedLines)details.push("Skipped "+report.skippedLines+" oversized lines.")
  if(report.partial)details.push("Input beyond the scan limit was left unchecked.")
  return [summary(report),...details].join("\n\n")
}
