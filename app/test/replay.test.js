import test from "node:test"
import assert from "node:assert/strict"
import { TranscriptReplay } from "../src/context/replay.js"

const turn = () => ({ type: "assistant", parts: [] })
const tool = id => ({ type: "tool", name: "Bash", id, status: "running" })

test("split user prompts and late tool results survive a long history restore", () => {
  const replay = new TranscriptReplay()
  replay.user("q0", "[Agent Code")
  replay.user("q0", "] hello")
  replay.update(turn, t => t.parts.push({ type: "reasoning", text: "summary" }))
  for (let i = 0; i < 1000; i++) replay.update(turn, t => t.parts.push(tool(String(i))))
  replay.user("q1", "second")
  replay.update(turn, t => t.parts.push({ type: "text", text: "done" }))
  replay.tools.get("5").status = "completed"
  const rows = replay.finish(text => text.replace("[Agent Code] ", ""))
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
