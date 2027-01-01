import test from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { buildSync } from "esbuild"

function fixture(t, contents) {
  const root = mkdtempSync(path.join(tmpdir(), "clanker isolated window "))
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
    export { queueTogether, setQueueTogether, setQueueOrganized, setFollowupMode } from "./queueconfig"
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
      if (method === "_session/steering") {
        const text = params.prompt[0].text
        appendFileSync("steered",text+"\\n")
        const refused=text==="declined" || (text==="retry-admitted" && !existsSync("admit-retry"))
        respond(id,{outcome:refused ? "promptRequired" : text==="uncertain" ? undefined : "injected"})
      }
      else if (method === "initialize") respond(id,{agentInfo:{name:"@agentclientprotocol/codex-acp",version:"2.16.1"},
        _meta:{steering:{supported:true}},agentCapabilities:{}})
      else if (method === "session/new") respond(id,{
        sessionId:"queue-test", models:{currentModelId:"test",availableModels:[{modelId:"test",name:"Test"}]},
      })
      else respond(id,{})
    }
  `)
  isolated.check(`
    import { existsSync, readFileSync, writeFileSync } from "node:fs"
    import { setTimeout as sleep } from "node:timers/promises"
    const {createSession,harnessById,queueTogether,setQueueTogether,setQueueOrganized,setFollowupMode,config} = await import("./window.mjs")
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
      send("third note")
      const [first,second,third] = tab.waitingItems()
      assert.ok(tab.lockWaiting(first.id))
      assert.equal(tab.changeWaiting(first.id,"merge",third.id),false)
      tab.unlockWaiting(first.id)
      assert.ok(tab.changeWaiting(third.id,"merge",first.id))
      assert.deepEqual(tab.waitingItems().map(row=>row.id),[first.id,second.id])
      assert.equal(tab.waitingItems()[0].text,"first note\\n\\nthird note")
      assert.ok(tab.changeWaiting(first.id,"edit","first note","first note\\n\\nthird note"))
      assert.equal(tab.changeWaiting(first.id,"merge",third.id),false)
      for (const name of ["x","y"]) tab.send("@"+name,{manual:true,pastes:[name],attachments:[{path:name,kind:"text"}]})
      const [x,y]=tab.waitingItems().slice(-2)
      assert.ok(tab.changeWaiting(y.id,"merge",x.id))
      assert.ok(tab.changeWaiting(x.id,"move",first.id))
      const merged=tab.waitingItems()[0]
      assert.equal(merged.id,x.id)
      assert.deepEqual(merged.attachments.map(item=>item.path),["x","y"])
      assert.deepEqual(merged.files,["x","y"])
      assert.deepEqual(merged.pastes,["x","y"])
      assert.ok(tab.changeWaiting(x.id,"move",second.id))
      assert.equal(tab.waitingItems().at(-1).id,x.id)
      assert.ok(tab.changeWaiting(x.id,"remove"))
      setFollowupMode("hold",tab)
      send("held")
      setQueueTogether(tab.store,true)
      assert.equal(config.codexQueue,"hold")
      assert.equal(queueTogether(tab.store),true)
      await sleep(50)
      assert.equal(requests().length,1)
      for (const text of ["inserted","uncertain","declined"]) {
        send(text)
        const row = tab.waitingItems().at(-1)
        assert.equal(tab.sendWaiting(row.id),"steering")
        assert.equal(tab.sendWaiting(row.id),false)
        await waitFor(()=>tab.store.messages.find(m=>m.id===row.id)?.followup!=="steering")
        assert.equal(tab.sendWaiting(row.id),false)
      }
      assert.equal(readFileSync("steered","utf8"),"inserted\\nuncertain\\ndeclined\\n")
      assert.equal(tab.store.messages.find(m=>m.text==="uncertain").followup,"unknown")
      const declined=tab.waitingItems().find(row=>row.text==="declined")
      const priorOrder=tab.waitingItems().map(row=>row.id)
      tab.setStore("pause",{reason:"user"})
      assert.equal(tab.sendWaiting(declined.id,declined.queueRevision,true),false)
      assert.equal(tab.store.pause.reason,"user")
      tab.setStore("pause",undefined)
      assert.equal(tab.sendWaiting(declined.id,declined.queueRevision,true),"steering")
      assert.equal(tab.sendWaiting(declined.id,declined.queueRevision,true),false)
      await waitFor(()=>tab.waitingItems().some(row=>row.id===declined.id))
      assert.deepEqual(tab.waitingItems().map(row=>row.id),priorOrder)
      assert.match(tab.waitingItems().find(row=>row.id===declined.id).queueReason,/did not admit/)
      send("retry-admitted")
      const retry=tab.waitingItems().at(-1)
      assert.equal(tab.sendWaiting(retry.id),"steering")
      await waitFor(()=>tab.waitingItems().some(row=>row.id===retry.id && row.solo))
      writeFileSync("admit-retry","ok")
      assert.equal(tab.sendWaiting(retry.id,tab.waitingItems().find(row=>row.id===retry.id).queueRevision,true),"steering")
      await waitFor(()=>tab.store.messages.find(row=>row.id===retry.id)?.followup==="steered")
      assert.equal(tab.waitingItems().some(row=>row.id===retry.id),false)
      assert.equal(requests().length,1)
      tab.send("file",{manual:true,pastes:["file"],attachments:[{kind:"text",name:"note",text:"body"}]})
      const file = tab.waitingItems().at(-1)
      assert.ok(tab.lockWaiting(file.id))
      assert.equal(tab.sendWaiting(file.id),false)
      assert.ok(tab.changeWaiting(file.id,"edit","edited","file"))
      assert.deepEqual(file.pastes,[])
      tab.unlockWaiting(file.id)
      assert.equal(tab.sendWaiting(file.id),false,"stale button")
      tab.setStore("permissionBlocked",true)
      assert.equal(tab.sendWaiting(file.id,file.queueRevision),false)
      tab.setStore("permissionBlocked",false)
      assert.equal(tab.sendWaiting(file.id,file.queueRevision),"next")
      assert.equal(tab.sendWaiting(file.id,file.queueRevision),false)
      assert.equal(requests().length,1)
      writeFileSync("release","ok")
      await waitFor(()=>tab.store.status==="idle" && requests().length>=2)
      assert.deepEqual(requests()[1],[{type:"text",text:"declined"}])
      assert.deepEqual(requests()[2],[{type:"text",text:"[note]\\nbody\\n[end of note]"},{type:"text",text:"edited"}])
      assert.deepEqual(requests()[3],[{type:"text",text:"first note\\n\\nsecond note"}])
      assert.equal(tab.waitingItems().length,1)
      assert.equal(tab.waitingItems()[0].followup,"hold")
      setQueueTogether(tab.store,false)
      assert.equal(tab.waitingItems().length,1)
      assert.equal(requests().length,4)
      const later=Date.now()+60000
      for (const [text,at] of [["early",later],["late",later+5000],["same",later],["/compact",later]])
        assert.ok(tab.schedulePrompt(text,at))
      const [held,early,late,same,command]=tab.waitingItems()
      for (const {id} of [held,late,command]) assert.equal(tab.changeWaiting(early.id,"merge",id),false)
      assert.ok(tab.changeWaiting(early.id,"merge",same.id))
      assert.equal(tab.waitingItems()[1].scheduledAt,later)
      assert.equal(config.sessionUnsent[tab.store.sessionID].find(row=>row.id===early.id).text,"early\\n\\nsame")
      assert.equal(tab.sendWaiting(early.id,tab.waitingItems()[1].queueRevision),"sending")
      await waitFor(()=>tab.store.status==="idle" && requests().length===5)
      assert.equal(requests().at(-1).at(-1).text,"early\\n\\nsame")
      assert.equal(tab.sendWaiting(early.id),false)
      assert.ok(!config.sessionUnsent[tab.store.sessionID].some(row=>row.id===early.id))
      for (const {id} of [late,command]) assert.ok(tab.changeWaiting(id,"remove"))
      for (const [together,expected] of [[false,["A","B"]],[true,["A\\n\\nB"]],["organized",["1. A\\n\\n2. B"]]]) {
        if (together==="organized") setQueueOrganized(tab.store,true)
        else setQueueTogether(tab.store,together)
        const start=requests().length
        const at=Date.now()+150
        assert.ok(tab.schedulePrompt("A",at))
        assert.ok(tab.schedulePrompt("B",at))
        assert.ok(tab.schedulePrompt("future",at+60000))
        await waitFor(()=>requests().length>=start+expected.length && tab.store.status==="idle")
        assert.deepEqual(requests().slice(start).map(p=>p.at(-1).text),expected)
        assert.ok(tab.waitingItems().every(item=>item.text==="held" || item.text==="future"))
      }
      for (const row of tab.waitingItems()) assert.ok(tab.changeWaiting(row.id,"remove"))
      const beforePause=requests().length
      tab.pause()
      tab.send("first file",{manual:true,attachments:[{path:"safe.txt",kind:"text"}]})
      send("unrelated middle")
      tab.send("voice note",{manual:true,voiceNotes:[{file:path.resolve("synthetic.wav"),duration:1,peaks:[.2]}]})
      send("final")
      const [a,b,c,d]=tab.waitingItems()
      const revisions=rows=>rows.map(row=>({id:row.id,revision:row.queueRevision??0}))
      assert.equal(tab.mergeWaiting(revisions([d,c,a]),true),false)
      assert.ok(tab.mergeWaiting(revisions([d,c,a])))
      assert.deepEqual(tab.waitingItems().map(row=>row.id),[a.id,b.id])
      assert.deepEqual(tab.waitingItems()[0].attachments.map(item=>item.path),["safe.txt"])
      assert.deepEqual(tab.waitingItems()[0].voiceNotes.map(note=>note.file),[path.resolve("synthetic.wav")])
      assert.ok(tab.mergeWaiting(revisions(tab.waitingItems()),true))
      assert.equal(tab.waitingItems().length,1)
      assert.equal(tab.store.pause.reason,"user")
      assert.equal(requests().length,beforePause)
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

