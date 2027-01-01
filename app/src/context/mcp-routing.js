import { acpClient } from "./acpclients.js"
import { serviceName } from "./mcp-catalog.js"
import { CLANKER_ENGINE, CLANKER_MCP, LEGACY_MCP, LEGACY_ENGINE, canonicalEngine, isClankerMcp } from "./identity.js"
// Runtime reports are distinct from configured servers. In particular ACP's
// session/new accepts a list, but doesn't confirm individual connections.
export const isMediaServer = name => /^media-(local|copilot|gpt|gemini|qwen|other)$/.test(name)
export const isGithub = name => /^(?:github(?:[-_]mcp(?:[-_]server)?)?|mcp[-_]github)$/i.test(name)
export const isYoutubeMcp = name =>
  /^(?:(?:google[-_])?youtube(?:[-_](?:mcp(?:[-_]server)?|data|transcript|api))?|mcp[-_]youtube|yt(?:[-_]mcp)?)$/i.test(name)
export const isGoogleMcp = name => !isYoutubeMcp(name) &&
  /^(?:google(?:[-_](?:mcp(?:[-_]server)?|workspace|drive|mail|calendar|docs|sheets|slides|maps|cloud|analytics|search|photos|tasks|keep|contacts|chat|meet|ads|developer[-_]knowledge|notebooklm)(?:[-_]mcp(?:[-_]server)?)?)?|mcp[-_]google(?:[-_][a-z0-9_-]+)?|gdrive(?:[-_]mcp)?|gmail(?:[-_]mcp)?|gcal(?:[-_]mcp)?|gdocs(?:[-_]mcp)?|gsheets(?:[-_]mcp)?|gslides(?:[-_]mcp)?|gmaps(?:[-_]mcp)?|gcloud(?:[-_]mcp)?|gworkspace(?:[-_]mcp)?|workspace[-_]mcp|firebase(?:[-_]mcp)?|bigquery(?:[-_]mcp)?|notebooklm(?:[-_]mcp)?)$/i.test(name)

export function mcpScope(name) {
  if (typeof name !== "string" || !name) return undefined
  if (isGithub(name)) return "github"
  if (isYoutubeMcp(name)) return "youtube"
  if (isGoogleMcp(name)) return "google"
  return undefined
}
export const isOnRequestMcp = name => mcpScope(name) !== undefined
export const activeMcp = row => row.status === "connected" || row.status === "shared"

const LABELS = [
  [/^(?:acode|clanker)$/i, "Clanker-Code"],
  [/^rea$/i, "REA"],
  [/^(?:github(?:[-_]mcp(?:[-_]server)?)?|mcp[-_]github)$/i, "GitHub"],
  [/^(?:(?:google[-_])?youtube(?:[-_]mcp(?:[-_]server)?)?|mcp[-_]youtube|yt(?:[-_]mcp)?)$/i, "YouTube"],
  [/^(?:google(?:[-_]mcp(?:[-_]server)?)?|mcp[-_]google)$/i, "Google"],
  [/^(?:google[-_]workspace|gworkspace|workspace[-_]mcp)(?:[-_]mcp)?$/i, "Google Workspace"],
  [/^(?:google[-_]drive|gdrive)(?:[-_]mcp)?$/i, "Google Drive"],
  [/^(?:google[-_]mail|gmail)(?:[-_]mcp)?$/i, "Gmail"],
  [/^(?:google[-_]calendar|gcal)(?:[-_]mcp)?$/i, "Google Calendar"],
  [/^(?:google[-_]docs|gdocs)(?:[-_]mcp)?$/i, "Google Docs"],
  [/^(?:google[-_]sheets|gsheets)(?:[-_]mcp)?$/i, "Google Sheets"],
  [/^(?:google[-_]slides|gslides)(?:[-_]mcp)?$/i, "Google Slides"],
  [/^(?:google[-_]maps|gmaps)(?:[-_]mcp)?$/i, "Google Maps"],
  [/^(?:google[-_]cloud|gcloud)(?:[-_]mcp)?$/i, "Google Cloud"],
  [/^google[-_]analytics(?:[-_]mcp)?$/i, "Google Analytics"],
  [/^google[-_]developer[-_]knowledge(?:[-_]mcp)?$/i, "Google Developer Knowledge"],
  [/^firebase(?:[-_]mcp)?$/i, "Firebase"],
  [/^bigquery(?:[-_]mcp)?$/i, "BigQuery"],
  [/^notebooklm(?:[-_]mcp)?$/i, "NotebookLM"],
]

