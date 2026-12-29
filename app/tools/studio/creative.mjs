// These defaults belong to the application. Selected values are copies
// kept in a working mix. Memory and third-party profiles never set defaults.
import { negativeModes, matchLevels, promptInstructions } from "./brief.mjs"

export const creativeOptions = Object.freeze(Object.fromEntries(Object.entries({
  reuseLocalMedia: ["on","off"],
  continueAfterUpload: ["on","off"],
  negativePrompts: negativeModes.map(option=>option.value),
  imageMatch: matchLevels.map(option=>option.value),
  videoMatch: matchLevels.map(option=>option.value),
  fidelity: ["reference-led","interpretation","explore"],
  renderer: ["match medium","Blender","C++ / Vulkan","drawn animation","local hybrid"],
  output: ["match brief","model","still","turntable","animation"],
  renderSamples: [8,1,2,4,16,32,64],
  cppView: ["orbit","front","high"],
  cppTempo: [1,0.25,0.5,0.75,1.25,1.5,2,3,4],
  cast: ["rig and turnaround","drawn model sheet","object study","existing performance"],
  camera: ["motivated coverage","locked stage","tracking","multi-plane","handheld"],
  animation: ["pose and physics","stepped holds","motion transfer","continuous"],
  depth: ["foreground to horizon","layered planes","graphic flatness"],
  edit: ["cause and effect","reference cadence","long take","montage"],
  audio: ["silent","approved stems","preserve source"],
  resolution: ["1920x1080","1280x720","1080x1920","2160x2160","3840x2160"],
  fps: [24,25,30,48,60],
  seconds: [6,3,10,15,30,60,90],
  alternatives: [3,2,4,5,1],
  samples: [12,6,24,36],
  review: ["strict","standard","preview"],
  finish: ["best supported","native render","reference-guided","source footage"],
}).map(([key, choices])=>[key,Object.freeze(choices)])))

export const defaults = Object.freeze(Object.fromEntries(Object.entries(creativeOptions).map(([key,values])=>[key,values[0]])))
export function qualityOptions(input) {
  const q = Object.fromEntries(Object.entries(creativeOptions).map(([key,values]) => [key, values.includes(input?.[key]) ? input[key] : values[0]]))
  if (q.renderer==="C++ / Vulkan") q.output="animation"
  if (q.output==="model" || q.output==="turntable" || (q.output==="still" && q.renderer==="match medium")) q.renderer="Blender"
  return q
}
export function changeMethod(previous,key,choice,fromVideo=false) {
  const next={...previous,[key]:choice}
  if(key==="renderer") {
    if(choice==="C++ / Vulkan") next.output="animation"
    else if(choice!=="Blender") next.output="match brief"
    else if(fromVideo && !["turntable","animation"].includes(previous.output)) next.output="animation"
    else if(previous.renderer!=="Blender") next.output=previous.output==="animation"?"animation":"model"
  }
  if(key==="output" && choice!=="match brief" && (choice!=="animation" || previous.renderer!=="C++ / Vulkan"))
    next.renderer="Blender"
  if(["renderer","output"].includes(key)) {
    next.enabled=true
    if(next.output!=="match brief")next.video=["turntable","animation"].includes(next.output)
  }
  return next
}

export function toggleVideo(state) {
  const video=!(state.enabled && state.video)
  const toMotion=video && ["model","still"].includes(state.output)
  return {...state,enabled:true,video,...(toMotion?{output:"animation"}:{})}
}

// Remember a level across toggles, setup switches and restarts. These two
// UI-only keys never enter the exported quality settings.
export function togglePromptOption(state,key,value) {
  const allowed=creativeOptions[key]
  if(!["negativePrompts","imageMatch","videoMatch"].includes(key) ||
    value!==undefined && !allowed.includes(value))throw Error("Invalid prompt setting")
  const memory=key+"Previous"
  const keep=allowed.includes(state[memory]) && state[memory]!=="off" ? state[memory] : defaults[key]
  const next=value ?? (state[key]==="off" ? keep : "off")
  return { [key]:next, ...(key!=="negativePrompts" && next==="off" ? {[memory]:state[key]==="off"?keep:state[key]} : {}) }
}

