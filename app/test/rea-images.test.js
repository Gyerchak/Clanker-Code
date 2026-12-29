import assert from "node:assert/strict"
import test from "node:test"
import { crc32, deflateSync } from "node:zlib"
import { imageStructure } from "../tools/rea/images.js"

function chunk(type, data = Buffer.alloc(0)) {
  const chunk = Buffer.alloc(12 + data.length)
  chunk.writeUInt32BE(data.length)
  chunk.write(type, 4)
  data.copy(chunk, 8)
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4)
  return chunk
}

const signature = Buffer.from("89504e470d0a1a0a", "hex")
const header = Buffer.from("00000002000000010802000000", "hex")
const compressed = deflateSync(Buffer.alloc(7))
const end = chunk("IEND")
const png = Buffer.concat([signature, chunk("IHDR", header), chunk("tEXt", Buffer.from("note\0private")),
  chunk("IDAT", compressed.subarray(0, 1)), chunk("IDAT", compressed.subarray(1)), end])
const ppm = Buffer.from("P6\n# private\n1 1\n255\n\n# ")

// Single grey block, one quantization table, one DC and one AC Huffman code.
const jpeg = Buffer.concat([
  Buffer.from("ffd8fffe0009", "hex"), Buffer.from("private"),
  Buffer.from("ffdb004300", "hex"), Buffer.alloc(64, 1),
  Buffer.from("ffc0000b080001000101011100", "hex"),
  Buffer.from("ffc400260001", "hex"), Buffer.alloc(16), Buffer.from([16, 1]), Buffer.alloc(16),
  Buffer.from("ffda0008010100003f003fffd9", "hex"),
])

test("image inspection only reports fixed structure fields", () => {
  assert.deepEqual(imageStructure(png), { format: "png", metadata: { width: 2, height: 1, bitDepth: 8, colorType: 2 } })
  assert.deepEqual(imageStructure(ppm), { format: "ppm", metadata: { width: 1, height: 1, maxValue: 255, encoding: "P6" } })
  assert.deepEqual(imageStructure(jpeg), {
    format: "jpeg", metadata: { width: 1, height: 1, bitDepth: 8, components: 1, frame: "baseline" },
  })
})

test("image inspection rejects every truncated prefix, appended data and unrelated files", () => {
  for (const bytes of [png, ppm, jpeg]) {
    for (let i = 0; i < bytes.length; i++) assert.equal(imageStructure(bytes.subarray(0, i)), undefined)
    assert.equal(imageStructure(Buffer.concat([bytes, Buffer.from("extra")])), undefined)
  }
  assert.equal(imageStructure(Buffer.from("<svg/>")), undefined)
})

test("PNG requires intact chunks, valid dimensions, supported bit depth and image data", () => {
  const corrupt = Buffer.from(png)
  corrupt[32] ^= 1
  assert.equal(imageStructure(corrupt), undefined)
  for (const index of [3, 8, 9]) {
    const invalid = Buffer.from(header)
    invalid[index] = index === 3 ? 0 : 7
    assert.equal(imageStructure(Buffer.concat([signature, chunk("IHDR", invalid), png.subarray(33)])), undefined)
  }
  assert.equal(imageStructure(Buffer.concat([signature, chunk("IHDR", header), end])), undefined)
})

test("PPM checks plain and big-endian binary samples against the declared maximum", () => {
  const plain = Buffer.from("P3\n2 # width\n1\n31\n0 4 31\n8 12 22\n")
  assert.deepEqual(imageStructure(plain)?.metadata, { width: 2, height: 1, encoding: "P3", maxValue: 31 })
  const binary = Buffer.concat([Buffer.from("P6\n1 1\n256\n"), Buffer.from([1, 0, 0, 255, 0, 0])])
  assert.equal(imageStructure(binary)?.metadata.maxValue, 256)
  binary[binary.length - 1] = 1
  binary[binary.length - 2] = 1
  assert.equal(imageStructure(binary), undefined)
  for (const bad of ["P3 1 1 1 0 0", "P3 1 1 1 0 0 2", "P3 1 1 1 0 0 1 1", "P6 0 1 2 abc",
    "P6 1 1 1 abc", "P6 1 1 65536 abc", "P6 1000000000000000000 1 255 abc"]) {
    assert.equal(imageStructure(Buffer.from(bad)), undefined)
  }
})

test("JPEG requires bounded tables and segments, frame dimensions, scan components and entropy data", () => {
  for (const [marker, offset, value] of [[0xdb, 2, 255], [0xdb, 4, 1], [0xc0, 6, 0], [0xc4, 5, 15],
    [0xda, 5, 2], [0xda, 6, 1], [0xda, 8, 64]]) {
    const bad = Buffer.from(jpeg)
    bad[bad.indexOf(Buffer.from([0xff, marker])) + offset] = value
    assert.equal(imageStructure(bad), undefined)
  }
  assert.equal(imageStructure(Buffer.concat([jpeg.subarray(0, -3), jpeg.subarray(-2)])), undefined)
})

test("JPEG recognizes progressive scans with escaped data", () => {
  const frame = Buffer.from(jpeg.subarray(0, -13))
  frame[frame.indexOf(Buffer.from([0xff, 0xc0])) + 1] = 0xc2
  const dc = Buffer.from("ffda00080101000000007f", "hex")
  const ac = Buffer.from("ffda0008010100013f00ff007fffd9", "hex")
  assert.equal(imageStructure(Buffer.concat([frame, dc, ac]))?.metadata.frame, "progressive")
})
