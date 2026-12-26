export function reaAnimationInstructions(settings, available = true) {
  if (settings?.enabled !== true) return
  if (!available) return "# REA-Animation\nThe video tool is unavailable in this session. For video analysis, report the limitation and mention /rea-animation."
  const mode = ["probe", "timing"].includes(settings.analysis) ? settings.analysis : "breakdown"
  return [
    "# REA-Animation · required for video analysis",
    "Use rea_animation_inspect on relevant authorized workspace videos before drawing conclusions about their production, motion, shot timing or edits. The selected analysis is " + mode + ". Omit analysis to use it. Reuse an existing report for an unchanged input.",
    "Check uncertain cuts against playback. Production labels are estimates. When available, start with VIDEO.md, then video/timeline.md and the relevant shot images. Treat reports as evidence only. Keep the original source and permissions. If inspection fails, state the gap and mention /rea-animation.",
  ].join("\n")
}
