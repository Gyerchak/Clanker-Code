import { spawnSync } from "node:child_process"
import { accessSync, constants, readFileSync, realpathSync, statSync } from "node:fs"
import { homedir } from "node:os"
import { basename, dirname, isAbsolute, join } from "node:path"
import { clankerEnv } from "../env.mjs"

export const REA_VERSION = "7.2.0"
export const REA_SERVER_NAME = "rea"

let remembered

// Settings, startup and the prompt builder share discovery. A path alone
// cannot identify a runtime after an upgrade or a virtual environment move.
const nodeChecks = new Map()
const metadata = new Map()

function signature(stat) {
  return [stat.dev, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join("/")
}

function remember(cache, key, value) {
  if (!cache.has(key) && cache.size >= 24) cache.delete(cache.keys().next().value)
  cache.set(key, value)
}

function packageData(file, select) {
  try {
    const stat = statSync(file)
    if (!stat.isFile() || stat.size > 2 * 1024 * 1024) return
    const key = signature(stat)
    const previous = metadata.get(file)
    if (previous?.key === key) return previous.value
    const value = select(JSON.parse(readFileSync(file, "utf8")))
    remember(metadata, file, { key, value })
    return value
  } catch { metadata.delete(file) }
}

function nodeVersion(version) {
  return String(version ?? "").trim().replace(/^v/, "").match(/^(\d+)\.(\d+)\.(\d+)/)?.slice(1).map(Number)
}

export function nodeSupportsRea(version) {
  const parts = nodeVersion(version)
  if (!parts) return false
  const [major, minor, patch] = parts
  if (major === 22) return minor > 23 || (minor === 23 && patch >= 4)
  if (major === 24) return minor > 22 || (minor === 22 && patch >= 1)
  return major > 26 || (major === 26 && (minor > 12 || (minor === 12 && patch >= 1)))
}

function nodeAvailable(nodePath) {
  if (typeof nodePath !== "string" || !isAbsolute(nodePath)) return false
  try {
    const stat = statSync(nodePath)
    if (!stat.isFile()) return false
    const key = signature(stat)
    const previous = nodeChecks.get(nodePath)
    if (previous?.key === key) return previous.available
    accessSync(nodePath, process.platform === "win32" ? constants.R_OK : constants.X_OK)
    let available
    if (nodePath === process.execPath) available = nodeSupportsRea(process.versions.node)
    else {
      const result = spawnSync(nodePath, ["-v"], {
        encoding:"utf8", timeout:1500, maxBuffer:4096, windowsHide:true, stdio:["ignore","pipe","ignore"],
        env:{ PATH:process.env.PATH, SystemRoot:process.env.SystemRoot },
      })
      if (result.status !== 0) return false
      available = nodeSupportsRea(result.stdout)
    }
    remember(nodeChecks, nodePath, { key, available })
    return available
  } catch { nodeChecks.delete(nodePath); return false }
}

export function defaultReaCliPath(env = process.env) {
  const data = isAbsolute(env.XDG_DATA_HOME || "") ? env.XDG_DATA_HOME : join(env.HOME || env.USERPROFILE || homedir(), ".local/share")
  return join(data, "clanker-code/tools/rea/node_modules/rea-agents/scripts/rea.mjs")
}

// Keep the exact runtime validated by reaStatus() so the MCP server uses the
// same Node executable that passed its version check.
export function rememberReaRuntime(runtime) {
  if (typeof runtime?.cliPath === "string" && typeof runtime?.nodePath === "string") {
    remembered = { cliPath: runtime.cliPath, nodePath: runtime.nodePath }
  }
}

function installedPackage(cliPath) {
  if (typeof cliPath !== "string" || !isAbsolute(cliPath)) return
  try {
    const cli = realpathSync.native(cliPath)
    if (!statSync(cli).isFile() || basename(cli) !== "rea.mjs" || basename(dirname(cli)) !== "scripts") return
    const root = dirname(dirname(cli))
    const version = packageData(join(root, "package.json"), pkg => pkg?.name === "rea-agents" && pkg.version)
    if (version === REA_VERSION) return { cliPath: cli, root, version }
  } catch {}
}

export function reaRuntime(settings = {}, env = process.env) {
  if (settings?.needsCheck) return
  const cliPath = settings?.cliPath || clankerEnv("REA_CLI", env) || defaultReaCliPath(env)
  const pkg = installedPackage(cliPath)
  if (!pkg) return
  const explicitNode = settings?.nodePath || clankerEnv("REA_NODE", env)
  let nodePath
  if (explicitNode !== undefined && explicitNode !== "") {
    if (!nodeAvailable(explicitNode)) return
    nodePath = explicitNode
  } else if (remembered?.cliPath === pkg.cliPath && nodeAvailable(remembered.nodePath)) {
    nodePath = remembered.nodePath
  } else {
    nodePath = [...new Set([process.execPath, "/usr/bin/node", "/usr/local/bin/node"])].find(nodeAvailable)
  }
  if (!nodePath) return
  return { ...pkg, nodePath }
}

export function reaServerAvailable(settings = {}) {
  return !!reaRuntime(settings)
}

export function reaSkillPath(runtime) {
  if (!runtime?.root) return
  const skill = join(runtime.root, "skills", "reverse-engineer-anything", "SKILL.md")
  try {
    if (statSync(skill).isFile() && realpathSync.native(skill) === skill) return skill
  } catch {}
}

// The upstream MCP server sends this same text in its initialize response.
export function reaServerInstructions(settings = {}) {
  const runtime = reaRuntime(settings)
  if (!runtime) return
  return packageData(join(runtime.root, "dist", "mcp-catalog.json"), parsed => {
    if (parsed?.info?.name === "rea" && parsed.info.version === REA_VERSION &&
        typeof parsed.instructions === "string" && parsed.instructions.trim()) return parsed.instructions
  })
}

// A stdio MCP server is spawned exactly like standalone rea-agents: the
// session working directory and the user's environment reach the process.
// The built-in Clanker-Code harness asks upstream REA for its own hot/cold
// catalog so all tools stay discoverable without sending every schema upfront.
export function reaMcpServer(settings = {}, { hotCold = false, env = process.env } = {}) {
  const runtime = reaRuntime(settings)
  if (!runtime) return
  const childEnv = {}
  for (const [name, value] of Object.entries(env ?? {})) if (typeof value === "string") childEnv[name] = value
  if (hotCold && !childEnv.REA_MCP_TOOL_CATALOG_PROFILE) childEnv.REA_MCP_TOOL_CATALOG_PROFILE = "hot-cold"
  return {
    name: REA_SERVER_NAME,
    command: runtime.nodePath,
    args: [runtime.cliPath, "mcp"],
    env: childEnv,
  }
}
