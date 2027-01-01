import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs"
import { homedir } from "node:os"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { buildSync } from "esbuild"

test("native replay clocks stay with the recorded workspace, thread and turn", t => {
  const tests = path.join(homedir(), ".cache", "clanker-tests")
  mkdirSync(tests, { recursive: true })
  const root = mkdtempSync(path.join(realpathSync(tests), "native-timing-"))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  symlinkSync(fileURLToPath(new URL("../node_modules", import.meta.url)), path.join(root, "node_modules"), "junction")
  buildSync({
    bundle: true, platform: "node", format: "esm", packages: "external", outfile: path.join(root, "fixture.mjs"),
    stdin: { resolveDir: fileURLToPath(new URL("../src/context/", import.meta.url)), contents: `
      export * from "./harnesssessions"
      export { harnessHome } from "./harnesshome"
    ` },
  })
  const result = spawnSync(process.execPath, ["--conditions=browser", "--input-type=module", "-e", String.raw`
    import assert from "node:assert/strict"
    import { mkdirSync, writeFileSync } from "node:fs"
    import { DatabaseSync } from "node:sqlite"
    import path from "node:path"
    globalThis.fetch = () => Promise.reject(new Error("offline fixture"))
    const { nativeHistory, nativeTimingHistory, harnessHome } = await import("./fixture.mjs")
    const cwd = process.cwd()
    const base = Date.UTC(2025, 6, 14)
    const home = harnessHome("codex")
    const file = path.join(home, "sessions", "old.jsonl")
    mkdirSync(path.dirname(file), { recursive: true })
    const db = new DatabaseSync(path.join(home, "state_5.sqlite"))
    db.exec("create table threads(id, cwd, rollout_path)")
    db.prepare("insert into threads values (?, ?, ?)").run("old", cwd, file)
    db.close()
    const line = (ms, type, payload) => JSON.stringify({ timestamp: new Date(base + ms), type, payload })
    const event = (ms, type, fields) => line(ms, "event_msg", { type, thread_id: "old", turn_id: "a", ...fields })
    const msg = (ms, role, content) => line(ms, "response_item", { type: "message", role, content })
    const item = { type: "Reasoning", id: "summary" }
    writeFileSync(file, [
      line(-100, "session_meta", { id: "parent" }),
      msg(-40, "user", "private inherited prompt"),
      line(0, "session_meta", { id: "old" }),
      event(10, "task_started"),
      msg(11, "user", "<environment_context>private"),
      msg(12, "user", "Prompt"),
      event(15, "item_started", { item }),
      event(17, "item_completed", { item, thread_id: "other" }),
      line(45, "response_item", { type: "reasoning", id: item.id, summary: [{ type: "summary_text", text: "Public" }],
        content: "private reasoning", encrypted_content: "private blob" }),
      event(50, "item_completed", { item, started_at_ms: base + 14, completed_at_ms: base + 48 }),
      event(51, "item_completed", { item }),
      line(52, "response_item", { type: "function_call", call_id: "call", arguments: "private" }),
      line(60, "response_item", { type: "function_call_output", call_id: "call", output: "private".repeat(50000) }),
      msg(70, "assistant", "Done 👋"),
      event(90, "task_complete", { duration_ms: 80 }),
      msg(110, "user", "Again"),
      event(120, "item_started", { item, turn_id: "b" }),
      event(132, "item_completed", { item, turn_id: "b" }),
      msg(140, "assistant", "OK"),
      event(999, "task_complete", { turn_id: "a" }),
      "{broken",
      event(1000, "task_started", { thread_id: "other", turn_id: "new" }),
      msg(1001, "user", "private fork")
    ].join("\n"))
    assert.equal(await nativeTimingHistory("codex", "old", path.join(cwd, "other")), undefined)
    const visible = nativeHistory("codex", "old", cwd)
    assert.equal(visible.find(m => m.text === "Prompt").time, base + 12)
    assert.ok(!JSON.stringify(visible).includes("Public"))
    const rows = await nativeTimingHistory("codex", "old", cwd)
    assert.equal(rows.find(m => m.type === "assistant").start, base + 10)
    assert.equal(rows.length, 4)
    assert.ok(!JSON.stringify(rows).includes("private"))
    const [user, turn, next, reply] = rows
    assert.deepEqual([user.time, turn.start, turn.end], [base + 12, base + 10, base + 90])
    assert.equal(turn.durationMs, 80)
    assert.deepEqual(turn.parts.map(p => p.type), ["reasoning", "tool", "text"])
    assert.equal(turn.parts[2].text, "Done 👋")
    assert.equal(turn.parts[0].text, "Public")
    assert.deepEqual(turn.parts.slice(0, 2).map(p => [p.start, p.end]), [[base + 14, base + 48], [base + 52, base + 60]])
    assert.deepEqual([next.time, reply.end], [base + 110, base + 140])
    assert.deepEqual([reply.parts[0].start, reply.parts[0].end], [base + 120, base + 132])

    writeFileSync(file, [
      msg(10, "user", "Prompt"),
      line(11, "response_item", { type: "reasoning", id: item.id, summary: [{ type: "summary_text", text: "Public" }] }),
      event(20, "item_completed", { item, started_at_ms: base + 9 }),
      line(25, "response_item", { type: "reasoning", summary: [{ type: "summary_text", text: "A point" }] }),
      line(26, "response_item", { type: "image", content: "x".repeat(9 * 1024 * 1024) }),
      event(27, "item_completed", { item: { ...item, id: "after" }, started_at_ms: base + 26 }),
      line(28, "response_item", { type: "reasoning", id: "after", summary: [{ type: "summary_text", text: "After" }] }),
      msg(30, "assistant", "Complete"),
      JSON.stringify({ type: "response_item", payload: { type: "message", role: "assistant", content: "Undated" } })
    ].join("\n"))
    const tail = (await nativeTimingHistory("codex", "old", cwd))[1]
    assert.equal(tail.parts[3].text, "Complete")
    assert.equal(nativeHistory("codex", "old", cwd).at(-1).end, 0)
    assert.deepEqual([tail.parts[2].start, tail.parts[2].end], [base + 26, base + 27])
    assert.deepEqual(tail.parts.slice(0, 2).map(p => [p.start, p.end]), [[base + 9, base + 20], [base + 25, base + 25]])

    writeFileSync(file, [
      event(5, "task_started"),
      msg(10, "user", "First"),
      msg(60, "assistant", "One"),
      msg(70, "user", "Follow-up"),
      msg(90, "assistant", "Two"),
    ].join("\n"))
    const follow = await nativeTimingHistory("codex", "old", cwd)
    assert.deepEqual(follow.map(row => row.time ?? row.end), [10,60,70,90].map(t => base + t))

    const dsh = path.join(harnessHome("dsh"), "sessions", "test", "old")
    mkdirSync(dsh, { recursive: true })
    writeFileSync(path.join(dsh, "session.v4.jsonl"), [
      { type: "session", cwd },
      { type: "user/message", time: base / 1000, data: { content: "Prompt" } },
      { type: "assistant/message", time: new Date(base + 22), data: { message: { id: "step", content: "Answer" }, stream: [
        {time:base+2, chunk:{type:"block-start", index:0, blockType:"reasoning"}},
        {time:base+8, chunk:{type:"block-end", index:1, block:{type:"reasoning", text:"private"}}},
        {time:base+12, chunk:{type:"block-end", index:0, block:{type:"reasoning", text:"private"}}}
      ] } }
    ].map(row => JSON.stringify(row)).join("\n"))
    const deepseek = await nativeTimingHistory("dsh", "old", cwd)
    assert.deepEqual([deepseek[0].time, deepseek[1].end], [base, base + 22])
    assert.deepEqual(deepseek[1].parts[0], { type: "reasoning", id:"step", start:base+2, end:base+12, durationMs:10 })
    assert.ok(!JSON.stringify(deepseek).includes("private"))
    assert.equal(await nativeTimingHistory("dsh", "old", path.join(cwd, "other")), undefined)

    mkdirSync(harnessHome("opencode"), { recursive: true })
    const open = new DatabaseSync(path.join(harnessHome("opencode"), "opencode.db"))
    open.exec("create table session_v2(id, directory); create table session_message(seq, session_id, type, data, time_created)")
    open.prepare("insert into session_v2 values (?, ?)").run("old", cwd)
    const add = open.prepare("insert into session_message values (?, 'old', ?, ?, ?)")
    add.run(1, "user", JSON.stringify({ text: "Hi" }), base)
    add.run(2, "assistant", JSON.stringify({ text: "Hello" }), base + 10)
    add.run(3, "assistant", JSON.stringify({ time:{created:base+15, completed:base+100}, content:[
      {type:"reasoning", text:"summary", native:"private", time:{created:base+20,completed:base+60}},
      {type:"tool", id:"c", state:"private", time:{created:base+63,completed:base+70}},
    ] }), base+15)
    open.close()
    const messages = await nativeTimingHistory("opencode", "old", cwd)
    assert.equal(messages.length, 2)
    assert.deepEqual([messages[0].time, messages[1].start, messages[1].end], [base, base + 10, base + 100])
    assert.deepEqual(messages[1].parts.slice(1).map(p=>[p.start,p.end]), [[base+20,base+60],[base+63,base+70]])
    assert.ok(!JSON.stringify(messages).includes("private"))
    assert.equal(await nativeTimingHistory("opencode", "old", path.join(cwd, "other")), undefined)
  `], {
    cwd: root, encoding: "utf8", timeout: 15000,
    env: { ...process.env, HOME: root, XDG_CONFIG_HOME: root, XDG_STATE_HOME: root, XDG_DATA_HOME: root,
      XDG_CACHE_HOME: root, CLANKER_BOX_DIR: "", CLANKER_SHARED_STATE: root, CLANKER_MAIN_CONFIG: "" },
  })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
})
