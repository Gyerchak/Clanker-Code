import test from "node:test"
import assert from "node:assert/strict"
import { modelPickerGroups, searchModelOptions } from "../src/context/modelpicker.js"

const sol = {
  title: "Sol", value: "codex/gpt-6.2-sol", model: "codex/gpt-6.2-sol",
  provider: "OpenAI Codex", category: "Codex", aliases: ["GPT Solar"],
  description: "high · 1M context",
}
const free = {
  title: "Flash", value: "opencode/flash-free", category: "Free", provider: "OpenCode API",
  aliases: ["Flash stable"], description: "Free · 128K context",
}
const other = { title: "Sol", value: "clanker/gateway/sol", provider: "Gateway", category: "Gateway" }

test("model picker searches model names, providers, route IDs, and aliases in any word order", () => {
  const rows = [other, sol, free]
  assert.deepEqual(searchModelOptions(rows, "solar codex"), [sol])
  assert.deepEqual(searchModelOptions(rows, "codex solar"), [sol])
  assert.deepEqual(searchModelOptions(rows, "opencode free"), [free])
  assert.deepEqual(searchModelOptions(rows, "codex/gpt-6.2-sol"), [sol])
  assert.deepEqual(searchModelOptions(rows, "gpt‑6.2‑sol HIGH"), [sol])
  assert.deepEqual(searchModelOptions(rows, "configured hidden model"), [])
})

test("empty catalog browsing retains groups and search deduplicates exact routes only", () => {
  const favorite = { ...sol, category: "Favorites" }
  const favoriteHigh = { ...favorite, title: "Sol · high", value: sol.value + "::variant::high" }
  const recent = { ...sol, category: "Recent" }
  const rows = [favorite, favoriteHigh, recent, sol, other, free]
  assert.equal(searchModelOptions(rows, ""), rows)
  const values = searchModelOptions(rows, "sol").map(row => row.value)
  assert.equal(values.filter(value => value === sol.value).length, 1)
  assert(values.includes(favoriteHigh.value))
  assert(values.includes(other.value))
  assert.deepEqual(modelPickerGroups(rows).map(({ value, count }) => [value, count]),
    [["Favorites", 2], ["Recent", 1], ["Codex", 1], ["Gateway", 1], ["Free", 1]])
})
