import assert from "node:assert/strict"
import { access, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"
import { mediaJob } from "../tools/blood/media.mjs"

const redPng = "iVBORw0KGgoAAAANSUhEUgAAAEAAAAAwCAIAAAAuKetIAAAACXBIWXMAAAABAAAAAQBPJcTWAAAAZUlEQVR4nNXOQQkAMAzAwAzi33FhIvooOQX3hjaJkziJkziJkziJkziJkziJkziJkziJkziJkziJkziJkziJkziJkziJkziJkziJkziJkziJkziJkziJkziJkziJkziJkzivA1sfV1IBu+bpV1gAAAAASUVORK5CYII="
const bluePng = "iVBORw0KGgoAAAANSUhEUgAAAEAAAAAwCAIAAAAuKetIAAAACXBIWXMAAAABAAAAAQBPJcTWAAAAZUlEQVR4nNXOQQkAMAzAwAziX3KZiD5KTsE9GMokTuIkTuIkTuIkTuIkTuIkTuIkTuIkTuIkTuIkTuIkTuIkTuIkTuIkTuIkTuIkTuIkTuIkTuIkTuIkTuIkTuIkTuIkTuK8Dmx9eYUBvKTRruEAAAAASUVORK5CYII="

const reportData = async ({ report }) => JSON.parse(await readFile(report, "utf8")).data

function makeWave() {
  const size = 48000 * 2
  const file = Buffer.alloc(44 + size)
  file.write("RIFF", 0)
  file.writeUInt32LE(36 + size, 4)
  file.write("WAVEfmt ", 8)
  file.writeUInt32LE(16, 16)
  file.writeUInt16LE(1, 20)
  file.writeUInt16LE(1, 22)
  file.writeUInt32LE(48000, 24)
  file.writeUInt32LE(96000, 28)
  file.writeUInt16LE(2, 32)
  file.writeUInt16LE(16, 34)
  file.write("data", 36)
  file.writeUInt32LE(size, 40)
  return file
}

test("media commands validate the action, arity, and named options", async () => {
  await assert.rejects(mediaJob("render", ["clip.mov", "--out", "out"]), /Unknown Bloodshot media action/)
  await assert.rejects(mediaJob("probe", ["clip.mov", "--out", "out", "--engine", "metal"]), /Unsupported option/)
  await assert.rejects(mediaJob("compare", ["clip.mov", "--out", "out"]), /REFERENCE CANDIDATE/)
  await assert.rejects(mediaJob("qa", ["frames", "--out", "out", "--fps", "12/0"]), /expects 1–240/)
  await assert.rejects(mediaJob("package", ["project.json", "--out", "out", "--max-bytes", "0"]), /positive integer/)
  await assert.rejects(mediaJob("landmarks", ["clip.mov", "--out", "out", "--to", "anything"]), /expects a frame/)
})

test("installed Bloodshot probes, compares, checks frames, and verifies a local handoff", async (t) => {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "blood-media-test-")))
  t.after(() => rm(root, { force: true, recursive: true }))
  const frames = path.join(root, "frames")
  await mkdir(frames)
  const ref = path.join(frames, "a.png")
  const candidate = path.join(frames, "b.png")
  const wave = path.join(root, "silence.wav")
  await Promise.all([
    writeFile(ref, Buffer.from(redPng, "base64")),
    writeFile(candidate, Buffer.from(bluePng, "base64")),
    writeFile(wave, makeWave()),
  ])
  const output = (action, name, args) => mediaJob(action, [...args, "--out", path.join(root, name)])
  let probe
  try { probe = await output("probe", "probe", [ref]) }
  catch (error) {
    if (/Bloodshot executable unavailable/.test(error.message)) return t.skip("Bloodshot executable unavailable")
    throw error
  }
  assert.equal(probe.ok, true)
  assert.equal((await reportData(probe)).width, 64)
  await assert.rejects(output("probe", "probe", [ref]), { code: "EEXIST" })

  const disguised = path.join(root, "playlist.mp4")
  await writeFile(disguised, "#EXTM3U\nhttps://example.test/clip.mp4\n")
  await assert.rejects(output("probe", "disguised", [disguised]), /Mismatched media file/)
  await assert.rejects(output("probe", "remote", ["https://example.test/clip.mp4"]), /local path/)

  const landmarks = await output("landmarks", "landmarks", [wave, "--fps", "12", "--to", "0.5s"])
  assert.equal(landmarks.ok, true)
  assert.equal((await reportData(landmarks)).end, 6)

  const compare = await output("compare", "compare", [ref, candidate])
  assert.equal(compare.ok, true)
  assert.ok(compare.mae > 0)
  await access(compare.comparison)

  const checks = await output("qa", "qa", [frames, "--fps", "12"])
  assert.equal(checks.passed, true)
  assert.equal((await reportData(checks)).picture.frames, 2)

  const cut = path.join(root, "cut.json")
  const project = {
    version: 1, rate: "12", size: [64, 48], media: { reference: "./frames/a.png" },
    clips: [{ id: "clip", src: "reference", track: 0, at: 0, in: 0, duration: 12 }],
  }
  await writeFile(cut, JSON.stringify(project))
  const validated = await output("validate", "validation", [cut])
  assert.equal(validated.ok, true)
  const packed = await output("package", "delivery", [cut])
  assert.equal(packed.ok, true)
  const verified = await output("verify-package", "verified", [path.dirname(packed.manifest)])
  assert.equal(verified.verified, true)

  const manifest = JSON.parse(await readFile(packed.manifest, "utf8"))
  await writeFile(path.join(path.dirname(packed.manifest), manifest.assets[0].path), "modified")
  const changed = await output("verify-package", "changed", [path.dirname(packed.manifest)])
  assert.equal(changed.ok, false)
  assert.equal((await reportData(changed)).ok, false)

  await writeFile(cut, JSON.stringify({ ...project, media: { reference: "../outside.png" } }))
  await assert.rejects(output("validate", "traversal", [cut]), /project-relative asset path/)
  if (process.platform !== "win32") {
    const link = path.join(root, "alias.png")
    await symlink(ref, link)
    await assert.rejects(output("probe", "alias", [link]), /regular local file/)
  }
})
