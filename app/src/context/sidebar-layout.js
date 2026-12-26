// The launcher adds one panel at the original session width. Recover that
// same width for a pair of panels, so the transcript keeps its space.
const minChat = 50
const minPanel = 30
const maxPanel = 42

export function sidebarWidth(columns) {
  return Math.min(maxPanel, minPanel + Math.floor(Math.max(0, columns - minChat - minPanel) * 3 / 10))
}

export function panelLayout(columns, placement = "both") {
  const docked = columns >= minChat + minPanel
  const split = placement === "both" && columns >= minChat + 2 * minPanel
  let width = docked ? sidebarWidth(columns) : Math.min(maxPanel, columns)
  // Greatest panel size that would have fitted the original window.
  if (split) while (width > sidebarWidth(columns - width)) width--
  const padding = width < maxPanel ? 1 : 2
  const left = split || placement === "left"
  const right = split || !left
  return {
    split, docked, left, right, width, padding,
    content: Math.max(0, width - 2 * padding - 1),
    reserved: docked ? width * (split ? 2 : 1) : 0,
  }
}
