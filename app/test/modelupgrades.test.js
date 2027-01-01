import test from "node:test"
import assert from "node:assert/strict"
import { currentProviderModels, upgradeFavorites } from "../src/context/modelpicker.js"

const provider = (id, ...ids) => ({ id, models: ids.map(id => ({ id })) })

test("newest numeric revision replaces missing favorites, merging variants without mutating config", () => {
  const old = "codex/gpt-6.2-sol"
  const next = "codex/gpt-6.10-sol"
  const favorites = [old, "opus", next, "codex/gpt-6.3-sol"]
  const variants = { [old]: ["low", "high"], [next]: ["high"], [favorites[3]]: ["max"], opus: ["medium"] }
  const sources = [provider("codex", "gpt-6.10-sol", "gpt-6.9-sol", "gpt-7-sol-instant")]
  const result = upgradeFavorites(favorites, variants, sources)
  assert.deepEqual(result, {
    favorites: [next, "opus"],
    favoriteVariants: { [next]: ["high", "low", "max"], opus: ["medium"] },
    upgrades: [{ from: old, to: next }, { from: favorites[3], to: next }],
  })
  assert.equal(favorites[0], old)
  assert.deepEqual(variants[next], ["high"])
  assert.deepEqual(variants[old], ["low", "high"])
  assert.deepEqual(upgradeFavorites(result.favorites, result.favoriteVariants, sources).upgrades, [])
})

test("gateway routes, including Clanker-Code from either catalogue format, stay separate", () => {
  const sources = [
    provider("opencode", "openai/gpt-6.3-sol", "other/gpt-7-sol"),
    provider("acode", "openai/gpt-6.4-sol"),
    provider("codex", "gpt-6.5-sol"),
  ]
  const favorites = ["opencode/openai/gpt-6.2-sol", "acode/openai/gpt-6.2-sol", "acode/codex/gpt-6.2-sol", "openai/gpt-6.2-sol"]
  assert.deepEqual(upgradeFavorites(favorites, {}, sources).favorites,
    ["opencode/openai/gpt-6.3-sol", "clanker/openai/gpt-6.4-sol", "clanker/codex/gpt-6.5-sol", "openai/gpt-6.2-sol"])
})

test("Claude versions preserve context and snapshot choices, ignoring aliases and deprecated models", () => {
  const claude = [
    { value: "opus", resolvedModel: "claude-opus-7-0" },
    { value: "claude-opus-6-1", deprecated: true },
    { value: "claude-opus-5-5" },
    { value: "claude-opus-5-4[1m]" },
    { value: "claude-sonnet-4-5-20261001" },
  ]
  const favorites = ["opus", "claude-opus-5.3", "claude-opus-5-3[1m]", "claude-3-5-sonnet-20241022", "claude-sonnet-4-5"]
  assert.deepEqual(upgradeFavorites(favorites, {}, [], claude).favorites,
    ["opus", "claude-opus-5-5", "claude-opus-5-4[1m]", "claude-sonnet-4-5-20261001", "claude-sonnet-4-5"])
})

test("all installed sizes remain visible and only identical local tags can move", () => {
  const sources = [
    provider("ollama", "qwen2.5:7b", "qwen3:7b", "qwen4:14b", "qwen4:latest", "qwen4-coder:7b", "llama3.3:8b-q4_K_M"),
    provider("opencode", "ollama/qwen3:7b-q4_K_M", "ollama/qwen4:7b-q8_0"),
  ]
  assert.deepEqual(currentProviderModels(sources), sources)
  const favorites = ["ollama/qwen2.5:7b", "ollama/llama3.1:8b-q4_K_M", "opencode/ollama/qwen2.5:7b-q4_K_M", "ollama/qwen3:4b"]
  assert.deepEqual(upgradeFavorites(favorites, {}, sources).favorites,
    ["ollama/qwen3:7b", "ollama/llama3.3:8b-q4_K_M", "opencode/ollama/qwen3:7b-q4_K_M", "ollama/qwen3:4b"])
})

test("no downgrades, tier changes, family switches or guesses about arbitrary IDs", () => {
  const favorites = ["api/gpt-6.3-sol", "api/qwen3:free", "api/gpt-5-free", "api/custom-2", "api/gpt-5-mini", "api/o3"]
  const sources = [provider("api", "gpt-6.2-sol", "gpt-7-astra", "qwen4", "gpt-6", "custom-3", "gpt-7-nano", "o4-mini")]
  assert.deepEqual(upgradeFavorites(favorites, undefined, sources), { favorites, favoriteVariants: {}, upgrades: [] })
})
