import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { transformSync } from "esbuild"
import * as alerts from "../src/context/provideralerts.js"
import * as helpers from "../src/context/customprovider.js"

test("endpoint roots preserve gateway prefixes and detect a pasted API format", () => {
  assert.deepEqual(helpers.providerEndpoint(" http://localhost:1234/v1/ "), {
    name: "localhost:1234", baseURL: "http://localhost:1234", protocol: "chat", allowKey: true,
  })
  assert.deepEqual(helpers.providerEndpoint("https://gateway.test/api/v1/messages"), {
    name: "gateway.test", baseURL: "https://gateway.test/api", protocol: "anthropic", allowKey: true,
  })
  assert.equal(helpers.providerEndpoint("http://[::1]:8000/v1/responses").protocol, "responses")
  assert.equal(helpers.providerEndpoint("http://127.0.0.1:8000/v1/chat/completions").baseURL, "http://127.0.0.1:8000")
  assert.equal(helpers.providerEndpoint("http://localhost.example.com").allowKey, false)
  for (const url of ["https://user:pass@host", "https://host?key=test", "https://host#token", "file:///tmp", "http://", "not a URL"])
    assert.throws(() => helpers.providerEndpoint(url))
})

test("IDs avoid collisions with providers, harnesses and stored credentials", () => {
  const taken = ["custom-test", "custom-test-2", "my-harness"]
  for (const id of ["acode", "opencode", "codex", "ollama", "__proto__", "prototype", "constructor", "a/b", ...taken])
    assert.equal(helpers.validProviderId(id, taken), false)
  assert.equal(helpers.customProviderId("https://test", taken), "custom-test-3")
  assert.deepEqual(helpers.fallbackModels("qwen3:7b, org/name, qwen3:7b"), ["qwen3:7b", "org/name"])
  assert.deepEqual(helpers.fallbackModels(""), [])
  assert.throws(() => helpers.fallbackModels("two ids"))
})

// Run JSX callbacks with in-memory dialogs and fake credentials. No actual
// provider, key store, terminal renderer or configuration module is loaded.
function setup() {
  let page
  const config = { providers: {} }
  const keys = { "custom-test": "existing" }
  const mocks = {
    "../context/auth": { readAuthFile: () => keys },
    "../context/config": { config, saveConfig() {} },
    "../context/customprovider": helpers,
    "../context/provideralerts.js": alerts,
    "../context/harnesses": { HARNESSES: [{ id: "custom-test-2" }] },
    "../context/providers": {
      providers: { list: [], statuses: {} }, refreshProviders: async () => {},
      saveKey(id, key) { if (key) keys[id] = key; else delete keys[id] },
    },
    "../ui/dialog": { dialog: { replace: fn => { page = fn() }, clear: () => { page = undefined } } },
    "../ui/toast": { toast: { show() {}, error: assert.fail } },
  }
  const src = readFileSync(new URL("../src/component/provider-connect.jsx", import.meta.url), "utf8")
  const { code } = transformSync(src, { loader: "jsx", format: "cjs", jsxFactory: "element" })
  const mod = {}
  new Function("module", "require", "element", code)(mod, path => mocks[path], (_, props) => props)
  return { config, keys, open: mod.exports.openProviderSetup, prompt: () => page, select: value => page.onSelect({ value }) }
}

test("add, load fallback models, update a key and remove without exposing keys", async () => {
  const ui = setup()
  ui.open()
  ui.prompt().onConfirm("https://test/v1/messages")
  assert.equal(ui.prompt().current, "anthropic")
  ui.select("anthropic")
  assert.equal(ui.prompt().secret, true)
  ui.prompt().onConfirm("first-key")
  const id = "custom-test-3"
  assert.deepEqual(ui.config.providers[id], {
    name: "test", baseURL: "https://test", protocol: "anthropic", models: [], custom: true,
  })
  assert.equal(ui.keys[id], "first-key")
  await Promise.resolve()
  ui.prompt().onConfirm("vendor/chat")
  assert.deepEqual(ui.config.providers[id].models, ["vendor/chat"])
  ui.open(id)
  ui.select("key")
  assert.equal(ui.prompt().value, undefined)
  ui.prompt().onConfirm("second-key")
  assert.equal(ui.keys[id], "second-key")
  assert.equal(JSON.stringify(ui.config).includes("second-key"), false)
  ui.open(id)
  ui.select("remove")
  assert.ok(ui.config.providers[id])
  ui.prompt().onConfirm()
  assert.deepEqual(ui.config.providers, {})
  assert.deepEqual(ui.keys, { "custom-test": "existing" })
})

test("excluded destinations warn before credentials, persistence or discovery", () => {
  const ui = setup()
  const stop = alerts.watchProviders(() => undefined)
  try {
    ui.open()
    const prompt = ui.prompt()
    for (const [url,brand] of [["https://api.x.ai/v1","Grok"],["https://api.cursor.sh","Cursor"]]) {
      prompt.onConfirm(url)
      assert.equal(alerts.providerAlert().brand,brand)
      assert.equal(ui.prompt(),prompt)
      assert.deepEqual(ui.config.providers,{})
      assert.deepEqual(ui.keys,{ "custom-test":"existing" })
    }
  } finally { stop() }
})

test("local servers accept an empty key", () => {
  const ui = setup()
  ui.open()
  ui.prompt().onConfirm("http://localhost:1234/v1")
  ui.select("chat")
  ui.prompt().onConfirm("")
  assert.equal(ui.config.providers["custom-localhost-1234"].baseURL, "http://localhost:1234")
  assert.deepEqual(ui.keys, { "custom-test": "existing" })
})

test("terminal typing and paste stay masked and the web snapshot never receives the key", () => {
  let handler, field, submitted
  const mocks = {
    "solid-js/store": { createStore: state => [state] },
    "solid-js": { createSignal: value => [() => value, next => { value = next }], onCleanup() {} },
    "@opentui/core": { TextAttributes: {} },
    "../context/theme": { theme: {} },
    "../context/keymap": { useLayer: layer => { handler = layer.handler } },
  }
  const src = readFileSync(new URL("../src/ui/dialog.jsx", import.meta.url), "utf8")
  const { code } = transformSync(src, { loader: "jsx", format: "cjs", jsxFactory: "element" })
  const mod = {}
  new Function("module", "require", "element", code)(mod, path => mocks[path] ?? {}, (tag, props) => {
    if (tag === "input") {
      field = { ...props, focus() {} }
      field.ref(field)
    }
  })
  mod.exports.DialogPrompt({ title: "Key", value: "stored", secret: true, onConfirm: value => { submitted = value } })
  assert.equal(field.value, "")
  assert.equal(mod.exports.dialogMirror().secret, true)
  assert.equal(mod.exports.dialogMirror().value, "")
  assert.ok(handler({ name: "a", sequence: "a" }))
  field.onPaste({ bytes: new TextEncoder().encode("bcd\n"), preventDefault() {} })
  assert.equal(field.value, "••••")
  handler({ name: "backspace" })
  handler({ name: "return" })
  assert.equal(submitted, "abc")
  assert.equal(mod.exports.dialogMirror().value, "")
})
