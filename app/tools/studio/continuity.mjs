import {spawnSync} from "node:child_process"
import {mkdirSync, writeFileSync} from "node:fs"
import {join, resolve} from "node:path"
import {parseArgs} from "node:util"
import {input, videos} from "./assets.mjs"
import {inspectPicture, probe} from "./reference.mjs"

const usage = "continuity VIDEO --out FRESH [--at S,S,…] [--reference LOCAL_VIDEO [--reference-at S,S,…]]"
const review = [
  ["Boundary", "Hard cut, overlap/blend, same-shot camera change or unsure. Confirm at full speed, then step through the join. Record an overlap’s first and last frame when visible."],
  ["Identity", "Compare silhouette, face, wardrobe and prop details across locations. Record which details persist and where lighting or occlusion limits the check."],
  ["Hands and contact", "Compare hand shape, prop grip and supporting foot. Check for contact slips, occlusion errors or warped anatomy."],
  ["Action", "Match the outgoing and incoming pose, movement direction, weight transfer and action phase. Note where the viewer’s eye lands."],
  ["Depth", "Check foreground, subject and background movement. Compare occlusion, perspective, shadows and relative motion."],
  ["Camera", "Record framing, height, subject scale and direction through the join. Check whether a reframe clarifies the action or hides a continuity error."]
]
const width = 400
const height = 240
const stride = width * height * 3

function ffmpeg(args, picture) {
  const result = spawnSync("ffmpeg", ["-nostdin", ...args], {input: picture, timeout: 60_000, maxBuffer: 64 * 1024 * 1024})
  if (result.error) throw result.error
  if (result.status !== 0) throw Error("FFmpeg could not read continuity frames. " + result.stderr.toString().slice(-800))
  return result
}

function plan(file, explicit) {
  const meta = probe(file)
  if (!meta.duration) throw Error("Use a local video with a known duration.")
  if (explicit === undefined) {
    const {report} = inspectPicture(file)
    return {meta, marks: report.possibleCuts.slice(0, 40).map(cut => cut.at), selection: "Studio picture change candidates"}
  }
  const tokens = explicit.split(",")
  const marks = [...new Set(tokens.map(Number))].sort((a, b) => a - b)
  if (tokens.length > 40 || tokens.some(value => !/^\d+(?:\.\d+)?$/.test(value.trim())) ||
      marks.some(time => time <= 0 || time >= meta.duration || !Number.isFinite(time)))
    throw Error("Use up to 40 comma-separated decimal times strictly inside the video.")
  return {meta, marks, selection: "Requested marks"}
}

function windowAt(file, time, duration) {
  const before = Math.max(0, time - 0.30)
  const after = Math.min(duration, time + 0.30)
  const filter = [
    `trim=start=${before}:end=${after}`,
    `scale=${width}:${height}:force_original_aspect_ratio=decrease`,
    "setsar=1",
    `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`,
    "showinfo"
  ].join(",")
  const {stdout, stderr} = ffmpeg(["-hide_banner", "-loglevel", "info", "-protocol_whitelist", "file",
    "-copyts", "-start_at_zero", "-ss", String(Math.max(0, before - 1)), "-i", file, "-map", "0:V:0",
    "-an", "-sn", "-vf", filter, "-fps_mode", "passthrough", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"])
  const frames = Array.from(stderr.toString().matchAll(/\bn:\s*\d+\s+pts:\s*-?\d+\s+pts_time:(\S+)/g), match => Number(match[1]))
  if (!frames.length || stdout.length !== frames.length * stride || frames.some(pts => !Number.isFinite(pts)))
    throw Error("No timed frames decoded near " + time + "s.")
  const firstAtOrAfter = frames.findIndex(pts => pts + 0.000001 >= time)
  const pivot = firstAtOrAfter < 0 ? frames.length : firstAtOrAfter
  const indices = [0, Math.max(0, pivot - 2), Math.max(0, pivot - 1),
    Math.min(pivot, frames.length - 1), Math.min(pivot + 1, frames.length - 1), frames.length - 1]
  const picture = Buffer.concat(indices.map(index => stdout.subarray(index * stride, (index + 1) * stride)))
  const sheet = ffmpeg(["-v", "error", "-f", "rawvideo", "-pixel_format", "rgb24", "-video_size", width + "x" + height,
    "-i", "pipe:0", "-vf", "tile=3x2:padding=4", "-frames:v", "1", "-c:v", "png", "-f", "image2pipe", "pipe:1"], picture).stdout
  if (!sheet.length) throw Error("Unable to create the continuity strip.")
  return {
    sheet,
    frameTimes: indices.map(index => frames[index]),
    adjacent: {before: frames[pivot - 1] ?? null, atOrAfter: frames[pivot] ?? null}
  }
}

function collect(out, name, file, {meta, selection, marks}) {
  const boundaries = marks.map((at, index) => {
    const {sheet, frameTimes, adjacent} = windowAt(file, at, meta.duration)
    const image = name + "-" + String(index + 1).padStart(2, "0") + ".png"
    writeFileSync(join(out, image), sheet, {flag: "wx", mode: 0o600})
    return {at, image, frameTimes, adjacent}
  })
  return {name, duration: meta.duration, selection, boundaries}
}

function markdown(reports) {
  const lines = ["# Continuity review",
    "Each strip reads left to right across two rows. The middle two tiles straddle the mark when both frames are available. Outer tiles show the action around the join. Times are decoded picture timestamps in seconds. Edge tiles can repeat near clip endpoints.",
    "Use the reference to compare editing choices. Different videos have independent clocks. Detected marks are picture changes and require review in playback.",
    "## Review checks", ...review.map(([label, guidance]) => "- **" + label + "**. " + guidance)]
  for (const {name, selection, duration, boundaries} of reports) {
    lines.push(name === "video" ? "## Video" : "## Reference", selection + " · " + duration + "s")
    if (!boundaries.length) lines.push("No change candidates found. Supply marks explicitly to review a specific action or camera move.")
    for (const {at, image, frameTimes, adjacent} of boundaries) {
      lines.push("### " + at + "s", "![Six sampled frames](" + image + ")",
        "Tile times · " + frameTimes.join(", ") + "s",
        "Adjacent pair · before " + (adjacent.before ?? "unavailable") + " / at or after " + (adjacent.atOrAfter ?? "unavailable"))
    }
  }
  return lines.join("\n\n") + "\n"
}

export function continuity(args) {
  if (args.includes("--help")) return usage
  const string = {type: "string"}
  const {values, positionals} = parseArgs({args, allowPositionals: true, options: {
    out: string, at: string, reference: string, "reference-at": string
  }})
  if (!values.out || positionals.length !== 1 || (values["reference-at"] !== undefined && !values.reference))
    throw Error(usage)
  const file = input(positionals[0], videos)
  const reference = values.reference === undefined ? null : input(values.reference, videos)
  const videoPlan = plan(file, values.at)
  const referencePlan = reference && plan(reference, values["reference-at"])
  const out = resolve(values.out)
  mkdirSync(out, {mode: 0o700})
  const reports = [collect(out, "video", file, videoPlan)]
  if (reference) reports.push(collect(out, "reference", reference, referencePlan))
  writeFileSync(join(out, "continuity.json"), JSON.stringify({reports}, null, 2) + "\n", {flag: "wx", mode: 0o600})
  writeFileSync(join(out, "continuity.md"), markdown(reports), {flag: "wx", mode: 0o600})
  return out
}
