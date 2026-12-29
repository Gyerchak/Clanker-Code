// Plain data is shared by the terminal, saved direction files and offline Studio.
// Only known choices can reach instructions. Never interpolate arbitrary profile text.
const choices = rows => Object.freeze(rows.map(([value,title,description]) =>
  Object.freeze({value,title,description})))

export const briefLevels = choices([
  ["essential","Explicit details","Keep what I named, including the subject, format and exclusions."],
  ["balanced","Key details","Also keep defining features. Ask only when missing details affect the result."],
  ["strict","Match reference","Check the result against my instructions and the references I chose."],
  ["ask","Ask first","Check with me before deciding between substantially different interpretations."],
])
export const negativeModes = choices([
  ["always","Always","Use negatives on every generated image and video. Flag unsupported inputs."],
  ["off","Off","Keep user exclusions. Skip automatic negative prompts."],
])
export const matchLevels = choices([
  ["strict","Strict","Close match plus detail, contact and continuity through difficult moments."],
  ["close","Close","Also match reference features, pose, light, perspective and timing."],
  ["essential","Essential","Every explicit requirement, including subject, count, framing and action."],
  ["off","Off","Skip the extra prompt revision loop for this medium."],
])

export const defaultBrief = Object.freeze({enabled:false, level:"balanced"})
export function briefSettings(raw) {
  return {enabled:raw?.enabled === true,
    level:briefLevels.some(o=>o.value===raw?.level) ? raw.level : defaultBrief.level}
}

export function briefInstructions(raw, askQuestions=true) {
  const {enabled,level}=briefSettings(raw)
  if(!enabled)return
  return [
    "# Follow my request · "+briefLevels.find(option=>option.value===level).title,
    "When the user asks only why, explain and leave the work unchanged. Change only what was requested. Keep the subject, count, viewpoint, situation, exclusions and deliverable. Never substitute without agreement.",
    level!=="essential" && "Preserve defining reference details in their assigned role, including identity, age, gender, proportions, markings and composition.",
    (level==="strict" || level==="ask") && "Verify each requirement and exclusion before delivery.",
    !askQuestions ? "Questions are disabled. Leave unresolved choices open." :
      level==="ask" ? "Ask before resolving a material ambiguity." : "Ask only for missing material decisions.",
    "Pass constraints to workers. Report gaps and finish independent work. See follow-brief.",
  ].filter(Boolean).join("\n")
}

// Each higher level includes every earlier check. Scores would imply a
// precision the picture review cannot provide.
export function matchCriteria(kind, level) {
  if(!["image","video"].includes(kind))throw Error("Choose image or video")
  if(level==="off")return []
  const video=kind==="video"
  return [
    ["brief","requested subject, count, exclusions, framing"+(video?", action and format":" and format")],
    ...(level==="essential" ? [] : [
      ["reference","defining reference features where supplied, proportions, pose, perspective and light"],
      ...(video?[["motion","action order, movement direction, pace and camera path"]]:[]),
    ]),
    ...(["essential","close"].includes(level) ? [] : [
      ["detail","fine edges, anatomy, grips, physical contact and shadows at delivery size"],
      ...(video?[["continuity","identity, occlusion, weight, foot sliding, flicker and recovery across cuts"]]:[]),
    ]),
  ]
}
export function promptInstructions(q) {
  const image=q.imageMatch!=="off", video=q.videoMatch!=="off", negatives=q.negativePrompts==="always"
  if(!negatives && !image && !video)return
  return [
    "## Visual prompt review",
    "Use visual-prompt-review only for authorized generation. Respect test access and the user's limits.",
    negatives && "Always prepare and use targeted negative prompts at every image and video stage and revision. Protect requested details. Verify conditioning and disclose unsupported or ignored inputs.",
    image && "Image match · "+q.imageMatch+". Inspect the actual picture.",
    video && "Video match · "+q.videoMatch+". Play the decoded video. Check endpoints, actions and cuts.",
    (image || video) && "Check each enabled medium separately. Record visible evidence. Correct the largest mismatch and repeat until all selected checks pass. Stop on stalled progress or budget limits and report gaps. Never invent scores.",
  ].filter(Boolean).join("\n")
}