export function mcpLabel(name) {
  for (const [pattern, label] of LABELS) if (pattern.test(name)) return label
  return serviceName(name) ?? name
}

export function mcpScopeLabel(scopeOrName) {
  const scope = ["github", "google", "youtube"].includes(scopeOrName) ? scopeOrName : mcpScope(scopeOrName)
  if (scope === "github") return "GitHub"
  if (scope === "youtube") return "YouTube"
  if (scope === "google") return "Google"
  return mcpLabel(scopeOrName)
}

export function mcpMention(name) {
  const scope = mcpScope(name)
  if (scope === "github") return "@github"
  if (scope === "youtube") return "@youtube"
  if (scope === "google") {
    if (/^(?:gmail|google[-_]mail)/i.test(name)) return "@gmail or @google"
    if (/^(?:gdrive|google[-_]drive)/i.test(name)) return "@gdrive or @google"
    if (/^(?:gcal|google[-_]calendar)/i.test(name)) return "@gcal or @google"
    if (/^(?:gdocs|google[-_]docs)/i.test(name)) return "@gdocs or @google"
    if (/^(?:gsheets|google[-_]sheets)/i.test(name)) return "@gsheets or @google"
    if (/^(?:gslides|google[-_]slides)/i.test(name)) return "@gslides or @google"
    if (/^firebase/i.test(name)) return "@firebase or @google"
    if (/^bigquery/i.test(name)) return "@bigquery or @google"
    if (/^notebooklm/i.test(name)) return "@notebooklm or @google"
    return "@google"
  }
  return undefined
}

export const mcpStatus = {
  connected:"Connected", shared:"Shared", pending:"Connecting", failed:"Failed", "needs-auth":"Needs auth",
  disabled:"Off", unshared:"Not shared", unsupported:"Unsupported", missing:"Command missing",
  request:"On request", configured:"Configured", unavailable:"Unavailable",
}

