import { transcriptionSettings } from "./recording.js"
import { clankerEnv } from "./environment.js"
import { beginSpeech, needsSpeechLevels, speechLevels, wavLevels } from "./speechmotion.js"
import { outputParameters } from "./voicedelivery.js"
import { discardVoiceNote, reserveVoiceCapture, storeRenderedVoiceNote } from "./voicenote.js"
import { espeakSettings } from "../../voice/espeak.js"
import { findBinary } from "./platform"
import { query } from "./claudesdk"
import { execFile, spawn } from "node:child_process"
import { promisify } from "node:util"
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { createStore } from "solid-js/store"
import { config, saveConfig } from "./config"
import { log } from "./log"
import { stateDir } from "./paths"

// ---------------------------------------------------------------------------
// Voice: talk to Claude and hear replies. Local output engines, each
// with its own model pool:
//   kokoro      Kokoro TTS voices
//   kokoro-rvc  Kokoro → RVC voice conversion (Applio) with RVC models
//   openutau    UTAU voicebanks (OpenUtau singers) with expressive styles
//   espeak      eSpeak NG with a pronunciation-focused Polish profile
// Speech recognition is faster-whisper. A small Haiku agent (low effort) does the
// talking and condenses replies into speech.
// ---------------------------------------------------------------------------



















export const ENGINES                                                            = [
  { id: "kokoro", title: "Kokoro", description: "fast neural TTS · Kokoro voices" },
  { id: "kokoro-rvc", title: "Kokoro + RVC", description: "Kokoro → RVC voice conversion · character voices" },
  { id: "openutau", title: "OpenUtau", description: "UTAU voicebank · expressive styles (sing, rap, whisper…)" },
  { id: "espeak", title: "eSpeak NG", description: "Offline speech · native Polish or English pronunciation" },
]

export { STT_MODELS } from "./recording.js"

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SCRIPT = [path.join(HERE, "..", "voice", "clanker_voice.py"), path.join(HERE, "..", "..", "voice", "clanker_voice.py")].find(existsSync)
const STYLES_FILE = SCRIPT ? path.join(path.dirname(SCRIPT), "styles.json") : undefined
const STATE = path.join(stateDir, "voice")
const HOME = os.homedir()

export const [voice, setVoice] = createStore





  ({ recording: false, thinking: false, speaking: false, playback: { playing: false } })

export const voicePlayback = () => voice.playback

export function vc()              {
  return (config       ).voice ?? {}
}
export function setVc(patch                      ) {
  ;(config       ).voice = { ...vc(), ...patch }
  saveConfig()
}

// ---------------------------------------------------------------------------
// Detection (cached per run; `refreshDetection` clears it)
// ---------------------------------------------------------------------------

const cache = new Map             ()
export function refreshDetection() {
  cache.clear()
}
function cached   (key        , fn         )    {
  if (!cache.has(key)) cache.set(key, fn())
  return cache.get(key)
}

function which(bin        ) {
  return findBinary(bin)
}

const runProbe = promisify(execFile)

async function hasModule(python, module) {
  if (!existsSync(python) && !which(python)) return false
  try {
    await runProbe(python, ["-c", `import ${module}`], { timeout: 60_000 })
    return true
  } catch {
    return false
  }
}

function findPython(key                                  , module        , candidates          ) {
  return cached(key, async () => {
    for (const python of new Set([vc().paths?.[key], ...candidates])) {
      if (python && await hasModule(python, module)) return python
    }
  })
}

// Search each voice component separately so existing installs can be upgraded independently.
const voicePaths = file => ["clanker-voice", "acode-voice"].map(dir => path.join(HOME, ".local/share", dir, file))

export const kokoroPython = () =>
  findPython("kokoroPython", "kokoro", [
    ...voicePaths("kokoro/bin/python"),
    path.join(HOME, "ai-tools/kokoro/bin/python"),
    "python3",
  ])

