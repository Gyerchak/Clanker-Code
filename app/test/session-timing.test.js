import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs"
import { homedir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"
import { buildSync } from "esbuild"

test("durable Codex timing stays with its segment, and mixed active timing keeps its own provider", (t) => {
  const tests = path.join(homedir(), ".cache", "clanker-tests")
  mkdirSync(tests, { recursive: true })
  const root = mkdtempSync(path.join(realpathSync(tests), "session-timing-"))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  symlinkSync(fileURLToPath(new URL("../node_modules", import.meta.url)), path.join(root, "node_modules"), "junction")
  buildSync({
    bundle: true, platform: "node", format: "esm", packages: "external", outfile: path.join(root, "fixture.mjs"),
    stdin: { resolveDir: fileURLToPath(new URL("../src/context/", import.meta.url)), contents: `
      export { cumulativeSpend } from "./cumulative"
      export { codexSpend } from "./codexcost"
      export { workerRows } from "./codexworkers"
      export { savedCodexTokens } from "./codexusage"
      export { sessionUsage, spendDetails } from "./apivalue"
      export { linkConversation } from "./conversations"
      export { harnessHome } from "./harnesshome"
    ` },
  })
  const result = spawnSync(process.execPath, ["--conditions=browser", "--input-type=module", "-e", `
    import assert from "node:assert/strict"
    import { mkdirSync, writeFileSync } from "node:fs"
    import { DatabaseSync } from "node:sqlite"
    import path from "node:path"
    globalThis.fetch = () => Promise.reject(new Error("offline fixture"))
    const { cumulativeSpend, codexSpend, workerRows, savedCodexTokens, sessionUsage, spendDetails, linkConversation, harnessHome } = await import("./fixture.mjs")
    const cwd = process.cwd()
    const base = Date.UTC(2026, 8, 10)
    const line = (time, type, payload) => JSON.stringify({ timestamp: new Date(base + time), type, payload }) + "\\n"
    const item = (id, child, time, first, extras = {}) => line(time, "event_msg", {
      type: first ? "item_started" : "item_completed", thread_id: child, item: { id, type: "reasoning" }, ...extras
    })
    const task = (turn, child, time, type) => line(time, "event_msg", { type, thread_id: child, turn_id: turn })
    const home = harnessHome("codex")
    mkdirSync(path.join(home, "sessions"), { recursive: true })
    const db = new DatabaseSync(path.join(home, "state_5.sqlite"))
    db.exec("create table threads(id, cwd, model, rollout_path, tokens_used, attached_thread_parent_id, agent_nickname, agent_role, created_at, updated_at, archived)")
    const insert = db.prepare("insert into threads values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    function record(id, logs, parent = null) {
      const file = path.join(home, "sessions", id + ".jsonl")
      insert.run(id, cwd, "example", file, 0, parent, "", "", base / 1000, base / 1000, 0)
      writeFileSync(file, line(0, "session_meta", { id, timestamp: new Date(base) }) + logs)
    }
    record("codex-first",
      task("root", "codex-first", 100, "task_started") +
      item("main-thought", "codex-first", 200, true) +
      item("wrong-owner", "other", 210, false, { started_at_ms: base, completed_at_ms: base + 9999 }) +
      item("main-thought", "codex-first", 1200, false) +
      item("main-thought", "codex-first", 1200, false) +
      line(1500, "token_usage_record", { thread_id: "codex-first", turn_id: "root", turn_token_usage: { reasoning_output_tokens: 40 } }) +
      task("root", "codex-first", 2100, "task_complete"))
    record("worker",
      task("kid", "worker", 300, "task_started") +
      item("worker-thought", "worker", 1900, false, { started_at_ms: base + 400, completed_at_ms: base + 1900 }) +
      task("kid", "worker", 3300, "task_complete"),
      "codex-first")
    record("unknown-worker", "", "codex-first")
    // Dynamic SQLite column types must not break the next valid worker,
    // even after the async filesystem read of the main transcript.
    const malformed = [42,Buffer.from("invalid.jsonl"),null,"./relative.jsonl","/tmp/bad"+String.fromCharCode(0)+".jsonl"]
    for(const [i,file] of malformed.entries())
      insert.run("bad"+i,cwd,"example",file,3,"codex-first","","",0,0,0)
    record("codex-second", task("unmatched", "codex-second", 10, "task_started"))
    db.close()
    let activity
    const sample=await codexSpend("codex-first",cwd,{onActivity: (state,child) => { if (!child) activity = state.turns.get("root") }})
    assert.deepEqual([activity.thoughtAt,activity.thoughtEnd,activity.thoughtMs], [base + 200,base + 1200,1000])
    assert.equal(sample.subTokens,15)
    assert.equal(sample.missing,15)
    assert.equal(await savedCodexTokens("bad1",cwd),undefined)
    const children=await workerRows(malformed.map((rollout_path,i)=>({rollout_path,id:"bad"+i,cwd,parent:"codex-first"})),
      [{engine:"codex",sessionID:"codex-first",cwd}],path.join(home,"sessions")+path.sep)
    assert.equal(children.length,malformed.length)
    assert.ok(children.every(row=>!row.revision))
    linkConversation("codex-first", "codex-second")
    linkConversation("codex-second", "router")
    const ledger = await cumulativeSpend("router", cwd, "clanker", "clanker/deepseek/reasoner", id => "codex")
    assert.equal(ledger.codexTiming["codex-first"].thinking.main, 1000)
    assert.equal(ledger.codexTiming["codex-first"].elapsed.main, 2000)
    assert.equal(ledger.codexTiming["codex-first"].thinking.sub, 1500)
    assert.equal(ledger.codexTiming["codex-first"].elapsed.sub, 3000)
    assert.equal(ledger.codexTiming["codex-first"].elapsedPartial.sub, true)
    assert.equal(ledger.codexTiming["codex-second"], undefined)
    const view = sessionUsage({
      sessionID: "router", engine: "clanker", model: "clanker/deepseek/reasoner", ledger,
      timingHistory: [
        { id: "codex-first", providers: { ":codex": { main: 400 } }, elapsed: { ":codex": { main: 1000, sub: 5000 } } },
        { id: "codex-second", providers: { ":codex": { main: 700 } }, elapsed: { ":codex": { main: 1200 } } }
      ],
      thinkingByProvider: {}, thinkingSince: base + 3800, thinkingProvider: "deepseek", thinkingEstimated: true,
      elapsedOpen: { provider: "deepseek", at: base + 3000 },
      workerElapsedOpen: [{ at: base + 3500, provider: "unattributed" }],
    }, base + 4000)
    const openai = view.others.find(row => row.provider === "openai")
    assert.equal(openai.mainUsage.thinkingMs, 1700)
    assert.equal(openai.mainUsage.elapsedMs, 3200)
    assert.equal(openai.subUsage.elapsedMs, 5000)
    assert.equal(openai.subUsage.elapsedEstimated, true)
    assert.equal(view.current.mainUsage.thinkingMs, 200)
    assert.equal(view.current.mainUsage.thinkingNow, true)
    assert.equal(view.current.mainUsage.elapsedMs, 1000)
    assert.equal(view.current.subUsage.thinkingMs, null)
    assert.equal(view.total.mainUsage.elapsedMs, 4200)
    assert.equal(view.total.subUsage.elapsedMs, 5500)
    assert.equal(view.unattributed.subUsage.elapsedMs, 500)
    const rendered = []
    spendDetails(view, (...row) => rendered.push(row))
    const timingOnly = rendered.filter(row => row[2] === "Timing · provider unknown")
    assert.deepEqual(timingOnly.map(row => row[0]), ["Thinking", "Elapsed"])
    assert.ok(timingOnly.every(row => !row[1].includes("tokens")))
  `], {
    cwd: root, encoding: "utf8", timeout: 15000,
    env: { ...process.env, CLANKER_BOX_DIR: "", CLANKER_BOX_ID: "", CLANKER_SHARED_STATE: "",
      XDG_DATA_HOME: path.join(root, "data"), XDG_CACHE_HOME: path.join(root, "cache"),
      XDG_CONFIG_HOME: path.join(root, "config"), XDG_STATE_HOME: path.join(root, "state") },
  })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
})
