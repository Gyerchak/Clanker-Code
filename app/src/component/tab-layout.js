export const MAX_TITLE = 22

// Two padding cells, three gaps, a status glyph of up to two cells, and the close button.
const TAB_DETAILS_WIDTH = 8
// An arrow, a plus sign, the count, and one padding cell per marker.
const overflowWidth = (count) => count ? 3 + String(count).length : 0

export function tabLayout(count, active, width, offset, held = -1) {
  if (!count) return { start: 0, end: 0, titleWidth: MAX_TITLE, remaining: width }

  const selected = Math.max(0, active)
  const anchor = held < 0 ? selected : held
  const fullWidth = MAX_TITLE + TAB_DETAILS_WIDTH + String(count + offset).length
  const capacity = Math.min(count, Math.max(1, Math.floor(width / fullWidth)))
  for (let fit = capacity; fit >= 1; fit--) {
    // Keep the focused tab visible and keep the grabbed tab in view when both fit.
    const first = Math.max(0, Math.max(selected, anchor) - fit + 1)
    const last = Math.min(selected, anchor, count - fit)
    const start = first <= last
      ? Math.max(first, Math.min(anchor - Math.floor(fit / 2), last))
      : Math.max(0, Math.min(selected - Math.floor(fit / 2), count - fit))
    const end = start + fit
    const space = width - overflowWidth(start) - overflowWidth(count - end)
    if (space >= fit * fullWidth) return { start, end, titleWidth: MAX_TITLE, remaining: space - fit * fullWidth }
    if (fit === 1) {
      const detailsWidth = TAB_DETAILS_WIDTH + String(end + offset).length
      return { start, end, titleWidth: Math.max(0, Math.min(MAX_TITLE, space - detailsWidth)), remaining: 0 }
    }
  }
}
