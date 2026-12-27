import { beginSpeech, speechLevels, needsSpeechLevels } from "./speechmotion.js"
import { execFile, spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import {
  closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readSync, unlinkSync, writeFileSync,
} from "node:fs"
import { opendir } from "node:fs/promises"
import path from "node:path"
import { setImmediate } from "node:timers/promises"
import { promisify } from "node:util"
import { dataDir } from "./paths.js"
import { findBinary } from "./platform.js"

export const voiceNotesDir = path.resolve(dataDir, "voice-notes")
export const voiceNoteNamePattern = /^[0-9a-f]{32}\.wav$/
const rate = 16000
const maxSeconds = 120
const maxBytes = rate * 2 * maxSeconds
const headerSize = 44
const peakCount = 64
const uid = process.getuid?.()
let captureActive = false

/** Coordinate microphone capture with the existing /talk recorder. */
export function reserveVoiceCapture() {
  if (captureActive) throw new Error("The microphone is already recording in Clanker-Code")
  captureActive = true
  let released = false
  return () => {
    if (released) return
    released = true
    captureActive = false
  }
}

function inspectFolder(create) {
  const root = path.parse(voiceNotesDir).root
  let folder = root
  for (const component of voiceNotesDir.slice(root.length).split(path.sep).filter(Boolean)) {
    folder = path.join(folder, component)
    let info = lstatSync(folder, { throwIfNoEntry: false })
    if (!info && create) {
      try { mkdirSync(folder, { mode: 0o700 }) } catch (error) {
        if (error.code !== "EEXIST") throw error
      }
      info = lstatSync(folder)
    }
    if (!info?.isDirectory()) throw new Error("Voice notes need a local, non-symlink data directory")
    if (folder === voiceNotesDir && uid !== undefined && (info.uid !== uid || info.mode & 0o077)) {
      throw new Error("Voice notes directory must be private")
    }
  }
}

function header(bytes) {
  const wav = Buffer.alloc(headerSize)
  wav.write("RIFF", 0)
  wav.writeUInt32LE(bytes + 36, 4)
  wav.write("WAVEfmt ", 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20) // PCM
  wav.writeUInt16LE(1, 22) // mono
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write("data", 36)
  wav.writeUInt32LE(bytes, 40)
  return wav
}

function readAll(fd, length, offset) {
  const data = Buffer.allocUnsafe(length)
  let done = 0
  while (done < length) {
    const n = readSync(fd, data, done, length - done, offset + done)
    if (!n) throw new Error("Voice note ended unexpectedly")
    done += n
  }
  return data
}

function readNote(file, readAudio = false) {
  // A v5 clip can carry its pre-migration path in the conversation.
  if (typeof file === "string" && path.dirname(file) === path.join(path.dirname(dataDir),"agent-code","voice-notes"))
    file = path.join(voiceNotesDir,path.basename(file))
  if (typeof file !== "string" || !voiceNoteNamePattern.test(path.basename(file)) ||
      file !== path.join(voiceNotesDir, path.basename(file))) {
    throw new Error("Invalid local voice note path")
  }
  inspectFolder(false)
  const prior = lstatSync(file)
  if (!prior.isFile()) throw new Error("Invalid local voice note file")
  const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const info = fstatSync(fd)
    const bytes = info.size - headerSize
    if (!info.isFile() || info.dev !== prior.dev || info.ino !== prior.ino || info.nlink !== 1 ||
        (uid !== undefined && (info.uid !== uid || info.mode & 0o077)) ||
        bytes <= 0 || bytes > maxBytes || bytes % 2 !== 0 ||
        !header(bytes).equals(readAll(fd, headerSize, 0))) {
      throw new Error("Invalid local voice note file")
    }
    const note = { file, duration: bytes / (rate * 2) }
    return readAudio ? { ...note, pcm: readAll(fd, bytes, headerSize) } : note
  } finally {
    closeSync(fd)
  }
}

/** Check the owned path and the WAV header without loading its samples. */
export function validateVoiceNote(file) {
  try { return readNote(file) } catch { return undefined }
}

export function discardVoiceNote(file) {
  const note=validateVoiceNote(file)
  if (!note) return false
  try { unlinkSync(note.file); return true } catch { return false }
}

function storeNote(pcm) {
  const file = path.join(voiceNotesDir, randomUUID().replaceAll("-", "") + ".wav")
  inspectFolder(false)
  const fd = openSync(file, "wx", 0o600)
  try {
    writeFileSync(fd, header(pcm.length))
    writeFileSync(fd, pcm)
  } catch (error) {
    try { unlinkSync(file) } catch {}
    throw error
  } finally {
    closeSync(fd)
  }
  const peaks = Array(peakCount).fill(0)
  const samples = pcm.length / 2
  for (let i = 0; i < samples; i++) {
    const bin = Math.floor(i * peakCount / samples)
    peaks[bin] = Math.max(peaks[bin], Math.abs(pcm.readInt16LE(i * 2)) / 32768)
  }
  return { file, duration: samples / rate, peaks }
}

