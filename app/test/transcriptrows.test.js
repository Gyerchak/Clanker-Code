import test from "node:test"
import assert from "node:assert/strict"
import { createMemo, createRoot, createSignal } from "solid-js"
import { createStore, produce } from "solid-js/store"
import { activityStatus, shellTail, foldedHistory, transcriptRows, visibleTranscriptParts } from "../src/context/transcriptrows.js"

const tool = (id, fields = {}) => ({ type: "tool", name: "Read", status: "completed", id, ...fields })

test("low detail mounts one header across tools and summaries, preserving text and agents", () => {
  const first = Array.from({ length: 2400 }, (_, i) => tool(i))
  const summary = { type: "reasoning", text: "Summary", end: 100 }
  const last = [tool("a"), tool("b")]
  const text = { type: "text", text: "Update" }
  const agent = tool("worker", { name: "Agent" })
  const task = tool("task", { name: "Task" })
  const usage = { type: "reasoning", reasoningTokens: 10 }
  const parts = [usage, ...first, summary, text, ...last, agent, task, tool("end")]
  const folded = transcriptRows(parts, "low")
  assert.deepEqual(folded.rows, [usage, first[0], text, last[0], agent, task, parts.at(-1)])
  assert.deepEqual(folded.groups.get(first[0]), [...first, summary])
  assert.deepEqual(folded.groups.get(last[0]), last)
  assert.equal(activityStatus(folded.groups.get(first[0])).label, "2400 commands, 1 thought")
  assert.deepEqual(folded.rows.flatMap(part => folded.groups.get(part) ?? part), parts)
  for (const detail of ["medium", "high"]) {
    const full = transcriptRows(parts, detail)
    assert.equal(full.rows, parts)
    assert.equal(full.groups.size, 0)
  }
})

test("live commands, failures and background work remain visible without reading output", () => {
  const parts = [
    { status: "running" }, { status: "pending" }, { status: "error" }, { result: { exitCode: 1 } },
    { background: true }, { input: { run_in_background: true } },
  ].map((fields, i) => tool(i, fields))
  const summary = { type: "reasoning", text: "Available summary" }
  parts.push(summary)
  Object.defineProperty(parts[0], "output", { get() { assert.fail("read hidden output") } })
  const view = transcriptRows(parts, "low")
  assert.deepEqual(view.rows, [parts[0]])
  const status = activityStatus(view.groups.get(parts[0]))
  assert.equal(status.label, "6 commands, 1 thought")
  assert.equal(status.running, parts[1])
  assert.equal(status.last, parts[5])
  assert.equal(status.thinking, true)
  assert.equal(status.failed, 2)
  assert.equal(status.background, 2)
  assert.equal(activityStatus([parts[0]]).label, "1 command")
  assert.equal(activityStatus([summary]).label, "1 thought")
})

test("shell previews keep the final seven lines and cap oversized lines", () => {
  const output = Array.from({length: 80}, (_, i) => String(i + 1)).join("\n")
  assert.deepEqual(shellTail(output, 1000), {text: "74\n75\n76\n77\n78\n79\n80", earlier: 73, overflow: true})
  assert.deepEqual(shellTail("abc", 3), {text: "abc", earlier: 0, overflow: false})
  assert.deepEqual(shellTail("a\nbcdef", 3), {text: "…def", earlier: 1, overflow: true})
})

test("streamed reasoning replaces the token fallback once and keeps the surrounding steps stable", t => {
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
      const withoutThinking = visible()
      assert.equal(withoutThinking.length, past.length)
      set("parts", past.length, "text", " ")
      assert.equal(visible(), withoutThinking)
      toggle(true)
      assert.equal(visible()[0], msg.reasoningActivity)
    } finally { dispose() }
  })
})

