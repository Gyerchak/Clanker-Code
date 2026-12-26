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

test("Codex groups ready prompts locally, without sending the switch or releasing held notes", t => {
  const isolated = fixture(t, `
    import "./tabs"
    export { createSession } from "./session"
    export { harnessById } from "./harnesses"
    export { config } from "./config"
    export { queueTogether, setQueueTogether, setFollowupMode } from "./queueconfig"
  `)
  isolated.write("mock.mjs", `
    import { createInterface } from "node:readline"
    import { appendFileSync, existsSync } from "node:fs"
    const respond = (id, result) => console.log(JSON.stringify({ jsonrpc:"2.0", id, result }))
    for await (const line of createInterface({ input: process.stdin })) {
      const { method, id, params } = JSON.parse(line)
      if (id == null) continue
      if (method === "session/prompt") {
        const text = params.prompt.at(-1).text
        appendFileSync("requests", JSON.stringify(params.prompt) + "\\n")
        if (text.endsWith("initial")) {
          const timer = setInterval(() => {
            if (!existsSync("release")) return
            clearInterval(timer)
            respond(id, {stopReason:"end_turn"})
          }, 10)
        } else respond(id, {stopReason:"end_turn"})
        continue
      }
      if (method === "initialize") respond(id,{agentInfo:{name:"offline",version:"0.1"},agentCapabilities:{}})
      else if (method === "session/new") respond(id,{
        sessionId:"queue-test", models:{currentModelId:"test",availableModels:[{modelId:"test",name:"Test"}]},
      })
      else respond(id,{})
    }
  `)
  isolated.check(`
    import { existsSync, readFileSync, writeFileSync } from "node:fs"
    import { setTimeout as sleep } from "node:timers/promises"
    const {createSession,harnessById,queueTogether,setQueueTogether,setFollowupMode,config} = await import("./window.mjs")
    Object.assign(harnessById("codex"),{bin:path.basename(process.execPath),args:[path.resolve("mock.mjs")]})
    const requests=()=>existsSync("requests")?readFileSync("requests","utf8").trim().split("\\n").map(line=>JSON.parse(line)):[]
    const tab=createSession({model:"codex/test",cwd:process.cwd()})
    const send=text=>tab.send(text,{manual:true})
    async function waitFor(done) {
      for(let attempts=0;attempts<250;attempts++) {
        if(done())return
        await sleep(12)
      }
      assert.fail(JSON.stringify([tab.store.fatal, tab.store.status, requests().length]))
    }
    try {
      await tab.start({})
      assert.equal(tab.store.ready,true,tab.store.fatal)
      assert.equal(queueTogether(tab.store),false)
      send("initial")
      await waitFor(()=>requests().length===1)
      send("first note")
      send("second note")
      setFollowupMode("hold",tab)
      send("held")
      setQueueTogether(tab.store,true)
      assert.equal(config.codexQueue,"hold")
      assert.equal(queueTogether(tab.store),true)
      await sleep(50)
      assert.equal(requests().length,1)
      writeFileSync("release","ok")
      await waitFor(()=>tab.store.status==="idle" && requests().length>=2)
      assert.deepEqual(requests()[1],[{type:"text",text:"first note\\n\\nsecond note"}])
      assert.equal(tab.waitingItems().length,1)
      assert.equal(tab.waitingItems()[0].followup,"hold")
      setQueueTogether(tab.store,false)
      assert.equal(tab.waitingItems().length,1)
      assert.equal(requests().length,2)
      for (const [together,expected] of [[false,["A","B"]],[true,["A\\n\\nB"]]]) {
        setQueueTogether(tab.store,together)
        const start=requests().length
        const at=Date.now()+150
        assert.ok(tab.schedulePrompt("A",at))
        assert.ok(tab.schedulePrompt("B",at))
        assert.ok(tab.schedulePrompt("future",at+60000))
        await waitFor(()=>requests().length>=start+expected.length && tab.store.status==="idle")
        assert.deepEqual(requests().slice(start).map(p=>p.at(-1).text),expected)
        assert.ok(tab.waitingItems().every(item=>item.text==="held" || item.text==="future"))
      }
    } finally { tab.dispose() }
  `)
})

