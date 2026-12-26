import test from "node:test"
import assert from "node:assert/strict"
import { foldedHistory, transcriptRows } from "../src/context/transcriptrows.js"

const tool = (id, fields = {}) => ({ type: "tool", name: "Read", status: "completed", id, ...fields })

test("collapsed runs mount only their first tool and open independently in source order", () => {
  const first = Array.from({ length: 2400 }, (_, i) => tool(i))
  const summary = { type: "reasoning", text: "Summary" }
  const last = [tool("a"), tool("b")]
  const parts = [...first, summary, ...last]
  const folded = transcriptRows(parts, "low", new Set())
  assert.deepEqual(folded.rows, [first[0], summary, last[0]])
  assert.deepEqual(folded.groups.get(first[0]), first)
  assert.deepEqual(folded.groups.get(last[0]), last)
  const open = transcriptRows(parts, "low", new Set([last[0]]))
  assert.deepEqual(open.rows, [first[0], summary, ...last])
  assert.equal(open.rows[0], folded.rows[0])
  for (const detail of ["medium", "high"]) {
    const full = transcriptRows(parts, detail, new Set())
    assert.equal(full.rows, parts)
    assert.equal(full.groups.size, 0)
  }
})

test("live work, errors, agents and background tasks always break a completed run", () => {
  const parts = [
    { status: "running" }, { status: "pending" }, { status: "error" }, { result: { exitCode: 1 } },
    { name: "Agent" }, { name: "Task" }, { background: true }, { input: { run_in_background: true } },
  ].flatMap((fields, i) => [tool(i), tool("break" + i, fields)])
  const view = transcriptRows(parts, "low", new Set())
  assert.deepEqual(view.rows, parts)
  assert.equal(view.groups.size, 0)
})

test("streamed reasoning replaces the token fallback once and keeps the surrounding steps stable", async t => {
  const { createRoot, createMemo, createSignal } = await import("solid-js")
  const { createStore } = await import("solid-js/store")
  const { visibleTranscriptParts } = await import("../src/context/transcriptrows.js")
  const [read, toggle] = createSignal(false)
  const reactive = createMemo(read)
  toggle(true)
  if (!reactive()) return t.skip("Use --conditions=browser for Solid updates")
  createRoot(dispose => {
    try {
      const past = Array.from({ length: 2400 }, (_, i) => tool(i))
      const [msg, set] = createStore({
        reasoningActivity: { type: "reasoning", text: "Tokens", reasoningTokens: 10 },
        parts: [...past, { type: "reasoning", text: "", end: 0 }],
      })
      const visible = visibleTranscriptParts(() => msg, read)
      assert.equal(visible()[0], msg.reasoningActivity)
      set("parts", past.length, "text", "Summary")
      const rows = visible()
      assert.equal(rows[0], msg.parts[0])
      assert.equal(rows.at(-1), msg.parts.at(-1))
      set("parts", past.length, "text", "Summary updated")
      assert.equal(visible(), rows)
      assert.equal(rows.at(-1).text, "Summary updated")
      toggle(false)
      assert.equal(visible().length, past.length)
      set("parts", past.length, "text", " ")
      toggle(true)
      assert.equal(visible()[0], msg.reasoningActivity)
    } finally { dispose() }
  })
})

test("folding earlier steps or completed tools never buries a compaction", () => {
  const first = { type: "compaction", id: "first" }
  const second = { type: "compaction", id: "second" }
  const parts = [{ reasoningTokens: 10 }, tool(1), tool(2), first, tool(3), tool(4), second, tool(5)]
  assert.deepEqual(transcriptRows(parts, "low", new Set()).rows, [parts[0], parts[1], first, parts[4], second, parts[7]])
  assert.deepEqual(foldedHistory(parts, 1, 7), [2, first, 2, second, 1])
  assert.deepEqual(foldedHistory(parts, 1, 3), [2, first])
  assert.deepEqual(foldedHistory(parts, 1, 0), [])
})
