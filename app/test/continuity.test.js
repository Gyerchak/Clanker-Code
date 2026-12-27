import assert from "node:assert/strict"
import {spawnSync} from "node:child_process"
import {mkdtempSync, readFileSync, rmSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {test} from "node:test"
import {continuity} from "../tools/studio/continuity.mjs"

const available = ["ffmpeg", "ffprobe"].every(tool => spawnSync(tool, ["-version"], {stdio: "ignore"}).status === 0)

test("continuity captures adjacent real frames and independent reference marks", {skip: !available}, () => {
  const dir = mkdtempSync(join(tmpdir(), "studio-continuity-"))
  try {
    const source = join(dir, "synthetic.mp4")
    const overlap = join(dir, "overlap.mp4")
    for (const [file, filter] of [[source, "concat=n=2:v=1:a=0"], [overlap, "xfade=transition=fade:duration=1:offset=1.5"]]) {
      const render = spawnSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=red:s=64x48:r=20:d=2",
        "-f", "lavfi", "-i", "color=blue:s=64x48:r=20:d=2",
        "-filter_complex", "[0:v][1:v]" + filter, "-c:v", "mpeg4", file], {encoding: "utf8"})
      assert.equal(render.status, 0, render.stderr)
    }
    const out = join(dir, "report")
    assert.equal(continuity([source, "--out", out, "--at", "2", "--reference", overlap, "--reference-at", "1.9"]), out)
    const {reports} = JSON.parse(readFileSync(join(out, "continuity.json"), "utf8"))
    assert.deepEqual(reports.map(report => report.name), ["video", "reference"])
    const [main, reference] = reports.map(report => report.boundaries[0])
    assert.deepEqual(main.adjacent, {before: 1.95, atOrAfter: 2})
    assert.deepEqual(reference.adjacent, {before: 1.85, atOrAfter: 1.9})
    assert.equal(main.frameTimes.length, 6)
    const pixels = spawnSync("ffmpeg", ["-v", "error", "-i", join(out, main.image), "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"],
      {maxBuffer: 4 * 1024 * 1024})
    assert.equal(pixels.status, 0, pixels.stderr.toString())
    const rowWidth = 3 * 400 + 2 * 4
    const sample = (x, y) => pixels.stdout.subarray(3 * (y * rowWidth + x), 3 * (y * rowWidth + x) + 3)
    const [red, , oldBlue] = sample(1008, 120)
    const [oldRed, , blue] = sample(200, 364)
    assert.ok(red > 220 && oldBlue < 20)
    assert.ok(blue > 220 && oldRed < 20)
    const blend = spawnSync("ffmpeg", ["-v", "error", "-i", join(out, reference.image), "-vf", "crop=2:2:200:364",
      "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"])
    assert.equal(blend.status, 0, blend.stderr.toString())
    assert.ok(blend.stdout[0] > 80 && blend.stdout[2] > 60)
    assert.match(readFileSync(join(out, "continuity.md"), "utf8"), /Hands and contact/)
    assert.throws(() => continuity([source, "--out", out, "--at", "2"]), /EEXIST/)
    assert.throws(() => continuity([source, "--out", join(dir, "invalid"), "--at", "2,"]), /decimal times/)
    assert.throws(() => continuity([source, "--out", join(dir, "remote"), "--reference", "https://example.test/x.mp4"]), /local|no links|ENOENT/i)
    const automatic = join(dir, "automatic")
    continuity([source, "--out", automatic])
    const detected = JSON.parse(readFileSync(join(automatic, "continuity.json"), "utf8"))
    assert.ok(detected.reports[0].boundaries.some(boundary => Math.abs(boundary.at - 2) <= 0.2))
  } finally {
    rmSync(dir, {recursive: true, force: true})
  }
})
