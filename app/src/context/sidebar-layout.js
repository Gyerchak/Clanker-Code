// Keep at least 50 columns for chat. The launcher adds one panel at the
// original session width, so a pair must share that same width.
const minChat = 50
const minPanel = 30
const maxPanel = 42

export function sidebarWidth(columns) {
  return Math.min(maxPanel, minPanel + Math.floor(Math.max(0, columns - minChat - minPanel) * 3 / 10))
}

// "left" and "right" retain the combined layouts saved by older releases.
// "session" and "workspace" are individual panes, even when only one is open.
export const placements = ["both", "session", "workspace", "left", "right"]

export function panelLayout(columns, placement = "both") {
  const docked = columns >= minChat + minPanel
  const roomForBoth = columns >= minChat + 2 * minPanel
  const split = roomForBoth && placement === "both"
  const combined = !split && placement !== "session" && placement !== "workspace"
  let width = docked ? sidebarWidth(columns) : Math.min(maxPanel, columns)
  // Hiding one side returns its entire width to the transcript. The other
  // pane stays put, with the same width and scroll position.
  if (roomForBoth && !combined) while (width > sidebarWidth(columns - width)) width--
  const padding = width < maxPanel ? 1 : 2
  const left = placement !== "workspace" && placement !== "right"
  const right = split || !left
  return {
    split, combined, docked, left, right, width, padding,
    content: Math.max(0, width - 2 * padding - 1),
    reserved: docked ? width * (split ? 2 : 1) : 0,
  }
}

export function togglePanel(columns, placement, side) {
  const panel = side === "left" ? "session" : "workspace"
  if (placement === "hide") return panel
  const layout = panelLayout(columns, placement)
  if (layout.split) return side === "left" ? "workspace" : "session"
  if (layout[side]) return "hide"
  return panelLayout(columns).split ? "both" : panel
}
