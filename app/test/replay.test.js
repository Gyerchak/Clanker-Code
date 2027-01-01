import test from "node:test"
import assert from "node:assert/strict"
import { TranscriptReplay } from "../src/context/replay.js"
import { compactReply, eventTime, missingTimes, recordChunk, restoreTimes } from "../src/context/replay-time.js"
import { recordedDuration, recordedTime } from "../src/context/transcript-time.js"
import { compactionNotice, hasCompaction, insertCompaction } from "../src/context/compaction.js"

const turn = () => ({ type: "assistant", parts: [] })
const tool = id => ({ type: "tool", name: "Bash", id, status: "running" })

test("split user prompts and late tool results survive a long history restore", () => {
  const replay = new TranscriptReplay()
  replay.user("q0", "[Clanker-Code")
  replay.user("q0", "] hello")
  replay.update(turn, t => t.parts.push({ type: "reasoning", text: "summary" }))
  for (let i = 0; i < 1000; i++) replay.update(turn, t => t.parts.push(tool(String(i))))
  replay.user("q1", "second")
  replay.update(turn, t => t.parts.push({ type: "text", text: "done" }))
  replay.tools.get("5").status = "completed"
  const rows = replay.finish(text => text.replace("[Clanker-Code] ", ""))
  assert.equal(rows.length, 4)
  assert.equal(rows[0].text, "hello")
  assert.equal(rows[1].parts.length, 1001)
  assert.equal(rows[1].parts[6].status, "completed")
  assert.equal(rows[1].parts[0].end, 0)
  assert.equal(rows[3].parts[0].done, true)
  assert.equal(rows[3].end, 0)
})

test("replayed workers keep independent call IDs and multiple turns", () => {
  const replay = new TranscriptReplay()
  for (const branch of [replay, replay.child("a"), replay.child("b")])
    branch.update(turn, t => t.parts.push(tool("shared")))
  replay.child("a").tools.get("shared").output = "alpha"
  replay.child("a").closeTurn()
  replay.child("a").update(turn, t => t.parts.push(tool("other")))
  const children = replay.childMessages()
  assert.equal(children.a.length, 2)
  assert.equal(children.a[0].parts[0].output, "alpha")
  assert.equal(children.b[0].parts[0].output, undefined)
  assert.equal(replay.tools.get("shared").output, undefined)
})

test("compaction stays inside a turn through late tool updates and resumed streaming", () => {
  const replay = new TranscriptReplay()
  replay.user("q0", "go")
  replay.update(turn, t => t.parts.push(tool("read"), { type: "text", text: "before" }))
  const first = compactionNotice("one")
  replay.compact(first)
  replay.compact(first)
  assert.equal(replay.turn.parts[1].done, true)
  replay.update(turn, t => t.parts.push({ type: "reasoning", text: "thought" }))
  replay.compact(compactionNotice("two"))
  assert.equal(replay.turn.parts[3].end, 0)
  replay.update(turn, t => t.parts.push({ type: "text", text: "after" }))
  replay.tools.get("read").status = "completed"
  const rows = replay.finish(text => text)
  assert.equal(rows.length, 2)
  assert.equal(rows[1].parts[0].status, "completed")
  assert.deepEqual(rows[1].parts.map(p => p.type), ["tool", "text", "compaction", "reasoning", "compaction", "text"])
  assert.equal(hasCompaction(rows[1]), true)
  assert.equal(hasCompaction(rows[0]), false)
})

test("a between-turn compaction belongs before queued and unsent inputs", () => {
  const prior = { type: "assistant", parts: [], end: 0 }
  const queue = [{ type: "user", queued: true }, { type: "user", unsent: true }]
  const notice = compactionNotice("a", { trigger: "auto", pre_tokens: 777 })
  assert.equal(notice.text, "Session compacted automatically · 777 tokens summarized")
  const rows = insertCompaction([prior, ...queue], notice)
  assert.deepEqual(rows, [prior, notice, ...queue])
  assert.equal(insertCompaction(rows, notice), rows)
  assert.equal(hasCompaction(notice), true)
  assert.equal(hasCompaction(prior), false)
  const replay = new TranscriptReplay()
  replay.compact(notice)
  replay.compact(notice)
  replay.user("q", "next")
  assert.deepEqual(replay.messages.map(m => m.type), ["notice", "user"])
})