test("optional instructions follow the active profile and change once on the next ordinary prompt", t => {
  const check = recoveryWindow(t)
  check(`
    const {registerPromptPart, behaviourParts, optionalPart, saveMemory, sessionStore, setOpen} = await import("./window.mjs")
    const local = {preferenceIntensity:"possible", contextRules:{when:{
      "clanker-memory-tools":"exclude", planning:"exclude", talk:"best", "clanker-tools-web":"exclude"
    }}}
    Object.assign(config, {memoryUse:true, planning:true, agentMix:{}, sessionAgentMix:{fresh:local}})
    registerPromptPart("clanker-memory-tools", () => "Memory instructions")
    registerPromptPart("clanker-testing", () => "# Testing\\nTESTING_BODY")
    registerPromptPart("clanker-anti-slop", () => undefined)
    registerPromptPart("clanker-tools-web", () => "Web disabled")
    registerPromptPart("talk", () => "Voice guidance")
    const ids = () => behaviourParts([], {sessionId:"fresh"}).map(p=>p.id)
    assert.ok(!ids().includes("planning") && !ids().includes("clanker-memory-tools"))
    assert.ok(ids().includes("clanker-tools-web") && !ids().includes("clanker-anti-slop"))
    config.agentMixFile = "claude"
    assert.ok(ids().includes("planning") && ids().includes("clanker-memory-tools"))
    config.agentMixFile = "prompt"
    config.planning = false
    const tab = make()
    const requests = () => existsSync("requests") ?
      readFileSync("requests","utf8").trim().split("\\n").map(line=>JSON.parse(line).prompt) : []
    async function send(text) {
      const count = requests().length
      tab.send(text,{manual:true})
      await until(() => tab.store.status === "idle" && requests().length === count + 1)
      return requests().at(-1).map(block=>block.text).join("\\n")
    }
    try {
      await tab.start({})
      assert.ok(tab.store.ready,tab.store.fatal)
      saveMemory(sessionStore(tab.store),{name:"sample",content:"PRIVATE_NOTE"})
      setOpen("fresh",["sample"])
      const parts = tab.previewContext()
      assert.equal(parts.find(p=>p.id==="talk").text,optionalPart(local,"talk","Voice guidance"))
      assert.ok(!parts.some(p=>p.id==="memory-manual"))
      assert.doesNotMatch(tab.costInventory().pending.join(" "),/PRIVATE_NOTE/)
      const first = await send("first")
      assert.match(first,/TESTING_BODY/)
      assert.match(first,/Web disabled/)
      assert.doesNotMatch(first,/PRIVATE_NOTE/)
      config.sessionAgentMix.fresh = {preferenceIntensity:"possible", contextRules:{when:{"clanker-testing":"exclude"}}}
      tab.refreshProfile()
      assert.match(tab.costInventory().pending.join(" "),/PRIVATE_NOTE/)
      assert.ok(tab.previewContext().some(p=>p.id==="memory-manual"))
      assert.equal(requests().length,1)
      const next = await send("next")
      assert.match(next,/No longer applies/)
      assert.match(next,/Voice guidance/)
      assert.match(next,/PRIVATE_NOTE/)
      assert.doesNotMatch(next,/TESTING_BODY|Web disabled/)
      assert.equal(await send("last"),"last")
      assert.equal(readFileSync("opened","utf8"),"session/new fresh\\n")
    } finally { tab.dispose() }
  `)
})

