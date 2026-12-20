import test from "node:test"
import assert from "node:assert/strict"
import { patchTranscript, sameSnapshot } from "../phone/transcript.js"

function setup() {
  const elements = []
  const box = {
    get firstElementChild() { return elements[0] },
    replaceChildren(...rows) { elements.splice(0, elements.length, ...rows) },
    insertBefore(item, current) {
      item.remove()
      elements.splice(current ? elements.indexOf(current) : elements.length, 0, item)
    },
  }
  let draws = 0, layouts = 0
  const scroller = {
    scrollTop: 0, clientHeight: 100,
    get scrollHeight() { layouts++; return elements.length * 100 },
  }
  const draw = message => ({
    message, number: ++draws,
    get nextElementSibling() { return elements[elements.indexOf(this) + 1] },
    remove() { if (elements.includes(this)) elements.splice(elements.indexOf(this), 1) },
  })
  return { elements, scroller, counts: () => [draws, layouts],
    update: (messages, owner = "chat", mode = "low") => patchTranscript(box, scroller, owner, mode, messages, draw) }
}

test("unchanged snapshots skip DOM and layout, including nested tool output", () => {
  const view = setup()
  const messages = [{ id: "x", parts: [{ output: "a".repeat(4096) }] }]
  view.update(messages)
  const before = view.counts()
  assert.equal(view.update(structuredClone(messages)), false)
  assert.deepEqual(view.counts(), before)
  assert.equal(sameSnapshot({ id: 1 }, { id: "1" }), false)
  assert.equal(sameSnapshot([], {}), false)
  assert.equal(sameSnapshot({ value: null }, { value: [] }), false)
})

test("rolling history and queued changes retain all unaffected message nodes", () => {
  const view = setup()
  const messages = Array.from({ length: 300 }, (_, id) => ({ id, parts: [{ text: String(id) }] }))
  view.update(messages)
  const element = view.elements[150]
  view.scroller.scrollTop = 5000
  const next = structuredClone(messages.slice(1))
  next[1].queued = true
  next.at(-1).parts[0].text += " more"
  next.push({ id: 300, parts: [] })
  view.update(next)
  assert.equal(view.elements[149], element)
  assert.equal(view.counts()[0], 303)
  assert.deepEqual(view.elements.map(node => node.message), next)
  assert.equal(view.scroller.scrollTop, 5000)
  view.update(next, "another tab")
  assert.equal(view.scroller.scrollTop, 30000)
  assert.notEqual(view.elements[149], element)
})

test("mode changes, ambiguous IDs and reordering never leave the wrong transcript", () => {
  const view = setup()
  const messages = [{ id: "duplicate", text: "a" }, { id: "duplicate", text: "b" }, { text: "c" }, { id: "four" }]
  view.update(messages)
  view.update(messages, "chat", "high")
  assert.equal(view.counts()[0], 8)
  const reversed = messages.toReversed()
  view.update(reversed, "chat", "high")
  assert.deepEqual(view.elements.map(node => node.message), reversed)
  view.update([])
  assert.equal(view.elements.length, 0)
})
