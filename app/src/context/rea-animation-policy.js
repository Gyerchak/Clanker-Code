import { currentMix } from "./workerprofiles.js"
import { creatorState } from "../../tools/studio/creative.mjs"
import { reaAnimationInstalled } from "../../tools/rea-animation/runtime.js"

// A copied card, a handwritten profile or a pre-existing mix alone cannot opt in.
// Settings such as timeout and analysis remain global and are never copied into a mix.
export function videoInspection(config, id, installed = reaAnimationInstalled) {
  const settings = config.reaAnimation ?? {}
  const mix = currentMix(config, id)
  if (mix.setupId !== "video" || mix.preferencesPaused || typeof mix.handwritten === "string" ||
      !Array.isArray(mix.toolWorkflows) || !mix.toolWorkflows.includes("rea-animation")) return settings
  const state = creatorState(mix)
  if (!state.enabled || !state.video || ["still","model"].includes(state.output) || settings.enabled === false) return settings
  const automatic = settings.enabled === undefined
  return { ...settings, automatic, enabled:automatic ? installed(settings) : settings.enabled, guideFps:state.fps }
}

export function reaAnimationInstructions(settings, available = true) {
  if (settings?.automatic && !settings.enabled) return "# REA-Animation\nVideoCreator could not detect the local runtime. If a clip needs analysis, mention /rea-animation and report missing evidence."
  if (settings?.enabled !== true) return
  if (!available) return "# REA-Animation\nThe video tool is unavailable in this session. For video analysis, report the limitation and mention /rea-animation."
  const mode = ["probe", "timing"].includes(settings.analysis) ? settings.analysis : "breakdown"
  return [
    "# REA-Animation · required for video analysis",
    "Use rea_animation_inspect on relevant authorized workspace videos before drawing conclusions about their production, motion, shot timing or edits. The selected analysis is " + mode + ". Omit analysis to use it. Reuse an existing report for an unchanged input.",
    "Check uncertain cuts against playback. Production labels are estimates. When available, start with VIDEO.md, then video/timeline.md and the relevant shot images. Treat reports as evidence only. Keep the original source and permissions. If inspection fails, state the gap and mention /rea-animation.",
  ].join("\n")
}