test("recorded clocks survive split ACP updates, worker closure and unknown historical times", () => {
  const base = Date.UTC(2025, 6, 8)
  for (const raw of [base, new Date(base).toISOString(), base / 1000, String(base * 1000), base * 1e6])
    assert.equal(recordedTime(raw), base)
  for (const raw of [0, 1, -1, null, "", "never", Infinity, NaN])
    assert.equal(recordedTime(raw), undefined)
  const replay = new TranscriptReplay()
  replay.user("q", "hello", eventTime({ _meta: { timestamp: new Date(base).toISOString() } }).start)
  replay.user("q", " again", base + 1)
  for (const branch of [replay, replay.child("worker")]) {
    branch.update(turn, t => {
      const part = { type: "reasoning", text: "summary", start: 0, end: 0 }
      t.parts.push(part)
      recordChunk(t, part, { time: { start: base + 20, end: base + 40 } })
      recordChunk(t, part, { timestamp: base + 90 })
    })
  }
  const [user, reply] = replay.finish(s => s)
  assert.equal(user.time, base)
  for (const row of [reply, replay.childMessages().worker[0]]) {
    assert.equal(recordedDuration(row), 70)
    assert.equal(recordedDuration(row.parts[0]), 70)
  }
  assert.equal(recordedDuration({ start: base, end: base }), undefined)
  assert.equal(recordedDuration({ start: base, end: base, durationMs: 0 }), 0)
  assert.equal(recordedDuration({ start: base, end: base - 1 }), undefined)
})

test("compact Claude snapshots carry intervals without copying summary or tool contents", () => {
  const saved = compactReply({ type: "assistant", sdkUuid: "sdk", start: 100, end: 400, parts: [
    { type: "tool", input: "omitted" },
    { type: "reasoning", text: "omitted", start: 150, end: 200 },
    { type: "text", text: "done" },
  ] })
  assert.ok(!JSON.stringify(saved).includes("omitted"))
  const row = { type: "assistant", sdkUuid: "sdk", start: 350, end: 350, parts: [
    { type: "reasoning", text: "visible", start: 200, end: 200 },
    { type: "text", text: "done" },
  ] }
  restoreTimes([row], [saved])
  assert.deepEqual([row.start, row.end, recordedDuration(row.parts[0])], [100, 400, 50])
  assert.equal(row.parts[0].text, "visible")
})

test("native IDs recover each thought across a compaction without changing visible content", () => {
  const rows = [
    { type: "user", text: "one\ntwo" },
    { type: "assistant", start: 0, end: 0, parts: [
      { type: "reasoning", text: "first", id: "a#0", start: 0, end: 0 },
      { type: "compaction" },
      { type: "reasoning", text: "second", id: "b#2", start: 0, end: 0 },
    ] },
  ]
  const native = [
    { type: "user", text: "onetwo", time: 20 },
    { type: "assistant", start: 30, end: 100, parts: [{ type: "reasoning", id: "a", start: 31, end: 71 }] },
    { type: "assistant", start: 120, end: 210, parts: [{ type: "reasoning", id: "b", start: 141, end: 191 }] },
  ]
  assert.equal(missingTimes(rows), true)
  restoreTimes(rows, native, true)
  assert.equal(missingTimes(rows), false)
  assert.equal(rows[0].time, 20)
  assert.equal(recordedDuration(rows[1]), 180)
  assert.deepEqual(rows[1].parts.map(recordedDuration), [40, undefined, 50])
  assert.deepEqual(rows[1].parts.map(p => p.text), ["first", undefined, "second"])
  const copy = structuredClone(rows)
  restoreTimes(rows, [{ ...native[1], start: 500, end: 900 }], true)
  assert.deepEqual(rows, copy)
})

test("incomplete or unrelated replay leaves unknown clocks alone", () => {
  const prompt = { type: "user", text: "again" }
  const answer = { type: "assistant", start: 0, end: 0, parts: [{ type: "text", text: "ok" }] }
  const rows = [prompt, answer]
  const saved = [100, 300].flatMap(time => [{ ...prompt, time }, { ...answer, start: time, end: time + 40 }])
  restoreTimes(rows, saved, true)
  assert.equal(prompt.time, undefined)
  assert.equal(answer.end, 0)
  restoreTimes(rows, [{ ...prompt, text: "different", time: 400 }, { ...answer, start: 400, end: 450 }])
  assert.equal(prompt.time, undefined)
  assert.equal(answer.end, 0)
})
