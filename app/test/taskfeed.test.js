import test from "node:test"
import assert from "node:assert/strict"
import { createRoot, createSignal, createMemo, batch } from "solid-js"
import { createStore } from "solid-js/store"
import { createTaskFeed } from "../src/context/taskfeed.js"
import { taskEntries } from "../src/context/tasklist.js"

const tool = (id, name, input = {}) => ({ type: "tool", id, name, input, status: "running" })
const turn = (...parts) => ({ type: "assistant", parts })
const init = () => ({
  engine: "codex", sessionID: "root", children: { "acp:w": [turn(tool("a", "Read"))] },
  messages: [turn(tool("a", "Bash", { command: "true" }), tool("acp:w", "Agent"),
    tool("p", "ExitPlanMode", { plan: "Plan 1" }), tool("poll", "write_stdin")),
    { type: "shell", command: "whoami", running: true, id: "s" }],
  tasks: { live: { toolUseId: "a" } },
})

test("focused task feed matches the plain task list and selects the latest plan", () => {
  createRoot(dispose => {
    try {
      const [store] = createStore(init())
      const feed = createTaskFeed(store, () => [])
      assert.deepEqual(feed.entries(), taskEntries(store))
      assert.equal(feed.plan().input.plan, "Plan 1")
    } finally { dispose() }
  })
})

// Solid's default Node entry is a one-shot SSR renderer. Run this case with
// node --conditions=browser --test to exercise the runtime used by the TUI.
const [source, update] = createSignal(0)
const probe = createMemo(source)
update(1)
test("task feed follows live metadata, completion, child replacement and rewind", { skip: probe() !== 1 }, () => {
  createRoot(dispose => {
    try {
      const [s, set] = createStore(init())
      const [indexed, publish] = createSignal([])
      const feed = createTaskFeed(s, indexed)
      const compare = () => assert.deepEqual(feed.entries(), taskEntries(s, indexed()))
      const initial = feed.entries()
      set("messages", 0, "parts", 0, "output", "a long output")
      assert.equal(feed.entries(), initial)
      set("children", "acp:w", 0, "parts", 0, "status", "completed")
      compare()
      set("messages", 0, "parts", 0, "input", "command", "echo updated")
      compare()
      batch(() => {
        set("tasks", "live", undefined)
        set("messages", 0, "parts", 0, { status: "completed", result: { exitCode: 1 } })
      })
      compare()
      set("messages", 0, "parts", 4, tool("p2", "ExitPlanMode", { plan: "Plan 2" }))
      compare()
      assert.equal(feed.plan().input.plan, "Plan 2")
      set("messages", 0, "parts", parts => parts.slice(0, 3))
      compare()
      assert.equal(feed.plan().input.plan, "Plan 1")
      set("children", "acp:w", [turn(tool("b", "Write"))])
      compare()
      set("children", "acp:w", undefined)
      compare()
      publish([{ id: "w", parent: "root", running: true, shells: [tool("b", "Bash")] }])
      compare()
      set("messages", [])
      compare()
      assert.equal(feed.plan(), undefined)
      publish([])
      assert.deepEqual(feed.entries(), [])
    } finally { dispose() }
  })
})

test("same-rate indicators share a timer and release it after the last unmount", async t => {
  const { sharedTicker } = await import("../src/context/ticker.js")
  const start = t.mock.method(globalThis, "setInterval", () => 123)
  const stop = t.mock.method(globalThis, "clearInterval", () => {})
  const useClock = sharedTicker(80)
  assert.equal(start.mock.callCount(), 0)
  const mounts = Array.from({ length: 60 }, () => createRoot(dispose => {
    useClock()
    return dispose
  }))
  assert.equal(start.mock.callCount(), 1)
  const last = mounts.pop()
  for (const dispose of mounts) dispose()
  assert.equal(stop.mock.callCount(), 0)
  last()
  assert.equal(stop.mock.callCount(), 1)
  assert.deepEqual(stop.mock.calls[0].arguments, [123])
})

test("streaming text and a clipped command tail leave task entries stable", { skip: probe() !== 1 }, () => {
  createRoot(dispose => {
    try {
      const command = "echo " + "x".repeat(220)
      const [s, set] = createStore({ messages: [turn(tool("a", "Bash", { command }))], children: {}, tasks: {} })
      const feed = createTaskFeed(s, () => [])
      const initial = feed.entries()
      set("messages", 0, "parts", 0, "input", "command", command + " extra")
      set("messages", 0, "parts", 1, { type: "text", text: "hello" })
      set("messages", 0, "parts", 1, "text", "more")
      set("messages", 1, { type: "user", text: "next" })
      assert.equal(feed.entries(), initial)
      set("messages", 0, "parts", 0, "input", "command", "echo visible")
      assert.notEqual(feed.entries(), initial)
      assert.equal(feed.entries()[0].title, "$ echo visible")
      set("messages", 0, "parts", 0, "status", "completed")
      assert.deepEqual(feed.entries(), taskEntries(s))
    } finally { dispose() }
  })
})