export const whisperPython = () =>
  findPython("whisperPython", "faster_whisper", [
    ...voicePaths("whisper/bin/python"),
    path.join(HOME, "ai-tools/faster-whisper/bin/python"),
    "python3",
  ])

export function applio()                                              {
  return cached("applio", () => {
    const dirs = [vc().paths?.applio, path.join(HOME, "Applio"), ...voicePaths("Applio")].filter(
      (item)                 => !!item,
    )
    for (const dir of dirs) {
      if (!existsSync(path.join(dir, "rvc", "infer", "infer.py"))) continue
      const python = [vc().paths?.applioPython, path.join(dir, ".venv/bin/python"), path.join(dir, "env/bin/python")].find(
        (item) => item && existsSync(item),
      )
      if (python) return { dir, python }
    }
    return undefined
  })
}


export function rvcModels()             {
  return cached("rvc", () => {
    const list             = []
    const slots = vc().paths?.wOkadaSlots ?? path.join(HOME, "voice-changer/server/model_dir")
    if (existsSync(slots))
      for (const slot of readdirSync(slots)) {
        try {
          const params = JSON.parse(readFileSync(path.join(slots, slot, "params.json"), "utf8"))
          if (params.voiceChangerType !== "RVC" || !params.modelFile) continue
          const pth = path.join(slots, slot, params.modelFile)
          if (!/\.pth$/i.test(pth) || !existsSync(pth)) continue
          const index = params.indexFile ? path.join(slots, slot, params.indexFile) : undefined
          list.push({ name: params.name ?? `slot ${slot}`, pth, index: index && existsSync(index) ? index : undefined, source: "w-okada · slot " + slot })
        } catch {}
      }
    for (const root of [...voicePaths("rvc"), applio() && path.join(applio() .dir, "logs")].filter(
      (item)                 => !!item && existsSync(item),
    ))
      for (const name of readdirSync(root)) {
        const dir = path.join(root, name)
        try {
          if (!statSync(dir).isDirectory()) continue
          const files = readdirSync(dir)
          const pth = files.find((file) => file.endsWith(".pth") && !/^[GD]_/.test(file))
          if (!pth) continue
          const index = files.find((file) => file.endsWith(".index"))
          list.push({ name, pth: path.join(dir, pth), index: index ? path.join(dir, index) : undefined, source: path.basename(root) === "logs" ? "Applio" : "Local RVC" })
        } catch {}
      }
    // Voices matching the user's `voice.prefer` (a regular expression) lead the list.
    return list.sort((a, b) => Number(preferred(b.name)) - Number(preferred(a.name)))
  })
}

export function singers()                                  {
  return cached("singers", () => {
    const roots = [
      ...(vc().paths?.singers ?? []),
      clankerEnv("SINGERS"),
      process.env.XDG_DATA_HOME && path.join(process.env.XDG_DATA_HOME, "OpenUtau/Singers"),
      path.join(HOME, ".local/share/OpenUtau/Singers"),
      path.join(HOME, "Library/OpenUtau/Singers"),
      "/opt/openutau/Singers",
    ]
    const list                                  = []
    for (const root of new Set(roots.filter(Boolean))) {
      if (!existsSync(root)) continue
      for (const name of readdirSync(root)) {
        const dir = path.join(root, name)
        try {
          if (statSync(dir).isDirectory()) list.push({ name: singerName(dir) ?? name, dir })
        } catch {}
      }
    }
    return list.sort((a, b) => Number(preferred(b.name)) - Number(preferred(a.name)))
  })
}

function singerName(dir        ) {
  try {
    const yaml = readFileSync(path.join(dir, "character.yaml"), "utf8")
    const en = yaml.match(/en-US:\s*(.+)/)?.[1]?.trim()
    return en ?? yaml.match(/^﻿?name:\s*(.+)$/m)?.[1]?.trim()
  } catch {
    return undefined
  }
}

