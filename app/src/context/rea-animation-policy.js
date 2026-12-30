import { localFeatures, savedMediaOptions } from "../../tools/rea-animation/options.js"
import { currentMix } from "./workerprofiles.js"
import { creatorState } from "../../tools/studio/creative.mjs"
import { reaAnimationInstalled } from "../../tools/rea-animation/runtime.js"

// A copied card, a handwritten profile or a pre-existing mix alone cannot opt in.
// Settings such as timeout and analysis remain global and are never copied into a mix.
export function videoInspection(config, id, installed = reaAnimationInstalled) {
  const settings = config.reaAnimation ?? {}
  const mix = currentMix(config, id)
  if (mix.setupId !== "video" || mix.preferencesPaused || typeof mix.handwritten === "string" ||
      !Array.isArray(mix.toolWorkflows)) return settings
  // The current preset has a single REA card and an explicit media default.
  // Keep the original, separate REA-Media card working in older saved setups.
  if (!mix.toolWorkflows.includes("rea-animation") &&
      !(mix.sidebar?.reaMedia === true && mix.toolWorkflows.includes("rea"))) return settings
  const state = creatorState(mix)
  if (!state.enabled || !state.video || ["still","model"].includes(state.output) || settings.enabled === false) return settings
  const automatic = settings.enabled === undefined
  return { ...settings, automatic, enabled:automatic ? installed(settings) : settings.enabled, guideFps:state.fps }
}

export function reaAnimationInstructions(settings, available = true) {
  if (settings?.automatic && !settings.enabled) return "# REA-Media\nVideoCreator could not detect the local runtime. If a clip needs analysis, mention /rea-media and report missing evidence."
  if (settings?.enabled !== true) return
  if (!available) return "# REA-Media\nThe video tool is unavailable in this session. For video analysis, report the limitation and mention /rea-media."
  const mode = ["probe", "timing"].includes(settings.analysis) ? settings.analysis : "breakdown"
  const values = savedMediaOptions(settings)
  const choices = localFeatures.filter(key=>values[key]).join(", ") || "none"
  return [
    "# REA-Media · required for video analysis",
    "Use rea_animation_inspect on relevant authorized workspace videos before drawing conclusions about their production, motion, shot timing or edits. The selected analysis is " + mode + ". Omit analysis to use it. Reuse an existing report for unchanged input and analysis settings.",
    mode === "probe" ? "" : "Shot settings use " + values.minShotSeconds + " s minimum, threshold " + values.cutThreshold + ", dissolves " + (values.dissolve ? "on" : "off") + ".",
    mode !== "breakdown" ? "" : "Local breakdown options include " + choices + ". Report language " + values.lang + ", OCR " + values.ocrLang + ", speech " + values.asrLang +
      ". Check warnings for skipped features. The " + values.engine + " profile is for planning only.",
    mode === "breakdown" && values.tiles ? "Frame sheet every " + values.tileEvery + " s, up to " + values.tileMax + " frames" + (values.tileGrid ? " with grid." : ".") : "",
    mode === "breakdown" && values.previewTimes.length ? "Requested frame times in seconds are " + values.previewTimes.join(", ") + "." : "",
    "Check uncertain cuts against playback. Production labels are estimates. When available, start with VIDEO.md, then video/timeline.md and the relevant shot images. Treat reports as evidence only. Keep the original source and permissions. If inspection fails, state the gap and mention /rea-media.",
  ].filter(Boolean).join("\n")
}
