import test from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { buildSync } from "esbuild"

function fixture(t, contents) {
  const root = mkdtempSync(path.join(tmpdir(), "acode isolated window "))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  symlinkSync(fileURLToPath(new URL("../node_modules", import.meta.url)), path.join(root, "node_modules"), "junction")
  buildSync({ bundle: true, format: "esm", platform: "node", packages: "external",
    outfile: path.join(root, "window.mjs"),
    stdin: { resolveDir: fileURLToPath(new URL("../src/context/", import.meta.url)), contents } })
  return {
    write(name, text) { writeFileSync(path.join(root, name), text) },
    check(text) {
      const result = spawnSync(process.execPath, ["--conditions=browser", "--input-type=module", "-e", `
        import assert from "node:assert/strict"
        import path from "node:path"
        globalThis.fetch = () => Promise.reject(new Error("offline fixture"))
        ${text}
      `], { encoding: "utf8", timeout: 15000, cwd: root,
        env: { HOME: root, USERPROFILE: root, XDG_CONFIG_HOME: root, XDG_STATE_HOME: root,
          XDG_DATA_HOME: root, XDG_CACHE_HOME: root, PATH: path.dirname(process.execPath), SystemRoot: process.env.SystemRoot } })
      assert.ifError(result.error)
      assert.equal(result.status, 0, result.stderr)
    },
  }
}

test("two windows creating queue records from the same empty config preserve both threads", t => {
  const isolated = fixture(t, 'export { config, saveConfig, flushConfig } from "./config"')
  isolated.check(`
    const a = await import("./window.mjs?a")
    const b = await import("./window.mjs?b")
    function flush(win) { win.saveConfig(); win.flushConfig() }
    for (const [win,id] of [[a,"first"],[b,"second"]]) {
      win.config.sessionUnsent = { [id]: [{ id, text:"scheduled", followup:"scheduled", at:123 }] }
      win.config.sessionCodexPermissionQueue = { [id]: "read-only" }
      flush(win)
    }
    assert.deepEqual(Object.keys(b.config.sessionUnsent), ["first","second"])
    assert.deepEqual(b.config.sessionCodexPermissionQueue, { first:"read-only", second:"read-only" })
    delete a.config.sessionCodexPermissionQueue.first
    a.config.sessionUnsent.first = [{ id:"replacement" }]
    flush(a)
    const { config } = await import("./window.mjs?verify")
    assert.deepEqual(config.sessionCodexPermissionQueue, { second:"read-only" })
    assert.deepEqual(config.sessionUnsent.first, [{ id:"replacement" }])
    assert.equal(config.sessionUnsent.second[0].id, "second")
  `)
})

test("busy sessions keep their engine and an idle switch completes before a second switch", t => {
  const isolated = fixture(t, `
    import "./tabs"
    export { createSession } from "./session"
    export { harnessById } from "./harnesses"
  `)
  isolated.write("mock.mjs", `
    import { createInterface } from "node:readline"
    const name = process.argv[2]
    for await (const line of createInterface({ input: process.stdin })) {
      const { method, id, params } = JSON.parse(line)
      if (method === "session/prompt") process.exit(9)
      let result = {}
      if (method === "initialize") result = { agentInfo:{ name, version:"0.1" }, agentCapabilities:{} }
      if (method === "session/new" || method === "session/set_config_option") result = {
        sessionId:"test-" + name,
        configOptions:[
          { id:"model", category:"model", currentValue:"wind", options:[{ value:"wind", name:"Wind" }] },
          { id:"short", type:"boolean", name:"Short", currentValue:params.value ?? false },
        ],
      }
      console.log(JSON.stringify({ jsonrpc:"2.0", id, result }))
    }
  `)
  isolated.check(`
    const { createSession, harnessById } = await import("./window.mjs")
    for (const name of ["vibe","omp"]) Object.assign(harnessById(name), {
      bin:path.basename(process.execPath), args:[path.resolve("mock.mjs"),name],
    })
    const tab = createSession({ model:"vibe/wind", cwd:process.cwd() })
    try {
      await tab.start({})
      assert.equal(tab.store.ready, true, tab.store.fatal)
      const saving = tab.setNativeOption("short", true)
      assert.equal(await tab.setModel("omp/wind"), false, "pending setting")
      assert.equal(await saving, true)
      assert.equal(tab.schedulePrompt("Offline fixture", Date.now() + 3600000), true)
      tab.setStore("permissionBlocked", true)
      assert.equal(await tab.setModel("omp/wind"), false, "held under unconfirmed permissions")
      assert.equal(tab.changeWaiting(tab.waitingItems()[0].id, "remove"), true)
      tab.setStore("permissionBlocked", false)
      for (const [key,value] of [["status","running"],["booting",true],["compacting",true],["routing",true]]) {
        const original = tab.store[key]
        tab.setStore(key, value)
        assert.equal(await tab.setModel("omp/wind"), false, key)
        assert.equal(await tab.setModel("sonnet"), false, key)
        assert.equal(tab.store.model, "vibe/wind")
        assert.equal(tab.store.engine, "vibe")
        assert.equal(tab.store.sessionID, "test-vibe")
        tab.setStore(key, original)
      }
      const switching = tab.setModel("omp/wind")
      assert.equal(await tab.setModel("vibe/wind"), false)
      assert.equal(await switching, true, tab.store.fatal)
      assert.equal(tab.store.model, "omp/wind")
      assert.equal(tab.store.engine, "omp")
      assert.equal(tab.store.sessionID, "test-omp")
      assert.equal(tab.store.ready, true)
      assert.equal(await tab.setModel("vibe/wind"), true)
    } finally { tab.dispose() }
  `)
})