/** Kokoro voice ids (from the downloaded model if present, else the published list). */
export function kokoroVoices()           {
  return cached("kokoro-voices", () => {
    const hub = path.join(process.env.HF_HOME ?? path.join(HOME, ".cache/huggingface"), "hub", "models--hexgrad--Kokoro-82M", "snapshots")
    try {
      for (const snap of readdirSync(hub)) {
        const dir = path.join(hub, snap, "voices")
        if (existsSync(dir)) {
          const found = readdirSync(dir).filter((file) => file.endsWith(".pt")).map((file) => file.slice(0, -3))
          if (found.length) return sortVoices(found)
        }
      }
    } catch {}
    return sortVoices(
      "af_heart af_alloy af_aoede af_bella af_jessica af_kore af_nicole af_nova af_river af_sarah af_sky am_adam am_echo am_eric am_fenrir am_liam am_michael am_onyx am_puck bf_alice bf_emma bf_isabella bf_lily bm_daniel bm_fable bm_george bm_lewis jf_alpha jf_gongitsune jf_nezumi jf_tebukuro jm_kumo".split(" "),
    )
  })
}
/** Whether a voice name matches the user's `voice.prefer` pattern (none set: no voice is preferred). */
export function preferred(name        ) {
  const pattern = vc().prefer
  if (!pattern) return false
  try {
    return new RegExp(pattern, "i").test(name)
  } catch {
    return false
  }
}
function sortVoices(list          ) {
  return list.sort((a, b) => Number(preferred(b)) - Number(preferred(a)) || a.localeCompare(b))
}
/** A Kokoro voice's name as shown: the user's own label (`voice.labels`) or its id. */
export function kokoroLabel(id        ) {
  return vc().labels?.[id] ?? id
}

export const styles = ()                                                          =>
  cached("styles", () => {
    try {
      return STYLES_FILE ? JSON.parse(readFileSync(STYLES_FILE, "utf8")) : {}
    } catch {
      return {}
    }
  })

const recorder = () => cached("recorder", () => ["pw-record", "parecord", "arecord"].find(which))
const player = () => cached("player", () => ["pw-play", "paplay", "aplay", "ffplay"].find(which))


export function machine()          {
  return cached("machine", async () => {
    let gpu
    let vramGB
    try {
      const { stdout: out } = await runProbe("nvidia-smi", ["--query-gpu=name,memory.total", "--format=csv,noheader,nounits"], {
        encoding: "utf8",
        timeout: 3000,
      })
      const [name, mem] = out.split("\n")[0].split(",").map((item) => item.trim())
      gpu = name
      vramGB = Math.round(Number(mem) / 1024)
    } catch {}
    return {
      platform: `${os.type()} ${os.release()} (${os.arch()})`,
      cpu: os.cpus()[0]?.model ?? "unknown",
      cores: os.cpus().length,
      ramGB: Math.round(os.totalmem() / 2 ** 30),
      gpu,
      vramGB,
    }
  })
}


/** What the chosen setup needs and whether it is installed. */
export async function components() {
  const engine = vc().engine ?? "kokoro"
  const [kp, wp] = await Promise.all([kokoroPython(), whisperPython()])
  const ap = applio()
  return [
    { id: "kokoro", title: "Kokoro TTS", ok: !!kp, detail: kp ?? "python package `kokoro` not found", needed: engine === "kokoro" || engine === "kokoro-rvc" },
    { id: "espeak", title: "eSpeak NG", ok: !!which("espeak-ng"), detail: which("espeak-ng") ?? "Missing espeak-ng", needed: engine === "espeak" },
    { id: "whisper", title: "faster-whisper (speech → text)", ok: !!wp, detail: wp ?? "python package `faster_whisper` not found", needed: true },
    { id: "applio", title: "Applio (RVC conversion)", ok: !!ap, detail: ap?.dir ?? "Applio not found", needed: engine === "kokoro-rvc" },
    {
      id: "rvc-models",
      title: "RVC voice models",
      ok: rvcModels().length > 0,
      detail: rvcModels().length ? `${rvcModels().length} models` : "no .pth models found",
      needed: engine === "kokoro-rvc",
    },
    {
      id: "openutau",
      title: "OpenUtau voicebank",
      ok: singers().length > 0,
      detail: singers().length ? singers().map((item) => item.name).join(", ") : "no singers in ~/.local/share/OpenUtau/Singers",
      needed: engine === "openutau",
    },
    { id: "rubberband", title: "rubberband (UTAU pitch/time)", ok: !!which("rubberband"), detail: which("rubberband") ?? "missing", needed: engine === "openutau" },
    { id: "recorder", title: "Microphone recorder", ok: !!recorder(), detail: recorder() ?? "pw-record / parecord / arecord missing", needed: true },
    { id: "player", title: "Audio player", ok: !!player(), detail: player() ?? "pw-play / paplay / aplay missing", needed: true },
    { id: "ffmpeg", title: "FFmpeg (spoken reply replay)", ok: !!which("ffmpeg"), detail: which("ffmpeg") ?? "Missing ffmpeg", needed: false },
  ]
}

