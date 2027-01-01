import { spawnSync } from "node:child_process"
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs"
import { homedir } from "node:os"
import { basename, dirname, isAbsolute, join } from "node:path"
import { clankerEnv } from "../env.mjs"

export const REA_VERSION = "7.2.0"
export const REA_SERVER_NAME = "rea"

let remembered

const nodeChecks = new Map()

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
  if (nodeChecks.has(nodePath)) return nodeChecks.get(nodePath)
  let available = false
  try {
    if (nodePath === process.execPath) available = nodeSupportsRea(process.versions.node)
    else if (existsSync(nodePath)) {
      const result = spawnSync(nodePath, ["-v"], { encoding: "utf8", timeout: 1500, windowsHide: true })
      available = result.status === 0 && nodeSupportsRea(result.stdout)
    }
  } catch {}
  nodeChecks.set(nodePath, available)
  return available
}

export function defaultReaCliPath() {
  const data = isAbsolute(process.env.XDG_DATA_HOME || "") ? process.env.XDG_DATA_HOME : join(homedir(), ".local/share")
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
    const cli = realpathSync(cliPath)
    if (!statSync(cli).isFile() || basename(cli) !== "rea.mjs" || basename(dirname(cli)) !== "scripts") return
    const root = dirname(dirname(cli))
    const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
    if (pkg?.name !== "rea-agents" || pkg.version !== REA_VERSION) return
    return { cliPath: cli, root, version: pkg.version }
  } catch {}
}

export function reaRuntime(settings = {}) {
  const cliPath = settings?.cliPath || clankerEnv("REA_CLI") || defaultReaCliPath()
  const pkg = installedPackage(cliPath)
  if (!pkg) return
  const explicitNode = settings?.nodePath || clankerEnv("REA_NODE")
  let nodePath
  if (explicitNode !== undefined && explicitNode !== "") {
    if (typeof explicitNode !== "string" || !isAbsolute(explicitNode) || !existsSync(explicitNode)) return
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

const catalogs = new Map()

function cachedCatalog(runtime) {
  const file = join(runtime.root, "dist", "mcp-catalog.json")
  let stat
  try { stat = statSync(file) } catch { return }
  const key = `${stat.mtimeMs}:${stat.size}`
  const previous = catalogs.get(file)
  if (previous?.key === key) return previous.catalog
  let catalog
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8"))
    if (parsed?.info?.name === "rea" && parsed.info.version === REA_VERSION &&
        typeof parsed.instructions === "string" && parsed.instructions.trim()) catalog = parsed
  } catch {}
  catalogs.set(file, { key, catalog })
  return catalog
}

// The upstream MCP server sends this same text in its initialize response.
export function reaServerInstructions(settings = {}) {
  const runtime = reaRuntime(settings)
  if (!runtime) return
  const catalog = cachedCatalog(runtime)
  return catalog?.instructions?.trim() || undefined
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
