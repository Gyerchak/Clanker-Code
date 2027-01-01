import { clankerEnv } from "../env.mjs"
import { homedir } from "node:os"
import { constants } from "node:fs"
import { dirname, isAbsolute, join } from "node:path"
import { file, probes, reaAnimationPackage } from "../setup/probes.mjs"
import { reaVideoSkillDir } from "./skill.js"

const windows = process.platform === "win32"
export const data = join(isAbsolute(process.env.XDG_DATA_HOME || "") ? process.env.XDG_DATA_HOME : join(homedir(), ".local/share"), "clanker-code")
export const defaultPython = join(data, "tools/rea-animation/.venv", windows ? "Scripts/python.exe" : "bin/python")
export const runtime = options => options.pythonPath || clankerEnv("REA_ANIMATION_PYTHON") || defaultPython

export function quoteShell(value) {
  if (typeof value !== "string" || !value) return ""
  if (windows) return /^[A-Za-z0-9_@%+=:,./\\-]+$/.test(value) ? value : '"' + value.replaceAll('"', '""') + '"'
  if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(value)) return value
  return "'" + value.replaceAll("'", "'\\''") + "'"
}

// Prefer the installed console script beside the interpreter. `python -m rea_video`
// always works and is the fallback for system or unusual virtual environments.
export function reaVideoCli(python) {
  if (typeof python !== "string" || !isAbsolute(python)) return
  const script = join(dirname(python), windows ? "rea-video.exe" : "rea-video")
  if (file(script, windows ? constants.R_OK : constants.X_OK)) return script
}

export function reaAnimationInfo(options = {}) {
  const pythonPath = runtime(options)
  const skillDir = reaVideoSkillDir()
  if (!isAbsolute(pythonPath))
    return { available:false, version:null, pythonPath, cliPath:null, command:"", fallback:"", skillDir,
      error:"Choose an absolute Python runtime path." }
  const local = probes({ home:homedir(), env:process.env, platform:process.platform, system:true })
  const installed = reaAnimationPackage(pythonPath,local)
  const cliPath = reaVideoCli(pythonPath)
  const fallback = quoteShell(pythonPath) + " -m rea_video"
  const command = cliPath ? quoteShell(cliPath) : fallback
  if (!installed)
    return { available:false, version:null, pythonPath, cliPath, command, fallback, skillDir,
      error:"Expected JuneYaooo/rea-video 0.1.0. Check the Python path in /rea-media." }
  const missing = ["ffmpeg","ffprobe"].filter(bin => !local.which(bin))
  if (missing.length)
    return { available:false, version:"0.1.0", pythonPath, cliPath, command, fallback, skillDir,
      error:"Missing " + missing.join(", ") + " from PATH." }
  return { available:true, version:"0.1.0", pythonPath, cliPath, command, fallback, skillDir }
}

// Shared by the session gates and sidebar. Never launch Python on selection.
let discovery
export function reaAnimationInstalled(options = {}) {
  const python = runtime(options)
  const path = process.env.PATH
  if (discovery?.python === python && discovery.path === path && discovery.until > Date.now()) return discovery.ready
  const ready = reaAnimationInfo({ ...options, pythonPath:python }).available
  discovery = { python, path, ready, until:Date.now()+5000 }
  return ready
}