// ---------------------------------------------------------------------------
// Workers: persistent Python processes speaking JSON lines
// ---------------------------------------------------------------------------

class Worker {
          proc
          next = 1
          pending = new Map                                                                           ()
          buffer = ""
  ready
  dead = false
           key

  constructor(key        , python        , args          , cwd         ) {
    this.key = key
    this.proc = spawn(python, [SCRIPT , ...args], { cwd, stdio: ["pipe", "pipe", "pipe"], env: { ...process.env, HF_HUB_OFFLINE: "1", HF_HUB_DISABLE_IMPLICIT_TOKEN: "1", PIP_NO_INDEX: "1" } })
    let readyResolve
    let readyReject
    this.ready = new Promise((resolve, reject) => ((readyResolve = resolve), (readyReject = reject)))
    this.ready.catch(() => {}) // A warm-up may fail before its first request.
    this.pending.set(0, { resolve: readyResolve, reject: readyReject })
    this.proc.stdout .on("data", (chunk) => {
      this.buffer += chunk.toString()
      let index
      while ((index = this.buffer.indexOf("\n")) >= 0) {
        const line = this.buffer.slice(0, index)
        this.buffer = this.buffer.slice(index + 1)
        try {
          const message = JSON.parse(line)
          const waiter = this.pending.get(message.id)
          if (!waiter) continue
          this.pending.delete(message.id)
          if (message.ok) waiter.resolve(message)
          else waiter.reject(new Error(message.error ?? "voice worker error"))
        } catch {}
      }
    })
    let stderr = ""
    this.proc.stderr .on("data", (chunk) => (stderr = (stderr + chunk.toString()).slice(-4000)))
    const closed = code => {
      if (!this.dead) setVoice("status", key + " worker unavailable · check the local model and Python environment")
      this.dead = true
      for (const waiter of this.pending.values()) waiter.reject(new Error(`${key} worker exited (${code}): ${stderr.split("\n").slice(-3).join(" ")}`))
      this.pending.clear()
      if (workers.get(key) === this) workers.delete(key)
    }
    this.proc.on("error", closed)
    this.proc.stdin.on("error", closed)
    this.proc.on("exit", closed)
  }

  async request(body                         ) {
    await this.ready
    if (this.dead) throw Error("Voice worker stopped")
    const id = this.next++
    return new Promise     ((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.proc.stdin .write(JSON.stringify({ id, ...body }) + "\n")
    })
  }

  kill() {
    this.dead = true
    this.proc.kill()
  }
}

const workers = new Map                ()
function worker(key        , make              ) {
  const existing = workers.get(key)
  if (existing && !existing.dead) return existing
  const created = make()
  workers.set(key, created)
  return created
}

// Ignore pending detection when the user changes engines or closes Voice.
let workerGeneration = 0
export function stopWorkers() {
  workerGeneration++
  cancelRecording()
  for (const item of workers.values()) item.kill()
  workers.clear()
}
process.on("exit", () => {
  stopWorkers()
  stopSpeaking()
})

function need   (value               , what        )    {
  if (!value) throw new Error(`${what} is not installed — open /voice → Check & set up`)
  return value
}

