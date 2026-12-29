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
