// Each terminal cell can show two colours. Try all seven partitions of
// the four samples and keep the one with the least squared colour error.
// The top/bottom split used by older previews remains a candidate.
const glyphs = ["▀", "▌", "▚", "▘", "▝", "▖", "▗"]

export function quadrantCell(pixels, top, bottom, bg, cell, premultiplied = true) {
  const sums = cell.sums
  const alphaA = pixels[top + 3], alphaB = pixels[top + 7]
  const alphaD = pixels[bottom + 3], alphaE = pixels[bottom + 7]
  const keepA = premultiplied ? 1 : alphaA / 255
  const keepB = premultiplied ? 1 : alphaB / 255
  const keepD = premultiplied ? 1 : alphaD / 255
  const keepE = premultiplied ? 1 : alphaE / 255
  for (let c = 0; c < 3; c++) {
    // Pixels are in TL, TR, BL, BR order. The native decoder uses straight alpha.
    const back = bg[c] / 255
    const a = pixels[top + c] * keepA + (255 - alphaA) * back
    const b = pixels[top + 4 + c] * keepB + (255 - alphaB) * back
    const d = pixels[bottom + c] * keepD + (255 - alphaD) * back
    const e = pixels[bottom + 4 + c] * keepE + (255 - alphaE) * back
    const at = c * 8
    sums[at] = a + b
    sums[at + 1] = a + d
    sums[at + 2] = a + e
    sums[at + 3] = a
    sums[at + 4] = b
    sums[at + 5] = d
    sums[at + 6] = e
    sums[at + 7] = a + b + d + e
  }
  // Maximise variance between groups. This avoids computing 14 RGB centroids.
  let best = 0, score = 0
  for (let i = 0; i < glyphs.length; i++) {
    const n = i < 3 ? 2 : 1
    const r = 4 * sums[i] - n * sums[7]
    const g = 4 * sums[i + 8] - n * sums[15]
    const b = 4 * sums[i + 16] - n * sums[23]
    const value = (r*r + g*g + b*b) / (n * (4 - n))
    if (value > score) {
      best = i
      score = value
    }
  }
  const n = best < 3 ? 2 : 1
  for (let c = 0; c < 3; c++) {
    const front = sums[c * 8 + best]
    cell.fg[c] = front / n
    cell.bg[c] = (sums[c * 8 + 7] - front) / (4 - n)
  }
  return glyphs[best]
}

export function cellScratch() {
  return { sums: new Float32Array(24), fg: new Uint8ClampedArray(3), bg: new Uint8ClampedArray(3) }
}

// Fit to the measured cell dimensions. Both the native graphics path and
// the Unicode fallback occupy the same number of columns and rows.
export function cellSize(width, height, columns, rows, aspect = 2) {
  if (!width || !height) return { columns, rows }
  const scale = Math.min(columns / width, rows * aspect / height)
  return { columns: Math.max(1, Math.round(width * scale)), rows: Math.max(1, Math.round(height * scale / aspect)) }
}

export function imageCrop(info, zoom, x, y) {
  if (!info?.width || !info.height || zoom <= 1) return
  const width = Math.max(1, Math.round(info.width / zoom))
  const height = Math.max(1, Math.round(info.height / zoom))
  const offset = (center, size, whole) => Math.max(0, Math.min(whole - size, Math.round(center * whole - size / 2)))
  return { width, height, left: offset(x, width, info.width), top: offset(y, height, info.height) }
}

// Each viewport cell covers physical pixels on a graphics terminal, or two
// samples per axis on a block terminal. The latter uses cell aspect for fit
// and magnifies Detail until neither axis has to discard source samples.
export function photoViewport(info, columns, rows, pixels, focus) {
  const { width, height } = info
  const fit = Math.min(1, columns * pixels.x / width, rows * pixels.y / height)
  const detail = pixels.native ? 1 : Math.max(1, pixels.x / 2, pixels.y / 2)
  const max = Math.max(4, detail)
  const scale = focus.zoom === "fit" ? fit : focus.zoom === "detail" ? detail :
    Math.min(max, Math.max(fit, focus.zoom))
  const cropWidth = Math.max(1, Math.min(width, Math.floor(columns * pixels.x / scale + 1e-8)))
  const cropHeight = Math.max(1, Math.min(height, Math.floor(rows * pixels.y / scale + 1e-8)))
  const center = (value, size, whole) => Math.max(0, Math.min(whole - size, Math.round(value * whole - size / 2)))
  const crop = { width: cropWidth, height: cropHeight, left: center(focus.x, cropWidth, width), top: center(focus.y, cropHeight, height) }
  return {
    crop, fit, detail, scale, max,
    columns: Math.max(1, Math.min(columns, Math.round(cropWidth * scale / pixels.x))),
    rows: Math.max(1, Math.min(rows, Math.round(cropHeight * scale / pixels.y))),
  }
}

export function photoPan(info, crop, dx, dy) {
  const next = (offset, size, whole, delta) => {
    const center = offset + size / 2 + delta
    return Math.max(size / 2, Math.min(whole - size / 2, center)) / whole
  }
  return {
    x: next(crop.left, crop.width, info.width, dx),
    y: next(crop.top, crop.height, info.height, dy),
  }
}
