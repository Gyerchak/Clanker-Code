import test from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { buildSync } from "esbuild"

test("usage belongs to a session across remounts and follows reconciled figures and open clocks", t => {
  const root = mkdtempSync(path.join(tmpdir(), "clanker-session-usage-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  symlinkSync(fileURLToPath(new URL("../node_modules", import.meta.url)), path.join(root, "node_modules"), "junction")
  buildSync({ bundle: true, format: "esm", platform: "node", packages: "external",
    outfile: path.join(root, "fixture.mjs"),
    entryPoints: [fileURLToPath(new URL("../src/context/apivalue.js", import.meta.url))] })
  const result = spawnSync(process.execPath, ["--conditions=browser", "--input-type=module", "-e", `
    import assert from "node:assert/strict"
    import { createStore, reconcile } from "solid-js/store"
    import { createRoot, createMemo, batch } from "solid-js"
    globalThis.fetch = () => Promise.reject(new Error("offline fixture"))
    const { sessionUsage, createSessionUsage } = await import("./fixture.mjs")
    const row = { tokens: 80, subTokens: 10, total: 3, sub: 1 }
    const [store, set] = createStore({ sessionID: "one", engine: "codex",
      ledger: { id: "one", total: row, providers: [{ provider: "openai", ...row }] } })
    const cache = createSessionUsage(store)
    assert.equal(cache.read().cachePercent, undefined)
    for (const [cached, expected] of [[0,0],[24,60],[40,100],[64,undefined]]) {
      const current = { ...row, input:40, cached, write:3 }
      const view = sessionUsage({ sessionID:"meter", engine:"codex",
        ledger:{id:"meter",total:current,providers:[{provider:"openai",...current}]},
        codexStream:{since:11,input:710,output:14,dollars:0} })
      assert.equal(view.cachePercent,expected)
    }
    const initial = createRoot(dispose => {
      const first = createMemo(() => cache.read(100))()
      dispose()
      return first
    })
    set("title", "renamed")
    assert.equal(cache.read(200), initial)
    assert.equal(initial.current.subUsage.total, 1)
    assert.equal(initial.total.mainUsage.tokens, 70)
    const ledger = store.ledger
    const updated = { ...row, tokens: 95, subTokens: 20, sub: 2 }
    set("ledger", reconcile({ id: "one", total: updated, providers: [{ provider: "openai", ...updated }] }, { key: null }))
    assert.equal(store.ledger, ledger)
    const second = cache.read()
    assert.notEqual(second, initial)
    assert.equal(second.total.mainUsage.tokens, 75)
    assert.equal(second.current.subUsage.total, 2)
    assert.equal(second.current.subUsage.tokens, 20)
    assert.equal(cache.read(), second)
    set("codexStream", { since: 10, input: 5, output: 4, dollars: 0.25 })
    assert.equal(cache.read().total.tokens, 104)
    set("codexStream", "output", 8)
    assert.equal(cache.read().total.tokens, 108)
    set("codexStream", undefined)
    for (const [field, value, role, clock] of [
      ["thinkingSince", 0, "mainUsage", "thinkingMs"],
      ["subThinkingOpen", [10, 30], "subUsage", "thinkingMs"],
      ["elapsedOpen", { at: 20, provider: "openai" }, "mainUsage", "elapsedMs"],
      ["workerElapsedOpen", [{ at: 15, provider: "openai" }], "subUsage", "elapsedMs"],
    ]) {
      set(field, value)
      const first = cache.read(100)
      const later = cache.read(500)
      assert.deepEqual(later, sessionUsage(store, 500))
      assert.equal(later.total[role][clock] - first.total[role][clock], field === "subThinkingOpen" ? 800 : 400)
      set(field, undefined)
      assert.equal(cache.read(600), cache.read(700))
    }
    batch(() => {
      set("ledger", "total", "tokens", 150)
      assert.equal(cache.read().total.tokens, 150)
    })
    set("sessionID", "two")
    assert.equal(cache.read(), undefined)
    cache.dispose()
    set("sessionID", "one")
    assert.equal(cache.read().total.tokens, 150)
    const plain = { sessionID: "one", ledger: { id: "one", total: { tokens: 8 } } }
    assert.equal(sessionUsage(plain).total.tokens, 8)
    plain.ledger.total.tokens++
    assert.equal(sessionUsage(plain).total.tokens, 9)
  `], { encoding: "utf8", timeout: 15000, cwd: root,
    env: { HOME: root, USERPROFILE: root, XDG_CONFIG_HOME: root, XDG_STATE_HOME: root, XDG_DATA_HOME: root,
      XDG_CACHE_HOME: root, PATH: path.dirname(process.execPath), SystemRoot: process.env.SystemRoot } })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
})
