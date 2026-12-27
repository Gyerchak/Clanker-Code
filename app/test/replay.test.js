import test from "node:test"
import assert from "node:assert/strict"
import { TranscriptReplay } from "../src/context/replay.js"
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
