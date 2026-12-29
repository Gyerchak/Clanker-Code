import { crc32 } from "node:zlib"

const pngSignature = Buffer.from("89504e470d0a1a0a", "hex")
const pngDepths = new Map([[0, [1, 2, 4, 8, 16]], [2, [8, 16]], [3, [1, 2, 4, 8]], [4, [8, 16]], [6, [8, 16]]])

function png(bytes) {
  if (bytes.length < 57 || bytes.readUInt32BE(8) !== 13 || bytes.toString("latin1", 12, 16) !== "IHDR") return
  const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20)
  const bitDepth = bytes[24], colorType = bytes[25]
  if (!width || !height || width > 0x7fffffff || height > 0x7fffffff) return
  if (!pngDepths.get(colorType)?.includes(bitDepth) || bytes[26] || bytes[27] || bytes[28] > 1) return

  let palette = false, data = false, ended = false, compressed = 0, header = 0
  for (let pos = 8, count = 0; pos + 12 <= bytes.length && count < 65536; count++) {
    const length = bytes.readUInt32BE(pos), end = pos + 8 + length
    if (end + 4 > bytes.length || crc32(bytes.subarray(pos + 4, end)) !== bytes.readUInt32BE(end)) return
    const type = bytes.toString("latin1", pos + 4, pos + 8)
    if (type === "IEND") {
      if (length || end + 4 !== bytes.length || compressed < 8) return
      // Check the zlib header, including the no-dictionary requirement, without inflating the stream.
      if ((header & 0x0f20) !== 0x0800 || header > 0x78ff || header % 31) return
      return { format: "png", metadata: { width, height, bitDepth, colorType } }
    }
    if (type === "IDAT") {
      if (ended || (colorType === 3 && !palette)) return
      data = true
      for (let i = 0; i < length && compressed + i < 2; i++) header = header * 256 + bytes[pos + 8 + i]
      compressed += length
    } else if (type === "PLTE") {
      if (palette || data || colorType === 0 || colorType === 4 || !length || length % 3 || length > 768) return
      if (colorType === 3 && length > 3 * 2 ** bitDepth) return
      palette = true
    } else if (pos !== 8) {
      if (!/^[a-z][A-Za-z][A-Z][A-Za-z]$/.test(type)) return
      ended = data
    }
    pos = end + 4
  }
}

function whitespace(c) {
  return c === 32 || (c >= 9 && c <= 13)
}

function ppm(bytes) {
  if (!whitespace(bytes[2])) return
  let pos = 2
  function skip() {
    while (whitespace(bytes[pos]) || bytes[pos] === 35) {
      if (bytes[pos++] === 35) {
        while (pos < bytes.length && bytes[pos] !== 10 && bytes[pos] !== 13) pos++
      }
    }
  }
  function number(limit) {
    skip()
    const start = pos
    let value = 0
    while (bytes[pos] >= 48 && bytes[pos] <= 57) {
      value = value * 10 + bytes[pos++] - 48
      if (value > limit) return -1
    }
    return pos === start ? -1 : value
  }
  const width = number(bytes.length), height = number(bytes.length), maxValue = number(65535)
  if (width < 1 || height < 1 || maxValue < 1 || !whitespace(bytes[pos])) return
  const samples = width * height * 3
  if (samples > bytes.length - pos) return
  const encoding = bytes[1] === 51 ? "P3" : "P6"
  if (encoding === "P3") {
    for (let i = 0; i < samples; i++) {
      if (number(maxValue) < 0) return
    }
    skip()
    if (pos !== bytes.length) return
  } else {
    const size = maxValue < 256 ? 1 : 2
    // Exactly one separator precedes binary data. Whitespace and '#' can be pixel values.
    pos++
    if (bytes.length - pos !== samples * size) return
    if (size === 1 && maxValue !== 255) {
      for (; pos < bytes.length; pos++) if (bytes[pos] > maxValue) return
    } else if (size === 2 && maxValue !== 65535) {
      for (; pos < bytes.length; pos += 2) if (bytes.readUInt16BE(pos) > maxValue) return
    }
  }
  return { format: "ppm", metadata: { width, height, encoding, maxValue } }
}