/** Store raw 16 kHz, mono, signed little-endian 16-bit samples received from local capture. */
export function storeVoicePCM(pcm) {
  if (!Buffer.isBuffer(pcm) || pcm.length < 2 || pcm.length > maxBytes || pcm.length % 2 !== 0) {
    throw new Error("Voice notes need 16-bit PCM samples and must be at most 120 seconds")
  }
  inspectFolder(true)
  return storeNote(pcm)
}

const exec = promisify(execFile)

/** Normalize an owned synthesis WAV to the same local format as a voice note. */
export async function storeRenderedVoiceNote(wav, onPCM) {
  const ffmpeg = findBinary("ffmpeg")
  if (!ffmpeg) throw new Error("FFmpeg is needed to save a spoken reply for replay.")
  const { stdout } = await exec(ffmpeg, [
    "-nostdin", "-v", "error", "-f", "wav", "-protocol_whitelist", "file,pipe", "-i", path.resolve(wav),
    "-map", "0:a:0", "-ac", "1", "-ar", String(rate), "-t", String(maxSeconds + 1), "-f", "s16le", "pipe:1",
  ], { encoding: "buffer", maxBuffer: maxBytes + rate * 2, timeout: 30000, windowsHide: true })
  onPCM?.(stdout)
  return storeVoicePCM(stdout)
}

async function walkVoiceNotes(before, remove) {
  if (before !== undefined && !Number.isFinite(before)) throw new Error("Invalid voice cleanup date.")
  const summary = { count: 0, bytes: 0, deleted: 0, failed: 0 }
  if (!lstatSync(voiceNotesDir, { throwIfNoEntry: false })) return summary
  inspectFolder(false)
  let visited = 0
  for await (const entry of await opendir(voiceNotesDir)) {
    if (++visited % 32 === 0) await setImmediate()
    if (!entry.isFile() || !voiceNoteNamePattern.test(entry.name)) continue
    const file = path.join(voiceNotesDir, entry.name)
    const stat = lstatSync(file, { throwIfNoEntry: false })
    if (!stat || (before !== undefined && stat.mtimeMs >= before) || !validateVoiceNote(file)) continue
    summary.count++
    if (!remove || discardVoiceNote(file)) {
      summary.bytes += stat.size
      if (remove) summary.deleted++
    } else if (lstatSync(file, { throwIfNoEntry: false })) summary.failed++
  }
  return summary
}

export async function voiceCleanupInventory({ before } = {}) {
  const { count, bytes } = await walkVoiceNotes(before, false)
  return { count, bytes }
}

export function cleanVoiceNotes({ before } = {}) {
  return walkVoiceNotes(before, true)
}

// Keep this month's clips. Run once per local calendar month on or after the
// chosen day, including first launch after a shutdown. Only completed sweeps
// get a marker, and another process removing the same clip is harmless.
export async function runScheduledVoiceCleanup({ enabled = true, day = 6, now = new Date() } = {}) {
  if (!enabled || !Number.isInteger(day) || day < 1 || day > 28 || !Number.isFinite(now.getTime()) || now.getDate() < day ||
      !lstatSync(voiceNotesDir, { throwIfNoEntry: false })) return undefined
  inspectFolder(false)
  const key = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0")
  const marker = path.join(voiceNotesDir, ".cleanup-" + key)
  if (lstatSync(marker, { throwIfNoEntry: false })) return undefined
  const summary = await cleanVoiceNotes({ before: new Date(now.getFullYear(), now.getMonth(), 1).getTime() })
  if (!summary.failed) {
    inspectFolder(false)
    try { writeFileSync(marker, "", { flag: "wx", mode: 0o600 }) }
    catch (error) { if (error.code !== "EEXIST") throw error }
  }
  return summary
}

/** Read the canonical WAV owned by this app for local playback. */
export function voiceNoteWav(file) {
  const { pcm } = readNote(file, true)
  return Buffer.concat([header(pcm.length), pcm])
}

function command(candidates, error) {
  for (const [name, args] of candidates) {
    const bin = findBinary(name)
    if (bin) return [bin, args]
  }
  throw new Error(error)
}

function diagnostic(proc) {
  let stderr = ""
  proc.stderr.on("data", (chunk) => { stderr = (stderr + chunk.toString()).slice(-800) })
  return () => stderr.trim().split(/\r?\n/).at(-1)
}

