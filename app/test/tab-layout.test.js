import assert from "node:assert/strict"
import test from "node:test"
import { tabLayout } from "../src/component/tab-layout.js"

const hidden = (count, { start, end }) => [start, count - end]

test("counts the tabs outside each edge of the visible window", () => {
  assert.deepEqual(hidden(0, tabLayout(0, -1, 100, 0)), [0, 0])
  assert.deepEqual(hidden(3, tabLayout(3, 1, 93, 0)), [0, 0])
  assert.deepEqual(hidden(8, tabLayout(8, 0, 101, 0)), [0, 5])
  assert.deepEqual(hidden(8, tabLayout(8, 4, 101, 0)), [3, 2])
  assert.deepEqual(hidden(8, tabLayout(8, 7, 101, 0)), [5, 0])
})

test("budgets for both overflow markers and every digit in the counts and tab numbers", () => {
  assert.deepEqual(hidden(8, tabLayout(8, 4, 100, 0)), [3, 3])
  assert.deepEqual(hidden(25, tabLayout(25, 12, 106, 0)), [11, 11])
  assert.deepEqual(hidden(25, tabLayout(25, 12, 105, 0)), [11, 12])
  assert.deepEqual(hidden(8, tabLayout(8, 4, 106, 99)), [3, 3])
})

test("keeps the active tab visible on resize and the grabbed tab visible when it fits", () => {
  const narrow = tabLayout(8, 4, 30, 0)
  assert.deepEqual([narrow.start, narrow.end, narrow.titleWidth], [4, 5, 13])
  assert.deepEqual(hidden(8, tabLayout(8, 4, 101, 0, 2)), [2, 3])
  assert.deepEqual(hidden(8, tabLayout(8, 4, 30, 0, 2)), [4, 3])
})

test("switching to the nearest hidden tab moves the visible window in either direction", () => {
  const count = 17
  const middle = tabLayout(count, 8, 101, 0)
  const left = tabLayout(count, middle.start - 1, 101, 0)
  const right = tabLayout(count, middle.end, 101, 0)
  assert.ok(left.start < middle.start && left.end <= middle.end)
  assert.ok(right.start >= middle.start && right.end > middle.end)
})
