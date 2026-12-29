// Only report container structure. Never decode samples or interpret shader code.
export function binaryStructure(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 20) return
  const magic = bytes.readUInt32LE(0)
  if (magic === 0x07230203 || magic === 0x03022307) return spirv(bytes, magic === 0x03022307)
  if (magic === 0x46464952 && bytes.readUInt32LE(8) === 0x45564157) return wave(bytes)
}

function spirv(bytes, bigEndian) {
  if (bytes.length % 4) return
  const word = i => bigEndian ? bytes.readUInt32BE(i * 4) : bytes.readUInt32LE(i * 4)
  const version = word(1)
  const bound = word(3)
  if (version < 0x10000 || version > 0x10600 || (version & 255) || !bound || bound > 0x3fffff || word(4)) return

  const words = bytes.length / 4
  let instructions = 0, entryPoints = 0, functions = 0
  let linkage = false, memoryModel = false, inFunction = false
  for (let i = 5; i < words;) {
    const header = word(i)
    const count = header >>> 16
    const op = header & 0xffff
    if (!count || count > words - i || ++instructions > 1_000_000) return
    if (i === 5 && op !== 17) return
    if (op === 17) { // OpCapability
      if (count !== 2 || memoryModel) return
      if (word(i + 1) === 5) linkage = true
    } else if (op === 14) { // OpMemoryModel
      if (count !== 3 || memoryModel) return
      memoryModel = true
    } else if (op === 15) { // OpEntryPoint
      if (count < 4 || !memoryModel || functions || !word(i + 2) || word(i + 2) >= bound) return
      if (!bytes.subarray((i + 3) * 4, (i + count) * 4).includes(0)) return
      entryPoints++
    } else if (op === 54) { // OpFunction
      if (count !== 5 || !memoryModel || inFunction || !word(i + 2) || word(i + 2) >= bound) return
      inFunction = true
      functions++
    } else if (op === 56) { // OpFunctionEnd
      if (count !== 1 || !inFunction) return
      inFunction = false
    }
    i += count
  }
  if (!memoryModel || inFunction || (entryPoints ? !functions : !linkage)) return
  return { format: "spirv", metadata: {
    version_major: 1, version_minor: (version >>> 8) & 255, big_endian: Number(bigEndian),
    id_bound: bound, instructions, entry_points: entryPoints, functions,
  } }
}

// Bytes after the 16-bit format tag in the PCM and IEEE float subformat GUIDs.
const waveGuidTail = Buffer.from("000000001000800000aa00389b71", "hex")

function waveFormat(bytes, pos, size) {
  if (size !== 16 && size !== 18 && size !== 40) return
  if (size > 16 && bytes.readUInt16LE(pos + 16) !== size - 18) return
  let tag = bytes.readUInt16LE(pos)
  const channels = bytes.readUInt16LE(pos + 2)
  const rate = bytes.readUInt32LE(pos + 4)
  const align = bytes.readUInt16LE(pos + 12)
  const bits = bytes.readUInt16LE(pos + 14)
  if (!channels || !rate || align !== channels * (bits / 8) || bytes.readUInt32LE(pos + 8) !== rate * align) return
  if (size === 40) {
    if (tag !== 0xfffe || !bytes.subarray(pos + 26, pos + 40).equals(waveGuidTail)) return
    tag = bytes.readUInt16LE(pos + 24)
    const valid = bytes.readUInt16LE(pos + 18)
    if (!valid || valid > bits || (tag === 3 && valid !== bits)) return
  }
  if (tag !== 1 && tag !== 3) return
  if (tag === 1 ? ![8, 16, 24, 32].includes(bits) : ![32, 64].includes(bits)) return
  return { format_tag: tag, channels, sample_rate: rate, bits_per_sample: bits, block_align: align }
}

function wave(bytes) {
  if (bytes.readUInt32LE(4) !== bytes.length - 8) return
  let fmt, dataBytes, chunks = 0
  for (let i = 12; i < bytes.length;) {
    if (i + 8 > bytes.length || ++chunks > 4096) return
    const id = bytes.readUInt32LE(i)
    const size = bytes.readUInt32LE(i + 4)
    const pos = i + 8
    i = pos + size + (size & 1)
    if (i > bytes.length || ((size & 1) && bytes[i - 1] !== 0)) return
    if (id === 0x20746d66) { // fmt
      if (fmt) return
      fmt = waveFormat(bytes, pos, size)
      if (!fmt) return
    } else if (id === 0x61746164) { // data
      if (!fmt || dataBytes !== undefined || size % fmt.block_align) return
      dataBytes = size
    }
  }
  if (dataBytes === undefined) return
  return { format: "wav", metadata: { ...fmt, frames: dataBytes / fmt.block_align, data_bytes: dataBytes } }
}
