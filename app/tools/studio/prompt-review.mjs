import {matchCriteria} from "./brief.mjs"

// These are starting exclusions, kept separate from the positive prompt and
// camera direction. A supplied negative replaces the suggested list.
export function exclusions(kind, subject="", custom) {
  if(custom!==undefined) {
    if(typeof custom!=="string" || !custom.trim())throw Error("Supply a nonempty negative prompt")
    return custom.trim()
  }
  const people=/\b(person|people|face|hand|hands|woman|man|girl|boy|actor|dancer|rider|fighter|portrait|character)\b/i.test(subject)
  return ["unrequested duplicates, missing subject details, unintended distortions, unwanted watermarks",
    people && "unintended extra fingers, fused limbs, facial distortion",
    kind==="video" && "unintended flicker, identity drift, discontinuous motion, sliding contact points",
  ].filter(Boolean).join(", ")
}

export function promptPlan(settings,subject,custom) {
  if(custom!==undefined && (typeof custom!=="string" || !custom.trim()))throw Error("Supply a nonempty negative prompt")
  const active=settings.negativePrompts==="always"
  return Object.fromEntries(["image","video"].flatMap(kind=>{
    const level=settings[kind+"Match"]
    if(!active && level==="off" && !custom)return []
    const negative=active||custom ? exclusions(kind,subject,custom) : undefined
    return [[kind,{level,negative,checks:Object.fromEntries(matchCriteria(kind,level))}]]
  }))
}

export function reviewPrompts(project,records,artifact) {
  const issues=[]
  if(!project.promptReview)return issues
  for(const kind of ["image","video"]) {
    const policy=project.promptReview[kind]
    if(!policy)continue
    const list=records?.[kind]
    const required=project.prompted===kind || project.prompted==="both"
    if(!Array.isArray(list) || !list.length){
      if(required || list!=null && !Array.isArray(list))issues.push("Add "+kind+" prompt evidence")
      continue
    }
    const last=new Map()
    const filled=x=>typeof x==="string" && !!x.trim() && !/^(?:todo|tbd|pending|n\/?a|\.\.\.)[.!]?$/i.test(x.trim())
    for(const [i,take] of list.entries()){
      const label=kind+" attempt "+(i+1)
      if(!filled(take?.prompt))issues.push(label+" needs the actual prompt")
      if(!filled(take?.settings))issues.push(label+" needs generation settings")
      if(policy.negative && (!filled(take?.negative) || !["active","unsupported","ignored","unverified"].includes(take?.conditioning)))
        issues.push(label+" needs the negative text and its conditioning status")
      if(policy.negative && take?.conditioning!=="active" && !filled(take?.limitation))
        issues.push(label+" needs the conditioning limitation")
      last.set(take?.shot??"output",{take,label})
    }
    // A failed rehearsal stays in the record. Only a later take of the
    // same shot and same medium can resolve it.
    for(const {take,label} of last.values()){
      artifact(label,take?.artifact)
      if(policy.negative && take?.conditioning!=="active")
        issues.push(label+" negative conditioning is "+(take?.conditioning==="unsupported"?"unsupported":"not verified active"))
      for(const [id,what] of matchCriteria(kind,policy.level)){
        const mark=take?.checks?.[id]
        if(mark?.pass!==true || !filled(mark.observed))issues.push(label+" · check "+what)
      }
    }
  }
  return issues
}
