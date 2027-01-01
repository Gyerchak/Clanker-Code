import test from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { buildSync } from "esbuild"

test("usage snapshots retain inference identity across windows, forks and corrections", t => {
  const root = mkdtempSync(path.join(tmpdir(), "clanker-usage-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  symlinkSync(fileURLToPath(new URL("../node_modules", import.meta.url)), path.join(root, "node_modules"), "junction")
  buildSync({ bundle: true, format: "esm", platform: "node", packages: "external",
    outfile: path.join(root, "fixture.mjs"),
    stdin: { resolveDir: fileURLToPath(new URL("../src/context/", import.meta.url)), contents: `
      export { cumulativeSpend } from "./cumulative"
      export { writeConversation, linkConversation } from "./conversations"
      export { sessionFiles } from "./spendhistory"
      export { harnessHome } from "./harnesshome"
    ` } })
  const result = spawnSync(process.execPath, ["--conditions=browser", "--input-type=module", "-e", `
    import assert from "node:assert/strict"
    import { mkdirSync, writeFileSync, appendFileSync } from "node:fs"
    import path from "node:path"
    import { DatabaseSync } from "node:sqlite"
    globalThis.fetch = () => Promise.reject(new Error("offline fixture"))
    const cwd = process.cwd()
    const { cumulativeSpend, writeConversation, linkConversation, sessionFiles, harnessHome } = await import("./fixture.mjs")
    const time = Date.UTC(2026, 9, 10), timestamp = new Date(time).toISOString()
    const line = value => JSON.stringify(value) + "\\n"
    const read = async (id, engine, sample = cumulativeSpend) => {
      const events = []
      const { total } = await sample(id, cwd, engine, "", () => "clanker", [], undefined, value => events.push(value))
      return { events, total, rows: events.at(-1).rows }
    }

    const usage = { provider: "ollama", model: "local", input: 5, cached: 3, write: 3, output: 2, extra: "private" }
    const turns = [{ type: "assistant", id: "turn", start: time-1, end: time,
      acodeUsage: [usage, { ...usage, time: time+1 }] }]
    writeConversation("first", cwd, "clanker", turns)
    writeConversation("fork", cwd, "clanker", turns.map(({acodeUsage,...turn})=>({...turn,clankerUsage:acodeUsage})))
    const original = await read("first", "clanker")
    assert.deepEqual(original.rows[0], { key: "clanker/turn/0", time, provider: "ollama", model: "local",
      input: 5, output: 2, cached: 3, write: 2, tokens: 7, amount: 0, child: false, partial: false })
    assert.equal(original.rows[1].time, time+1)
    assert.notEqual(original.rows[1].key, original.rows[0].key)
    assert.deepEqual((await read("fork", "clanker")).rows, original.rows)
    assert.deepEqual(original.total, (await cumulativeSpend("first", cwd, "clanker", "")).total)

    linkConversation("first", "second")
    const { main } = sessionFiles(cwd, "second")
    mkdirSync(path.dirname(main), { recursive: true })
    const claude = output_tokens => line({ timestamp, type:"assistant", message: {
      id:"msg", model:"fixture", content:"private", usage:{ input_tokens:5, output_tokens } } })
    writeFileSync(main, claude(1))
    const initial = await read("second")
    assert.deepEqual(initial.events.map(e => [e.id,e.engine]), [["first","clanker"],["second","claude"]])
    appendFileSync(main, claude(8))
    const updated = await read("second")
    assert.equal(updated.rows.length, 1)
    assert.equal(updated.rows[0].key, initial.rows[0].key)
    assert.equal(updated.rows[0].tokens, 13)
    assert.equal(JSON.stringify(updated.events).includes("private"), false)
    assert.deepEqual(await read("second", undefined, (await import("./fixture.mjs?other")).cumulativeSpend), updated)

    const dsh = path.join(harnessHome("dsh"), "sessions", "project")
    for (const id of ["parent", "worker"]) {
      mkdirSync(path.join(dsh, id), { recursive: true })
      writeFileSync(path.join(dsh, id, "session.a.jsonl"),
        line({ type:"session", id, cwd, parentSession:id==="worker" ? "parent" : undefined }) +
        line({ seq:1, time:timestamp, type:"assistant/message", data:{
          model:"fixture", provider:"deepseek-official", usage:{ inputTokens:5, outputTokens:2 } } }))
    }
    const deep = await read("parent", "dsh")
    assert.deepEqual(deep.rows.map(r => [r.time,r.child,r.provider]), [[time,false,"deepseek"],[time,true,"deepseek"]])
    assert.notEqual(deep.rows[0].key, deep.rows[1].key)

    const codex = harnessHome("codex")
    mkdirSync(path.join(codex,"sessions"), { recursive:true })
    const file = path.join(codex,"sessions","fixture.jsonl")
    const count = { input_tokens:10, cached_input_tokens:3, output_tokens:2 }
    writeFileSync(file, line({ timestamp, type:"token_usage_record", payload:{
      thread_id:"cx", model:"fixture", thread_token_usage:{total_tokens:12}, usage:count } }) +
      line({ timestamp, type:"event_msg", payload:{ type:"token_count", info:{
        total_token_usage:{total_tokens:12}, last_token_usage:count } } }))
    const db = new DatabaseSync(path.join(codex,"state_5.sqlite"))
    db.exec("CREATE TABLE threads(id,model,rollout_path,tokens_used,cwd)")
    db.prepare("INSERT INTO threads VALUES (?,?,?,?,?)").run("cx","fixture",file,12,cwd)
    const mixed = path.join(codex,"sessions","mixed.jsonl")
    db.prepare("INSERT INTO threads VALUES (?,?,?,?,?)").run("mixed","fixture",mixed,0,cwd)
    db.prepare("INSERT INTO threads VALUES (?,?,?,?,?)").run("missing","fixture",null,37,cwd)
    db.close()
    const cx = await read("cx","codex")
    assert.deepEqual(cx.rows.map(r => [r.time,r.tokens,r.cached]), [[time,12,3]])
    assert.deepEqual(cx.events[0].meters, [])
    const reset = time + 3600000
    const hourly = { window_minutes:300, used_percent:12, used_percent_precise:12.3, resets_at:reset/1000 }
    const weekly = { window_minutes:10080, used_percent:0, resets_at:reset }
    const limits = (primary, secondary, limit_id = "codex", at = timestamp) =>
      line({ timestamp:at, type:"event_msg", payload:{ type:"token_count", info:null,
        rate_limits:{ limit_id, primary, secondary, credits:{ balance:"private" } } } })
    appendFileSync(file, limits(hourly, weekly) + limits(hourly, weekly, "extra") +
      limits({ ...hourly, window_minutes:60 }, { ...weekly, resets_at:null }) +
      limits(hourly, weekly, "codex", "invalid"))
    const history = await read("cx","codex")
    assert.deepEqual(history.rows, cx.rows)
    assert.deepEqual(history.events[0].meters, [
      { observedAt:time, utilization:12.3, resetsAt:reset, windowMinutes:300 },
      { observedAt:time, utilization:0, resetsAt:reset, windowMinutes:10080 },
    ])
    appendFileSync(file, limits({ ...weekly, used_percent:100, used_percent_precise:99.9 }, null,
      "codex", new Date(time+1000).toISOString()))
    const next = await read("cx","codex")
    assert.deepEqual(next.events[0].meters, [...history.events[0].meters,
      { observedAt:time+1000, utilization:100, resetsAt:reset, windowMinutes:10080 }])
    assert.deepEqual(await read("cx","codex"), next)
    // A resumed legacy session can repeat its last usage before switching
    // to a direct stream. Quota-only updates still matter after that point.
    const legacy = total_tokens => line({ timestamp, type:"event_msg", payload:{ type:"token_count",
      info:{ total_token_usage:{total_tokens}, last_token_usage:count },
      rate_limits:{limit_id:"codex", primary:hourly} } })
    const direct = (total_tokens, thread_id = "mixed") => line({ timestamp, type:"token_usage_record",
      payload:{thread_id, thread_token_usage:{total_tokens}, usage:count} })
    writeFileSync(mixed, legacy(12) + direct(24,"other") + legacy(24))
    const before = await read("mixed","codex")
    assert.equal(before.total.tokens,24)
    appendFileSync(mixed, direct(24) + legacy(100) + direct(36) + legacy(112))
    const after = await read("mixed","codex")
    assert.equal(after.total.tokens,36)
    assert.deepEqual(after.rows.slice(0,2), before.rows)
    assert.equal(after.events[0].meters.length,4)
    assert.deepEqual(await read("mixed","codex",(await import("./fixture.mjs?fresh")).cumulativeSpend), after)
    const missing = await read("missing","codex")
    assert.equal(missing.total.tokens,37)
    assert.deepEqual(missing.rows,[])

    const oc = harnessHome("opencode")
    mkdirSync(oc, {recursive:true})
    const open = new DatabaseSync(path.join(oc,"opencode.db"))
    open.exec("CREATE TABLE session_v2(id,parent_id,directory,time_updated,model,cost,tokens_input,tokens_output,tokens_reasoning,tokens_cache_read,tokens_cache_write)")
    open.exec("CREATE TABLE session_message(session_id,seq,type,time_updated,data)")
    open.prepare("INSERT INTO session_v2 VALUES (?,null,?,?,?,2,15,4,0,0,0)").run("oc",cwd,time,"fixture")
    open.prepare("INSERT INTO session_message VALUES (?,1,'assistant',?,?)").run("oc",time,
      JSON.stringify({ model:"fixture", cost:1, tokens:{input:10,output:2} }))
    open.close()
    const session = await read("oc","opencode")
    assert.equal(session.total.tokens,19)
    assert.deepEqual(session.rows.map(r => [r.time,r.tokens,r.amount]), [[time,12,1]])
  `], { encoding: "utf8", timeout: 15000, cwd: root,
    env: { HOME: root, USERPROFILE: root, XDG_CONFIG_HOME: root, XDG_STATE_HOME: root, XDG_DATA_HOME: root,
      XDG_CACHE_HOME: root, PATH: path.dirname(process.execPath), SystemRoot: process.env.SystemRoot } })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
})
