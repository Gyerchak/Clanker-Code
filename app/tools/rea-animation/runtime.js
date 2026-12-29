import { clankerEnv } from "../env.mjs"
import { homedir } from "node:os"
import { isAbsolute, join } from "node:path"
import { probes, reaAnimationPackage } from "../setup/probes.mjs"

const windows = process.platform === "win32"
export const data = join(isAbsolute(process.env.XDG_DATA_HOME || "") ? process.env.XDG_DATA_HOME : join(homedir(), ".local/share"), "clanker-code")
const defaultPython = join(data, "tools/rea-animation/.venv", windows ? "Scripts/python.exe" : "bin/python")
export const runtime = options => options.pythonPath || clankerEnv("REA_ANIMATION_PYTHON") || defaultPython

// Shared by the session gates and sidebar. Never launch Python on selection.
let discovery
export function reaAnimationInstalled(options = {}) {
  const python = runtime(options)
  const path = process.env.PATH
  if (discovery?.python === python && discovery.path === path && discovery.until > Date.now()) return discovery.ready
  const local = probes({ home:homedir(), env:process.env, platform:process.platform, system:true })
  const ready = reaAnimationPackage(python,local) && !!local.which("ffmpeg") && !!local.which("ffprobe")
  discovery = { python, path, ready, until:Date.now()+5000 }
  return ready
}
