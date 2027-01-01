import test from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { formatToolName, clankerToolId } from "../phone/tool-names.js"
import { workerRows } from "../src/context/codexworkers.js"
import { TASK_KINDS, recentWork, taskEntries, taskOutput, workCounts } from "../src/context/tasklist.js"

const tool = (id, name, extra = {}) => ({ id, name, type: "tool", status: "completed", ...extra })
const turn = (...parts) => ({ type: "assistant", parts })

test("short work lists keep live calls, then the newest finished tools from any worker", () => {
  const rows = [
    { key: "a", running: true }, { key: "b", running: true },
    { key: "parent", end: 50 }, { key: "worker", owner: "child", end: 40 },
  ]
  assert.deepEqual(recentWork(rows, 1).map(row => row.key), ["a", "b"])
  assert.deepEqual(recentWork(rows, 3).map(row => row.key), ["a", "b", "parent"])
  assert.deepEqual(recentWork([{ order: 0 }, { order: 1 }], 1), [{ order: 1 }])
})

test("the built-in MCP label is consistent without relabeling real shell commands", () => {
  const title="acode: rea_inspect"
  const rows=taskEntries({messages:[turn(
    tool("native","mcp__acode__rea_inspect"),
    tool("adapter","Bash",{title}),
    tool("shell","Bash",{title,input:{command:"echo hello"}}),
  )]})
  assert.deepEqual(rows.map(row=>row.title), ["Clanker-Code · rea_inspect","Clanker-Code · rea_inspect","$ echo hello"])
})

test("old and current adapter labels render as Clanker-Code without rewriting command text", () => {
  for (const id of ["mcp__acode__memory_search", "acode.memory_search", "acodememory_search",
    "acode__memory_search","clanker_memory_search","clanker: memory_search","mcp__clanker__memory_search"]) {
    assert.equal(formatToolName(id), "Clanker-Code · memory_search")
    assert.equal(clankerToolId({name:"Bash",title:id}),"memory_search")
    assert.equal(clankerToolId({name:"Bash",title:id,input:{command:"printf hi"}}),undefined)
  }
  assert.equal(formatToolName("acodememory"), "Clanker-Code · memory")
  for (const value of ["myacodememory", "acodememory_backup", "echo acode", "mcp__other__memory_search"])
    assert.equal(formatToolName(value), value)
})

test("ordinary tools stay inspectable without exposing arguments or results in lists", () => {
  const search = tool("s", "mcp__clanker__memory_search", {
    status: "running", title: "Search confidential", input: { description: "confidential", query: "confidential" },
    output: "confidential result", taskSummary: "confidential summary",
  })
  const store = {
    messages: [turn(tool("r", "Read", { input: { file_path: "/confidential/report.md" } }), search,
      tool("e", "Edit", { status: "error", error: "confidential error" }),
      tool("t", "Call confidential API", { input: { url: "confidential" } }),
      tool("s", "mcp__acode__memory_search"))],
    tasks: { live: { toolUseId: "s", description: "confidential" } },
  }
  const list = taskEntries(store)
  assert(TASK_KINDS.some(k => k.id === "tool"))
  assert.equal(list.length, 4)
  assert(list.every(item => item.kind === "tool"))
  assert.equal(list[0].task, "live")
  assert.equal(list[0].title, "Clanker-Code · memory_search")
  assert.equal(list[1].title, "Read · report.md")
  assert.equal(list[2].failed, true)
  assert.equal(JSON.stringify(list).includes("confidential"), false)
  assert.equal(taskOutput(store, list[0]).output, "confidential result\nconfidential summary")
  assert.equal(taskOutput(store, list[2]).output, "confidential error")
})

test("worker commands, independent tools and live events count once per owner", () => {
  const child = "acp:worker"
  const store = {
    engine: "codex", sessionID: "root",
    messages: [turn(tool(child, "Agent", { status: "running" }), tool("read", "Read", { output: "parent" }))],
    tasks: { [child]: { toolUseId: child, worker: true } },
    children: { [child]: [turn(
      tool("read", "Read", { output: "worker" }), tool("m", "Write", { status: "pending" }),
      tool("spawn", "spawn_agent"), tool("poll", "write_stdin"), tool("update", "TaskOutput"),
      tool("p", "Bash", { terminalInteraction: true }),
    )] },
  }
  const list = taskEntries(store)
  assert.deepEqual(workCounts(list), { workers: { total: 1, running: 1 }, tasks: { total: 3, running: 1 } })
  assert.equal(taskOutput(store, list.find(item => item.owner && item.toolId === "read")).output, "worker")
  assert.equal(taskOutput(store, list.find(item => item.key === "tool:read")).output, "parent")
})

test("indexed calls outlive the 128 part view and deduplicate against live calls", async t => {
  const cwd = await mkdtemp(path.join(os.tmpdir(), "clanker-tool-index-"))
  t.after(() => rm(cwd, { force: true, recursive: true }))
  const file = path.join(cwd, "worker.jsonl")
  const lines = []
  function write(type, payload) {
    lines.push(JSON.stringify({ type, payload, timestamp: new Date().toISOString() }))
  }
  write("response_item", { type: "function_call", call_id: "parent", name: "Read" })
  write("event_msg", { type: "task_started", thread_id: "w" })
  for (let i = 0; i < 150; i++) {
    write("response_item", { type: "function_call", call_id: "c" + i, name: "apply_patch", arguments: "excluded" })
    write("response_item", { type: "function_call_output", call_id: "c" + i, output: "excluded" })
  }
  write("response_item", { type: "function_call", call_id: "spawn", name: "spawn_agent" })
  write("response_item", { type: "function_call", call_id: "poll", name: "write_stdin" })
  await writeFile(file, lines.join("\n") + "\n")
  const store = { engine: "codex", cwd, sessionID: "root", messages: [],
    children: { "acp:w": [turn(tool("c133", "Edit", { output: "available on demand" }))] } }
  const rows = await workerRows([{ id: "w", parent: "root", cwd, rollout_path: file }], [store], cwd + path.sep)
  const entries = taskEntries(store, rows)
  assert.equal(entries.filter(item => item.kind === "tool").length, 150)
  assert.equal(JSON.stringify(entries).includes("excluded"), false)
  assert.equal(JSON.stringify(rows).includes("apply_patch"), false)
  assert.equal(taskOutput(store, entries.find(item => item.toolId === "c133")).output, "available on demand")
})
