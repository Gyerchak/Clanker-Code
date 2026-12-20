import test from "node:test"
import assert from "node:assert/strict"
import { appendFile, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { workerRows, workerTranscript } from "../src/context/codexworkers.js"

async function fixture(t) {
  const cwd = await mkdtemp(path.join(tmpdir(), "worker-settings-"))
  t.after(() => rm(cwd, { recursive: true, force: true }))
  const file = path.join(cwd, "leaf.jsonl")
  const roots = [{ sessionID: "root", cwd, engine: "codex" }]
  const rows = [
    { id: "branch", parent: "root", cwd, model: "branch-model", variant: "low" },
    { id: "leaf", parent: "branch", cwd, model: "indexed", variant: "medium", rollout_path: file, created_at: 1 },
  ]
  return async (...events) => {
    await appendFile(file, events.map(([type, payload]) =>
      JSON.stringify({ type, payload, timestamp: new Date().toISOString() }) + "\n").join(""))
    const [branch, leaf] = await workerRows(rows, roots, cwd + path.sep)
    assert.deepEqual([branch.model, branch.variant], ["branch-model", "low"])
    return leaf
  }
}

test("nested workers ignore inherited context and refresh settings on resume", async t => {
  const read = await fixture(t)
  const start = ["event_msg", { type: "task_started", thread_id: "leaf" }]
  const inherited = await read(
    ["event_msg", { type: "task_started", thread_id: "branch", started_at: 1, turn_attribution: { initiating_agent_path: "/root" } }],
    ["turn_context", { model: "inherited", effort: "high" }],
  )
  assert.deepEqual([inherited.model, inherited.variant], ["indexed", "medium"])
  const child = await read(start,
    ["turn_context", { model: "leaf-model", effort: "high" }],
    ["response_item", { type: "message", role: "assistant", content: [{ type: "output_text", text: "OK" }] }],
    ["event_msg", { type: "task_complete" }],
  )
  assert.deepEqual([child.model, child.variant], ["leaf-model", "high"])
  const resumed = await read(start,
    ["turn_context", { collaboration_mode: { settings: { model: "requested", reasoning_effort: "xhigh" } } }],
    ["token_usage_record", { thread_id: "leaf", model: "served" }],
  )
  const [message] = workerTranscript(resumed)
  assert.deepEqual([message.model, message.variant, message.effort], ["served", "xhigh", "xhigh"])
  const changed = await read(start, ["turn_context", { model: "another" }])
  assert.equal(changed.variant, undefined)
})

test("usage identifies the worker for an earlier untagged turn context", async t => {
  const read = await fixture(t)
  const worker = await read(
    ["turn_context", { turn_id: "a", model: "worker", effort: "low" }],
    ["token_usage_record", { thread_id: "leaf", turn_id: "a" }],
  )
  assert.deepEqual([worker.model, worker.variant], ["worker", "low"])
  const next = await read(["token_usage_record", { thread_id: "leaf", turn_id: "b", model: "new" }])
  assert.deepEqual([next.model, next.variant], ["new", undefined])
})
