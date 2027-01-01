import { open, stat } from "node:fs/promises"
import path from "node:path"
import { addThoughtTime, reasoningActivity } from "./transcriptparts.js"
import { recordedTime } from "./transcript-time.js"

// codex-acp associates a child with the *root*, even for nested workers.
// Use the actual thread id to join its live events with its local rollout.
export function codexChildKey(input) {
  const id = input.replace(/^acp:/, "")
  const start = id.lastIndexOf(":subagent:")
  if (start >= 0) {
    try { return "acp:" + decodeURIComponent(id.slice(start + 10)) } catch {}
  }
  return "acp:" + id
}

// SQLite columns are dynamically typed. Keep malformed rollout values out of
// the path functions and filesystem reads, including in child-thread records.
export function rolloutPath(value) {
  if(typeof value!=="string" || !value.endsWith(".jsonl") || value.includes("\0") || !path.isAbsolute(value))return
  return path.resolve(value)
}

// The published worker index is replaced as a unit. The sidebar, spending
// poller and workflow map can share one traversal for a given tab and index.
export function childLookup() {
  let index, results
  return (rows, store) => {
    const {engine, sessionID, cwd} = store
    if (engine !== "codex" || !sessionID) return []
    if (index !== rows) {
      index = rows
      results = new WeakMap()
    }
    const cached = results.get(store)
    if (cached && cached.sessionID === sessionID && cached.cwd === cwd) return cached.children
    const children = descendants(rows, [store])
    results.set(store, {sessionID, cwd, children})
    return children
  }
}

export function descendants(rows, roots) {
  const byParent = new Map()
  for (const row of rows) {
    if (!byParent.has(row.parent)) byParent.set(row.parent, [])
    byParent.get(row.parent).push(row)
  }
  const found = new Map()
  for (const root of roots) {
    if (!root?.sessionID || root.engine !== "codex") continue
    const queue = [root.sessionID]
    const seen = new Set(queue)
    for (const parent of queue) {
      for (const row of byParent.get(parent) ?? []) {
        if (row.cwd !== root.cwd || seen.has(row.id)) continue
        seen.add(row.id)
        found.set(row.id, row)
        queue.push(row.id)
      }
    }
  }
  return [...found.values()]
}

const cache = new Map()
const recent = 15 * 60_000
const maxRead = 2 * 1024 * 1024

const label = value => typeof value === "string" && value.trim() || undefined

function turnSettings(p) {
  const settings = p.collaboration_mode?.settings
  return {
    id: p.turn_id,
    model: label(p.model) ?? label(settings?.model),
    variant: label(p.effort) ?? label(p.reasoning_effort) ?? label(settings?.reasoning_effort),
  }
}

// A fork includes copies of the parent's earlier events, sometimes even
// session_meta. Begin at a child-specific event. Never replay inherited
// instructions, user messages, hidden reasoning or raw model input.
function consume(state, row, line) {
  let event
  try { event = JSON.parse(line) } catch { return }
  const p = event?.payload
  if (!p) return
  const at = recordedTime(event.timestamp)
  const marker = event.type === "event_msg"
  if (p.thread_id && p.thread_id !== row.id) return
  if (!state.own) {
    // Older rollouts may first identify the child in its usage record.
    // Only associate earlier settings when its turn id matches.
    if (event.type === "turn_context" && !p.thread_id && p.turn_id) {
      state.pending = turnSettings(p)
      return
    }
    if (p.thread_id !== row.id && !(marker && p.type === "task_started" &&
      p.started_at >= row.created_at && p.turn_attribution?.initiating_agent_path)) return
    state.own = true
    if (state.pending && state.pending.id === p.turn_id) state.settings = state.pending
    state.pending = undefined
    if (event.type === "token_usage_record" || p.type === "item_completed") state.start = row.created_at * 1000
  }
  if (marker && p.type === "task_started") {
    state.settings = undefined
    state.start = at
    state.usage = undefined
    state.turnId = p.turn_id
    state.thoughts.clear()
    state.times = {}
    state.end = undefined
    state.failed = false
    state.activity = "Working"
  } else if (marker && (p.type === "task_complete" || p.type === "turn_aborted")) {
    state.end = at ?? 0
    state.failed = p.type === "turn_aborted"
    state.activity = undefined
  } else if (marker && (p.type === "item_started" || p.type === "item_completed") &&
      p.item?.id && String(p.item.type).toLowerCase() === "reasoning") {
    if (p.turn_id && state.turnId && p.turn_id !== state.turnId) return
    const id = p.item.id
    const clock = state.thoughts.get(id) ?? {}
    if (clock.end) return
    clock.start = recordedTime(p.started_at_ms ?? p.item.started_at_ms) ?? clock.start ?? (p.type === "item_started" ? at : undefined)
    if (p.type === "item_completed") {
      const end = recordedTime(p.completed_at_ms ?? p.item.completed_at_ms) ?? at
      if (clock.start && end >= clock.start) {
        clock.end = end
        addThoughtTime(state.times, clock.start, end)
        const summary = state.parts.findLast(part => part.type === "reasoning" && part.id === id)
        if (summary) Object.assign(summary, clock)
      }
    }
    state.thoughts.set(id, clock)
    if (state.thoughts.size > 256) state.thoughts.delete(state.thoughts.keys().next().value)
  } else if (event.type === "turn_context") {
    state.settings = turnSettings(p)
  } else if (event.type === "token_usage_record" && p.thread_id === row.id) {
    const { id, model, variant } = turnSettings(p)
    const previous = id && state.settings?.id && state.settings.id !== id ? undefined : state.settings
    state.settings = { id: id ?? previous?.id, model: model ?? previous?.model, variant: variant ?? previous?.variant }
    state.usage = { reasoning: p.turn_token_usage?.reasoning_output_tokens, output: p.turn_token_usage?.output_tokens }
  } else if (event.type === "response_item") {
    if (p.type === "message" && p.role === "assistant") {
      const text = Array.isArray(p.content) ? p.content.filter(c => c?.type === "output_text").map(c => c.text).join("\n") : ""
      if (text) state.parts.push({ type: "text", text: text.slice(0, 16384), progress: p.phase === "commentary", done: true, id: p.id || String(state.offset) })
      state.activity = "Responding"
    } else if (p.type === "custom_tool_call" || p.type === "function_call") {
      const name = p.name || "Tool"
      const tool = { type: "tool", name, title: name, id: p.call_id || p.id || String(state.offset), input: {}, raw: "", start: at, status: "running" }
      if (state.calls.has(tool.id)) return
      state.calls.set(tool.id, tool)
      state.parts.push(tool)
      state.activity = name
    } else if (p.type === "custom_tool_call_output" || p.type === "function_call_output") {
      const part = state.calls.get(p.call_id)
      if (part) {
        part.status = "completed"
        part.end = at
      }
      state.activity = "Working"
    } else if (p.type === "reasoning") {
      state.activity = "Thinking"
      // Only the display summary is public. Do not retain content or encrypted fields.
      const summary = Array.isArray(p.summary) && p.summary.filter(s => s?.type === "summary_text" && typeof s.text === "string")
        .map(s => s.text).join("\n\n").trim()
      if (summary) {
        const clock = state.thoughts.get(p.id)
        state.parts.push({ type: "reasoning", id: p.id || String(state.offset), text: summary.slice(0, 16384),
          start: clock?.end ? clock.start : at ?? 0, end: clock?.end ?? at ?? 0 })
      }
    }
    if (state.parts.length > 128) state.parts.shift()
  }
}