export function creatorState(mix) {
  const saved=mix?.creative ?? {}
  const remembered={}
  for(const key of ["imageMatch","videoMatch"]){
    const value=saved[key+"Previous"]
    if(saved[key]==="off" && creativeOptions[key].includes(value) && value!=="off")remembered[key+"Previous"]=value
  }
  return { ...qualityOptions(saved), ...remembered,
    ...(saved.generation ? {generation:saved.generation} : {}),
    enabled: typeof saved.enabled==="boolean" ? saved.enabled : !!mix?.workflow?.includes("video-creator"),
    video: saved.video !== false }
}

export const videoCards=Object.freeze(["assets","direct","look","animation","detail","likeness"])

// VideoCreator is opt-in. Keep the ordinary profile and the other media setups independent.
export const videoQuality=Object.freeze({...defaults,enabled:true,video:true,renderer:"C++ / Vulkan",
  output:"animation",renderSamples:16,samples:24,alternatives:3,finish:"reference-guided",
  review:"strict",audio:"silent"})

export const methods=Object.freeze({
  "match medium":"Let the brief decide. Use Blender for editable 3D assets or C++ for procedural motion.",
  "Blender":"Model, rig, light and animate in an editable scene. Export GLB, stills or video.",
  "C++ / Vulkan":"Author geometry and motion in code. Compile and render frames on a Linux Vulkan device.",
  "drawn animation":"Draw key poses and breakdowns with a deliberate exposure sheet.",
  "local hybrid":"Combine a 3D or C++ motion guide with locally produced surfaces.",
})
export const outputs=Object.freeze({
  "match brief":"Use the requested output. Keep an authored scene’s camera and timing.",
  model:"Editable Blender scene and portable GLB. No video required.",
  still:"Lit portrait of one evaluated pose, saved as a PNG.",
  turntable:"Orbit the model at a fixed pose and export a silent MP4.",
  animation:"Use keyframes and a scene camera, or procedural C++ motion.",
})

export function methodNote(input) {
  const q=qualityOptions(input)
  if(q.renderer==="Blender")return [
    "Blender · "+outputs[q.output],
    "Model in real scale, check the silhouette and material response, then rig and keyframe articulated action. Keep the editable .blend. Studio blender supports model, still, turntable and authored animation. Use only a trusted local input. Export and reopen GLB when portability matters.",
  ].join(" ")
  if(q.renderer==="C++ / Vulkan")return [
    "C++23 / Vulkan · rehearse the action and each cut on an integer frame clock. Use one authored scene for both motion and finish. Keep the camera, timing, seed, marks and frame range aligned. Use rigged performance or drawn key poses where needed. Never deliver a debug pass or an unrelated exercise.",
    "Vulkan study defaults · "+q.cppView+" view, "+q.cppTempo+"× action speed, "+q.renderSamples+" final samples. Guide frames use the same timeline. Compare contact, occlusion and reveal frames with Studio take-review.",
  ].join(" ")
  if(q.renderer==="match medium" && q.output!=="match brief")return outputs[q.output]
  return ""
}

export function productionMix(mix = {}) {
  const state=creatorState(mix)
  if (!state.enabled && !mix.creative) return mix
  const enabled=state.enabled && !mix.preferencesPaused
  const video=enabled && state.video && !["model","still"].includes(state.output)
  const workflow = video ? [...new Set([...(mix.workflow ?? []), "video-creator"])]
    : (mix.workflow ?? []).filter(key => key !== "video-creator")
  const method=enabled && (state.renderer==="Blender" ? "blender" : state.renderer==="C++ / Vulkan" ? "cpp-animation" : undefined)
  // These are derived on each request. Preserve the user's explicit workflow list.
  const selected=(mix.toolWorkflows ?? []).filter(card=>!method || card===method || !["blender","cpp-animation"].includes(card))
  const cards = video || method
    ? [...new Set([...selected, ...(video?videoCards:[]), ...(method?[method]:[])])] : mix.toolWorkflows
  return { ...mix, workflow, ...(cards ? {toolWorkflows:cards} : {}) }
}

