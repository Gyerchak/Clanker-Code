// These defaults belong to the application. Selected values are copies
// kept in a working mix. Memory and third-party profiles never set defaults.
export const creativeOptions = Object.freeze(Object.fromEntries(Object.entries({
  fidelity: ["reference-led","interpretation","explore"],
  renderer: ["match medium","C++ / Vulkan","Blender","drawn animation","local hybrid"],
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
  return Object.fromEntries(Object.entries(creativeOptions).map(([key,values]) => [key, values.includes(input?.[key]) ? input[key] : values[0]]))
}
export function creatorState(mix) {
  const saved=mix?.creative ?? {}
  return { ...qualityOptions(saved),
    enabled: typeof saved.enabled==="boolean" ? saved.enabled : !!mix?.workflow?.includes("video-creator"),
    video: saved.video !== false }
}

export const videoCards=Object.freeze(["assets","direct","look","animation","detail","likeness"])

export function productionMix(mix = {}) {
  const state=creatorState(mix)
  if (!state.enabled && !mix.creative) return mix
  const workflow=(mix.workflow ?? []).filter(key=>key!=="video-creator")
  if (state.enabled && state.video && !mix.preferencesPaused) workflow.push("video-creator")
  // Derived only for prompt composition. Toggling off recovers the exact
  // ordinary workflow, including an empty selection and any custom cards.
  const cards = state.enabled && state.video && !mix.preferencesPaused
    ? [...new Set([...(mix.toolWorkflows ?? []), ...videoCards])] : mix.toolWorkflows
  return { ...mix, workflow, ...(cards ? {toolWorkflows:cards} : {}) }
}

// Keep the creative instructions short and independent of style library size.
export function creativeBrief(input, timing) {
  const q=qualityOptions(input)
  const fps=timing?.fps ?? q.fps
  const seconds=timing?.frames ? +(timing.frames/fps).toFixed(3) : q.seconds
  const audio=q.audio==="silent" ? "Deliver silent picture unless explicitly requested. Never fill gaps with stock beeps, placeholder synthesizers or a generic bed."
    : q.audio==="approved stems" ? "Use only approved original or licensed stems. Check perspective and sync against specific on-screen events. Leave unsupported cues silent."
    : "Preserve the provided source audio and verify sync. Leave new sections silent without approved material."
  return [
    "## Creative mode",
    `Direction · ${q.fidelity}. Renderer · ${q.renderer}. Finish · ${q.finish}. Default delivery · ${q.resolution} at ${fps} fps, ${seconds}s study. The brief controls duration, format and subject.`,
    `Staging · ${q.cast}, ${q.animation}, ${q.depth}, ${q.camera}. Editing · ${q.edit}. Establish intent, obstacle, physical action, reaction and a consequence. Tie each cut and each graphic to a specific change in meaning.`,
    `Inspect ${q.samples} reference frames and both sides of cuts. Compare ${q.alternatives} rehearsals with one variable changed at a time. Review · ${q.review}. Check composition, anatomy, contact, timing, style and continuity before scaling. Compare the encoded result to the evidence and a plausible alternative. Keep rejected drafts and a correction log.`,
    "For people, test pelvis, ribs, shoulders, spine, head, joint limits, foot plants and fingers around grips. Block shapes belong only in guides. Keep identity consistent over changing views. Animate deforming shapes or rigged volumes, with occlusion and follow-through.",
    audio,
  ].join("\n\n")
}
