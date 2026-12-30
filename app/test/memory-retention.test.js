import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { createMemoryRetention } from "../src/context/memory-retention.js"

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "retention-"))
  let db = createMemoryRetention(dir)
  t.after(() => {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  let event = 0
  const input = {
    library: "/project",
    conversation: "one",
    notes: [{ id: "n", time: 1 }],
    settings: { archiveAfter: 2, autoForget: true, forgetAfter: 2 },
  }
  return {
    input,
    dir,
    compact: (opts = {}) => db.compact({ ...input, eventId: String(++event), ...opts }),
    archived: () => db.archived(input.library, input.notes),
    reopen() { db.close(); db = createMemoryRetention(dir) },
    get db() { return db },
  }
}

test("defaults archive after nine new events, keep selections and Box logs, allow restore", t => {
  const f = fixture(t)
  f.input.notes.push({ id: "open", time: 1 }, { id: "log", time: 1, protected: true })
  f.input.open = ["open"]
  delete f.input.settings
  for (let i = 1; i < 9; i++) assert.deepEqual(f.compact(), { close: [], archived: [] })
  f.reopen()
  assert.deepEqual(f.compact({ eventId: "1" }), { close: [], archived: [] })
  assert.deepEqual(f.archived(), new Set())
  assert.deepEqual(f.compact(), { close: [], archived: ["n"] })
  f.reopen()
  assert.deepEqual(f.archived(), new Set(["n"]))
  f.db.restore(f.input.library, "n")
  assert.deepEqual(f.archived(), new Set())
  assert.deepEqual(f.compact().archived, [])
})

test("auto-forget counts six per chat, including repeat injections, and never archives a selection", t => {
  const f = fixture(t)
  f.input.settings = { autoForget: true, archiveAfter: 1 }
  f.input.open = ["n"]
  for (let i = 0; i < 5; i++) assert.deepEqual(f.compact(), { close: [], archived: [] })
  f.reopen()
  assert.deepEqual(f.compact({ conversation: "two" }), { close: [], archived: [] })
  assert.deepEqual(f.compact(), { close: ["n"], archived: [] })
  assert.deepEqual(f.compact({ open: [], protectedIds: ["n"] }).archived, [])
  assert.deepEqual(f.compact({ conversation: "two" }).close, [])
})

test("use resets archive age across connections, forget age only in its own chat", t => {
  const f = fixture(t)
  const open = ["n"]
  f.compact({ open })
  f.compact({ open, conversation: "two" })
  f.db.touch({ ...f.input, ids: open })
  assert.deepEqual(f.compact({ open }).close, [])
  assert.deepEqual(f.compact({ open, conversation: "two" }).close, ["n"])
  f.db.touch({ ...f.input, ids: open, conversation: "two" })
  f.reopen()
  assert.deepEqual(f.compact().archived, [])
  assert.deepEqual(f.compact().archived, [])
  assert.deepEqual(f.compact().archived, ["n"])
})

test("external edits reset both ages and recover a previously archived note", t => {
  const f = fixture(t)
  f.compact({ open: ["n"] })
  f.input.notes[0].time++
  assert.deepEqual(f.compact({ open: ["n"] }), { close: [], archived: [] })
  assert.deepEqual(f.compact({ open: ["n"] }), { close: [], archived: [] })
  assert.deepEqual(f.compact().archived, ["n"])
  f.input.notes[0].time++
  assert.deepEqual(f.archived(), new Set())
  assert.deepEqual(f.compact().archived, [])
})

test("disabled intervals cancel pending actions, including after a restart", t => {
  const f = fixture(t)
  const open = ["n"]
  f.compact({ open })
  f.compact({ open, settings: { archive: false, autoForget: false } })
  f.reopen()
  assert.deepEqual(f.compact({ open }), { close: [], archived: [] })
  assert.deepEqual(f.compact({ open }), { close: ["n"], archived: [] })
  assert.deepEqual(f.compact().archived, ["n"])
})

test("invalid context is ignored and distinct libraries never share an event or inactivity", t => {
  const f = fixture(t)
  f.compact({ library: "" })
  f.compact({ conversation: "" })
  f.compact({ eventId: "" })
  f.compact({ library: "/other", eventId: "same" })
  assert.deepEqual(f.compact({ eventId: "same" }).archived, [])
  assert.deepEqual(f.compact().archived, ["n"])
  assert.deepEqual(f.db.archived("/other", f.input.notes), new Set())
})

test("two live connections share events, activity and archive state", t => {
  const f = fixture(t)
  const peer = createMemoryRetention(f.dir)
  try {
    const event = { ...f.input, eventId: "first" }
    assert.deepEqual(f.compact({ ...event, notes: [...event.notes, ...event.notes] }).archived, [])
    assert.deepEqual(peer.compact(event).archived, [])
    assert.deepEqual(f.archived(), new Set())
    peer.touch({ ...f.input, conversation: "two", ids: ["n"] })
    assert.deepEqual(f.compact().archived, [])
    assert.deepEqual(f.compact().archived, [])
    assert.deepEqual(f.compact().archived, ["n"])
    assert.deepEqual(peer.archived(f.input.library, f.input.notes), new Set(["n"]))
    peer.restore(f.input.library, "n")
    assert.deepEqual(f.archived(), new Set())
  } finally {
    peer.close()
  }
})
