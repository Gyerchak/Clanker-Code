import test from "node:test"
import assert from "node:assert/strict"
import { createDwell, HELP_DWELL_MS, registerHoverHelp, wrapHelp } from "../src/context/dwell.js"

function pointerFixture() {
  const rendered = []
  const pending = new Map()
  let now = 0
  let next = 0
  let valid = true
  const tracker = createDwell({
    show: value => rendered.push(value),
    current: () => valid,
    schedule: (run, delay) => {
      pending.set(++next, { run, at: now + delay })
      return next
    },
    cancel: id => pending.delete(id),
  })
  const advance = ms => {
    now += ms
    for (const [id, timer] of pending) {
      if (timer.at > now) continue
      pending.delete(id)
      timer.run()
    }
  }
  return { tracker, advance, rendered, pending, invalidate: () => { valid = false } }
}

test("dwell waits nine seconds on the same cell and uses the containing control", () => {
  const f = pointerFixture()
  const box = {}
  registerHoverHelp(box, () => ({ short: "Model", detail: "Choose an installed model." }))
  const child = { parent: box }
  f.tracker.move(4, 5, child)
  f.advance(HELP_DWELL_MS - 1)
  assert.deepEqual(f.rendered, [])
  f.tracker.move(4, 5, child)
  f.advance(1)
  assert.deepEqual(f.rendered, [{ x: 4, y: 5, short: "Model", detail: "Choose an installed model." }])
  assert.equal(f.pending.size, 0)
  f.tracker.move(5, 5, child)
  assert.equal(f.rendered.at(-1), undefined)
  assert.equal(f.pending.size, 1)
  f.advance(HELP_DWELL_MS)
  assert.equal(f.rendered.at(-1).x, 5)
})

test("moving, leaving and an invalid target cancel stale help", () => {
  const f = pointerFixture()
  const box = {}
  registerHoverHelp(box, () => ({ short: "Tab", detail: "Switch to this conversation." }))
  f.tracker.move(1, 1, box)
  f.advance(HELP_DWELL_MS - 1)
  f.tracker.move(2, 1, box)
  assert.equal(f.pending.size, 1)
  f.advance(1)
  assert.equal(f.rendered.length, 0)
  f.tracker.move(0, 0, {})
  assert.equal(f.pending.size, 0)
  f.tracker.move(2, 1, box)
  f.invalidate()
  f.advance(HELP_DWELL_MS)
  assert.equal(f.rendered.length, 0)
  f.tracker.move(2, 1, box)
  f.tracker.clear()
  f.advance(HELP_DWELL_MS)
  assert.equal(f.rendered.length, 0)
})

test("help text fits even when a word is wider than its tooltip", () => {
  assert.deepEqual(wrapHelp("Choose a model", 8), ["Choose a", "model"])
  assert.deepEqual(wrapHelp("longword here", 4), ["long", "word", "here"])
})
