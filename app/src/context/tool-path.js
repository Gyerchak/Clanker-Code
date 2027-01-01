import { chmodSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { basename, delimiter, dirname, isAbsolute, join } from "node:path"
import { homedir } from "node:os"
import { reaRuntime } from "../../tools/rea/server.js"

const windows = process.platform === "win32"
const managed = new WeakMap()

function envValue(env, name) {
  return env[`CLANKER_${name}`] ?? env[`CCODE_${name}`] ?? env[`ACODE_${name}`]
}

function cleanDirectory(value) {
  return typeof value === "string" && value && !/[\r\n\0]/.test(value) && isAbsolute(value) ? value : undefined
}

function dataDirectory(env) {
  const home = env.HOME || env.USERPROFILE || homedir()
  const share = isAbsolute(env.XDG_DATA_HOME || "") ? env.XDG_DATA_HOME : join(home, ".local/share")
  return join(share, "clanker-code")
}

function reaCliPath(settings, env) {
  return settings?.rea?.cliPath || envValue(env, "REA_CLI") ||
    join(dataDirectory(env), "tools/rea/node_modules/rea-agents/scripts/rea.mjs")
}

function mediaPythonPath(settings, env) {
  return settings?.reaAnimation?.pythonPath || envValue(env, "REA_ANIMATION_PYTHON") ||
    join(dataDirectory(env), "tools/rea-animation/.venv", windows ? "Scripts/python.exe" : "bin/python")
}

function shimDirectory(env) {
  return join(dataDirectory(env), "tools", "bin")
}

// Bin folders that make the installed REA and REA-Media commands resolve by
// their upstream names without replacing the user's existing PATH entries.
export function toolPathDirs(settings = {}, env = process.env) {
  const dirs = [shimDirectory(env)]
  const pythonPath = mediaPythonPath(settings, env)
  if (cleanDirectory(pythonPath)) dirs.push(dirname(pythonPath))
  const seen = new Set()
  const result = []
  for (const dir of dirs) {
    if (!cleanDirectory(dir)) continue
    const key = windows ? dir.toLowerCase() : dir
    if (seen.has(key)) continue
    seen.add(key)
    result.push(dir)
  }
  return result
}

function quotePosix(value) {
  return "'" + value.replaceAll("'", "'\\''") + "'"
}

function quoteWindows(value) {
  return '"' + value.replaceAll('"', '""') + '"'
}

function writeFile(file, text) {
  let current
  try {
    const stat = lstatSync(file)
    if (!stat.isFile() || stat.isSymbolicLink()) rmSync(file, { force: true })
    else current = readFileSync(file, "utf8")
  } catch {}
  if (current === text) {
    if (!windows) try { chmodSync(file, 0o755) } catch {}
    return
  }
  writeFileSync(file, text, { mode: 0o755 })
  if (!windows) chmodSync(file, 0o755)
}

// The upstream npm bin file uses `#!/usr/bin/env node`, which may select an
// unsupported Node from the user's PATH. Small managed launchers pin the
// validated Node runtime instead and expose rea/rea-agents by name.
export function writeToolShims(settings = {}, env = process.env) {
  const nodeSetting = settings?.rea?.nodePath || envValue(env, "REA_NODE")
  const runtime = reaRuntime({ cliPath: reaCliPath(settings, env), nodePath: nodeSetting })
  if (!runtime || !cleanDirectory(runtime.cliPath) || !cleanDirectory(runtime.nodePath)) return
  const dir = shimDirectory(env)
  try {
    mkdirSync(dir, { recursive: true, mode: 0o755 })
    const entries = windows
      ? [["rea.cmd", "@echo off\r\n" + quoteWindows(runtime.nodePath) + " " + quoteWindows(runtime.cliPath) + " %*\r\n"],
         ["rea-agents.cmd", "@echo off\r\n" + quoteWindows(runtime.nodePath) + " " + quoteWindows(runtime.cliPath) + " %*\r\n"]]
      : [["rea", "#!/bin/sh\nexec " + quotePosix(runtime.nodePath) + " " + quotePosix(runtime.cliPath) + " \"$@\"\n"],
         ["rea-agents", "#!/bin/sh\nexec " + quotePosix(runtime.nodePath) + " " + quotePosix(runtime.cliPath) + " \"$@\"\n"]]
    for (const [name, text] of entries) writeFile(join(dir, name), text)
    return dir
  } catch {
    return
  }
}

// Append the tool folders after the existing PATH, tracking what this process
// added so a runtime path change replaces only its own entries. Mutates the
// supplied environment object (process.env by default) for child processes.
export function applyToolPath(settings = {}, env = process.env) {
  const key = Object.hasOwn(env, "PATH") ? "PATH" : Object.hasOwn(env, "Path") ? "Path" : "PATH"
  const current = typeof env[key] === "string" ? env[key] : ""
  const parts = current.split(delimiter).filter(Boolean)
  const normalize = value => windows ? value.toLowerCase() : value
  const previous = new Set((managed.get(env) ?? []).map(normalize))
  const base = parts.filter(part => !previous.has(normalize(part)))
  const known = new Set(base.map(normalize))
  const additions = toolPathDirs(settings, env).filter(dir => !known.has(normalize(dir)))
  const next = [...base, ...additions].join(delimiter)
  if (next !== current) env[key] = next
  managed.set(env, additions)
  return additions
}

// Refresh both the managed command shims and the process PATH. Safe to call
// on startup and whenever runtime path settings change.
export function syncToolPath(settings = {}, env = process.env) {
  writeToolShims(settings, env)
  return applyToolPath(settings, env)
}