async function kokoroWorker() {
  const gen = workerGeneration
  const python = await kokoroPython()
  if (gen !== workerGeneration) throw Error("Voice worker stopped")
  return worker("kokoro", () => new Worker("kokoro", need(python, "Kokoro"), ["kokoro"]))
}
const rvcWorker = () => {
  const ap = need(applio(), "Applio")
  return worker("rvc", () => new Worker("rvc", ap.python, ["rvc", "--applio", ap.dir], ap.dir))
}
const utauWorker = () => worker("utau", () => new Worker("utau", "python3", ["utau", "--styles", STYLES_FILE ]))
async function whisperWorker(settings = {}) {
  const gen = workerGeneration
  const model = settings.sttModel ?? vc().sttModel ?? "small"
  const preferred = settings.sttDevice ?? vc().sttDevice
  const device = !preferred || preferred === "auto" ? ((await machine()).gpu ? "cuda" : "cpu") : preferred
  const python = await whisperPython()
  if (gen !== workerGeneration) throw Error("Voice worker stopped")
  const key = `whisper:${model}:${device}`
  // Switching Record models should not accumulate idle GPU workers or interrupt Speak.
  for (const [id, item] of workers) {
    if (id.startsWith("whisper:") && id !== key && !item.pending.size) {
      item.kill()
      workers.delete(id)
    }
  }
  return worker(key, () => new Worker(key, need(python, "faster-whisper"), ["whisper", "--model", model, "--device", device]))
}

/** Start the workers the current setup needs so the first reply is fast. */
export async function warmUp() {
  if (!SCRIPT) return
  try {
    const engine = vc().engine ?? "kokoro"
    if (engine === "kokoro" || engine === "kokoro-rvc") await kokoroWorker()
    if (engine === "kokoro-rvc") rvcWorker()
    if (engine === "openutau") utauWorker()
    await whisperWorker()
  } catch (error) {
    log("voice warm up", error)
  }
}

// ---------------------------------------------------------------------------
// Speaking
// ---------------------------------------------------------------------------

let playing
let audible
let queue                = Promise.resolve()
let generation = 0

let lastSweep = 0
function tmpWav(name        ) {
  mkdirSync(STATE, { recursive: true, mode: 0o700 })
  // Drop rendered/recorded audio older than 10 minutes.
  if (Date.now() - lastSweep > 60_000) {
    lastSweep = Date.now()
    for (const file of readdirSync(STATE))
      try {
        const full = path.join(STATE, file)
        if (Date.now() - statSync(full).mtimeMs > 600_000) rmSync(full)
      } catch {}
  }
  return path.join(STATE, `${name}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.wav`)
}

function play(file, strict = false, levels) {
  const bin = player()
  if (!bin) return Promise.resolve()
  const args = bin === "ffplay" ? ["-nodisp", "-autoexit", "-loglevel", "quiet", file] : [file]
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: "ignore" })
    playing = child
    let finishMotion
    const finished = () => {
      finishMotion?.()
      if (playing === child) playing = undefined
      if (audible !== child) return
      audible = undefined
      setVoice("playback", { playing: false, startedAt: voice.playback.startedAt, endedAt: Date.now() })
    }
    child.once("spawn", () => {
      if (playing !== child) return
      audible = child
      finishMotion=beginSpeech(levels)
      setVoice("playback", { playing: true, startedAt: Date.now(), endedAt: undefined })
    })
    child.once("exit", (code, signal) => {
      finished()
      if (strict && code !== 0 && !signal) reject(new Error(`${bin} could not play the preview (exit ${code}).`))
      else resolve()
    })
    child.once("error", error => {
      finished()
      if (strict) reject(error)
      else resolve()
    })
  })
}

export function stopSpeaking() {
  generation++
  playing?.kill()
  playing = undefined
  setVoice("speaking", false)
}

