import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { findBinary } from "./platform.js"

export const STT_MODELS = ["tiny", "base", "small", "medium", "large-v3-turbo", "large-v3"]

// Browser requests can choose a supported offline model, never a path or arbitrary CLI flags.
export function transcriptionSettings(input) {
  const settings = {}
  if (STT_MODELS.includes(input?.sttModel)) settings.sttModel = input.sttModel
  if (["auto", "cpu", "cuda"].includes(input?.sttDevice)) settings.sttDevice = input.sttDevice
  if (["auto", "en", "pl"].includes(input?.language)) settings.language = input.language
  return settings
}

export const recorders = process.platform === "linux" ? ["pw-record", "parec", "arecord"]
  : process.platform === "darwin" ? ["ffmpeg"] : []

export function installedRecorders() {
  return recorders.filter(name => findBinary(name, { refresh: true }))
}

function validDevice(backend, id) {
  if (typeof id !== "string" || !id || id.length > 512 || /[\p{Cc}\p{Cf}]/u.test(id)) return false
  switch (backend) {
    case "pw-record": return id !== "auto" && !/^\d+$/.test(id)
    case "parec": return !id.endsWith(".monitor")
    case "arecord": return /^plughw:CARD=[\w-]+,DEV=\d+$/.test(id)
    case "ffmpeg": return !/^(?:default$|none$|\d+$)|:/i.test(id)
    default: return false
  }
}

export function recordingArgs(backend, device) {
  if (device && !validDevice(backend, device)) throw Error("Invalid microphone. Right-click Record to select another input.")
  switch (backend) {
    case "pw-record":
      return [...(device ? ["--target", device] : []), "--media-role", "Communication", "--raw", "--rate", "16000", "--channels", "1", "--format", "s16", "-"]
    case "parec":
      return [...(device ? ["--device=" + device] : []), "--raw", "--rate=16000", "--channels=1", "--format=s16le"]
    case "arecord":
      return [...(device ? ["-D", device] : []), "-q", "-t", "raw", "-r", "16000", "-c", "1", "-f", "S16_LE", "-"]
    case "ffmpeg":
      return ["-hide_banner", "-loglevel", "error", "-f", "avfoundation", "-i", ":" + (device || "default"), "-ac", "1", "-ar", "16000", "-f", "s16le", "pipe:1"]
    default: throw Error("Unsupported microphone recorder")
  }
}

export function recordingCommand({ backend = "auto", device } = {}) {
  const available = installedRecorders()
  if (backend === "auto") {
    if (device) throw Error("Select the recorder for this microphone in Record settings.")
    if (!available.length) throw Error("No microphone backend is available (PipeWire, PulseAudio, ALSA, or FFmpeg on macOS)")
    backend = available[0]
  }
  if (!available.includes(backend)) throw Error("Selected recorder unavailable. Right-click Record to choose another tool.")
  return [findBinary(backend), recordingArgs(backend, device)]
}

export function microphoneList(backend, output) {
  const inputs = new Map()
  function add(id, description) {
    if (!validDevice(backend, id)) return
    const name = String(description ?? "").replace(/[\p{Cc}\p{Cf}]/gu, "").trim()
    inputs.set(id, { value: id, title: name || id })
  }
  switch (backend) {
    case "pw-record":
      for (const node of JSON.parse(output)) {
        const p = node?.info?.props
        if (node?.type === "PipeWire:Interface:Node" && /^Audio\/Source(?:\/Virtual)?$/.test(p?.["media.class"])) {
          add(p["node.name"], p["node.description"] || p["node.nick"])
        }
      }
      break
    case "parec":
      for (const source of JSON.parse(output)) add(source?.name, source?.description)
      break
    case "arecord":
      // Use card IDs instead of hotplug-dependent card numbers. plughw resamples to 16 kHz.
      for (const [, card, name, device, label] of output.matchAll(/^card \d+: ([\w-]+) \[(.+?)\], device (\d+): (.+)$/gm)) {
        add(`plughw:CARD=${card},DEV=${device}`, `${name} · ${label}`)
      }
      break
    case "ffmpeg": {
      const audio = output.split("AVFoundation audio devices:")[1] ?? ""
      for (const [, name] of audio.matchAll(/\[\d+\]\s+(.+)$/gm)) add(name)
      break
    }
  }
  return [...inputs.values()]
}

const run = promisify(execFile)
export async function listMicrophones(backend) {
  if (!recorders.includes(backend)) throw Error("No recorder available")
  const [tool, ...args] = {
    "pw-record": ["pw-dump"],
    parec: ["pactl", "--format=json", "list", "sources"],
    arecord: ["arecord", "-l"],
    ffmpeg: ["ffmpeg", "-hide_banner", "-f", "avfoundation", "-list_devices", "true", "-i", ""],
  }[backend]
  const bin = findBinary(tool, { refresh: true })
  if (!bin) throw Error(`${tool} is required to list microphones`)
  try {
    const { stdout, stderr } = await run(bin, args, {
      timeout: 3000, maxBuffer: 8 * 1024 * 1024, windowsHide: true, env: { ...process.env, LC_ALL: "C" },
    })
    return microphoneList(backend, backend === "ffmpeg" ? stderr : stdout)
  } catch (error) {
    // AVFoundation ends enumeration with a non-zero status because no input was opened.
    if (backend === "ffmpeg" && error.stderr?.includes("AVFoundation audio devices:")) return microphoneList(backend, error.stderr)
    throw Error(`Could not list microphones with ${tool}`)
  }
}
