
import { existsSync, readFileSync, rmSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { config, saveConfig } from "./config"
import { log } from "./log"
import { authFile, readAuthFile, writeAuthEntries } from "./auth"
import { dataDir } from "./paths"
import { harnessHome } from "./harnesshome"
import { applyPersonalSeed } from "./personal"
import { findBinary } from "./platform"
import { CLANKER_ENGINE, canonicalEngine } from "./identity"
import { presetReaSettings } from "./setupchoices.js"
import { isMediaServer, mcpPlan, mcpRows, parseGeminiMcpConfig, validMcpName } from "./mcp-routing.js"
import { REA_SERVER_NAME, reaMcpServer } from "../../tools/rea/server.js"
export { parseGeminiMcpConfig, validMcpName }

// ---------------------------------------------------------------------------
// Clanker-Code's own MCP servers live in its secrets file (auth.ts, auth.json; server env often holds tokens):
//   "mcp:<name>": { "type": "mcp", "server": { command, args, env } | { type, url, headers }, "disabled": true? }
// The server part has Claude Code's mcpServers shape. A disabled entry is never offered.
// an Clanker-Code server overrides a same-named one from ~/.claude.json. Project `.mcp.json`, plugin and claude.ai
// servers still load as Claude Code decides (and approves) them.
// Use /connect to import servers from Claude Code and opencode explicitly.
// ---------------------------------------------------------------------------



/** The file to edit MCP servers in. */
export const mcpFile = authFile
const PREFIX = "mcp:"
const isMcp = (id        , value     ) => id.startsWith(PREFIX) && value?.type === "mcp"

function read()                        {
  migrate()
  const out = Object.create(null)
  for (const [id, value] of Object.entries     (readAuthFile()))
    if (isMcp(id, value) && value.server && typeof value.server === "object") out[id.slice(PREFIX.length)] = { ...value.server, ...(value.disabled ? { disabled: true } : {}) }
  return out
}

function write(servers                       ) {
  writeAuthEntries(
    isMcp,
    Object.fromEntries(
      Object.entries(servers).map(([name, { disabled, ...server }]) => [PREFIX + name, { type: "mcp", server, ...(disabled ? { disabled: true } : {}) }]),
    ),
  )
}

// v3.1.0 kept them in a separate mcp.json: fold it into auth.json once.
const OLD_FILE = path.join(dataDir, "mcp.json")
let migrated = false
function migrate() {
  if (migrated) return
  migrated = true
  if (!existsSync(OLD_FILE)) return
  try {
    // The old file wins over auth.json: it was the one edited (e.g. a token pasted in after the move).
    const merged                        = JSON.parse(readFileSync(OLD_FILE, "utf8")).mcpServers ?? {}
    if (Object.keys(merged).length) {
      const existing                      = Object.fromEntries(Object.entries(readAuthFile()).filter(([id, value]) => isMcp(id, value)))
      writeAuthEntries(isMcp, {
        ...existing,
        ...Object.fromEntries(Object.entries(merged).map(([name, { disabled, ...server }]) => [PREFIX + name, { type: "mcp", server, ...(disabled ? { disabled: true } : {}) }])),
      })
    }
    rmSync(OLD_FILE)
    log("mcp.json moved into auth.json")
  } catch (error) {
    log("mcp.json migration failed", error)
  }
}

/** Make sure the secrets file exists (so it can be opened in an editor). */
export function ensureMcpFile() {
  if (!existsSync(authFile)) write({})
}

const home = (...parts          ) => path.join(os.homedir(), ...parts)

/** Claude Code's user-scope servers (~/.claude.json → mcpServers). */
function claudeServers()                        {
  try {
    const file = process.env.CLAUDE_CONFIG_DIR ? path.join(process.env.CLAUDE_CONFIG_DIR, ".claude.json") : home(".claude.json")
    return JSON.parse(readFileSync(file, "utf8")).mcpServers ?? {}
  } catch {
    return {}
  }
}

/** opencode's servers (`mcp` or `mcp.servers`; local = command list + environment, remote = url + headers). */
function opencodeServers()                        {
  const dir = path.join(process.env.XDG_CONFIG_HOME ?? home(".config"), "opencode")
  for (const file of ["opencode.json", "opencode.jsonc"]) {
    try {
      const json = JSON.parse(readFileSync(path.join(dir, file), "utf8").replace(/^\s*\/\/.*$/gm, ""))
      const section = json.mcp?.servers ?? json.mcp ?? {}
      const out                        = {}
      for (const [name, value] of Object.entries     (section)) {
        if (value?.type === "local" && Array.isArray(value.command) && value.command.length) {
          out[name] = { command: value.command[0], args: value.command.slice(1), env: value.environment, disabled: value.enabled === false || undefined }
        } else if (value?.type === "remote" && typeof value.url === "string") {
          out[name] = { type: "http", url: value.url, headers: value.headers, disabled: value.enabled === false || undefined }
        }
      }
      return out
    } catch {}
  }
  return {}
}

function geminiServers() {
  const out = Object.create(null)
  const files = [
    path.join(harnessHome("antigravity"), "settings.json"),
    path.join(harnessHome("antigravity"), "mcp_config.json"),
    ...(process.env.GEMINI_HOME ? [path.join(process.env.GEMINI_HOME, "settings.json")] : []),
    home(".gemini", "settings.json"),
    home(".gemini", "antigravity", "mcp_config.json"),
  ]
  for (const file of files) {
    try {
      const parsed = parseGeminiMcpConfig(JSON.parse(readFileSync(file, "utf8")))
      for (const [name, entry] of Object.entries(parsed)) {
        if (!out[name]) out[name] = entry
      }
    } catch {}
  }
  return out
}

/** Add a managed MCP server entry inside Clanker-Code's 0600 auth.json store. */
export function saveMcpServer(name, server) {
  if (!validMcpName(name)) throw new Error("Invalid MCP server name.")
  if (!server || typeof server !== "object") throw new Error("Invalid MCP server configuration.")
  const servers = read()
  if (Object.hasOwn(servers,name)) throw new Error("That server already exists. Edit it in the local MCP file.")
  servers[name] = server
  write(servers)
}

/** Explicit import from /connect or /mcp-settings. Starting an unrelated harness must not copy or run another client’s servers. */
export function importMcp(source) {
  const incoming = source === "claude"
    ? claudeServers()
    : source === "opencode"
      ? opencodeServers()
      : source === "gemini" || source === "antigravity"
        ? geminiServers()
        : {}
  const servers = read()
  let added = 0
  for (const [name, entry] of Object.entries(incoming)) {
    if (servers[name]) continue
    servers[name] = entry
    added++
  }
  if (added) write(servers)
  config.mcpImported = new Date().toISOString()
  saveConfig()
  log("imported mcp servers", added)
  return added
}

export function mediaConnection(engine = "claude", name) {
  if (!isMediaServer(name)) return
  const server = read()[name]
  if (!server) return
  const {entries,rows} = mcpPlan({[name]:server},config,engine,false,resolveCommand,name)
  if (["missing","unsupported"].includes(rows[0]?.status)) throw Error("Check the configured media server command or transport in /mcps.")
  return entries[name]
}

const resolveCommand = name => path.isAbsolute(name)
  ? existsSync(name) ? name : undefined
  : findBinary(name,{refresh:true})

export function sessionMcpPlan(engine = "claude", requested = false, sessionId) {
  engine = canonicalEngine(engine)
  applyPersonalSeed()
  const plan = mcpPlan(read(), config, engine, requested, resolveCommand)
  const settings = presetReaSettings(config, sessionId)
  const rea = settings?.enabled === true
    ? reaMcpServer(settings, { hotCold: engine === CLANKER_ENGINE })
    : undefined
  if (settings?.enabled !== true) return plan
  if (!rea) {
    // Surface a selected, missing runtime instead of reporting an empty
    // server list or silently using a different server with the same name.
    delete plan.entries[REA_SERVER_NAME]
    plan.rows = mcpRows([...plan.rows.filter(row => row.name !== REA_SERVER_NAME),
      { name:REA_SERVER_NAME, managed:true, scope:"REA", access:"enabled", status:"missing", rea:true }])
    return plan
  }
  if (engine === "claude") {
    plan.entries[REA_SERVER_NAME] = { type: "stdio", command: rea.command, args: rea.args, env: rea.env }
  } else {
    plan.entries[REA_SERVER_NAME] = {
      name: REA_SERVER_NAME,
      command: rea.command,
      args: rea.args,
      env: Object.entries(rea.env).map(([name, value]) => ({ name, value })),
    }
  }
  plan.rows = mcpRows([
    ...plan.rows.filter(row => row.name !== REA_SERVER_NAME),
    { name: REA_SERVER_NAME, managed: true, scope: "REA", locked: false, access: "enabled", onRequest: false, status: "configured", rea: true },
  ])
  return plan
}