export async function playLocalVoicePreview(file) {
  need(player(), "Local audio player (pw-play, paplay, aplay or ffplay)")
  stopSpeaking()
  const active = generation
  setVoice("speaking", true)
  try { await play(file, true) }
  finally { if (active === generation) setVoice("speaking", false) }
}

function kokoroLang(voiceId, settings) {
  const lang = settings.language ?? "en"
  // Kokoro has no Polish; English text uses the American (a) or British (b) frontend whatever the timbre.
  if (lang === "en" || lang === "pl") return voiceId.startsWith("b") ? "b" : "a"
  return voiceId[0]
}

/** Render `text` with the active engine; returns the wav path. */
export async function synthesize(text, style, output) {
  const settings = { ...vc(), ...output }
  const engine = settings.engine ?? "kokoro"
  if (engine !== "espeak" && !SCRIPT) throw new Error("voice/clanker_voice.py is missing from the Clanker-Code install")
  const params = outputParameters(settings)
  const out = tmpWav(engine === "openutau" ? "utau" : "speech")
  try {
    if (engine === "espeak") {
      const bin = need(which("espeak-ng"), "eSpeak NG")
      const profile = espeakSettings({ ...params, language: settings.language })
      await new Promise((resolve, reject) => {
        const child = spawn(bin, [...profile.args, "-w", out, "--stdin"], { stdio: ["pipe", "ignore", "pipe"], windowsHide: true })
        let stderr = ""
        const timer = setTimeout(() => child.kill("SIGKILL"), 60000)
        child.stderr.on("data", chunk => { stderr = (stderr + chunk.toString()).slice(-800) })
        child.once("error", reject)
        child.stdin.on("error", reject)
        child.once("close", code => {
          clearTimeout(timer)
          if (code === 0) resolve()
          else reject(new Error(stderr.trim() || "eSpeak did not render the reply."))
        })
        child.stdin.end(profile.text(text))
      })
    } else if (engine === "openutau") {
      const singer = settings.utauSinger ? singers().find(item => item.dir === settings.utauSinger) : singers()[0]
      need(singer, "Selected OpenUtau voicebank")
      const chosen = settings.utauStyle === "auto" ? (styles()[style] ? style : "talking") : settings.utauStyle ?? "talking"
      await utauWorker().request({ ...params, text, singer: singer.dir, style: chosen, lang: settings.language ?? "en", out })
    } else {
      const convert = engine === "kokoro-rvc"
      const voiceId = (convert ? settings.rvcBase : settings.kokoroVoice) ?? "jf_alpha"
      const raw = convert ? tmpWav("kokoro") : out
      try {
        await (await kokoroWorker()).request({ ...params, volume: convert ? 1 : params.volume, text, voice: voiceId, lang: kokoroLang(voiceId, settings), out: raw })
        if (convert) {
          const model = settings.rvcModel ? rvcModels().find(item => item.pth === settings.rvcModel) : rvcModels()[0]
          need(model, "Selected RVC voice")
          await rvcWorker().request({ in: raw, out, model: model.pth, index: model.index, pitch: settings.rvcPitch ?? 0,
            indexRate: (settings.indexRate ?? 50) / 100, protect: (settings.protect ?? 33) / 100, volume: params.volume })
        }
      } finally { if (convert) rmSync(raw, { force: true }) }
    }
    return out
  } catch (error) {
    rmSync(out, { force: true })
    throw error
  }
}

