import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { transformSync } from "esbuild"
import * as modelPolicy from "../src/context/modelpolicy.js"

function compile(file) {
  const source = readFileSync(new URL("../src/context/" + file, import.meta.url), "utf8")
  const { code } = transformSync(source, { format: "cjs" })
  return new Function("module", "require", "process", code)
}

const loadProviders = compile("providers.js")
const loadLogin = compile("provider-login.js")

function setup({ keys = {}, configured = {}, env = {} } = {}) {
  let claude = '{"loggedIn":false}'
  let codex = "Not logged in"
  const process = { env }
  const unavailable = () => { throw new Error("No synthetic credentials file") }
  const mocks = {
    "node:child_process": { execFile(file, _args, _options, callback) {
      if (file === "claude") callback(undefined, claude, "")
      else callback(new Error("Fixture status"), "", codex)
    } },
    "node:fs": { readFileSync: unavailable },
    "node:os": { homedir: () => "/fixture" },
    "node:path": path,
    "solid-js": { createSignal(initial) {
      let value = initial
      return [() => value, update => { value = update(value) }]
    } },
    "solid-js/store": { createStore: initial => [initial] },
    "./modelpolicy.js": modelPolicy,
    "./claudesdk": { claudeExecutable: () => "claude" },
    "./config": { config: { providersImported: true, providers: configured } },
    "./auth": { readAuthFile: () => keys },
    "./paths": { stateDir: "/fixture/state" },
    "./harnesshome": { harnessHome: id => "/fixture/harnesses/" + id },
    "./harnesses": { HARNESSES: [], harnessTick() {} },
    "./personal": { applyPersonalSeed() {} },
    "./platform": { findBinary: id => id, spawnOptions: () => ({}) },
  }
  const load = compileModule => {
    const module = { exports: {} }
    compileModule(module, id => mocks[id] ?? {}, process)
    return module.exports
  }
  const direct = load(loadProviders)
  mocks["./providers"] = direct
  direct.providers.lastRefresh = 1
  return {
    ...load(loadLogin),
    providers: direct.providers,
    setNativeStatus(status) {
      if (status.claude !== undefined) claude = status.claude
      if (status.codex !== undefined) codex = status.codex
    },
  }
}

test("the login hint waits for provider discovery and returns after unsuccessful native sign-in", async () => {
  const login = setup()
  login.providers.refreshing = true
  assert.equal(await login.providerLoginNeeded(), false)
  login.providers.refreshing = false
  assert.equal(await login.providerLoginNeeded(), true)
  login.setNativeStatus({ claude: '{"loggedIn":true}' })
  login.refreshProviderLogin()
  assert.equal(await login.providerLoginNeeded(), false)
  login.setNativeStatus({ claude: '{"loggedIn":false}', codex: "Not logged in" })
  login.refreshProviderLogin()
  assert.equal(await login.providerLoginNeeded(), true)
  login.setNativeStatus({ codex: "Logged in using ChatGPT" })
  login.refreshProviderLogin()
  assert.equal(await login.providerLoginNeeded(), false)
})

test("saved direct credentials suppress the hint until the provider rejects them", async () => {
  const login = setup({
    keys: { google: { type: "api", key: "synthetic" } },
    configured: { google: { baseURL: "https://generativelanguage.googleapis.com", custom: true } },
  })
  assert.equal(await login.providerLoginNeeded(), false)
  login.providers.statuses = { google: "key rejected" }
  assert.equal(await login.providerLoginNeeded(), true)
})

test("only usable local models suppress the login hint", async () => {
  const login = setup()
  const local = { id: "ollama", local: true, models: [{ id: "llama3.2" }] }
  login.providers.list = [{ ...local, status: "list unavailable" }]
  assert.equal(await login.providerLoginNeeded(), true)
  login.providers.list = [{ ...local, status: "connected" }]
  assert.equal(await login.providerLoginNeeded(), false)
})

test("connections use positive sign-in evidence and keep profiles local", async () => {
  const login = setup()
  login.providers.list = [
    { id: "local-admin@invalid.test", name: "Private custom name", models: [{ id: "fixture" }], status: "connected" },
    { id: "ollama", local: true, models: [{ id: "fixture" }], status: "connected" },
    { id: "anthropic", models: [{ id: "fixture" }], status: "connected" },
    { id: "dsh", harness: true, models: [{ id: "cached" }] },
  ]
  login.providers.statuses = { anthropic: "key rejected" }
  login.setNativeStatus({
    claude: JSON.stringify({ loggedIn: true, email: "fixture@example.test", accessToken: "private" }),
    codex: "Logged in using ChatGPT · private output",
  })
  const local = await login.providerConnections({ localProfile: true })
  assert.deepEqual(local.map(row => row.status), ["fixture@example.test", "ChatGPT", "Connected", "Local"])
  const web = await login.providerConnections()
  assert.deepEqual(web.map(row => row.name), ["Claude Code", "Codex", "Custom provider", "Ollama"])
  assert.doesNotMatch(JSON.stringify(web), /@|private|custom name|fixture|accessToken/i)
  assert.ok(web.every(row => row.active))
  login.setNativeStatus({ claude: '{"loggedIn":false}', codex: "Error: unable to get status" })
  login.refreshProviderLogin()
  assert.deepEqual((await login.providerConnections()).map(row => row.name), ["Custom provider", "Ollama"])
})

test("saved credentials and configured endpoints do not light up as signed in", async () => {
  const login = setup({env: { OPENAI_API_KEY: "private" }})
  login.providers.list = [{ id: "google", status: "configured" }]
  const rows = await login.providerConnections()
  assert.deepEqual(rows, [
    { name: "OpenAI", active: false, status: "Saved" },
    { name: "Google Gemini", active: false, status: "Configured" },
  ])
  assert.equal(await login.providerLoginNeeded(), false)
})

test("the collapsed connection count follows confirmed rows and refreshes after login changes", async () => {
  const login = setup({env: { OPENAI_API_KEY: "synthetic" }})
  const counts = async () => {
    const rows = await login.providerConnections()
    return [rows.filter(row => row.active).length, rows.length]
  }
  const initial = login.connectionRevision()
  login.setNativeStatus({codex: "Logged in using ChatGPT"})
  assert.deepEqual(await counts(), [1, 2])
  assert.deepEqual(login.connectionRevision(), initial)
  login.setNativeStatus({codex: "Not logged in"})
  login.refreshProviderLogin()
  assert.notDeepEqual(login.connectionRevision(), initial)
  assert.deepEqual(await counts(), [0, 1])

  // Confirming a saved provider changes its status without duplicating it.
  const before = login.connectionRevision()
  login.providers.list = [{id:"openai", status:"connected", models:[{id:"fixture"}]}]
  login.providers.lastRefresh++
  assert.notDeepEqual(login.connectionRevision(), before)
  assert.deepEqual(await counts(), [1, 1])
  assert.deepEqual(await setup().providerConnections(), [])
})

test("the sidebar reuses the login hint's check until a login change", async () => {
  const login = setup()
  assert.equal(await login.providerLoginNeeded(), true)
  login.setNativeStatus({codex: "Logged in using API key: private"})
  assert.deepEqual(await login.providerConnections(), [])
  login.refreshProviderLogin()
  assert.deepEqual(await login.providerConnections(), [{ name: "Codex", active: true, status: "API key" }])
})