// This is workflow guidance, never a submission or a grant of access.
export function continueAfterUpload(state) {
  return state.enabled !== false && state.reuseLocalMedia==="on" && state.continueAfterUpload==="on"
}

function uploadedReferenceWorkflow(state) {
  if (!continueAfterUpload(state)) return
  return [
    "Continue after upload · When the user requests creation or revision and supplies the needed reference in this chat, carry that request through using the same eligible upload while available. Reuse earlier decisions without asking again.",
    "Verify the source and its intended role. A path, download, draft or cached copy alone cannot establish a user upload. An attachment alone, a question or a review request never starts a render.",
    "Prepare the inputs, apply the enabled prompt and review settings, generate, check the actual result and correct observed defects within the approved limits. Render, verify and export to the chosen destination. Report the result once.",
    "Respect source restrictions and all required approvals, including paid work and transfers. Stop on missing access, changed inputs, stalled progress or a material choice only the user can make.",
  ].join(" ")
}

// Keep the creative instructions short and independent of style library size.
export function creativeBrief(input, timing) {
  const q=qualityOptions(input)
  const fps=timing?.fps ?? q.fps
  const seconds=timing?.frames ? +(timing.frames/fps).toFixed(3) : q.seconds
  const afterUpload=uploadedReferenceWorkflow({...q,enabled:input?.enabled})
  const reuse=q.reuseLocalMedia==="on" && "Reuse local media · Use the reuse-local-media skill to check already selected files and verified reference sets before requesting the same material again. Preserve its origin and permissions. Never turn a download into a user upload. If a required upload is missing, state the gap once and continue only with eligible work."
  const audio=q.audio==="silent" ? "Deliver silent picture unless explicitly requested. Never fill gaps with stock beeps, placeholder synthesizers or a generic bed."
    : q.audio==="approved stems" ? "Use only approved original or licensed stems. Check perspective and sync against specific on-screen events. Leave unsupported cues silent."
    : "Preserve the provided source audio and verify sync. Leave new sections silent without approved material."
  if(q.renderer==="Blender" && ["model","still"].includes(q.output))return [
    "## Creative mode", methodNote(q), reuse, afterUpload,
    "Direction · "+q.fidelity+". Check normals, pivot, units, material slots, topology and linked textures. Compare the silhouette at front, side and three-quarter views. No soundtrack or time-based deliverable is needed unless requested.",
    q.output==="still" && promptInstructions({...q,videoMatch:"off"}),
    q.output==="still" && "Render a still at "+q.resolution+" using "+q.renderSamples+" samples for the first study. Inspect surface detail at full size.",
  ].filter(Boolean).join("\n\n")
  return [
    "## Creative mode",
    methodNote(q), reuse, afterUpload,
    `Direction · ${q.fidelity}. Renderer · ${q.renderer}. Finish · ${q.finish}. Default delivery · ${q.resolution} at ${fps} fps, ${seconds}s study. The brief controls duration, format and subject.`,
    `Staging · ${q.cast}, ${q.animation}, ${q.depth}, ${q.camera}. Editing · ${q.edit}. Establish intent, obstacle, physical action, reaction and a consequence. Tie each cut and each graphic to a specific change in meaning.`,
    `Inspect ${q.samples} reference frames and both sides of cuts. Compare ${q.alternatives} rehearsals with one variable changed at a time. Review · ${q.review}. Check composition, anatomy, contact, timing, style and continuity before scaling. Compare the encoded result to the evidence and a plausible alternative. Keep rejected drafts and a correction log.`,
    "For people, test pelvis, ribs, shoulders, spine, head, joint limits, foot plants and fingers around grips. Block shapes belong only in guides. Keep identity consistent over changing views. Animate deforming shapes or rigged volumes, with occlusion and follow-through.",
    promptInstructions(q),
    audio,
  ].filter(Boolean).join("\n\n")
}
