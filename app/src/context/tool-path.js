import { createHash, randomUUID } from "node:crypto"
import { chmodSync, constants, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import { delimiter, dirname, isAbsolute, join } from "node:path"
import { homedir } from "node:os"
import { clankerEnv } from "../../tools/env.mjs"
import { reaRuntime } from "../../tools/rea/server.js"
import { file } from "../../tools/setup/probes.mjs"

const windows = process.platform === "win32"
const executable = windows ? constants.R_OK : constants.X_OK
const inheritedPath = "_CLANKER_MANAGED_TOOL_PATH"

function absolutePath(value) {
  return typeof value === "string" && !/[\r\n\0]/.test(value) && isAbsolute(value)
}

function pathEntry(value) {
  return absolutePath(value) && !value.includes(delimiter)
}

function dataDirectory(env) {
  const home = env.HOME || env.USERPROFILE || homedir()
  const share = isAbsolute(env.XDG_DATA_HOME || "") ? env.XDG_DATA_HOME : join(home, ".local/share")
  return join(share, "clanker-code")
}

function mediaDirectory(settings, env) {
  const python = settings?.reaAnimation?.pythonPath || clankerEnv("REA_ANIMATION_PYTHON", env) ||
    join(dataDirectory(env), "tools/rea-animation/.venv", windows ? "Scripts/python.exe" : "bin/python")
  if (!absolutePath(python)) return
  const dir = dirname(python)
  if (!pathEntry(dir) || !file(python, executable)) return
  const names = windows ? ["rea-video.exe", "videomd.exe"] : ["rea-video", "videomd"]
  if (names.some(name => file(join(dir, name), executable))) return dir
}

function quotePosix(value) {
  return "'" + value.replaceAll("'", "'\\''") + "'"
}

function quoteWindows(value) {
  return '"' + value.replaceAll("%", "%%") + '"'
}

function writeLauncher(path, text) {
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (stat?.isFile() && (windows || (stat.mode & 0o100)) && readFileSync(path, "utf8") === text) return

  const temporary = path + "." + randomUUID() + ".tmp"
  try {
    writeFileSync(temporary, text, { flag: "wx", mode: 0o755 })
    if (!windows) chmodSync(temporary, 0o755)
    renameSync(temporary, path)
  } finally {
    rmSync(temporary, { force: true })
  }
}

// Pin the same Node and CLI paths as MCP. Use a directory per launcher
// configuration so a different window cannot overwrite an active launcher.
export function writeToolShims(settings = {}, env = process.env) {
  if (settings?.rea?.needsCheck === true) return
  const cliPath = settings?.rea?.cliPath || clankerEnv("REA_CLI", env) ||
    join(dataDirectory(env), "tools/rea/node_modules/rea-agents/scripts/rea.mjs")
  const nodePath = settings?.rea?.nodePath || clankerEnv("REA_NODE", env)
  if (!absolutePath(cliPath) || (nodePath && !absolutePath(nodePath))) return
  const runtime = reaRuntime({ cliPath, nodePath }, env)
  if (!runtime || !absolutePath(runtime.cliPath) || !absolutePath(runtime.nodePath)) return

  const quote = windows ? quoteWindows : quotePosix
  const command = quote(runtime.nodePath) + " " + quote(runtime.cliPath)
  const text = windows
    ? "@echo off\r\nsetlocal DisableDelayedExpansion\r\n" + command + " %*\r\n"
    : "#!/bin/sh\nexec " + command + ' "$@"\n'
  const id = createHash("sha256").update(text).digest("hex").slice(0, 24)
  const dir = join(dataDirectory(env), "tools/bin", id)
  if (!pathEntry(dir)) return
  try {
    mkdirSync(dir, { recursive: true, mode: 0o755 })
    const names = windows ? ["rea.cmd", "rea-agents.cmd"] : ["rea", "rea-agents"]
    for (const name of names) writeLauncher(join(dir, name), text)
    return dir
  } catch {}
}

function previousEntries(env) {
  try {
    const entries = JSON.parse(env[inheritedPath])
    if (Array.isArray(entries) && entries.length <= 2 && entries.every(pathEntry)) return entries
  } catch {}
  return []
}

// Carry ownership to future Clanker-Code processes via the environment.
// Keep duplicate and empty user entries, including the POSIX cwd entries.
export function syncToolPath(settings = {}, env = process.env) {
  const key = windows ? Object.keys(env).find(key => key.toLowerCase() === "path") ?? "PATH" :
    Object.hasOwn(env, "PATH") ? "PATH" : Object.hasOwn(env, "Path") ? "Path" : "PATH"
  const current = env[key]
  const parts = typeof current === "string" ? current.split(delimiter) : []
  const normalize = value => windows ? value.toLowerCase() : value
  for (const previous of previousEntries(env)) {
    const index = parts.findLastIndex(part => normalize(part) === normalize(previous))
    if (index >= 0) parts.splice(index, 1)
  }

  const known = new Set(parts.map(normalize))
  const additions = []
  for (const dir of [writeToolShims(settings, env), mediaDirectory(settings, env)]) {
    if (!dir || known.has(normalize(dir))) continue
    known.add(normalize(dir))
    additions.push(dir)
  }

  const next = [...parts, ...additions]
  if (!next.length) delete env[key]
  else {
    const value = next.join(delimiter)
    if (value !== current) env[key] = value
  }
  if (additions.length) env[inheritedPath] = JSON.stringify(additions)
  else delete env[inheritedPath]
  return additions
}