test("Codex isolates startup notifications and live compactions across concurrent tabs", t => {
  const isolated = fixture(t, `
    import "./tabs"
    export { createSession, onSessionEvent } from "./session"
    export { harnessById } from "./harnesses"
  `)
  isolated.write("mock.mjs", `
    import { createInterface } from "node:readline"
    const sessionId = "thread-" + process.pid
    const send = msg => console.log(JSON.stringify({ jsonrpc:"2.0", ...msg }))
    const update = (owner, update) => send({ method:"session/update", params:{ sessionId:owner, update } })
    const compact = owner => update(owner, { sessionUpdate:"compaction_update", compactionId:"same", status:"completed" })
    for await (const line of createInterface({ input:process.stdin })) {
      const { id, method, params } = JSON.parse(line)
      if (id == null) continue
      let result = {}
      if (method === "initialize") result = { agentInfo:{ name:"offline", version:"0.1" }, agentCapabilities:{} }
      if (method === "session/new") {
        compact("foreign")
        update("foreign", { sessionUpdate:"agent_message_chunk", content:{ type:"text", text:"foreign text" } })
        update("foreign", { sessionUpdate:"subagent_update", sessionId:"unrelated", title:"foreign agent" })
        update(sessionId, { sessionUpdate:"notice", title:"first " + sessionId })
        update(sessionId, { sessionUpdate:"notice", title:"second " + sessionId })
        result = { sessionId, models:{ currentModelId:"test", availableModels:[{ modelId:"test", name:"Test" }] } }
      }
      if (method === "session/prompt") {
        if (params.sessionId !== sessionId) process.exit(9)
        compact("foreign")
        compact(sessionId)
        result = { stopReason:"end_turn" }
      }
      send({ id, result })
    }
  `)
  isolated.check(`
    import { setTimeout as sleep } from "node:timers/promises"
    const { createSession, harnessById, onSessionEvent } = await import("./window.mjs")
    Object.assign(harnessById("codex"), { bin:path.basename(process.execPath), args:[path.resolve("mock.mjs")] })
    const tabs = [0,1].map(() => createSession({ model:"codex/test", cwd:process.cwd() }))
    const events = []
    const completed=[]
    const off = onSessionEvent(e => {
      if (e.type === "compacted") events.push(tabs.indexOf(e.session))
      if (e.type === "prompt.completed") completed.push([tabs.indexOf(e.session),e.id])
    })
    try {
      await Promise.all(tabs.map(tab => tab.start({})))
      assert.notEqual(tabs[0].store.sessionID, tabs[1].store.sessionID)
      assert.deepEqual(completed, [])
      assert.deepEqual(events, [])
      for (const {store} of tabs) {
        assert.equal(store.ready, true, store.fatal)
        assert.doesNotMatch(JSON.stringify(store.messages), /foreign|Session compacted/)
        assert.deepEqual(store.messages.filter(m => m.text?.endsWith(store.sessionID)).map(m => m.text),
          ["first " + store.sessionID, "second " + store.sessionID])
      }
      for (const [i, tab] of tabs.entries()) {
        tab.send("prompt " + i, { manual:true })
        for (let n=0; n<250 && (events.length <= i || tab.store.status !== "idle"); n++) await sleep(12)
        assert.deepEqual(events, i ? [0,1] : [0])
        assert.deepEqual(completed.map(row=>row[0]),i ? [0,1] : [0])
        assert.ok(completed[i][1])
        assert.doesNotMatch(JSON.stringify(tabs[1-i].store.messages), new RegExp("prompt " + i))
      }
    } finally { off(); for (const tab of tabs) tab.dispose() }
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

const directWindow = `
  import "./tabs"
  import { HARNESSES } from "./harnesses"
  // The actual Node executable can have codex-acp installed alongside it.
  for (const harness of HARNESSES) if (!harness.builtin) harness.bin = "offline-missing-" + harness.id
  export { createSession } from "./session"
  export { config, flushConfig } from "./config"
  export { modelInstalled, startupModel } from "./startup"
  export { listHarnessSessions } from "./harnesssessions"
  export { modelRoutes, providers, refreshModelLists, refreshProviders, saveKey } from "./providers"
`

test("metadata refresh upgrades matching favorites without prompting, changing tabs or trusting offline lists", t => {
  const isolated = fixture(t, directWindow)
  isolated.check(`
    const { config, createSession, modelRoutes, providers, refreshModelLists, refreshProviders, saveKey } = await import("./window.mjs")
    const old = "clanker/ollama/qwen3:4b", next = "clanker/ollama/qwen3.5:4b"
    Object.assign(config, {
      model:old, providersImported:true, favoriteModels:[old, "clanker/server/gpt-5.3-mini"],
      favoriteVariants:{[old]:["high"]}, recentModels:[old], modelEffort:{[old]:"high"},
      providers:{server:{custom:true, protocol:"chat", name:"Server", baseURL:"http://localhost:9090", models:["gpt-6-mini"]}}
    })
    saveKey("anthropic","only-for-metadata")
    const requests = []
    let tags = ["qwen3:4b","qwen3:4b-acode32k"]
    globalThis.fetch = async (url, init={}) => {
      requests.push([url,init])
      if (url === "http://127.0.0.1:11434/api/tags") return Response.json({models:tags.map(name=>({name}))})
      if (url === "https://api.anthropic.com/v1/models") return Response.json({data:[{id:"claude-opus-5-5"}]})
      if (url === "http://localhost:9090/v1/models") return new Response("",{status:403})
      if (url === "https://models.dev/api.json") return Response.json({})
      return new Response("",{status:404})
    }
    const tab=createSession({model:old,cwd:process.cwd()})
    try {
      await refreshProviders({discover:false})
      assert.deepEqual(modelRoutes("local").map(m=>m.value).sort(),[old,"clanker/server/gpt-6-mini"])
      assert.deepEqual(config.favoriteModels,[old,"clanker/server/gpt-5.3-mini"])
      tags=["qwen3:4b","qwen3.5:4b","qwen3.6:14b"]
      await Promise.all([refreshModelLists(), refreshModelLists()])
      assert.deepEqual(config.favoriteModels,[next,"clanker/server/gpt-5.3-mini"])
      assert.deepEqual(config.favoriteVariants,{[next]:["high"]})
      assert.equal(config.modelEffort[next],"high")
      assert.equal(tab.store.model,old)
      assert.equal(config.model,old)
      assert.deepEqual(config.recentModels,[old])
      assert.ok(modelRoutes("clanker").some(m=>m.value===next && m.version==="Latest installed"))
      assert.equal(providers.statuses.server,"access denied")
      assert.ok(!JSON.stringify(providers).includes("only-for-metadata"))
      assert.equal(requests.filter(([url])=>url.endsWith("/api/tags")).length,2)
      assert.equal(requests.find(([url])=>url.includes("anthropic.com"))[1].headers["x-api-key"],"only-for-metadata")
      assert.ok(requests.every(([url,init])=>!init.body && (init.method??"GET")==="GET" && /api.json|v1\\/models|api\\/tags/.test(url)))
    } finally { tab.dispose() }
  `)
})

const clankerFixture = `
  import { setTimeout as sleep } from "node:timers/promises"
  import { existsSync, writeFileSync } from "node:fs"
  const { config, createSession, listHarnessSessions, modelInstalled, startupModel, flushConfig } = await import("./window.mjs")
  const model = "clanker/studio/test"
  Object.assign(config, {model,providersImported:true, memoryUse:false, planning:false, autoAllow:true,
    providers:{studio:{name:"Studio",baseURL:"http://127.0.0.1:1234",custom:true,protocol:"chat"}}})
  let tab = createSession({model,cwd:process.cwd()})
  const calls = [], queue = []
  globalThis.fetch = async (url,init) => {
    calls.push({url,...JSON.parse(init.body)})
    const answer=queue.shift()
    if (typeof answer==="function") return answer(init)
    if (!answer) return new Response("",{status:500})
    return Response.json({choices:[{message:answer,finish_reason:answer.tool_calls?"tool_calls":"stop"}],
      usage:{prompt_tokens:12,completion_tokens:3}})
  }
  const call = (name,args) => ({tool_calls:[{id:"same-id",type:"function",function:{name,arguments:JSON.stringify(args)}}]})
  async function waitFor(done) {
    for(let i=0;i<200;i++) { if(done()) return; await sleep(12) }
    assert.fail(JSON.stringify([tab.store.fatal,tab.store.status,tab.store.messages.at(-1),calls.length]))
  }
  async function send(text) {
    tab.send(text,{manual:true})
    await waitFor(()=>tab.store.status==="idle")
    await sleep(20)
  }
  const replies=()=>tab.store.messages.filter(m=>m.type==="assistant")
`

test("Clanker-Code runs a connected model without a CLI, changes models, records usage and reopens locally", t => {
  const isolated = fixture(t, directWindow)
  isolated.check(clankerFixture + `
    try {
      assert.equal(modelInstalled(model),true)
      assert.equal(startupModel(),model)
      await tab.start({})
      assert.equal(tab.store.ready,true,tab.store.fatal)
      assert.equal(tab.store.engine,"clanker")
      tab.setAgent("chat")
      assert.equal(calls.length,0)
      queue.push({content:"first answer"})
      await send("hello")
      assert.equal(calls.length,1)
      assert.equal(calls[0].url,"http://127.0.0.1:1234/v1/chat/completions")
      assert.equal(calls[0].model,"test")
      assert.equal(calls[0].tools,undefined)
      assert.equal(replies()[0].parts[0].text,"first answer")
      assert.equal(replies()[0].clankerUsage[0].input,12)
      const id=tab.store.sessionID
      assert.equal(listHarnessSessions(process.cwd()).find(row=>row.sessionId===id).engine,"clanker")
      await tab.setModel("acode/studio/second") // a saved route from an older client
      assert.equal(tab.store.model,"clanker/studio/second")
      assert.equal(calls.length,1)
      tab.dispose()
      flushConfig()
      tab=createSession({model,cwd:process.cwd()})
      assert.equal(await tab.load(id),true)
      assert.equal(tab.store.model,"clanker/studio/second")
      assert.equal(calls.length,1)
      queue.push({content:"second answer"})
      await send("again")
      assert.equal(calls.length,2)
      assert.equal(calls[1].model,"second")
      assert.deepEqual(calls[1].messages.slice(-3).map(m=>m.content),["hello","first answer","again"])
      assert.equal(replies().length,2)
    } finally { tab.dispose() }
  `)
})

test("the built-in client rebuilds optional instructions without leaving a copy in chat", t => {
  const isolated = fixture(t, directWindow + 'export {registerPromptPart} from "./session"')
  isolated.check(clankerFixture + `
    const {registerPromptPart} = await import("./window.mjs")
    registerPromptPart("clanker-anti-slop", () => "OPTIONAL_RULE")
    try {
      await tab.start({})
      tab.setAgent("chat")
      queue.push({content:"first answer"},{content:"second answer"})
      await send("first")
      assert.match(calls[0].messages.find(m=>m.role==="system").content,/OPTIONAL_RULE/)
      config.sessionAgentMix = {[tab.store.sessionID]:{contextRules:{when:{"clanker-anti-slop":"exclude"}}}}
      tab.refreshProfile()
      assert.equal(calls.length,1)
      await send("second")
      assert.equal(calls.length,2)
      assert.doesNotMatch(JSON.stringify(calls[1].messages),/OPTIONAL_RULE/)
    } finally { tab.dispose() }
  `)
})

test("Clanker-Code preserves tool results and enforces mode restrictions and shell approval", t => {
  const isolated = fixture(t, directWindow)
  isolated.check(clankerFixture + `
    try {
      await tab.start({})
      tab.setAgent("plan")
      queue.push({content:"plan"})
      await send("plan")
      assert.deepEqual(calls[0].tools.map(t=>t.function.name),["List","Grep","Read"])
      tab.setAgent("build")
      writeFileSync("example.txt","workspace contents")
      queue.push(call("Read",{file_path:"example.txt"}), {content:"read it"})
      await send("read example")
      assert.equal(calls.length,3)
      assert.equal(calls[2].messages.at(-1).role,"tool")
      assert.equal(calls[2].messages.at(-1).tool_call_id,"same-id")
      assert.match(calls[2].messages.at(-1).content,/workspace contents/)
      queue.push(call("Bash",{command:"echo rejected > blocked.txt"}), {content:"stopped"})
      tab.send("check",{manual:true})
      await waitFor(()=>tab.store.permissions.length===1)
      assert.equal(tab.store.permissions[0].tool,"Bash")
      tab.replyPermission(tab.store.permissions[0].id,"reject")
      await waitFor(()=>tab.store.status==="idle")
      assert.equal(existsSync("blocked.txt"),false)
      assert.equal(replies()[1].parts[0].name,"Read")
      assert.equal(replies()[2].parts[0].name,"Bash")
      assert.notEqual(replies()[1].parts[0].id,replies()[2].parts[0].id)
    } finally { tab.dispose() }
  `)
})

test("Clanker-Code never prompts again on refresh, HTTP failure, cancellation or pause resume", t => {
  const isolated = fixture(t, directWindow)
  isolated.check(clankerFixture + `
    try {
      await tab.start({})
      tab.setAgent("chat")
      for(const status of [401,429]) {
        queue.push(()=>new Response("private response",{status}))
        await send("rejected")
        assert.match(replies().at(-1).error,new RegExp("HTTP "+status))
        assert.ok(!tab.store.resumeAt && !tab.store.authRequired)
      }
      queue.push(({signal})=>new Promise((resolve,reject)=>signal.addEventListener("abort",()=>reject(signal.reason))))
      tab.send("cancel",{manual:true})
      await waitFor(()=>calls.length===3)
      tab.send("future",{manual:true})
      tab.pause()
      await waitFor(()=>tab.store.status==="idle")
      tab.resume()
      await sleep(100)
      assert.equal(calls.length,3)
      assert.equal(tab.waitingItems()[0].followup,"hold")
    } finally { tab.dispose() }
  `)
})


test("copying merged prompts maps repeated attachment tokens to their own files in order", t => {
  const isolated = fixture(t, 'export { textWithPaths, selectionWithPaths } from "./attachments"')
  isolated.check(`
    const { textWithPaths, selectionWithPaths } = await import("./window.mjs")
    const attachments = ["first.png","second image.png"].map(path=>({path,token:"[Image 1]"}))
    const text = "one [Image 1]\\n\\ntwo [Image 1]"
    const expected = "one first.png\\n\\ntwo 'second image.png'"
    assert.equal(textWithPaths(text, attachments), expected)
    assert.equal(selectionWithPaths(text,[{type:"user",text,attachments}]), expected)
    assert.equal(textWithPaths("one [Image 1]", attachments), "one first.png\\n'second image.png'")
  `)
})

test("the unlisted local record works before startup and never queues a provider request", t => {
  const isolated = fixture(t, `
    import "./tabs"
    export { createSession } from "./session"
    export { config } from "./config"
  `)
  isolated.check(`
    const {createSession,config}=await import("./window.mjs")
    const tab=createSession({model:"codex/fixture",cwd:process.cwd()})
    const original=JSON.stringify(config.promptHistory)
    try {
      tab.setStore("permissionBlocked",true)
      tab.send("/grok",{manual:true})
      assert.equal(tab.store.messages.length,1)
      assert.equal(tab.store.messages[0].variant,"local-record")
      assert.equal(tab.store.view,"session")
      assert.equal(tab.waitingItems().length,0)
      assert.equal(tab.schedulePrompt("/grok", Date.now()+60000),false)
      assert.equal(JSON.stringify(config.promptHistory),original)
      assert.ok(!tab.store.booting)
    } finally { tab.dispose() }
    process.exit(0)
  `)
})

test("anti-slop agent tool is opt-in, checks only supplied text and stops on disable", t => {
  const isolated = fixture(t, directWindow + `
    export {registerPromptPart, registerToolPart, onSessionEvent} from "./session"
    export {antiTools, antiGuidance, antiControl, reviewReply} from "./anti-slop"
  `)
  isolated.check(clankerFixture + `
    const {registerPromptPart,registerToolPart,onSessionEvent,antiTools,antiGuidance,reviewReply,antiControl}=await import("./window.mjs")
    const restore=[registerPromptPart("qa-anti",antiGuidance),registerToolPart("qa-anti",antiTools),onSessionEvent(reviewReply)]
    try {
      assert.equal(antiGuidance({session:tab}),undefined)
      assert.deepEqual(antiTools(tab,{}),[])
      config.antiSlop={on:true,enabled:["prose"],guidance:false,agent:true}
      await tab.start({})
      tab.setAgent("build")
      assert.equal(calls.length,0)
      queue.push(call("anti_slop",{text:"Certainly! In order to start, click Run.",filename:"a.md"}),{content:"Absolutely! The test is complete."})
      await send("Review this sample")
      assert.equal(calls.length,2)
      assert.ok(calls[0].tools.some(t=>t.function.name==="anti_slop"))
      const report=calls[1].messages.at(-1)
      assert.equal(report.role,"tool")
      assert.match(report.content,/2 flags/)
      assert.match(antiControl(tab.store).extra,/1 flag/)
      assert.equal(antiGuidance({session:tab}),undefined)
      config.antiSlop.on=false
      queue.push({content:"Done"})
      await send("Next")
      assert.equal(calls.length,3)
      assert.ok(!calls[2].tools.some(t=>t.function.name==="anti_slop"))
      assert.equal(antiControl(tab.store).on,false)
    } finally { for(const off of restore)off(); tab.dispose() }
  `)
})

function recoveryWindow(t) {
  const isolated = fixture(t, `
    export { active, initTabs, restoreHandoff, handoffTabs, reopenTab, tabCloseWarning, closeTabsRight, addTab, closeTab, tabs } from "./tabs"
    export { createSession, registerPromptPart, behaviourParts } from "./session"
    export { optionalPart } from "./profile-policy"
    export { saveMemory, sessionStore, setOpen } from "../feature-plugins/memorytools"
    export { config, flushConfig, saveConfig } from "./config"
    export { writeConversation, forgetConversation } from "./conversations"
    export { harnessById } from "./harnesses"
  `)
  isolated.write("recovery.mjs", `
    import { createInterface } from "node:readline"
    import { appendFileSync, existsSync } from "node:fs"
    const send = msg => console.log(JSON.stringify({jsonrpc:"2.0", ...msg}))
    for await (const line of createInterface({input:process.stdin})) {
      const {id,method,params} = JSON.parse(line)
      if (id == null) continue
      let result = {}
      if (method.startsWith("session/set") && existsSync("reject-model")) {
        send({id,error:{code:-32603,message:"model unavailable"}})
        continue
      }
      if (method === "initialize") result = {agentInfo:{name:"offline",version:"0.1"}, agentCapabilities:{loadSession:true}}
      if (method === "session/load" || method === "session/new") {
        const sessionId = params.sessionId ?? "fresh"
        appendFileSync("opened",method+" "+sessionId+"\\n")
        if (method === "session/load" && (existsSync("missing") || existsSync("busy"))) {
          send({id,error:{code:-32603,message:existsSync("busy")?"Session is busy":"Session not found: "+sessionId}})
          continue
        }
        result = {sessionId, models:{currentModelId:existsSync("reject-model")?"other":"test",availableModels:[{modelId:"test",name:"Test"}]}}
        if (method === "session/load" && !existsSync("empty")) send({method:"session/update",params:{sessionId,
          update:{sessionUpdate:"user_message_chunk", content:{type:"text", text:"original"}}}})
      }
      if (method === "session/prompt") {
        appendFileSync("requests", JSON.stringify(params)+"\\n")
        const text = params.prompt.at(-1).text
        appendFileSync("submitted",text+"\\n")
        if (text.endsWith("pause-initial")) {
          const timer = setInterval(()=>{
            if(!existsSync("acknowledge-cancel"))return
            clearInterval(timer)
            send({id,result:{stopReason:"cancelled"}})
          },10)
          continue
        }
        if (text.endsWith("initial")) continue
        result = {stopReason:"end_turn"}
      }
      send({id,result})
    }
  `)
  return code => isolated.check(`
    import { readFileSync, existsSync, writeFileSync, unlinkSync } from "node:fs"
    import { setTimeout as sleep } from "node:timers/promises"
    const {createSession, config, flushConfig, harnessById, active, initTabs, tabCloseWarning, addTab,
      restoreHandoff, handoffTabs, reopenTab, closeTabsRight, closeTab, tabs, writeConversation, forgetConversation, saveConfig} = await import("./window.mjs")
    Object.assign(harnessById("codex"),{bin:path.basename(process.execPath),args:[path.resolve("recovery.mjs")]})
    const make = () => createSession({model:"codex/test",cwd:process.cwd()})
    async function until(done) {
      for (let i=0;i<350;i++) {
        if (done()) return
        await sleep(12)
      }
      assert.fail("timeout")
    }
    ${code}
    process.exit(0)
  `)
}

test("a live update opens empty native tabs fresh and preserves Reopen for the interrupted chat", t => {
  const check = recoveryWindow(t)
  check(`
    config.sessionEngines = {missing:"codex", previous:"codex"}
    config.sessionModels = {missing:"codex/test", previous:"codex/test"}
    config.sessionAgentMix = {missing:{preferences:["custom"]}}
    initTabs()
    await restoreHandoff({focus:"first", closed:["previous"],tabs:[
      {id:"missing", key:"first", empty:true, model:"codex/test"},
      {id:"background", key:"second", empty:true, model:"codex/test"},
    ]})
    await until(()=>active().store.ready)
    assert.equal(active().store.sessionID,"fresh")
    assert.deepEqual(config.sessionAgentMix.fresh.preferences,["custom"])
    assert.deepEqual(handoffTabs().tabs.map(t=>t.empty),[true,true])
    assert.equal(tabCloseWarning(active()),undefined)
    assert.equal(await reopenTab(),true)
    assert.equal(active().store.sessionID,"previous")
    assert.ok(active().store.messages.some(m=>m.text==="original"))
    assert.equal(readFileSync("opened","utf8"),"session/new fresh\\nsession/load previous\\n")
    assert.equal(existsSync("submitted"),false)
    const draft = addTab(make(),false)
    draft.draft.text = "still typing"
    assert.ok(tabCloseWarning(draft))
    closeTabsRight(active())
    assert.equal(draft.disposed,false)
    draft.dispose()
    active().dispose()
  `)
})

test("a hard stop restores only waiting prompts in edited order and never resends the active turn", t => {
  const check = recoveryWindow(t)
  check(`
    const tab = make()
    config.queueBatch = "one"
    await tab.start()
    assert.ok(tab.store.ready,tab.store.fatal)
    tab.send("initial",{manual:true})
    await until(()=>existsSync("submitted"))
    tab.send("first",{manual:true})
    tab.send("second",{manual:true})
    tab.send("needs image",{manual:true,images:[{mime:"image/png",data:"private"}]})
    const [a,b] = tab.waitingItems()
    assert.match(tabCloseWarning(tab),/3 waiting/)
    assert.equal(tab.changeWaiting(b.id,"move",a.id),true)
    assert.equal(tab.changeWaiting(a.id,"edit","corrected","first"),true)
    assert.deepEqual(config.sessionUnsent.fresh.map(row=>row.text),["second","corrected","needs image"])
    assert.ok(!JSON.stringify(config.sessionUnsent).includes("private"))
    // Exit immediately, without a flush, stop or dispose.
  `)
  check(`
    const tab = make()
    assert.equal(await tab.load("fresh"),true)
    await until(()=>tab.store.status==="idle" && readFileSync("submitted","utf8").includes("corrected"))
    assert.deepEqual(readFileSync("submitted","utf8").trim().split("\\n").slice(-3),["initial","second","corrected"])
    const saved = (await import("./window.mjs?disk")).config.sessionUnsent.fresh
    assert.deepEqual(saved.map(item=>item.followup),["incomplete"])
    assert.equal(tab.sendWaiting(saved[0].id),false)
    assert.equal(tab.changeWaiting(saved[0].id,"remove"),true)
    assert.equal(config.sessionUnsent.fresh,undefined)
    tab.dispose()
  `)
})

test("a paused queue head survives restart and other turns until explicitly resumed", t => {
  const check = recoveryWindow(t)
  check(`
    config.queueBatch="all"
    config.codexQueue="queue"
    const tab=make()
    await tab.start()
    tab.send("initial",{manual:true})
    await until(()=>existsSync("submitted"))
    for (const text of ["first","second","third"]) tab.send(text,{manual:true})
    const [a,b,c]=tab.waitingItems()
    assert.equal(tab.changeWaiting(a.id,"pause"),true)
    assert.equal(tab.changeWaiting(c.id,"pause"),true)
    assert.equal(tab.changeWaiting(b.id,"pause"),true)
    assert.equal(tab.changeWaiting(b.id,"resume"),true)
    assert.deepEqual(tab.waitingItems().map(row=>row.id),[a.id,b.id,c.id])
    assert.equal(tab.changeWaiting(c.id,"resume"),true)
    assert.equal(tab.changeWaiting(a.id,"edit","pinned","first"),true)
    assert.equal(tab.changeWaiting(a.id,"schedule",Date.now()+1000),false)
    assert.equal(tab.changeWaiting(a.id,"release"),false)
    assert.equal(tab.sendWaiting(a.id,a.queueRevision),false)
    assert.deepEqual(config.sessionUnsent.fresh.map(row=>row.text),["pinned","second","third"])
  `)
  check(`
    const tab=make()
    try {
      assert.equal(await tab.load("fresh"),true)
      const submitted=()=>readFileSync("submitted","utf8").trim().split("\\n").filter(Boolean)
      await until(()=>tab.store.status==="idle" && submitted().includes("third"))
      assert.deepEqual(submitted(),["initial","second","third"])
      const [pin]=tab.waitingItems()
      assert.equal(pin.followup,"paused")
      assert.equal(pin.queueRevision,2)
      assert.equal(tab.queueHeld(),0)
      tab.send("another",{manual:true})
      await until(()=>tab.store.status==="idle" && submitted().includes("another"))
      assert.equal(submitted().includes("pinned"),false)
      assert.equal(tab.changeWaiting(pin.id,"resume"),true)
      assert.equal(tab.changeWaiting(pin.id,"resume"),false)
      await until(()=>tab.store.status==="idle" && submitted().includes("pinned"))
      assert.deepEqual(submitted(),["initial","second","third","another","pinned"])
      assert.equal(config.sessionUnsent.fresh,undefined)
    } finally { tab.dispose() }
  `)
})

const originalChat = `
  config.sessionModels={previous:"codex/test"}
  config.sessionEngines={previous:"codex"}
  config.queueBatch="one"
  config.sessionUnsent={previous:["A","B","C"].map(text=>({id:text,text}))}
  const original = {type:"user",id:"original",text:"Earlier work",files:[]}
  writeConversation("previous",process.cwd(),"codex",[original])
  saveConfig()
  flushConfig()
`

test("waking a dormant queue honors a pause saved under the same prompt ID", t => {
  const check = recoveryWindow(t)
  check(originalChat + `
    const tab=make()
    try {
      await tab.load("previous",undefined,false)
      Object.assign(config.sessionUnsent.previous[0],{followup:"paused",text:"edited",queueRevision:2})
      saveConfig()
      flushConfig()
      await tab.ensureStarted()
      await until(()=>existsSync("submitted") && readFileSync("submitted","utf8").includes("C") && tab.store.status==="idle")
      assert.equal(readFileSync("submitted","utf8"),"B\\nC\\n")
      assert.deepEqual(tab.waitingItems().map(row=>[row.text,row.followup]),[["edited","paused"]])
    } finally { tab.dispose() }
  `)
})

test("failed replacement keeps the old ID and three prompts until a successful model selection", t => {
  const check = recoveryWindow(t)
  check(originalChat + `
    writeFileSync("missing","")
    writeFileSync("reject-model","")
    const tab = make()
    await tab.load("previous")
    assert.ok(tab.store.fatal)
    assert.equal(tab.store.sessionID,"previous")
    assert.equal(config.sessionUnsent.fresh,undefined)
    assert.deepEqual(config.sessionUnsent.previous.map(r=>r.text),["A","B","C"])
    assert.equal(existsSync("submitted"),false)
    tab.dispose()
  `)
  check(`
    unlinkSync("reject-model")
    const tab = make()
    await tab.load("previous")
    assert.equal(tab.store.sessionID,"fresh",tab.store.fatal)
    await until(()=>existsSync("submitted") && readFileSync("submitted","utf8").includes("C") && tab.store.status==="idle")
    assert.equal(readFileSync("submitted","utf8"),"A\\nB\\nC\\n")
    const requests=readFileSync("requests","utf8").trim().split("\\n").map(line=>JSON.parse(line))
    assert.ok(requests.every(r=>r.sessionId==="fresh"))
    assert.match(JSON.stringify(requests[0].prompt),/Earlier work/)
    assert.equal(config.sessionUnsent.previous,undefined)
    assert.equal(config.sessionUnsent.fresh,undefined)
    assert.deepEqual(config.sessionChains.fresh,["previous"])
    tab.dispose()
  `)
})

test("busy or empty Codex replay retains the original tab and never dispatches into a blank chat", t => {
  const check = recoveryWindow(t)
  check(originalChat + `
    initTabs()
    const tab = addTab(make())
    await tab.load("previous",undefined,false)
    const snapshot = () => handoffTabs().tabs.find(t=>t.id==="previous")
    for (const reason of ["busy","empty"]) {
      writeFileSync(reason,"")
      const started = reason==="busy" ? tab.ensureStarted() : tab.restart(true)
      assert.equal(snapshot().empty,false)
      await started
      assert.equal(snapshot().empty,false)
      assert.ok(tab.store.fatal,reason)
      assert.equal(tab.store.sessionID,"previous")
      assert.ok(tab.store.messages.some(m=>m.text==="Earlier work"))
      assert.deepEqual(tab.waitingItems().map(r=>r.text),["A","B","C"])
      assert.equal(existsSync("submitted"),false)
      unlinkSync(reason)
    }
    await tab.restart(true)
    await until(()=>existsSync("submitted") && readFileSync("submitted","utf8").includes("C"))
    assert.equal(readFileSync("submitted","utf8"),"A\\nB\\nC\\n")
    assert.doesNotMatch(readFileSync("opened","utf8"),/session.new/)
    tab.dispose()
  `)
})

test("a missing thread without recoverable history cannot take queued prompts to a new chat",t=>{
  const check=recoveryWindow(t)
  check(`
    config.sessionModels={previous:"codex/test"}
    config.sessionEngines={previous:"codex"}
    config.sessionUnsent={previous:[{id:"A",text:"next"}]}
    writeFileSync("missing","")
    const tab=make()
    await tab.load("previous")
    assert.equal(tab.store.sessionID,"previous")
    assert.match(tab.store.fatal,/Waiting prompts were not sent/)
    assert.equal(existsSync("submitted"),false)
    assert.equal(readFileSync("opened","utf8"),"session/load previous\\n")
    assert.deepEqual(tab.waitingItems().map(m=>m.text),["next"])
    tab.dispose()
  `)
})

test("only one window can resume a Codex thread, including after a crash or move", t => {
  const check = recoveryWindow(t)
  check(`
    import { fork } from "node:child_process"
    import { once } from "node:events"
    writeFileSync("contender.mjs", \`
      import path from "node:path"
      globalThis.fetch = () => Promise.reject(new Error("offline fixture"))
      const {createSession, config, harnessById} = await import("./window.mjs")
      Object.assign(harnessById("codex"),{bin:path.basename(process.execPath),args:[path.resolve("recovery.mjs")]})
      config.sessionEngines = {previous:"codex"}
      config.sessionModels = {previous:"codex/test"}
      const tab = createSession({model:"codex/test",cwd:process.cwd()})
      process.once("message",async () => {
        await tab.load("previous")
        process.send({ready:tab.store.ready,error:tab.store.fatal})
      })
      process.on("disconnect",()=>process.exit(0))
      process.send("waiting")
    \`)
    const contenders = [0,1].map(() => fork("contender.mjs", [], {execArgv:["--conditions=browser"]}))
    try {
      await Promise.all(contenders.map(child => once(child,"message")))
      const answers = await Promise.all(contenders.map(async child => {
        const reply = once(child,"message")
        child.send("load")
        return (await reply)[0]
      }))
      assert.equal(answers.filter(x => x.ready).length, 1, JSON.stringify(answers))
      assert.match(answers.find(x => !x.ready).error, /already open/)
      assert.equal(readFileSync("opened","utf8"),"session/load previous\\n")
    } finally {
      await Promise.all(contenders.map(async child => {
        if (child.exitCode != null || child.signalCode) return
        const exit = once(child,"exit")
        child.kill("SIGKILL")
        await exit
      }))
    }
    config.sessionEngines = {previous:"codex"}
    config.sessionModels = {previous:"codex/test"}
    for (let i=0;i<2;i++) {
      const tab = make()
      await tab.load("previous")
      assert.equal(tab.store.ready,true,tab.store.fatal)
      tab.dispose({moved:true})
    }
    assert.equal(readFileSync("opened","utf8"),"session/load previous\\n".repeat(3))
    assert.equal(existsSync("submitted"),false)
  `)
})

test("a dormant copy cannot resend prompts already delivered by another tab",t=>{
  const check=recoveryWindow(t)
  check(originalChat + `
    const asleep=make(), other=make()
    await asleep.load("previous",undefined,false)
    await other.load("previous")
    await until(()=>existsSync("submitted") && readFileSync("submitted","utf8").includes("C") && other.store.status==="idle")
    await asleep.ensureStarted()
    await sleep(100)
    assert.match(asleep.store.fatal, /already open/)
    assert.equal(readFileSync("submitted","utf8"),"A\\nB\\nC\\n")
    assert.equal(asleep.waitingItems().length,0)
    other.dispose()
    asleep.dispose()
  `)
})

test("busy close requires confirmation, /reopen survives process exit with queue and draft intact",t=>{
  const check=recoveryWindow(t)
  check(`
    initTabs()
    const tab=addTab(make())
    await tab.start()
    tab.send("initial",{manual:true})
    await until(()=>existsSync("submitted"))
    tab.send("next",{manual:true})
    tab.draft.text="not submitted"
    tab.saveDraft(tab.draft.text)
    assert.equal(closeTab(tab),false)
    assert.equal(tab.disposed,false)
    assert.equal(closeTab(tab,{confirmed:true}),true)
    assert.equal(tab.disposed,true)
    assert.equal(readFileSync("requests","utf8").trim().split("\\n").length,1)
  `)
  check(`
    initTabs()
    assert.equal(await reopenTab(),true)
    const tab=active()
    assert.equal(tab.store.sessionID,"fresh")
    assert.equal(tab.draft.text,"not submitted")
    await until(()=>readFileSync("submitted","utf8").includes("next"))
    assert.ok(readFileSync("submitted","utf8").endsWith("initial\\nnext\\n"))
    assert.equal(await reopenTab(),false)
    tab.dispose()
  `)
})

test("dormant tabs can be reopened and deleted chats cannot be resurrected",t=>{
  const check=recoveryWindow(t)
  check(`
    config.sessionModels={previous:"codex/test"}
    config.sessionEngines={previous:"codex"}
    initTabs()
    const tab=addTab(make(),false)
    await tab.load("previous",undefined,false)
    assert.equal(closeTab(tab),true)
    assert.deepEqual(handoffTabs().closed,["previous"])
    forgetConversation("previous")
    assert.equal(await reopenTab(),false)
    assert.equal(existsSync("opened"),false)
  `)
})

test("prompts entered before session/new survive loss of the starting process",t=>{
  const check=recoveryWindow(t)
  check(`
    const tab=make()
    void tab.start()
    tab.send("early one",{manual:true})
    tab.send("early two",{manual:true})
    assert.match(tab.store.sessionID,/^clanker-pending-/)
    assert.equal(tab.waitingItems().length,2)
  `)
  check(`
    const [key]=Object.keys(config.sessionUnsent)
    assert.match(key,/^clanker-pending-/)
    const tab=make()
    await tab.load(key)
    await until(()=>existsSync("submitted") && readFileSync("submitted","utf8").includes("early two"))
    assert.equal(readFileSync("opened","utf8"),"session/new fresh\\n")
    assert.equal(readFileSync("submitted","utf8"),"early one\\nearly two\\n")
    assert.equal(config.sessionUnsent[key],undefined)
    assert.equal(config.sessionUnsent.fresh,undefined)
    tab.dispose()
  `)
})

test("restarting an unused native tab does not try to resume its provisional provider ID",t=>{
  const check=recoveryWindow(t)
  check(`
    const tab=make()
    await tab.start()
    await tab.restart(true)
    assert.equal(tab.store.ready,true)
    assert.equal(readFileSync("opened","utf8"),"session/new fresh\\nsession/new fresh\\n")
    tab.dispose()
  `)
})

test("manual pause keeps prompts and attachments local until explicit resume, then drains once", t => {
  const isolated=fixture(t,directWindow)
  isolated.check(clankerFixture+`
    try {
      await tab.start({})
      tab.setAgent("chat")
      tab.pause()
      const since=tab.store.pause.since
      const asset=path.resolve("note.txt")
      writeFileSync(asset,"first attachment")
      const message="wait here [File note.txt]"
      tab.send(message,{manual:true,attachments:[{path:asset,kind:"text",token:"[File note.txt]",name:"note.txt",mime:"text/plain",text:"first attachment"}]})
      await sleep(50)
      assert.equal(tab.store.pause?.since,since)
      assert.equal(calls.length,0)
      const pending=tab.waitingItems()
      assert.equal(pending.length,1)
      assert.equal(pending[0].text,message)
      assert.equal(pending[0].attachments[0].path,asset)
      assert.equal(config.sessionPauses[tab.store.sessionID].reason,"user")
      assert.equal(config.sessionUnsent[tab.store.sessionID].length,1)
      assert.equal(tab.sendWaiting(pending[0].id),false)
      queue.push({content:"released"})
      tab.resume()
      await waitFor(()=>calls.length===1 && tab.store.status==="idle")
      assert.equal(tab.store.pause,undefined)
      assert.equal(tab.waitingItems().length,0)
      assert.ok(JSON.stringify(calls[0]).includes("wait here"))
      assert.ok(JSON.stringify(calls[0]).includes("first attachment"))
      tab.resume()
      await sleep(30)
      assert.equal(calls.length,1)
    } finally {tab.dispose()}
  `)
})

test("pausing before startup queues messages without starting a harness until Resume",t=>{
  const isolated=fixture(t,directWindow)
  isolated.check(clankerFixture+`
    try {
      tab.pause()
      tab.send("waiting before startup",{manual:true})
      await sleep(60)
      assert.ok(tab.store.pause && !tab.store.booting)
      assert.equal(tab.store.ready,false)
      assert.equal(calls.length,0)
      assert.equal(tab.waitingItems().length,1)
      queue.push({content:"started"})
      tab.resume()
      await waitFor(()=>calls.length===1 && tab.store.status==="idle")
      assert.equal(tab.waitingItems().length,0)
      assert.ok(JSON.stringify(calls[0]).includes("waiting before startup"))
    } finally {tab.dispose()}
  `)
})

test("a prompt during an interrupted turn waits for Resume without a synthetic continuation",t=>{
  const isolated=fixture(t,directWindow)
  isolated.check(clankerFixture+`
    try {
      await tab.start({})
      tab.setAgent("chat")
      queue.push(({signal})=>new Promise((resolve,reject)=>signal.addEventListener("abort",()=>reject(signal.reason))))
      tab.send("starting",{manual:true})
      await waitFor(()=>calls.length===1)
      tab.pause()
      tab.send("follow-up while stopped",{manual:true})
      await waitFor(()=>tab.store.status==="idle")
      assert.equal(tab.store.pause?.reason,"user")
      assert.equal(calls.length,1)
      queue.push({content:"resumed"})
      tab.resume()
      await waitFor(()=>calls.length===2 && tab.store.status==="idle")
      assert.ok(JSON.stringify(calls[1]).includes("follow-up while stopped"))
      assert.equal(tab.waitingItems().length,0)
    } finally {tab.dispose()}
  `)
})

test("Codex cancellation cannot reorder an earlier queued prompt behind a paused arrival",t=>{
  const check=recoveryWindow(t)
  check(`
    config.queueBatch="one"
    config.codexQueue="queue"
    const tab=make()
    try {
      await tab.start()
      const submitted=()=>readFileSync("submitted","utf8").trim().split("\\n")
      tab.send("pause-initial",{manual:true})
      await until(()=>existsSync("submitted"))
      tab.send("queued-earlier",{manual:true})
      tab.pause()
      tab.send("submitted-during-pause",{manual:true})
      assert.equal(tab.store.pause?.reason,"user")
      writeFileSync("acknowledge-cancel","ok")
      await until(()=>tab.store.status==="idle")
      assert.equal(submitted().at(-1),"pause-initial")
      assert.deepEqual(config.sessionUnsent.fresh.map(row=>row.text),["queued-earlier","submitted-during-pause"])
      tab.resume()
      await until(()=>tab.store.status==="idle"&&submitted().at(-1)==="submitted-during-pause")
      assert.deepEqual(submitted().slice(-3),["pause-initial","queued-earlier","submitted-during-pause"])
      assert.equal(tab.waitingItems().length,0)
    }finally{tab.dispose()}
  `)
})

test("reopening a paused Codex tab holds old and new messages until the user resumes",t=>{
  const check=recoveryWindow(t)
  check(`
    const tab=make()
    config.queueBatch="one"
    await tab.start()
    tab.pause()
    tab.send("before restart",{manual:true})
    flushConfig()
    assert.equal(existsSync("submitted"),false)
  `)
  check(`
    const tab=make()
    try {
      assert.equal(await tab.load("fresh"),true)
      await until(()=>tab.store.ready)
      assert.equal(tab.store.pause?.reason,"user")
      tab.send("after restart",{manual:true})
      await sleep(120)
      assert.equal(existsSync("submitted"),false)
      assert.deepEqual(tab.waitingItems().map(r=>r.text),["before restart","after restart"])
      tab.resume()
      await until(()=>tab.store.status==="idle"&&existsSync("submitted"))
      assert.deepEqual(readFileSync("submitted","utf8").trim().split("\\n").slice(-2),["before restart","after restart"])
    }finally{tab.dispose()}
  `)
})

test("submitting a prompt leaves a timed break and its original deadline intact",t=>{
  const isolated=fixture(t,directWindow)
  isolated.check(clankerFixture+`
    try {
      await tab.start({})
      tab.setAgent("chat")
      const until=Date.now()+60_000
      tab.pause(until,"break")
      tab.send("wait for the timer",{manual:true})
      await sleep(80)
      assert.equal(tab.store.pause.until,until)
      assert.equal(tab.store.pause.reason,"break")
      assert.equal(calls.length,0)
      queue.push({content:"released"})
      tab.resume()
      await waitFor(()=>calls.length===1 && tab.store.status==="idle")
    }finally{tab.dispose()}
  `)
})

test("Box memory follows a chat across providers and scopes its notes to real projects", t => {
  const isolated = fixture(t, `
    export * from "../feature-plugins/memorytools.js"
    export { config } from "./config.js"
    export { linkConversation, forkConversation, setChatMemoryBudget, chatMemoryBudget,
      hasMemoryPreferences, setMemoryPaused } from "./conversations.js"
  `)
  isolated.check(`
    import {mkdirSync,symlinkSync} from "node:fs"
    process.env.CLANKER_BOX_DIR = process.cwd()
    for (const name of ["Cobalt","CobaltForge","Amber"]) mkdirSync("Projekt/"+name,{recursive:true})
    if (process.platform !== "win32") symlinkSync(process.cwd(),"Projekt/Outside")
    const m = await import("./window.mjs")
    m.config.memoryUse = true
    const store = {sessionID:"original",cwd:process.cwd(),model:"codex/example"}
    assert.equal(m.boxMemoryChoices().includes("Outside"),false)
    m.prepareBoxMemory(store,"Work on CobaltForge")
    const library = m.sessionStore(store)
    assert.equal(library.project,"CobaltForge")
    m.saveMemory(library,{name:"where",content:"Local cobalt"})
    m.saveMemory(library,{name:"where",scope:"shared",content:"Universal signal"})
    m.setChatMemoryBudget("original",768)
    assert.equal(m.hasMemoryPreferences("original"),true)
    let id = store.sessionID
    for (const [next,model] of [["sdk","claude"],["direct","clanker/local"],["acp","opencode/demo"]]) {
      m.linkConversation(id,next)
      id = next
      const session = {store:{...store,sessionID:id,model}}
      assert.equal(m.chatMemoryBudget(id),768)
      assert.equal(m.sessionStore(session.store).project,"CobaltForge")
      const delivery = m.pendingMemory(session,false,"cobalt signal")
      assert.match(delivery.text,/Universal signal/)
      assert.match(delivery.text,/Local cobalt/)
      delivery.accept()
      assert.ok(!m.pendingMemory(session,false,"cobalt signal")?.text)
      m.setMemoryPaused(id,true)
      assert.equal(m.pendingMemory(session,false,"cobalt signal"),undefined)
      m.setMemoryPaused(id,false)
    }
    m.forkConversation(id,"copy")
    m.setChatMemoryBudget("copy",1024)
    const fork = {...store,sessionID:"copy"}
    assert.equal(m.sessionStore(fork).project,"CobaltForge")
    m.prepareBoxMemory(fork,"Compare Cobalt and Amber")
    assert.equal(m.sessionStore(fork).project,undefined)
    m.selectBoxMemory(fork,"Amber")
    m.prepareBoxMemory(fork,"CobaltForge")
    assert.equal(m.sessionStore(fork).project,"Amber")
    assert.deepEqual(m.listMemories(m.sessionStore(fork)).map(n=>n.id),["where"])
    assert.equal(m.sessionStore(store).project,"CobaltForge")
    assert.equal(m.chatMemoryBudget("original"),768)
    m.selectBoxMemory(fork,"*")
    assert.equal(m.sessionStore(fork).project,undefined)
    assert.throws(()=>m.selectBoxMemory(fork,"../private"))
  `)
})

test("the built-in audio route sends the reviewed WAV once and never reinjects a local voice note", t => {
  const isolated=fixture(t,directWindow+'\nexport {storeVoicePCM,voiceNoteWav} from "./voicenote.js"')
  isolated.check(`
    import {setTimeout as wait} from "node:timers/promises"
    const {createSession,storeVoicePCM,voiceNoteWav,config,saveKey}=await import("./window.mjs")
    const model="clanker/openai/gpt-audio-1.5"
    Object.assign(config,{model,providersImported:true,memoryUse:false,planning:false})
    saveKey("openai","fixture")
    const requests=[]
    globalThis.fetch=async (url,options)=>{
      if(!options?.body)return Response.json({})
      requests.push({url,body:JSON.parse(options.body)})
      return Response.json({choices:[{message:{content:"Received"},finish_reason:"stop"}],usage:{prompt_tokens:12,completion_tokens:3}})
    }
    const tab=createSession({model,cwd:process.cwd()})
    const wav=storeVoicePCM(Buffer.alloc(3200,5))
    const bytes=voiceNoteWav(wav.file).toString("base64")
    async function send(text,note) {
      tab.send(text,{manual:true,voiceNotes:note?[note]:undefined})
      for(let i=0;i<200 && tab.store.status!=="idle";i++)await wait(12)
      assert.equal(tab.store.status,"idle")
    }
    try {
      await tab.start({})
      tab.setAgent("chat")
      assert.equal(tab.audioTransport(),"audio")
      await send("Transcribed only",wav)
      assert.equal(requests.length,1,tab.store.fatal)
      assert.ok(!JSON.stringify(requests).includes(bytes))
      await send("Listen",{...wav,mode:"audio",model,transport:"audio"})
      assert.equal(requests.length,2,tab.store.fatal)
      assert.ok(requests[1].url.endsWith("/chat/completions"))
      const audio=requests[1].body.messages.at(-1).content.find(part=>part.type==="input_audio")
      assert.deepEqual(audio.input_audio,{format:"wav",data:bytes})
      assert.ok(!JSON.stringify(requests[1].body).includes(wav.file))
      await send("Next")
      assert.equal(requests.length,3)
      assert.ok(!JSON.stringify(requests[2]).includes(bytes))
      assert.ok(!JSON.stringify(tab.store.messages).includes(bytes))
      assert.equal(tab.store.messages.filter(m=>m.voiceNotes?.length).length,2)
    }finally{tab.dispose()}
  `)
})

test("reopening and appending does not erase old message and thought clocks", t => {
  const isolated = fixture(t, `
    import "./tabs"
    export { createSession } from "./session"
    export { harnessById } from "./harnesses"
    export { readConversation, writeConversation } from "./conversations"
  `)
  isolated.write("clock.mjs", `
    import { createInterface } from "node:readline"
    const send = msg => console.log(JSON.stringify({ jsonrpc:"2.0", ...msg }))
    for await (const line of createInterface({input:process.stdin})) {
      const {id,method,params} = JSON.parse(line)
      if (id == null) continue
      const {sessionId} = params ?? {}
      let result = {}
      if (method === "initialize") result = { agentInfo:{ name:"offline", version:"0.1" }, agentCapabilities:{ loadSession:true } }
      if (method === "session/load" || method === "session/prompt") {
        const chunk = (sessionUpdate,text) => send({method:"session/update", params:{sessionId,update:{
          sessionUpdate,content:{type:"text",text}
        }}})
        if (method === "session/load") {
          result = { sessionId, models:{currentModelId:"test", availableModels:[{modelId:"test",name:"Test"}]} }
          for (const n of [1,2]) {
            chunk("user_message_chunk", "again")
            chunk("agent_thought_chunk","summary " + n)
            chunk("agent_message_chunk","answer " + n)
          }
        } else {
          chunk("agent_message_chunk", "new answer")
          result = { stopReason:"end_turn" }
        }
      }
      send({id,result})
    }
  `)
  isolated.check(`
    import { setTimeout as sleep } from "node:timers/promises"
    const {createSession,harnessById,writeConversation,readConversation} = await import("./window.mjs")
    const cwd = process.cwd(), id = "test-clock"
    Object.assign(harnessById("codex"), {bin:path.basename(process.execPath),args:[path.resolve("clock.mjs")]})
    const original = [1,2].flatMap(n => {
      const time = Date.UTC(2020,0,n)
      return [{type:"user", text:"again", id:"u"+n, time, files:[]},
        {type:"assistant", id:"a"+n, start:time+10, end:time+5000, parts:[
          {type:"reasoning", text:"summary "+n, start:time+20, end:time+20+n*1000},
          {type:"text", text:"answer "+n}
        ]}]
    })
    writeConversation(id,cwd,"codex",original)
    const tab=createSession({model:"codex/test",cwd})
    const clocks = rows => rows.slice(0,4).map(m => m.type==="user" ? m.time : [m.start,m.end,m.parts[0].start,m.parts[0].end])
    try {
      tab.setStore("engine","codex")
      tab.setStore("sessionID",id)
      await tab.start({resume:id})
      assert.equal(tab.store.ready,true,tab.store.fatal)
      assert.deepEqual(clocks(tab.store.messages),clocks(original))
      tab.send("append",{manual:true})
      for (let i=0;i<200 && readConversation(id,cwd).length<6;i++) await sleep(15)
      const written = readConversation(id,cwd)
      assert.equal(written.at(-1).parts.at(-1).text,"new answer")
      assert.deepEqual(clocks(written),clocks(original))
      assert.ok(written.at(-1).start > original.at(-1).end)
    } finally { tab.dispose() }
  `)
})

test("closing Claude on completion flushes the compact timing snapshot before restart", t => {
  const isolated = fixture(t, `
    import "./tabs"
    export { createSession, onSessionEvent } from "./session"
    export { readConversation } from "./conversations"
  `)
  isolated.write("mock-sdk.cjs", `
    const {setTimeout:sleep} = require("node:timers/promises")
    const msg = {id:"test", model:"offline", content:[{type:"thinking",thinking:"summary"},{type:"text",text:"finished"}]}
    const answer = {type:"assistant",uuid:"answer",message:msg}
    exports.getSessionMessages = async () => [
      {type:"user",uuid:"user",timestamp:Date.now()-400,message:{content:"test"}},
      {...answer,timestamp:new Date().toISOString()}
    ]
    exports.tool = exports.createSdkMcpServer = () => ({})
    exports.query = ({prompt}) => ({
      close(){}, async initializationResult(){return {}}, async mcpServerStatus(){return []},
      async *[Symbol.asyncIterator]() {
        for await(const input of prompt){
          const stream = (type,fields) => ({type:"stream_event",event:{type,index:0,...fields}})
          yield stream("message_start",{message:{id:msg.id}})
          yield stream("content_block_start",{content_block:msg.content[0]})
          await sleep(20)
          yield stream("content_block_stop")
          yield answer
          yield {type:"result",subtype:"success"}
          return
        }
      },
    })
  `)
  isolated.check(`
    import {registerHooks} from "node:module"
    import {pathToFileURL} from "node:url"
    import {setTimeout as sleep} from "node:timers/promises"
    const url = pathToFileURL(path.resolve("mock-sdk.cjs")).href
    registerHooks({ resolve(specifier, context, next) {
      return specifier === "@anthropic-ai/claude-agent-sdk" ? {url, shortCircuit:true} : next(specifier,context)
    } })
    process.env.CLAUDE_CODE_PATH = process.execPath
    const {createSession,onSessionEvent,readConversation} = await import("./window.mjs")
    const cwd = process.cwd(), id = "12345678-4321-4321-4321-123456789abc"
    const tab = createSession({model:"default",cwd})
    let elapsed
    const off = onSessionEvent(e => {
      if(e.type !== "prompt.completed") return
      const part = tab.store.messages.find(m => m.type==="assistant").parts[0]
      elapsed = part.end-part.start
      tab.dispose()
    })
    await tab.start({sessionId:id})
    assert.equal(tab.store.ready,true,tab.store.fatal)
    tab.send("test",{manual:true})
    for(let i=0;i<200 && elapsed===undefined;i++)await sleep(15)
    off()
    assert.ok(elapsed > 0)
    const saved = readConversation(id,cwd)
    assert.equal(saved?.length,2)
    assert.ok(!JSON.stringify(saved).includes("summary"))
    const next = createSession({model:"default",cwd})
    try {
      await next.load(id,"old",false)
      const row = next.store.messages.find(m=>m.type==="assistant")
      const part = row.parts.find(p=>p.type==="reasoning")
      assert.equal(part.end-part.start,elapsed)
      assert.ok(next.store.messages[0].time > 0)
    } finally { next.dispose() }
  `)
})

test("disabling REA during session/load drops the stale MCP plan without sending a prompt", t => {
  const isolated = fixture(t, `
    import "./tabs"
    export { createSession } from "./session"
    export { harnessById } from "./harnesses"
    export { config } from "./config"
  `)
  isolated.write("mock.mjs", `
    import {createInterface} from "node:readline"
    import {appendFileSync,existsSync} from "node:fs"
    import {setTimeout as sleep} from "node:timers/promises"
    const send = msg => console.log(JSON.stringify({jsonrpc:"2.0", ...msg}))
    for await(const line of createInterface({input:process.stdin})) {
      const {id,method,params} = JSON.parse(line)
      if (id == null) continue
      let result = {}
      if (method === "initialize") result={agentInfo:{name:"offline", version:"0.1"},agentCapabilities:{loadSession:true}}
      if (method === "session/prompt") appendFileSync("calls","prompt\\n")
      if (method==="session/load" || method==="session/new") {
        const {sessionId,mcpServers} = params
        appendFileSync("calls",method+" "+sessionId+" "+mcpServers.some(s=>s.name==="rea")+"\\n")
        while (!existsSync("release")) await sleep(10)
        send({method:"session/update",params:{sessionId,update:{sessionUpdate:"user_message_chunk",messageId:"q",content:{type:"text",text:"old"}}}})
        result={sessionId,models:{currentModelId:"test",availableModels:[{modelId:"test",name:"Test"}]}}
      }
      send({id,result})
    }
  `)
  isolated.check(`
    import {existsSync,readFileSync,mkdirSync,writeFileSync} from "node:fs"
    import {setTimeout as sleep} from "node:timers/promises"
    const {createSession,harnessById,config} = await import("./window.mjs")
    mkdirSync("scripts")
    writeFileSync("package.json",JSON.stringify({name:"rea-agents",version:"7.2.0"}))
    writeFileSync("scripts/rea.mjs","// inert fixture")
    const nodePath=process.platform==="win32" ? process.execPath : path.resolve("fixture-node")
    if (process.platform!=="win32") writeFileSync(nodePath,"#!/bin/sh\\necho v26.12.1\\n",{mode:0o755})
    config.rea={enabled:true,cliPath:path.resolve("scripts/rea.mjs"),nodePath}
    config.sessionModels={"test-rea":"codex/test"}
    Object.assign(harnessById("codex"),{bin:path.basename(process.execPath),args:[path.resolve("mock.mjs")]})
    const tab=createSession({model:"codex/test",cwd:process.cwd()})
    try {
      const first=tab.load("test-rea")
      for(let i=0;i<300&&!existsSync("calls");i++)await sleep(12)
      assert.equal(readFileSync("calls","utf8"),"session/load test-rea true\\n")
      config.rea.enabled=false
      const refresh=tab.reloadMcp()
      writeFileSync("release","ok")
      await Promise.all([first,refresh])
      for(let i=0;i<300&&tab.store.booting;i++)await sleep(12)
      assert.equal(tab.store.ready,true,tab.store.fatal)
      assert.equal(tab.store.sessionID,"test-rea")
      assert.equal(tab.store.mcp.some(row=>row.name==="rea"),false)
      assert.equal(readFileSync("calls","utf8"),"session/load test-rea true\\nsession/load test-rea false\\n")
    } finally {tab.dispose()}
  `)
})

test("older built-in routes and indexes reopen as Clanker-Code without touching prompt text", t => {
  const isolated = fixture(t, `
    import "./tabs"
    export { createSession, harnessSession, TODO_TOOL } from "./session"
    export { config, saveConfig, flushConfig, reloadConfig } from "./config"
    export { configDir, stateDir } from "./paths"
    export { acpConversationIndex } from "./conversations"
    export { harnessModel } from "./providers"
    export { accessFor } from "./access"
  `)
  isolated.check(`
    import {mkdirSync,writeFileSync,readFileSync} from "node:fs"
    const app = await import("./window.mjs")
    const file = path.join(app.configDir,"config.json")
    const before = "acode/studio/test", after = "clanker/studio/test"
    mkdirSync(app.configDir,{recursive:true})
    writeFileSync(file,JSON.stringify({
      model:before, sessionModels:{old:before}, sessionEngines:{old:"acode"},
      sessionDrafts:{old:"acode/must-stay"}, harnessAccess:{acode:{runTests:false}},
      mcpAccess:{acode:{example:false}}, promptHistory:["acode/must-stay"]
    }))
    app.reloadConfig()
    const index = path.join(app.stateDir,"acp-index")
    mkdirSync(index,{recursive:true})
    writeFileSync(path.join(index,"old.json"),JSON.stringify({id:"old",engine:"acode",cwd:process.cwd()}))
    assert.equal(app.acpConversationIndex(["old"])[0].engine,"clanker")
    assert.equal(app.TODO_TOOL,"mcp__clanker__todowrite")
    assert.equal(app.harnessSession("old"),"clanker")
    assert.equal(app.harnessModel(before).harness.id,"clanker")
    assert.equal(app.harnessModel(after).model,"studio/test")
    assert.equal(app.accessFor("clanker").runTests,false)
    const tab = app.createSession({model:before,cwd:process.cwd()})
    assert.equal(tab.store.model,after)
    tab.dispose()
    app.saveConfig()
    app.flushConfig()
    const saved=JSON.parse(readFileSync(file,"utf8"))
    assert.equal(saved.sessionModels.old,after)
    assert.equal(saved.sessionEngines.old,"clanker")
    assert.equal(saved.mcpAccess.clanker.example,false)
    assert.equal(saved.sessionDrafts.old,"acode/must-stay")
    assert.deepEqual(saved.promptHistory,["acode/must-stay"])
  `)
})