function jpeg(bytes) {
  const ids = new Map(), scanned = new Set(), quantization = new Set(), huffman = new Set()
  let metadata
  for (let pos = 2, count = 0; pos < bytes.length && count < 4096; count++) {
    if (bytes[pos++] !== 0xff) return
    while (bytes[pos] === 0xff) pos++
    const marker = bytes[pos++]
    if (marker === 0xd9) {
      if (metadata && scanned.size === ids.size && pos === bytes.length) return { format: "jpeg", metadata }
      return
    }
    if (pos + 2 > bytes.length) return
    const length = bytes.readUInt16BE(pos), end = pos + length
    if (length < 2 || end > bytes.length) return
    if (marker >= 0xc0 && marker <= 0xc2) {
      if (metadata || length < 11) return
      const bitDepth = bytes[pos + 2], height = bytes.readUInt16BE(pos + 3), width = bytes.readUInt16BE(pos + 5)
      const components = bytes[pos + 7], frame = ["baseline", "extended", "progressive"][marker - 0xc0]
      if (!width || !height || components < 1 || components > 4 || length !== 8 + 3 * components) return
      if (bitDepth !== 8 && (marker === 0xc0 || bitDepth !== 12)) return
      for (let i = pos + 8; i < end; i += 3) {
        const x = bytes[i + 1] >> 4, y = bytes[i + 1] & 15
        if (!x || x > 4 || !y || y > 4 || bytes[i + 2] > 3) return
        ids.set(bytes[i], bytes[i + 2])
      }
      if (ids.size !== components) return
      metadata = { width, height, components, bitDepth, frame }
    } else if (marker === 0xdb || marker === 0xc4) {
      if (length === 2) return
      for (let i = pos + 2; i < end;) {
        const table = bytes[i++]
        if ((table & 15) > 3 || (table >> 4) > 1) return
        if (marker === 0xdb) {
          quantization.add(table & 15)
          i += table < 16 ? 64 : 128
        } else {
          if (i + 16 > end) return
          let symbols = 0
          for (let n = 0; n < 16; n++) symbols += bytes[i++]
          if (!symbols || symbols > 256) return
          huffman.add(table)
          i += symbols
        }
        if (i > end) return
      }
    } else if (marker === 0xda) {
      const components = bytes[pos + 2]
      if (!metadata || !components || components > ids.size || length !== 6 + 2 * components) return
      const start = bytes[end - 3], stop = bytes[end - 2], approximation = bytes[end - 1]
      if (metadata.frame === "progressive") {
        if (start > stop || stop > 63 || (start ? components > 1 : stop !== 0)) return
      } else if (start !== 0 || stop !== 63 || approximation) return
      const scan = new Set()
      for (let i = pos + 3; i < end - 3; i += 2) {
        if (!quantization.has(ids.get(bytes[i])) || scan.has(bytes[i])) return
        if (!start && !huffman.has(bytes[i + 1] >> 4)) return
        if (stop && !huffman.has(16 + (bytes[i + 1] & 15))) return
        scan.add(bytes[i])
        scanned.add(bytes[i])
      }
      // Skip entropy-coded bytes, including escaped 0xff and restart markers.
      pos = end
      while (pos < bytes.length) {
        if (bytes[pos] !== 0xff) pos++
        else if (!bytes[pos + 1] || (bytes[pos + 1] >= 0xd0 && bytes[pos + 1] <= 0xd7)) pos += 2
        else break
      }
      if (pos === end) return
      continue
    } else if (marker === 0xdd) {
      if (length !== 4) return
    } else if (marker !== 0xfe && (marker < 0xe0 || marker > 0xef)) return
    pos = end
  }
}

// Inspect only container structure. Never decode pixels or return comments or embedded metadata.
export function imageStructure(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > 128 * 1024 * 1024) return
  if (bytes.subarray(0, 8).equals(pngSignature)) return png(bytes)
  if (bytes[0] === 80 && (bytes[1] === 51 || bytes[1] === 54)) return ppm(bytes)
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return jpeg(bytes)
}