async function ingest(file, row) {
  const { size, ino, mtimeMs } = await stat(file)
  let state = cache.get(row.id)
  if (!state || state.ino !== ino || state.size > size || state.offset + maxRead < size) {
    state = { ino, offset: Math.max(0, size - maxRead), parts: [], calls: new Map(), thoughts: new Map(), times: {} }
    cache.set(row.id, state)
  }
  if (state.size !== size) {
    const handle = await open(file, "r")
    try {
      const bytes = Buffer.allocUnsafe(size - state.offset)
      const { bytesRead } = await handle.read(bytes, 0, bytes.length, state.offset)
      let start = 0
      const read = bytes.subarray(0, bytesRead)
      for (let i = read.indexOf(10); i !== -1; i = read.indexOf(10, start)) {
        state.offset += i + 1 - start
        consume(state, row, bytes.toString("utf8", start, i))
        start = i + 1
      }
      if (bytesRead === bytes.length) state.size = size
    } finally { await handle.close() }
  }
  // An "open" edge persists after the worker finishes, even across restarts.
  const running = !!state.start && state.end === undefined && !row.archived && row.status !== "closed" && Date.now() - mtimeMs < recent
  const model = state.settings?.model ?? row.model
  const variant = state.settings?.variant ?? (!row.model || model === row.model ? row.variant : undefined)
  return { model, variant, running, failed: !!state.failed, start: state.start, end: state.end, tools: state.calls.size,
    activity: running ? state.activity || "Working" : undefined, revision: state.offset }
}

// Keep the full call index out of the reactive thread rows. Only the revision
// changes when more records arrive, so idle refreshes need not serialize the
// entire call history. Older cached rows may only have shell metadata.
export function workerCalls(row) {
  const state = cache.get(row.id)
  return state && state.offset === row.revision ? state.calls.values() : row.shells ?? []
}

export async function workerRows(rows, roots, sessions) {
  const children = descendants(rows, roots)
  const ids = new Set(children.map(row => row.id))
  for (const id of cache.keys()) if (!ids.has(id)) cache.delete(id)
  const result = []
  for (const { rollout_path, ...row } of children) {
    const file = rolloutPath(rollout_path)
    if (file?.startsWith(sessions)) {
      try { Object.assign(row, await ingest(file, row)) } catch {}
    }
    result.push(row)
  }
  return result
}

export function workerTranscript(row) {
  const state = cache.get(row.id)
  const parts = state?.parts ?? []
  const usage = state?.usage && reasoningActivity("worker-" + row.id, { ...state.usage, ...state.times })
  if (!parts.length && !usage) return []
  return [{ type: "assistant", id: "worker-" + row.id, model: row.model, variant: row.variant, effort: row.variant, start: row.start,
    reasoningActivity: usage,
    end: row.running ? undefined : row.end ?? 0, agent: "build", parts: parts.map(part => part.status === "running" && !row.running
      ? { ...part, end: row.end, status: row.failed ? "error" : "completed" } : { ...part }) }]
}
