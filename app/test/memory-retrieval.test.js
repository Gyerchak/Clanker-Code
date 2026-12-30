import test from "node:test"
import assert from "node:assert/strict"
import { selectMemory } from "../src/context/memory-retrieval.js"

const note = (id, body, extra) => ({ id, name: id, type: "project", time: 1, body, ...extra })
const ids = args => selectMemory(args).map(row => row.id)
const filler = "background ".repeat(3100)

test("extracts a matching passage beyond 24k and the tail of the newest dated log", () => {
  const notes = [note("log", [
    "## 2024-01-02", filler + "quartz was blue " + filler,
    "[2026-03-04] " + filler + "newest observation",
    "[2025-02-01] " + filler + "earlier observation",
  ].join("\n"))]
  const args = { notes, query: "What was quartz?" }
  const [result] = selectMemory(args)
  assert.equal(result.matched, true)
  assert.match(result.text, /quartz was blue/)
  assert.match(result.text, /2026-03-04.*newest observation/)
  assert.match(result.text, /summary/)
  assert.ok(result.text.length < 2300)
  assert.deepEqual(selectMemory(args), [result])
  assert.match(selectMemory({ notes, open: ["log"] })[0].text, /newest observation/)
})

test("manual inclusion is independent of evidence, and automatic recall can be disabled", () => {
  const notes = [note("guide", "Layout decisions"), note("cache", "Redis queue")]
  for (const query of ["", "What did we use before?", "submarine"]) {
    assert.deepEqual(ids({ notes, query }), [])
    const args = { notes, query, open: ["guide"] }
    for (let i = 0; i < 2; i++) assert.equal(selectMemory(args)[0].matched, false)
  }
  const args = { notes, query: "Redis", open: ["guide"] }
  assert.deepEqual(ids(args), ["guide", "cache"])
  assert.deepEqual(ids({ ...args, settings: { relevance: false } }), ["guide"])
})

test("orders equal hits by project and optional recency without counting repetitions", () => {
  const notes = [note("shared", "tulip", { time: 200 }),
    note("one", "tulip ".repeat(30), { project: "garden" }),
    note("two", "tulip", { time: 100, project: "garden" })]
  const args = { notes, query: "tulip" }
  assert.deepEqual(ids(args), ["two", "one", "shared"])
  assert.deepEqual(ids({ ...args, settings: { recent: false } }), ["one", "two", "shared"])
})

test("combined limit includes headings, conflicts, truncation and separators", () => {
  const notes = Array.from({ length: 10 }, (_, i) => note("topic" + i, "port: " + i + "\n" + filler))
  const args = { notes, query: "port", open: notes.map(n => n.id) }
  for (const budgetTokens of [1, 50, 128, 4096]) {
    for (const chunks of [true, false]) {
      const output = selectMemory({ ...args, settings: { budgetTokens, chunks } })
      const text = output.map(row => row.text).join("\n\n")
      assert.ok(text.length <= budgetTokens * 3.5)
      if (budgetTokens >= 128) assert.ok(text.length > 0)
    }
  }
  const full = selectMemory({ ...args, settings: { budgetEnabled: false, chunks: false } })
  assert.ok(full[0].text.length > 20000)
  assert.match(full[0].text, /Truncated/)
  assert.ok(full.map(row => row.text).join("\n\n").length <= 96000)
})

test("marks possible conflicts with both values and leaves unrelated facts alone", () => {
  const notes = [note("before", "Cache port: 4321"), note("after", "Cache port = 1234")]
  const args = { notes, query: "cache" }
  assert.match(selectMemory(args)[0].text, /Possible conflict.*4321.*1234/)
  assert.doesNotMatch(selectMemory({ ...args, settings: { conflicts: false } })[0].text, /conflict/)
  for (const body of ["Cache port: 4321", "Cache size: 12", "Cache was recently updated"]) {
    assert.doesNotMatch(selectMemory({ ...args, notes: [notes[0], note("other", body)] })[0].text, /conflict/)
  }
})

test("checks archive only for specific historical queries or a missing active match", () => {
  const notes = [note("a", "Cobalt"), note("b", "Cobalt and malachite", { archived: true })]
  assert.deepEqual(ids({ notes, query: "Cobalt" }), ["a"])
  assert.deepEqual(ids({ notes, query: "archived notes?" }), [])
  assert.deepEqual(ids({ notes, query: "older cobalt" }), ["a", "b"])
  const args = { notes, query: "malachite" }
  assert.match(selectMemory(args)[0].text, /archived/)
  assert.deepEqual(ids({ ...args, settings: { checkArchive: false } }), [])
  assert.deepEqual(ids({ ...args, settings: { relevance: false } }), [])
  assert.deepEqual(ids({ ...args, query: "older cobalt", settings: { relevance: false } }), ["b"])
})

test("never appends the query or local paths to reference text", () => {
  const notes = [note("/home/secret/note", "Cobalt at /home/secret/data and C:\\secret\\local", { file: "/secret" })]
  const [result] = selectMemory({ notes, query: "Cobalt PRIVATEQUERY" })
  assert.doesNotMatch(result.text, /secret|PRIVATEQUERY/)
})

test("paths in unrelated prompts cannot serve as shared keywords", () => {
  const notes = [note("project", "Located at /home/secret/config")]
  assert.deepEqual(ids({ notes, query: "Inspect /home/other/settings" }), [])
})

test("long open notes leave room for specific matches and retain explicit commands", () => {
  const pins = Array.from({length:13}, (_,i)=>note("guide"+i, filler))
  const notes = [...pins, note("Topic", "Nightjar sample"), note("old", "Nightjar archived", {archived:true})]
  const results = selectMemory({notes,open:pins.map(n=>n.id),query:"older nightjar"})
  assert.equal(results.length,15)
  assert.ok(results.map(r=>r.text).join("\n\n").length <= 4096*3.5)
  assert.match(selectMemory({notes:[note("guide","Open /usage in /home/project")],open:["guide"]})[0].text,/\/usage in \/home\/project/)
})

test("Box log recall isolates unrelated entries and detects dated changes", () => {
  const notes = [note("progress","- 2026-03-11 · Cobalt port: 4321\n- 2026-03-12 · Amber secret: 7\n- 2026-03-14 · Cobalt port: 1010",{protected:true})]
  const [result] = selectMemory({notes,query:"Cobalt"})
  assert.match(result.text,/Possible conflict.*4321.*1010/)
  assert.doesNotMatch(result.text,/Amber/)
})
