import { clankerEnv } from "../env.mjs"
import { spawn } from "node:child_process"
import { constants } from "node:fs"
import { lstat, mkdir, mkdtemp, open, realpath, rename, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { delimiter, extname, isAbsolute, join, relative, resolve, sep } from "node:path"
import { pathToFileURL } from "node:url"
import { toolRoot } from "../catalog.mjs"
import { data, runtime } from "./runtime.js"
import { isReaVideo } from "./formats.js"
import { mediaOptions, mediaCliOptions, mediaFields } from "./options.js"

const modes = {
  breakdown: "Shots, motion, storyboard, VIDEO.md and HTML",
  timing: "Cuts and transitions without saving frames",
  probe: "Duration, frame rate, dimensions, video codec and audio presence",
}
export const reaAnimationCapabilities = () => Object.entries(modes).map(([id, description]) => ({ id, description }))
const windows = process.platform === "win32"
const limit = 1024 ** 3

// Keep the runtime independent of the working directory, its .env and provider credentials.
function invoke(python, args, dir, signal) {
  signal.throwIfAborted()
  if (!isAbsolute(python)) throw Error("Choose an absolute Python runtime path.")
  const env = {
    HOME:dir, USERPROFILE:dir, TMPDIR:dir, TEMP:dir, TMP:dir, LANG:"C.UTF-8",
    PATH:(process.env.PATH || "").split(delimiter).filter(p => isAbsolute(p)).join(delimiter),
    OPENBLAS_NUM_THREADS:"1", OMP_NUM_THREADS:"1",
    CLANKER_MEDIA_MODELS:join(data,"tools/rea-animation/models"),
  }
  if (windows) env.SystemRoot = process.env.SystemRoot
  return new Promise((accept, reject) => {
    const child = spawn(python, ["-I", "-B", join(toolRoot, "rea-animation/inspect_video.py"), ...args], {
      env, cwd:dir, detached:!windows, windowsHide:true, stdio:["ignore","pipe","pipe"],
    })
    let stdout = "", stderr = "", overflow = false
    function stop() {
      if (!child.pid) return
      try {
        if (windows) child.kill()
        else process.kill(-child.pid, "SIGKILL")
      } catch (error) { if (error.code !== "ESRCH") child.kill() }
    }
    signal.addEventListener("abort", stop, {once:true})
    child.stdout.setEncoding("utf8").on("data", chunk => {
      if (overflow) return
      stdout += chunk
      if (stdout.length > 256 * 1024) { overflow = true; stop() }
    })
    child.stderr.setEncoding("utf8").on("data", chunk => { stderr = (stderr + chunk).slice(-600) })
    child.once("error", err => reject(Error("Cannot start REA-Media Python (" + err.code + "). Check /rea-media or /setup-tools.")))
    child.once("close", code => {
      signal.removeEventListener("abort", stop)
      if (signal.aborted) return reject(signal.reason)
      if (overflow) return reject(Error("REA-Media summary exceeded its size limit."))
      if (code !== 0) return reject(Error("REA-Media failed. " + (stderr.trim().replace(/[\p{Cc}\p{Cf}]/gu," ") || "Check the runtime and video.")))
      try {
        const response = JSON.parse(stdout)
        if (response.version !== "0.1.0") throw Error()
        accept(response)
      } catch { reject(Error("Expected JuneYaooo/rea-video 0.1.0. Check the Python path in /rea-media.")) }
    })
  })
}

export async function reaAnimationStatus(options = {}) {
  const pythonPath = runtime(options)
  const dir = await mkdtemp(join(tmpdir(),"clanker-video-check-"))
  try {
    const time = AbortSignal.timeout(15000)
    const result = await invoke(pythonPath, ["status"], dir, options.signal ? AbortSignal.any([time,options.signal]) : time)
    const features = Object.fromEntries(["ocr","asr","speakers","stems"].map(k=>[k,result.features?.[k] === true]))
    const keys = ["ocr.zh","ocr.en","ocr.ja","ocr.ko","asr.auto","asr.bn","asr.es","speakers","stems","effects"]
    const models = Object.fromEntries(keys.map(k=>[k,result.models?.[k] === true]))
    return { available:true, version:result.version, pythonPath, features, models }
  } catch (error) {
    options.signal?.throwIfAborted()
    return { available:false, version:null, pythonPath, error:error.message }
  } finally { await rm(dir,{recursive:true,force:true}) }
}

// Do not pass playlists, URLs, links or user-controlled filenames to a decoder.
function videoHeader(b, ext) {
  if (ext === ".gif") return /^GIF8[79]a/.test(b.toString("latin1",0,6))
  if (ext === ".avi") return b.toString("latin1",0,4)==="RIFF" && b.toString("latin1",8,12)==="AVI "
  if (ext === ".webm" || ext === ".mkv") return b.readUInt32BE() === 0x1a45dfa3
  return b.readUInt32BE() >= 8 && ["ftyp","moov","mdat","wide"].includes(b.toString("latin1",4,8))
}

async function snapshot(file, dir, signal) {
  if (!(await lstat(file)).isFile()) throw Error("Select a regular video file without links.")
  const source = await open(file, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW)
  const ext = extname(file).toLowerCase()
  const name = "input" + ext
  try {
    const stat = await source.stat()
    if (!stat.isFile() || stat.nlink !== 1 || stat.size < 12 || stat.size > limit)
      throw Error("Select a nonempty regular video up to 1 GiB without links.")
    const buffer = Buffer.alloc(Math.min(stat.size,1024 ** 2))
    const copy = await open(join(dir,name),"wx",0o600)
    try {
      for (let left = stat.size; left > 0;) {
        signal.throwIfAborted()
        const {bytesRead} = await source.read(buffer,0,Math.min(left, buffer.length))
        if (!bytesRead) throw Error("Video changed during inspection.")
        if (left === stat.size && !videoHeader(buffer,ext)) throw Error("Unrecognized video container. Playlists are unsupported.")
        await copy.writeFile(buffer.subarray(0,bytesRead))
        left -= bytesRead
      }
      const after = await source.stat()
      if (after.size !== stat.size || after.mtimeMs !== stat.mtimeMs) throw Error("Video changed during inspection.")
    } finally { await copy.close() }
  } finally { await source.close() }
  return name
}

// Project each absolute boundary once. Rounding shot durations separately would
// accumulate drift. The user's own timeline may still require an intentional retime.
export function shotGuide(row, fps) {
  const first = Math.round(row.start * fps)
  const next = Math.round(row.end * fps)
  if (next <= first) return "shorter than one output frame · review manually"
  const marks = [...new Set((row.beats ?? []).map(t => Math.round(t * fps))
    .filter(frame => frame > first && frame < next))]
  return "frames " + first + "–" + (next-1) + (marks.length ? " · check " + marks.join(", ") : "")
}

function summarize(result, mode, guideFps) {
  const {width,height,fps,seconds,codec,audio,shots,timeline} = result
  const lines = [width+" × "+height+" · "+fps+" fps · "+seconds+" s · "+codec+" · "+(audio?"audio present":"silent")]
  if (mode !== "probe") {
    if (!Array.isArray(timeline) || !timeline.length) throw Error("No shots detected. Check the input video.")
    lines.push(shots+" detected shot"+(shots===1?"":"s")+" · verify cuts against playback")
    if (mode === "breakdown") lines.push("Production estimates need visual review. See VIDEO.md, report.html and storyboard.jpg.")
    if (mode === "breakdown" && Array.isArray(result.warnings)) {
      for (const warning of result.warnings.slice(0,20)) {
        if (typeof warning === "string")
          lines.push("Review · " + warning.replace(/[\p{Cc}\p{Cf}]/gu," ").slice(0,200))
      }
    }
    if (guideFps) lines.push("VideoCreator · estimated at " + guideFps + " fps, original speed, zero-based inclusive frames. Remap to the requested clock if different.")
    for (const row of timeline) {
      let line = "#"+row.index+"  "+row.start+"–"+row.end+" s · "+row.transition_in
      if (row.estimate) line += " · "+row.estimate.replaceAll("_"," ") + (Number.isFinite(row.confidence) ? " ("+Math.round(row.confidence*100)+"%)" : "")
      if (row.beats?.length) line += " · changes at "+row.beats.join(", ")+" s"
      if (guideFps) line += " · " + shotGuide(row, guideFps)
      lines.push(line)
    }
  }
  return {output:lines.join("\n"), truncated:shots > timeline?.length}
}

export async function runReaAnimation(id, file, options = {}) {
  if (!Object.hasOwn(modes,id)) throw Error("Unknown REA-Media analysis.")
  if (typeof file !== "string" || !file.trim() || /[\p{Cc}\p{Cf}]/u.test(file) ||
      (/^(?:[a-z][\w+.-]*:|[\\/]{2})/i.test(file) && !(windows && /^[A-Za-z]:[\\/]/.test(file))))
    throw Error("Choose one local video file.")
  if (!isReaVideo(file)) throw Error("Choose an MP4, MOV, M4V, MKV, WebM, AVI or GIF.")
  const analysis = mediaOptions(options)
  const timeout = AbortSignal.timeout(Math.max(1, Math.min(600000,Math.floor(options.timeoutMs || 180000))))
  const signal = options.signal ? AbortSignal.any([options.signal,timeout]) : timeout
  signal.throwIfAborted()
  const cwd = await realpath(options.cwd || process.cwd())
  const path = resolve(cwd, file)
  if (options.workspaceOnly) {
    const rel = relative(cwd,path)
    if (isAbsolute(rel) || rel === ".." || rel.startsWith(".."+sep)) throw Error("Choose a video inside the current workspace.")
  }
  if (await realpath(path) !== path) throw Error("Choose a video without linked paths.")
  const save = id === "breakdown"
  const boxDir = clankerEnv("BOX_DIR")
  const root = save ? (boxDir ? join(boxDir,"work/rea-animation") : join(data,"rea-animation")) : tmpdir()
  if (save) await mkdir(root,{recursive:true,mode:0o700})
  const dir = await mkdtemp(join(root,".inspection-"))
  try {
    const input = await snapshot(path, dir, signal)
    const result = await invoke(runtime(options), [id,input,JSON.stringify(analysis)], dir, signal)
    const summary = summarize(result,id,options.guideFps)
    signal.throwIfAborted()
    if (save) {
      const reportDir = join(root,"report-"+dir.slice(-6))
      await rename(join(dir,"report"),reportDir)
      summary.reportDir = reportDir
    }
    return { id, file:path, ...summary }
  } catch (error) {
    if (timeout.aborted) throw Error("REA-Media timed out. Use a shorter clip or raise the time limit.")
    signal.throwIfAborted()
    throw error
  } finally { await rm(dir,{recursive:true,force:true}) }
}

if (import.meta.url.endsWith("/rea-animation/index.js") && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [action,id,file,...extra] = process.argv.slice(2)
  const controller = new AbortController()
  for (const name of ["SIGINT","SIGTERM"]) process.once(name,()=>controller.abort())
  const options = {signal:controller.signal}
  try {
    let value
    if (action === "status" && !id) value = await reaAnimationStatus(options)
    else if (action === "list" && !id) value = reaAnimationCapabilities()
    else if (action === "options" && !id) value = mediaFields
    else if (action === "run" && file) value = await runReaAnimation(id,file,{...options,...mediaCliOptions(extra)})
    else throw Error("Usage: rea-media status | list | options | run breakdown|timing|probe FILE [--option VALUE]")
    console.log(JSON.stringify(value))
  } catch (error) { console.error(JSON.stringify({error:error.message})); process.exitCode = 1 }
}
