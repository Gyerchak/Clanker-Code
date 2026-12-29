import assert from "node:assert/strict"
import test from "node:test"
import { serverMode, serverModeChoice } from "../src/context/server-preference.js"

test("preview servers default to background in new and saved setups", () => {
  assert.equal(serverMode({}, "new"), "background")
  assert.equal(serverMode({
    agentMix: { setupId: "saved" },
    sessionAgentMix: { existing: { handwritten: "Saved preferences" } },
  }, "existing"), "background")
})

test("session choices override the default only when targeting the prompt", () => {
  const config = { previewServerModes: { default: "terminal", sessions: { existing: "off" } } }
  assert.equal(serverMode(config), "terminal")
  assert.equal(serverMode(config, "new"), "terminal")
  assert.equal(serverMode({ ...config, agentMixFile: "prompt" }, "existing"), "off")
  assert.equal(serverMode({ ...config, agentMixFile: "AGENTS.md" }, "existing"), "terminal")
})

test("pausing Preferences suppresses the effective mode and retains the selected mode", () => {
  const config = {
    agentMix: { preferencesPaused: true },
    sessionAgentMix: { active: {}, paused: { preferencesPaused: true } },
    previewServerModes: { sessions: { paused: "terminal" } },
  }
  assert.equal(serverMode(config), "off")
  assert.equal(serverMode(config, "active"), "background")
  assert.equal(serverMode(config, "paused"), "off")
  assert.equal(serverModeChoice(config, "paused"), "terminal")
  assert.equal(serverMode({ ...config, agentMixFile: "AGENTS.md" }, "active"), "off")
})

test("invalid saved modes fall back to the default choice", () => {
  assert.equal(serverMode({ previewServerModes: { default: "bogus" } }), "background")
  assert.equal(serverMode({
    previewServerModes: { default: "terminal", sessions: { current: "bogus" } },
  }, "current"), "terminal")
})