test("Claude history restores only confirmed compaction boundaries in the selected branch", t => {
  const isolated = fixture(t, 'export { restoreBoundaryTypes } from "./claudesdk"')
  const boundary = { type: "system", subtype: "compact_boundary", compact_metadata: { trigger: "auto", pre_tokens: 123, other: "private" } }
  isolated.write("history.jsonl", [
    '{broken "compact_boundary"',
    ...[{ uuid: "other-branch" }, { uuid: "child", isSidechain: true }, { uuid: "cut" }]
      .map(row => JSON.stringify({ ...boundary, ...row })),
  ].join("\n"))
  isolated.check(`
    const { restoreBoundaryTypes } = await import("./window.mjs")
    const rows = ["before","child","cut","after"].map(uuid => ({ type: "system", uuid }))
    const history = await restoreBoundaryTypes(rows, "history.jsonl")
    assert.equal(history.length, 4)
    assert.deepEqual(history.map(row => row.subtype), [undefined, undefined, "compact_boundary", undefined])
    assert.deepEqual(history[2].compactMetadata, { trigger: "auto", preTokens: 123 })
  `)
})

test("Codex keeps completed compactions in order across streaming and replay without extra prompts", t => {
  const isolated = fixture(t, `
    import "./tabs"
    export { createSession, onSessionEvent } from "./session"
    export { harnessById } from "./harnesses"
  `)
  isolated.write("mock.mjs", `
    import { createInterface } from "node:readline"
    import { appendFileSync } from "node:fs"
    const sessionId = "test-divider"
    const send = msg => console.log(JSON.stringify({ jsonrpc:"2.0", ...msg }))
    const update = data => send({ method:"session/update", params:{ sessionId, update:data } })
    const chunk = text => update({ sessionUpdate:"agent_message_chunk", messageId:"same", content:{ type:"text", text } })
    const compact = (status, compactionId = "ok") => update({ sessionUpdate:"compaction_update", compactionId, status })
    for await (const line of createInterface({ input:process.stdin })) {
      const { id, method } = JSON.parse(line)
      if (id == null) continue
      let result = {}
      if (method === "initialize") result = { agentInfo:{ name:"offline", version:"0.1" }, agentCapabilities:{ loadSession:true } }
      if (method === "session/new" || method === "session/load")
        result = { sessionId, models:{ currentModelId:"test", availableModels:[{ modelId:"test", name:"Test" }] } }
      if (method === "session/load" || method === "session/prompt") {
        appendFileSync("calls", method + "\\n")
        if (method === "session/load") update({ sessionUpdate:"user_message_chunk", content:{ type:"text", text:"start" } })
        else result = { stopReason:"end_turn" }
        chunk("before")
        compact("in_progress")
        compact("completed")
        chunk("aft")
        compact("completed")
        chunk("er")
        compact("failed", "failed")
      }
      send({ id, result })
    }
  `)
  isolated.check(`
    import { readFileSync } from "node:fs"
    import { setTimeout as sleep } from "node:timers/promises"
    const { createSession, harnessById, onSessionEvent } = await import("./window.mjs")
    Object.assign(harnessById("codex"), { bin:path.basename(process.execPath), args:[path.resolve("mock.mjs")] })
    const tab = createSession({ model:"codex/test", cwd:process.cwd() })
    let events = 0
    const off = onSessionEvent(e => { if (e.type === "compacted") events++ })
    function check() {
      const replies = tab.store.messages.filter(row => row.type === "assistant")
      assert.equal(replies.length, 1)
      assert.deepEqual(replies[0].parts.map(p => p.text), ["before", "Session compacted", "after"])
      assert.equal(tab.store.messages.some(m => m.variant === "compaction"), false)
      assert.equal(tab.store.compacting, false)
      assert.equal(events, 1)
    }
    try {
      await tab.start({})
      assert.equal(tab.store.ready, true, tab.store.fatal)
      tab.send("start", { manual:true })
      for (let i=0; i<250 && (!events || tab.store.status !== "idle"); i++) await sleep(12)
      check()
      assert.equal(tab.store.messages.filter(m => m.variant === "warning").length, 1)
      await tab.load("test-divider")
      check()
      assert.equal(tab.store.messages.some(m => m.variant === "warning"), false)
      assert.equal(readFileSync("calls","utf8"), "session/prompt\\nsession/load\\n")
    } finally { off(); tab.dispose() }
  `)
})
