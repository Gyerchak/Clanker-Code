// A terminal reports whole-cell coordinates. Share boundary rows horizontally
// so each colored cell belongs to exactly one hit target. Keep the fractional
// height of the top row even when several sessions fit in less than one cell.
export function stackedColumn(parts, peak, height, width) {
  let total = 0
  const slices = parts.map(part => {
    const bottom = total * height / peak
    const top = (total += part.value) * height / peak
    return {part, bottom, top}
  })
  return Array.from({length:height}, (_, i) => {
    const base = height - i - 1
    const fill = Math.min(1, (slices.at(-1)?.top ?? 0) - base)
    if (fill <= 0) return []
    const glyph = " ▁▂▃▄▅▆▇█"[Math.max(1, Math.round(fill * 8))]
    const row = slices.filter(s => s.top > base && s.bottom < base + 1)
    // When there are more contributors than cells, leave every part
    // accessible through the keyboard, including sub-cell contributions.
    const min = row.length <= width ? 1 : 0
    let x = 0
    return row.flatMap(({part, top}, index) => {
      const remaining = row.length - index - 1
      const end = Math.min(width - remaining * min, Math.max(x + min, Math.round((top - base) * width / fill)))
      const cells = end - x
      x = end
      return cells ? [{part, cells, glyph}] : []
    })
  })
}
