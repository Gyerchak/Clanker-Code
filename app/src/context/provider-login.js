import { execFile } from "node:child_process"
import { readFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { createSignal } from "solid-js"
import { claudeExecutable } from "./claudesdk"
import { harnessHome } from "./harnesshome"
import { harnessTick } from "./harnesses"
import { findBinary, spawnOptions } from "./platform"
import { directProviderReady, harnessStatus, providers } from "./providers"

const [loginRevision, setLoginRevision] = createSignal(0)
let nativeCheck

export function refreshProviderLogin() {
  nativeCheck = undefined
  setLoginRevision(revision => revision + 1)
}

function readJSON(file) {
  try { return JSON.parse(readFileSync(file, "utf8")) } catch { return undefined }
}

function statusOutput(file, args, vars) {
  if (!file) return Promise.resolve("")
  return new Promise(resolve => {
    execFile(file, args, {
      ...spawnOptions(file), env: { ...process.env, ...vars }, encoding: "utf8", timeout: 5000,
    }, (_, stdout, stderr) => resolve((stdout || stderr).trim()))
  })
}

function codexCredentials(file) {
  const auth = readJSON(file)
  return !!(auth?.OPENAI_API_KEY || auth?.tokens?.access_token)
}

function hasOpenCodeCredentials(env, home) {
  const file = path.join(env.XDG_DATA_HOME || path.join(home, ".local", "share"), "opencode", "auth.json")
  return Object.values(readJSON(file) ?? {}).some(entry => entry?.type === "api" && entry.key ||
    entry?.type === "oauth" && (entry.access || entry.refresh) || entry?.type === "wellknown" && entry.token)
}

// Saved credentials suppress the first-run hint, but they do not prove
// a login is still active. Never pass credential objects to a view.
function savedConnections() {
  const env = process.env
  const home = os.homedir()
  const claudeDir = env.CLAUDE_CONFIG_DIR || path.join(home, ".claude")
  const claude = readJSON(path.join(claudeDir, ".credentials.json"))?.claudeAiOauth
  const globalCodex = env.CODEX_HOME || path.join(home, ".codex")
  const saved = new Set()
  if (env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN || env.CLAUDE_CODE_OAUTH_TOKEN || claude?.accessToken)
    saved.add("claude")
  if (env.CODEX_API_KEY || codexCredentials(path.join(harnessHome("codex"), "auth.json")) ||
    codexCredentials(path.join(globalCodex, "auth.json"))) saved.add("codex")
  if (env.OPENAI_API_KEY) saved.add("openai")
  if (env.GEMINI_API_KEY || env.GOOGLE_API_KEY) saved.add("google")
  if (env.DEEPSEEK_API_KEY) saved.add("deepseek")
  if (hasOpenCodeCredentials(env, home)) saved.add("opencode")
  try {
    const credentials = readFileSync(path.join(env.DSH_HOME || path.join(home, ".dsh"), ".credentials.yaml"), "utf8")
    if (credentials.split("\n").some(line => /^\s*[\w-]+:\s*[^\s#]/.test(line))) saved.add("dsh")
  } catch {}
  return saved
}

const names = new Map([
  ["claude", "Claude Code"], ["codex", "Codex"], ["opencode", "OpenCode"], ["dsh", "DeepSeek Harness"],
  ["openai", "OpenAI"], ["anthropic", "Anthropic API"], ["deepseek", "DeepSeek"], ["google", "Google Gemini"],
  ["ollama", "Ollama"], ["ollama-cloud", "Ollama Cloud"], ["opencode-zen", "OpenCode Zen"], ["opencode-go", "OpenCode Go"],
])

// Only a known positive response counts. A missing binary, an error message
// or a CLI printing its usage must never light up an account.
export async function codexLoginStatus() {
  const output = await statusOutput(findBinary("codex"), ["login", "status"], {
    CODEX_HOME: process.env.CODEX_HOME || path.join(os.homedir(), ".codex"),
  })
  if (/^Not logged in\b/im.test(output)) return { loggedIn: false }
  const login = output.match(/^Logged in\b.*$/im)?.[0]
  if (!login) return {}
  return { loggedIn: true, method: /ChatGPT/i.test(login) ? "ChatGPT" : /API key/i.test(login) ? "API key" : "Signed in" }
}

async function nativeProfiles() {
  const [output, codex] = await Promise.all([
    statusOutput(claudeExecutable(), ["auth", "status"]), codexLoginStatus(),
  ])
  let claude
  try { claude = JSON.parse(output) } catch {}
  const email = claude?.email
  const profile = typeof email === "string" && /^[^\s@\p{C}]{1,64}@[^\s@\p{C}]{1,128}$/u.test(email) ? email : undefined
  return { claude: { loggedIn: claude?.loggedIn === true, profile }, codex }
}

// Share simultaneous lookups and invalidate on login/logout. No timer,
// model discovery or network refresh runs for the sidebar.
function checkLogin() {
  if (!nativeCheck || Date.now() >= nativeCheck.expires)
    nativeCheck = { expires: Date.now() + 10_000, saved: savedConnections() }
  return nativeCheck
}

export function connectionRevision() {
  return [loginRevision(), providers.lastRefresh]
}

export async function providerConnections({ localProfile = false } = {}) {
  const check = checkLogin()
  const { claude, codex } = await (check.profiles ??= nativeProfiles())
  const rows = new Map()
  function add(id, active, status, customName) {
    const name = names.get(id) ?? (localProfile && customName || "Custom provider")
    rows.set(id, { name, active, status })
  }
  for (const id of check.saved) add(id, false, "Saved")
  if (claude.loggedIn) add("claude", true, localProfile && claude.profile || "Signed in")
  if (codex.loggedIn) add("codex", true, codex.method)
  for (const provider of providers.list) {
    if (provider.harness) continue
    const status = providers.statuses?.[provider.id] ?? provider.status
    if (status === "connected" && provider.models.some(model => !model.appOnly))
      add(provider.id, true, provider.local ? "Local" : "Connected", provider.name)
    else if (!provider.local && status === "configured")
      add(provider.id, false, "Configured", provider.name)
  }
  return [...rows.values()].sort((a, b) => Number(b.active) - Number(a.active))
}

export async function providerLoginNeeded() {
  loginRevision()
  harnessTick()
  if (directProviderReady() || !providers.lastRefresh || providers.refreshing) return false
  if (harnessStatus().some(harness => harness.installed && harness.id !== "codex" &&
    !harness.info?.error && harness.info?.models?.some(model => model.id !== "@current"))) return false
  const check = checkLogin()
  if (check.saved.size) return false
  const { claude, codex } = await (check.profiles ??= nativeProfiles())
  return !claude.loggedIn && !codex.loggedIn
}