/** Capture bounded mono PCM. Only a completed recording creates a file. */
export function startVoiceRecording() {
  const linux = process.platform === "linux"
  const mac = process.platform === "darwin"
  const candidates = linux ? [
    ["pw-record", ["--media-role", "Communication", "--raw", "--rate", "16000", "--channels", "1", "--format", "s16", "-"]],
    ["parec", ["--raw", "--rate=16000", "--channels=1", "--format=s16le"]],
    ["arecord", ["-q", "-t", "raw", "-r", "16000", "-c", "1", "-f", "S16_LE", "-"]],
  ] : mac ? [
    ["ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "avfoundation", "-i", ":default", "-ac", "1", "-ar", "16000", "-f", "s16le", "pipe:1"]],
  ] : []
  const [bin, args] = command(candidates, "No microphone backend is available (PipeWire, PulseAudio, ALSA, or FFmpeg on macOS)")
  inspectFolder(true)
  const release = reserveVoiceCapture()
  let proc
  try { proc = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true }) } catch (error) {
    release()
    throw error
  }
  const getDiagnostic = diagnostic(proc)
  const { promise: finished, resolve, reject } = Promise.withResolvers()
  finished.catch(() => {})
  const chunks = []
  let bytes = 0
  let stopping = false
  let closed = false
  let failure
  let killTimer

  function stopChild() {
    if (stopping || closed) return
    stopping = true
    proc.kill()
    killTimer = setTimeout(() => proc.kill("SIGKILL"), 1500)
    killTimer.unref()
  }

  function cancel() {
    if (closed) return
    failure = new Error("Voice recording cancelled")
    stopChild()
  }

  const firstSample = setTimeout(() => {
    failure = new Error("The microphone recorder did not provide audio")
    stopChild()
  }, 6000)
  const recordingLimit = setTimeout(stopChild, (maxSeconds + 1) * 1000)
  const exit = () => proc.kill("SIGKILL")
  process.once("exit", exit)
  proc.stdout.on("data", (chunk) => {
    clearTimeout(firstSample)
    const accepted = Math.min(maxBytes - bytes, chunk.length)
    if (accepted > 0) {
      chunks.push(chunk.subarray(0, accepted))
      bytes += accepted
    }
    if (bytes >= maxBytes) stopChild()
  })
  proc.once("error", (error) => { failure ??= error })
  proc.once("close", (code) => {
    closed = true
    release()
    process.off("exit", exit)
    clearTimeout(firstSample)
    clearTimeout(recordingLimit)
    clearTimeout(killTimer)
    if (!stopping) failure ??= new Error(getDiagnostic() || `Microphone recorder stopped unexpectedly (${code})`)
    if (bytes < 2) failure ??= new Error(getDiagnostic() || "The microphone recorder did not provide audio")
    if (failure) { reject(failure); return }
    try {
      const pcm = Buffer.concat(chunks, bytes).subarray(0, bytes - bytes % 2)
      resolve(storeNote(pcm))
    } catch (error) { reject(error) }
  })
  return {
    finished,
    stop() { stopChild(); return finished },
    cancel,
  }
}

export async function transcribeVoiceNote(file) {
  const note = readNote(file)
  const { transcribeVoiceFile } = await import("./voice.js")
  return transcribeVoiceFile(note.file)
}

export function playVoiceNote(file, fromSecs = 0, onEnd, isReply=false) {
  let finishMotion
  let stopped = false
  let child
  let timeout
  function done(error) {
    finishMotion?.()
    clearTimeout(timeout)
    queueMicrotask(() => {
      if (stopped) return
      stopped = true
      onEnd?.(error)
    })
  }
  try {
    const { pcm, duration } = readNote(file, true)
    const start = Math.max(0, Math.min(duration, Number.isFinite(fromSecs) ? fromSecs : 0))
    if (start >= duration) {
      done()
    } else {
      const [bin, args] = command([
        ["pw-play", ["--media-role", "Communication", "--raw", "--rate", "16000", "--channels", "1", "--format", "s16", "-"]],
        ["paplay", ["--raw", "--rate=16000", "--channels=1", "--format=s16le"]],
        ["aplay", ["-q", "-t", "raw", "-r", "16000", "-c", "1", "-f", "S16_LE", "-"]],
        ["ffplay", ["-nodisp", "-autoexit", "-loglevel", "error", "-f", "s16le", "-ar", "16000", "-ch_layout", "mono", "-i", "pipe:0"]],
      ], "No audio player is available (pw-play, paplay, aplay, or ffplay)")
      child = spawn(bin, args, { stdio: ["pipe", "ignore", "pipe"], windowsHide: true })
      const describe = diagnostic(child)
      if (isReply && needsSpeechLevels()) {
        const levels=speechLevels(pcm,rate)
        child.once("spawn",()=>{ if (!stopped) finishMotion=beginSpeech(levels,start) })
      }
      child.once("error", done)
      child.once("close", (code) => done(code === 0 ? undefined : new Error(describe() || `Voice playback exited (${code})`)))
      child.stdin.on("error", () => {})
      child.stdin.end(pcm.subarray(Math.floor(start * rate) * 2))
      timeout = setTimeout(() => {
        child.kill("SIGKILL")
        done(new Error("Voice playback timed out"))
      }, (duration - start + 10) * 1000)
    }
  } catch (error) { done(error) }
  return () => {
    if (stopped) return
    stopped = true
    finishMotion?.()
    clearTimeout(timeout)
    child?.kill()
  }
}
