import { createSignal } from "solid-js"
import { config, configRevision, saveConfig } from "./config.js"
import { vc, voicePlayback } from "./voice.js"

// A local speaker follows a working setup. An optional short AI summary
// is a separate, explicit choice. Never create an agent on mount.
export const portraits = [
  { look:"amber", name:"Pip", trait:"Bright", description:"Lead with the result in two short sentences." },
  { look:"sky", name:"Lumen", trait:"Calm", description:"Read the opening three sentences at a measured pace." },
  { look:"violet", name:"Rue", trait:"Precise", description:"Give the conclusion or decision in one sentence." },
]
export function speakerSetup(sid) {
  configRevision()
  const mix = (config.agentMixFile ?? "prompt") === "prompt" && config.sessionAgentMix?.[sid] || config.agentMix
  return mix?.setupId || "live"
}
export function speakerProfile(sid) {
  const id = speakerSetup(sid)
  const saved = Object.hasOwn(config.speakerProfiles ?? {}, id) ? config.speakerProfiles[id] : {}
  const face = portraits.find(p => p.look === saved?.look) ?? portraits[0]
  return { ...face, enabled:false, auto:true, animated:true, connected:false, ai:false, ...saved, look:face.look, setup:id }
}
export function modifySpeaker(sid, changes) {
  const {setup,...value} = speakerProfile(sid)
  config.speakerProfiles = {...config.speakerProfiles, [setup]: {...value,...changes}}
  saveConfig()
}
export function speakerSlots(sid) {
  return Number(speakerProfile(sid).enabled && vc().enabled === true)
}
export function companionSpeaksOnRead(sid) {
  return !!speakerSlots(sid) && speakerProfile(sid).auto
}
const [lastLine, setLastLine] = createSignal()
export function announceSpeaker(sid, line) {
  setLastLine({sid,line:line.slice(0,240)})
}
export function speakerState(sid) {
  const actor = speakerProfile(sid)
  if (!actor.enabled) return
  const here = lastLine()?.sid === sid
  return {enabled:true,name:actor.name,look:actor.look,animated:actor.animated,trait:actor.trait,
    speaking:here && !!voicePlayback().playing, line:here ? lastLine().line : ""}
}
export function speakerExcerpt(text, actor) {
  const lines = text.split(/(?<=[.!?。！？])\s+/)
  if (actor.trait === "Precise") return lines.at(-1) ?? ""
  return lines.slice(0,actor.trait === "Bright" ? 2 : 3).join(" ")
}
