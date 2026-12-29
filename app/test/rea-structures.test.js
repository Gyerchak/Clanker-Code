import assert from "node:assert/strict"
import test from "node:test"
import { binaryStructure } from "../tools/rea/structures.js"

function shader(bigEndian = false) {
  // Vertex entry point "main" with a single void function.
  const words = [
    0x07230203, 0x00010600, 0, 5, 0,
    0x20011, 1, 0x3000e, 0, 1,
    0x5000f, 0, 3, 0x6e69616d, 0,
    0x20013, 1, 0x30021, 2, 1,
    0x50036, 1, 3, 0, 2,
    0x200f8, 4, 0x100fd, 0x10038,
  ]
  const bytes = Buffer.alloc(words.length * 4)
  words.forEach((value, i) => bytes[bigEndian ? "writeUInt32BE" : "writeUInt32LE"](value, i * 4))
  return bytes
}

test("SPIR-V reports structural counts for either word order", () => {
  for (const big of [false, true]) {
    assert.deepEqual(binaryStructure(shader(big)), { format: "spirv", metadata: {
      version_major: 1, version_minor: 6, big_endian: Number(big),
      id_bound: 5, instructions: 9, entry_points: 1, functions: 1,
    } })
  }
})

test("SPIR-V rejects bad headers, broken instruction boundaries and unclosed functions", () => {
  for (const [i, value] of [[0, 1], [1, 0], [1, 0x10601], [1, 0x10700], [3, 0], [3, 0xffffffff],
    [4, 1], [5, 0], [5, 0xffff0011], [7, 0x30000], [12, 5], [14, 0xffffffff], [20, 0x40036], [28, 0x10000]]) {
    const bytes = shader()
    bytes.writeUInt32LE(value, i * 4)
    assert.equal(binaryStructure(bytes), undefined, `word ${i}=${value}`)
  }
  for (let n = 0; n < shader().length; n++) assert.equal(binaryStructure(shader().subarray(0, n)), undefined)
  assert.equal(binaryStructure(Buffer.concat([shader(), Buffer.alloc(4_000_000, Buffer.from([0, 0, 1, 0]))])), undefined)
})

function chunk(id, body) {
  const bytes = Buffer.alloc(8 + body.length + (body.length & 1))
  bytes.write(id)
  bytes.writeUInt32LE(body.length, 4)
  body.copy(bytes, 8)
  return bytes
}

function wave(...chunks) {
  return chunk("RIFF", Buffer.concat([Buffer.from("WAVE"), ...chunks]))
}

function format(tag = 1, bits = 16, channels = 2, extended = false) {
  const body = Buffer.alloc(extended ? 40 : tag === 3 ? 18 : 16)
  const align = bits / 8 * channels
  body.writeUInt16LE(extended ? 0xfffe : tag)
  body.writeUInt16LE(channels, 2)
  body.writeUInt32LE(48000, 4)
  body.writeUInt32LE(48000 * align, 8)
  body.writeUInt16LE(align, 12)
  body.writeUInt16LE(bits, 14)
  if (extended) {
    body.writeUInt16LE(22, 16)
    body.writeUInt16LE(bits, 18)
    body.write("0100000000001000800000aa00389b71", 24, "hex")
    body.writeUInt16LE(tag, 24)
  }
  return chunk("fmt ", body)
}

const data = chunk("data", Buffer.alloc(48))
const junk = chunk("JUNK", Buffer.alloc(3))

test("WAVE supports PCM, IEEE float, padded chunks and extensible GUIDs", () => {
  for (const [tag, bits] of [[1, 16], [1, 24], [3, 32], [3, 64]]) {
    for (const extended of [false, true]) {
      const bytes = wave(junk, format(tag, bits, 2, extended), data)
      const copy = Buffer.from(bytes)
      assert.deepEqual(binaryStructure(bytes), { format: "wav", metadata: {
        format_tag: tag, channels: 2, sample_rate: 48000, bits_per_sample: bits,
        block_align: bits / 4, frames: 48 / (bits / 4), data_bytes: 48,
      } })
      assert.deepEqual(bytes, copy)
    }
  }
  assert.equal(binaryStructure(wave(format(1, 8, 1), chunk("data", Buffer.alloc(3)))).metadata.frames, 3)
})

test("WAVE rejects unsupported formats, invalid alignment, oversized chunks and truncation", () => {
  for (const fmt of [format(6, 8), format(2), format(3, 16), format(1, 16, 0), format(7, 8, 2, true)]) {
    assert.equal(binaryStructure(wave(fmt, data)), undefined)
  }
  const valid = wave(format(), data)
  for (const i of [4, 8, 16, 24, 28, 32, 40]) {
    const bytes = Buffer.from(valid)
    bytes.writeUInt32LE(0xffffffff, i)
    assert.equal(binaryStructure(bytes), undefined)
  }
  const ext = format(1, 24, 2, true)
  ext[47] ^= 1
  for (const bytes of [valid.subarray(0, -1), wave(ext, data), wave(format(), data.subarray(0, -2)),
    wave(data, format()), wave(format(), data, data), wave(format(), format(), data), wave(format()),
    wave(format(), chunk("data", Buffer.alloc(5))), wave(...Array(4096).fill(junk), format(), data),
    Buffer.alloc(0), Buffer.alloc(100), undefined]) {
    assert.equal(binaryStructure(bytes), undefined)
  }
})