/** Queue a line to be spoken (sequentially). */
export function speak(text, style, { onClip, output } = {}) {
  const clean = text.replace(/```[\s\S]*?```/g, " ").replace(/[*_`#>|]/g, "").trim()
  if (!clean) return queue
  const gen = generation
  queue = queue.then(async () => {
    if (gen !== generation) return
    try {
      setVoice("speaking", true)
      const file = await synthesize(clean, style, output)
      let levels
      try {
        if (gen === generation && onClip) {
          let note
          let retained = false
          try {
            note = await storeRenderedVoiceNote(file,pcm=>{if(needsSpeechLevels())levels=speechLevels(pcm)})
            if (gen === generation) retained = await onClip(note) === true
          } catch (error) {
            setVoice("status", "Could not save spoken reply: " + error.message)
            log("voice reply storage", error)
          } finally {
            if (note && !retained) discardVoiceNote(note.file)
          }
        }
        if (!levels && needsSpeechLevels() && statSync(file).size<=32*1024*1024) levels=wavLevels(readFileSync(file))
        if (gen === generation) await play(file,false,levels)
      }
      finally { rmSync(file, { force: true }) }
    } catch (error) {
      setVoice("status", String((error         ).message ?? error))
      log("voice speak", error)
    } finally {
      if (gen === generation) setVoice("speaking", false)
    }
  })
  return queue
}

// ---------------------------------------------------------------------------
// Listening
// ---------------------------------------------------------------------------

let rec
export function cancelRecording() {
  const current = rec
  rec = undefined
  setVoice("recording", false)
  if (current) {
    current.proc.kill()
    rmSync(current.file, { force: true })
  }
}

export function startRecording() {
  if (rec) return
  const bin = recorder()
  if (!bin) throw new Error("No microphone recorder (pw-record / parecord / arecord)")
  stopSpeaking()
  const file = tmpWav("mic")
  const args =
    bin === "arecord" ? ["-q", "-f", "S16_LE", "-r", "16000", "-c", "1", file] : bin === "parecord" ? ["--rate=16000", "--channels=1", "--file-format=wav", file] : ["--rate", "16000", "--channels", "1", file]
  const release = reserveVoiceCapture()
  let proc
  try { proc = spawn(bin, args, { stdio: "ignore" }) } catch (error) {
    release()
    throw error
  }
  proc.once("close", release)
  rec = { proc, file }
  setVoice("delivery", undefined)
  const failed = () => {
    if (rec?.proc === proc) {
      cancelRecording()
      setVoice("status", "Microphone recorder stopped unexpectedly")
    }
  }
  proc.on("error", failed)
  proc.on("exit", failed)
  setVoice("recording", true)
  // Warm the recognizer while the user talks.
  void whisperWorker().catch(() => {})
}

export async function stopRecording()                  {
  const current = rec
  rec = undefined
  setVoice("recording", false)
  if (!current) return ""
  await new Promise      ((resolve) => {
    const timer = setTimeout(() => { current.proc.kill(); resolve() }, 1500)
    current.proc.once("exit", () => { clearTimeout(timer); resolve() })
    current.proc.kill("SIGINT")
  })
  try {
    if (!vc().enabled) return ""
    const result = await (await whisperWorker()).request({ audio: current.file, language: vc().language === "pl" ? "pl" : undefined, expressions: !!vc().expressions })
    setVoice("delivery", vc().expressions ? result.delivery : undefined)
    return String(result.text ?? "").trim()
  } finally { rmSync(current.file, { force: true }) }
}

export async function transcribeVoiceFile(file, options) {
  const settings = transcriptionSettings(options)
  const language = settings.language ?? (vc().language === "pl" ? "pl" : "auto")
  const result = await (await whisperWorker(settings)).request({ audio: file, language: language === "auto" ? undefined : language })
  return String(result.text ?? "").trim()
}

export const isRecording = () => !!rec

// ---------------------------------------------------------------------------
// The talking agent: Haiku, low effort, no tools — fastest settings for speech.
// ---------------------------------------------------------------------------

const history                                                 = []

function spokenLanguage() {
  const engine = vc().engine ?? "kokoro"
  if (vc().language === "pl" && (engine === "openutau" || engine === "espeak")) return "Polish"
  return "English" + (vc().language === "pl" ? " (Kokoro voices cannot speak Polish; the user understands English)" : "")
}

function stylesPrompt() {
  if ((vc().engine ?? "kokoro") !== "openutau") return ""
  const all = styles()
  const chosen = vc().utauStyle ?? "talking"
  if (chosen !== "auto") return `\nVoice style: ${all[chosen]?.title ?? chosen}. ${all[chosen]?.instructions ?? ""}`
  const list = Object.entries(all)
    .map(([id, item]) => `- ${id}: ${item.instructions}`)
    .join("\n")
  return `\nPick the voice style that fits the emotion of your reply and phrase it accordingly:\n${list}`
}

async function haiku(prompt        , system        ) {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), 30_000)
  try {
    const q = query({
      prompt,
      options: {
        model: "haiku",
        effort: "low",
        maxTurns: 1,
        tools: [],
        settingSources: [],
        persistSession: false,
        abortController: abort,
        systemPrompt: system,
        env: { ...process.env, CLAUDE_AGENT_SDK_CLIENT_APP: "clanker-code" },
      }       ,
    })
    let text = ""
    for await (const message of q) if (message.type === "result" && message.subtype === "success") text = message.result
    return text
  } finally {
    clearTimeout(timer)
  }
}

function parseReply(text        )                                  {
  const match = text.match(/\{[\s\S]*\}/)
  if (match) {
    try {
      const parsed = JSON.parse(match[0])
      if (typeof parsed.say === "string") return { say: parsed.say, style: typeof parsed.style === "string" ? parsed.style : undefined }
    } catch {}
  }
  return { say: text.trim() }
}

const SPEECH_RULES = `Rules for speech: at most 3 short sentences, plain spoken words only — no markdown, code, lists, URLs, file paths or emoji. Numbers and symbols written as words. Reply with JSON only: {"say":"<what to speak>","style":"<style id or empty>"}.`

/** A spoken conversation turn with the talking agent. `context` = what the focused tab is working on. */
export async function talk(userText        , context        ) {
  setVoice("thinking", true)
  try {
    const system = `You are the voice of Clanker-Code, a multi-harness terminal UI. You chat with the user out loud while the main Claude session works. You can't run tools; if the user asks for real work, tell them to say "send to the tab" or type it in the prompt. Speak ${spokenLanguage()}.${stylesPrompt()}\n${SPEECH_RULES}`
    const transcript = history.map((item) => `${item.role === "user" ? "User" : "You"}: ${item.text}`).join("\n")
    const prompt = `${context ? `What the main session is doing:\n${context.slice(0, 2500)}\n\n` : ""}${transcript ? `Conversation so far:\n${transcript}\n\n` : ""}User says: ${userText}`
    const reply = parseReply(await haiku(prompt, system))
    history.push({ role: "user", text: userText }, { role: "assistant", text: reply.say })
    while (history.length > 16) history.shift()
    setVoice("last", { heard: userText, said: reply.say })
    return reply
  } finally {
    setVoice("thinking", false)
  }
}

// A native tab's reply stays local. Skip fenced code and links, then
// take a short sentence-bounded excerpt for the installed speech engine.
export function speechExcerpt(reply) {
  const clean = reply.replace(/`{3}[\s\S]*?(?:`{3}|$)/g, " ")
    .replace(/!?\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/^[#> *-]+/gm, "").replace(/[`*_]/g, "").replace(/\s+/g, " ").trim()
  if (!clean) return ""
  const excerpt = clean.split(/(?<=[.!?])\s+/).slice(0, 3).join(" ")
  return excerpt.length <= 480 ? excerpt : excerpt.slice(0, 480).replace(/\s+\S*$/, "") + "…"
}

/** Optional Haiku summary for direct Claude sessions. */
export async function condense(reply, direction = "") {
  setVoice("thinking", true)
  try {
    const preference = typeof direction === "string" ? direction.trim().slice(0, 600) : ""
    const delivery = preference ? `\nFor this reply, use these delivery preferences, including the language if specified: ${preference}` : ""
    const system = `You read Claude Code's replies aloud to the user. Say the gist: the answer or what was done, and anything the user must decide. Speak ${spokenLanguage()}.${stylesPrompt()}${delivery}\n${SPEECH_RULES}`
    return parseReply(await haiku(`Reply to read aloud:\n${reply.slice(0, 6000)}`, system))
  } finally {
    setVoice("thinking", false)
  }
}