test("appending preserves earlier projections and removing a part or view disposes its readers", t => {
  const [text, edit] = createSignal("Earlier update")
  const reactive = createMemo(text)
  edit("Updated")
  if (reactive() !== "Updated") return t.skip("Use --conditions=browser for Solid updates")
  let reads = 0
  const dispose = createRoot(dispose => {
    const saved = { type: "text", id: "saved", get text() { reads++; return text() } }
    const [msg, set] = createStore({ parts: [saved] })
    const [message, setMessage] = createSignal(msg)
    const visible = visibleTranscriptParts(message, () => true)
    assert.deepEqual(visible().map(part => part.id), ["saved"])
    const initialReads = reads
    set(produce(draft => { draft.parts.push(tool("new")) }))
    assert.deepEqual(visible().map(part => part.id), ["saved", "new"])
    assert.equal(reads, initialReads)
    edit(" ")
    assert.deepEqual(visible().map(part => part.id), ["new"])
    edit("Visible again")
    assert.deepEqual(visible().map(part => part.id), ["saved", "new"])
    set("parts", [msg.parts[1]])
    assert.deepEqual(visible().map(part => part.id), ["new"])
    const removedReads = reads
    edit("Detached")
    assert.equal(reads, removedReads)
    setMessage({ parts: [saved, tool("replacement")] })
    assert.deepEqual(visible().map(part => part.id), ["saved", "replacement"])
    return dispose
  })
  dispose()
  const unmountedReads = reads
  edit("Unmounted")
  assert.equal(reads, unmountedReads)
})

test("earlier edits, hidden reasoning, and replacements keep compaction boundaries in order", t => {
  const [thinking, show] = createSignal(false)
  const reactive = createMemo(thinking)
  show(true)
  if (!reactive()) return t.skip("Use --conditions=browser for Solid updates")
  createRoot(dispose => {
    try {
      const [msg, set] = createStore({
        reasoningActivity: { type: "reasoning", id: "fallback", text: "Tokens", reasoningTokens: 10 },
        parts: [
          { type: "text", id: "old", text: "Earlier update" },
          { type: "compaction", id: "boundary" },
          tool("changed"),
          tool("last"),
        ],
      })
      const visible = visibleTranscriptParts(() => msg, thinking)
      const keys = () => visible().map(part => part.id)
      assert.deepEqual(keys(), ["fallback", "old", "boundary", "changed", "last"])
      set("parts", 0, "text", " ")
      set("parts", 2, { type: "reasoning", end: 0, text: "Summary" })
      assert.deepEqual(keys(), ["boundary", "changed", "last"])
      show(false)
      assert.deepEqual(keys(), ["boundary", "last"])
      set("parts", [msg.parts[2], msg.parts[1], { type: "text", id: "new", text: "Replacement" }])
      assert.deepEqual(keys(), ["boundary", "new"])
      show(true)
      assert.deepEqual(keys(), ["changed", "boundary", "new"])
      assert.deepEqual(foldedHistory(visible(), 0, 3), [1, msg.parts[1], 1])
    } finally { dispose() }
  })
})

test("folding earlier steps or completed tools never buries a compaction", () => {
  const first = { type: "compaction", id: "first" }
  const second = { type: "compaction", id: "second" }
  const parts = [{ reasoningTokens: 10 }, tool(1), tool(2), first, tool(3), tool(4), second, tool(5)]
  assert.deepEqual(transcriptRows(parts, "low").rows, [parts[0], parts[1], first, parts[4], second, parts[7]])
  assert.deepEqual(foldedHistory(parts, 1, 7), [2, first, 2, second, 1])
  assert.deepEqual(foldedHistory(parts, 1, 3), [2, first])
  assert.deepEqual(foldedHistory(parts, 1, 0), [])
})

test("low detail shows the first thought time and only totals measured reasoning", () => {
  const first = { type: "reasoning", start: 2000, end: 2250 }
  const second = { type: "reasoning", start: 3200, end: 3200, durationMs: 0 }
  const group = [tool("prior"), first, tool("middle"), second]
  const live = activityStatus([...group, { type: "reasoning", start: 4000 }])
  assert.equal(live.thinkingStart, 4000)
  assert.equal(live.thoughtMs, undefined)
  const status = activityStatus(group)
  assert.equal(status.thoughtAt, 2000)
  assert.equal(status.thoughtMs, 250)
  delete second.durationMs
  assert.equal(activityStatus(group).thoughtMs, undefined)
  second.durationMs = 500
  assert.equal(activityStatus(group).thoughtMs, 750)
  assert.equal(activityStatus([{ type: "reasoning", start: 0, end: 2250 }]).thoughtAt, 2250)
  assert.equal(activityStatus([{ type: "reasoning", start: 0, end: 2250 }]).thoughtMs, undefined)
})
