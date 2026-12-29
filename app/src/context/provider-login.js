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

async function nativeProviderReady() {
  const env = process.env
  const home = os.homedir()
  const claudeDir = env.CLAUDE_CONFIG_DIR || path.join(home, ".claude")
  const claude = readJSON(path.join(claudeDir, ".credentials.json"))?.claudeAiOauth
  const codexDir = harnessHome("codex")
  const globalCodex = env.CODEX_HOME || path.join(home, ".codex")
  const dshDir = env.DSH_HOME || path.join(home, ".dsh")
  if (env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN || env.CLAUDE_CODE_OAUTH_TOKEN ||
    env.OPENAI_API_KEY || env.CODEX_API_KEY || env.DEEPSEEK_API_KEY || env.GEMINI_API_KEY || env.GOOGLE_API_KEY ||
    claude?.accessToken || codexCredentials(path.join(codexDir, "auth.json")) ||
    codexCredentials(path.join(globalCodex, "auth.json")) || hasOpenCodeCredentials(env, home)) return true
  try {
    const credentials = readFileSync(path.join(dshDir, ".credentials.yaml"), "utf8")
    if (credentials.split("\n").some(line => /^\s*[\w-]+:\s*[^\s#]/.test(line))) return true
  } catch {}
  const [claudeStatus, codexStatus] = await Promise.all([
    statusOutput(claudeExecutable(), ["auth", "status"]),
    statusOutput(findBinary("codex"), ["login", "status"], {
      CODEX_HOME: globalCodex,
    }),
  ])
  try { if (JSON.parse(claudeStatus).loggedIn === true) return true } catch {}
  return /^Logged in\b/im.test(codexStatus)
}

export async function providerLoginNeeded() {
  loginRevision()
  harnessTick()
  if (directProviderReady() || !providers.lastRefresh || providers.refreshing) return false
  if (harnessStatus().some(harness => harness.installed && harness.id !== "codex" &&
    !harness.info?.error && harness.info?.models?.some(model => model.id !== "@current"))) return false
  if (!nativeCheck || Date.now() >= nativeCheck.expires)
    nativeCheck = { expires: Date.now() + 10_000, ready: nativeProviderReady() }
  return !await nativeCheck.ready
}
