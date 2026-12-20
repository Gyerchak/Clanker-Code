import test from "node:test"
import assert from "node:assert/strict"
import { codexDefaults, codexLaunchConfig } from "../src/context/codexdefaults.js"

test("Codex passes supported response verbosity even without a known context limit", () => {
  assert.deepEqual(codexDefaults.map(item => item.key), ["model_verbosity"])
  for (const value of ["low", "medium", "high"]) {
    assert.deepEqual(JSON.parse(codexLaunchConfig(undefined, { model_verbosity: value })), { model_verbosity: value })
  }
})

test("Codex launch overrides preserve unrelated native settings and reset independently", () => {
  const base = { model_verbosity: "low", model_context_window: 123000, features: { foo: true }, personality: "none" }
  const inherited = JSON.stringify(base)
  const saved = { model_verbosity: "high", personality: "friendly", model_reasoning_summary: "concise", arbitrary: true }
  assert.deepEqual(JSON.parse(codexLaunchConfig(inherited, saved, 64000)), {
    ...base, model_context_window: 64000, model_verbosity: "high",
  })
  assert.deepEqual(JSON.parse(codexLaunchConfig(inherited, saved)), { ...base, model_verbosity: "high" })
  delete saved.model_verbosity
  assert.deepEqual(JSON.parse(codexLaunchConfig(inherited, saved, 64000)), { ...base, model_context_window: 64000 })
  assert.equal(codexLaunchConfig(inherited, saved), undefined)
})

test("Codex ignores unknown saved options and refuses malformed JSON when merging", () => {
  for (const value of ["native", "detailed", "LOW", 1, null, {}, ["medium"]])
    assert.equal(codexLaunchConfig(undefined, { model_verbosity: value }), undefined)
  for (const raw of ["null", "false", "[]", "1", "{", '"x"'])
    assert.throws(() => codexLaunchConfig(raw, { model_verbosity: "medium" }), /CODEX_CONFIG/)
})