const NEGATION = /\b(?:never|without|avoid|don['’]?t|do not|disable|stop)\b/i
const POLITE = /^(?:(?:please|can you|could you|would you)\s+)+/i
const firstLine = text => String(text).trimStart().split(/\r?\n/, 1)[0].slice(0, 512)

const GITHUB_MENTION = /^@github(?:\s|$)/i
const YOUTUBE_MENTION = /^@(?:youtube|yt)(?:\s|$)/i
const GOOGLE_MENTION = /^@(?:google(?:[-_](?:workspace|drive|mail|calendar|docs|sheets|slides|maps|cloud|analytics|mcp))?|gworkspace|gdrive|gmail|gcal|gdocs|gsheets|gslides|gmaps|gcloud|firebase|bigquery|notebooklm)(?:\s|$)/i

// Only direct instructions count. A repository URL, generated context, a
// question about a switch or a passing mention must not start this server.
export function githubRequest(text) {
  const first = firstLine(text)
  if (GITHUB_MENTION.test(first)) return true
  if (NEGATION.test(first)) return false
  const instruction = first.replace(/https?:\/\/\S+|\bgithub\.(?:com|io)\S*/gi, "").replace(POLITE, "")
  return /^(?:use|using|via|through|with|connect to)\s+(?:the\s+)?github\b/i.test(instruction) ||
    /^(?:create|open|list|check|find|publish|push|update|search|read|review|merge|close|comment)\b.{0,90}\bgithub\b/i.test(instruction)
}

export function youtubeRequest(text) {
  const first = firstLine(text)
  if (YOUTUBE_MENTION.test(first)) return true
  if (NEGATION.test(first)) return false
  const instruction = first.replace(/https?:\/\/\S+|\b(?:(?:www|m|music)\.)?youtube\.com\S*|\byoutu\.be\S*/gi, "").replace(POLITE, "")
  return /^(?:use|using|via|through|with|connect to)\s+(?:the\s+)?youtube\b/i.test(instruction) ||
    /^(?:search|find|list|check|get|read|fetch|watch|summarize|transcribe|transcript|upload|update|comment|open|show|browse|analyze|inspect)\b.{0,90}\byoutube\b/i.test(instruction)
}

const GOOGLE_NOUN = "(?:google(?:\\s+(?:workspace|drive|mail|calendar|docs|sheets|slides|maps|cloud|analytics|tasks|keep|contacts|meet|mcp))?|gdrive|gmail|gcal|gdocs|gsheets|gslides|gmaps|gcloud|firebase|bigquery|notebooklm)"
const GOOGLE_USE = new RegExp(`^(?:use|using|via|through|with|connect to)\\s+(?:the\\s+)?${GOOGLE_NOUN}\\b`, "i")
const GOOGLE_ACTION = new RegExp(`^(?:create|open|list|check|find|send|draft|read|search|update|edit|share|schedule|upload|download|query|deploy|export|summarize|show|fetch)\\b.{0,90}\\b${GOOGLE_NOUN}\\b`, "i")

export function googleRequest(text) {
  const first = firstLine(text)
  if (GOOGLE_MENTION.test(first)) return true
  if (NEGATION.test(first)) return false
  const instruction = first
    .replace(/https?:\/\/\S+|\b(?:docs|drive|mail|calendar|sheets|slides|maps|console\.cloud|firebase|notebooklm|workspace)\.google\.com\S*/gi, "")
    .replace(POLITE, "")
  return GOOGLE_USE.test(instruction) || GOOGLE_ACTION.test(instruction)
}

export function mcpRequests(text, hasPastes = false) {
  const first = firstLine(text)
  const scopes = []
  if (hasPastes ? GITHUB_MENTION.test(first) : githubRequest(text)) scopes.push("github")
  if (hasPastes ? GOOGLE_MENTION.test(first) : googleRequest(text)) scopes.push("google")
  if (hasPastes ? YOUTUBE_MENTION.test(first) : youtubeRequest(text)) scopes.push("youtube")
  return scopes
}

// Only deferred grants require a temporary adapter and a restart after the turn.
export function requestedMcpScopes(rows, text, hasPastes) {
  return mcpRequests(text, hasPastes).filter(scope =>
    rows.some(row => row.managed && row.onRequest && row.access === "enabled" && mcpScope(row.name) === scope))
}

export function normalizeScopes(requested) {
  if (requested === true) return new Set(["github"])
  if (requested instanceof Set) return new Set([...requested].filter(Boolean))
  if (Array.isArray(requested)) return new Set(requested.filter(Boolean))
  return new Set()
}

export function sameScopes(a, b) {
  const left = [...normalizeScopes(a)].sort()
  const right = [...normalizeScopes(b)].sort()
  return left.length === right.length && left.every((value, index) => value === right[index])
}

const defaultHarnesses = new Set([CLANKER_ENGINE, "claude", "dsh", "codex", "opencode"])

export function mcpByDefault(config, engine, media = false) {
  engine = canonicalEngine(engine)
  const saved = engine === CLANKER_ENGINE ? config.clankerMcp ?? config.acodeMcp : config[engine+"Mcp"]
  const initial = media ? engine === "claude" || engine === "dsh" : defaultHarnesses.has(engine) || !!acpClient(engine)
  return (saved ?? initial) === true
}

function accessChoices(config, engine) {
  const key = canonicalEngine(engine)
  const choices = config.mcpAccess?.[key]
  const older = key === CLANKER_ENGINE && config.mcpAccess?.[LEGACY_ENGINE]
  return older ? { ...older, ...choices } : choices
}

export function mcpAccess(config, engine, name, disabled) {
  if (disabled) return "disabled"
  const overrides = accessChoices(config, engine)
  if (overrides && Object.hasOwn(overrides, name)) {
    const choice = overrides[name]
    return choice === true || choice === "startup" || (choice === "request" && isOnRequestMcp(name)) ? "enabled" : "disabled"
  }
  return mcpByDefault(config,engine,isMediaServer(name)) ? "enabled" : "unshared"
}

const SCOPE_ORDER = { github: 3, google: 2, youtube: 1 }

// Never put command lines, environment, URLs, credentials or raw server
// responses in the store, a web projection, or the selectable rows.
export function mcpRows(configured, reported = []) {
  const rows = new Map(configured.map(row => [row.name, row]))
  for (const {name,status,scope} of reported) {
    if (!name || isClankerMcp(name)) continue
    const saved = rows.get(name)
    rows.set(name, { ...saved, name, status:status || "pending", scope:saved?.scope || scope })
  }
  const rank = row => activeMcp(row) ? 0 : 1
  const scopeRank = name => SCOPE_ORDER[mcpScope(name)] ?? 0
  return [...rows.values()].sort((a,b) => rank(a)-rank(b) ||
    scopeRank(b.name)-scopeRank(a.name) || a.name.localeCompare(b.name))
}

export function mcpSummary(servers = []) {
  const active = servers.filter(activeMcp).length
  const failed = servers.filter(s => ["failed","needs-auth","missing"].includes(s.status)).length
  return {active,failed,total:servers.length, label:active+"/"+servers.length+(failed ? " · "+failed+(failed===1 ? " needs attention" : " need attention") : "")}
}

// Nothing about the current Git checkout determines which servers are
// available. Native CLI settings stay with their respective harnesses.
export function mcpPlan(servers, config, engine, requested, resolveCommand, media) {
  const activeScopes = normalizeScopes(requested)
  const rows = [], entries = Object.create(null)
  for (const [name,entry] of Object.entries(servers)) {
    if (!name || RESERVED_MCP_NAMES.has(name)) continue
    const {disabled = false, enabled, ...server} = entry ?? {}
    const locked = !!disabled || enabled === false
    const access = mcpAccess(config,engine,name,locked)
    // The old "Allow on request" control saved true for scoped servers.
    // Preserve those grants. An explicit "startup" opts into persistent use.
    const choice = accessChoices(config, engine)?.[name]
    const onRequest = isOnRequestMcp(name) && (choice === true || choice === "request")
    const row = {name, managed:true, scope:"Clanker-Code", locked, access, onRequest, status:access}
    rows.push(row)
    if (access !== "enabled") continue
    if (isMediaServer(name) && name !== media) { row.status="request"; row.media=true; continue }
    if (onRequest && !activeScopes.has(mcpScope(name))) { row.status="request"; continue }
    const stdio = (server.type ?? "stdio") === "stdio"
    if (stdio ? typeof server.command !== "string" || !server.command.trim() :
      typeof server.url !== "string" || !server.url.trim()) {
      row.status = "unsupported"
      continue
    }
    row.status = "configured"
    if (engine === "claude" && !media) {
      entries[name] = server
      continue
    }
    const pairs = obj => Object.entries(obj ?? {}).map(([name,value])=>({name,value:String(value)}))
    if (stdio) {
      const command = resolveCommand(server.command)
      if (!command) {row.status="missing";continue}
      entries[name] = {name,command,args:server.args ?? [],env:pairs(server.env)}
    } else if (server.type === "http" || (server.type === "sse" && !media)) {
      entries[name] = {type:server.type,name,url:server.url,headers:pairs(server.headers)}
    } else row.status = "unsupported"
  }
  return {rows:mcpRows(rows),entries}
}

export function acpMcpServers(servers, capabilities) {
  return servers.filter(({type}) => (type !== "http" && type !== "sse") || capabilities?.[type] === true)
}

export function acpMcpRows(rows, offered, accepted = false) {
  const names = new Set(offered.map(server => server.name))
  return mcpRows(rows.map(row => row.status !== "configured" ? row :
    {...row, status:!names.has(row.name) ? "unsupported" : accepted ? "shared" : "pending"}))
}

const RESERVED_MCP_NAMES = new Set([CLANKER_MCP, LEGACY_MCP, ...Object.getOwnPropertyNames(Object.prototype)])
export function validMcpName(name) {
  return typeof name === "string" && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/.test(name) && !RESERVED_MCP_NAMES.has(name)
}

/** Normalize Gemini CLI (`settings.json`) and Google Antigravity (`mcp_config.json`) `mcpServers` entries. */
export function parseGeminiMcpConfig(json) {
  const section = json?.mcpServers
  if (!section || typeof section !== "object" || Array.isArray(section)) return {}
  const out = Object.create(null)
  for (const [name, value] of Object.entries(section)) {
    if (!validMcpName(name) || !value || typeof value !== "object" || Array.isArray(value)) continue
    const disabled = value.disabled === true || value.enabled === false ? true : undefined
    if (typeof value.command === "string" && value.command.trim()) {
      out[name] = {
        command: value.command.trim(),
        ...(Array.isArray(value.args) ? { args: value.args.map(String) } : {}),
        ...(value.env && typeof value.env === "object" && !Array.isArray(value.env) ? { env: value.env } : {}),
        ...(disabled ? { disabled } : {}),
      }
      continue
    }
    const url = [value.httpUrl, value.serverUrl, value.url].find(item => typeof item === "string" && item.trim())
    if (url) {
      out[name] = {
        type: value.type === "sse" ? "sse" : "http",
        url: url.trim(),
        ...(value.headers && typeof value.headers === "object" && !Array.isArray(value.headers) ? { headers: value.headers } : {}),
        ...(disabled ? { disabled } : {}),
      }
    }
  }
  return out
}
