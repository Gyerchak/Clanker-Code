import { open } from "node:fs/promises"
import { recordedTime } from "./transcript-time.js"

// Rollouts can include very large tool results and images. Read once on
// restore, without making a second full transcript or truncating its head.
async function* records(file) {
  const limit = 8 * 1024 * 1024 // Skip oversized JSON lines, then continue at the next record.
  const fd = await open(file, "r")
  let fragments = [], length = 0
  try {
    for (;;) {
      const block = Buffer.allocUnsafe(256 * 1024)
      const { bytesRead: n } = await fd.read(block)
      const bytes = block.subarray(0, n)
      let start = 0
      do {
        const newline = bytes.indexOf(10, start)
        const piece = bytes.subarray(start, newline < 0 ? n : newline)
        length += piece.length
        if (newline < 0 && n) {
          if (length <= limit && piece.length) fragments.push(piece)
          break
        }
        start = newline + 1
        const line = length > limit ? undefined : fragments.length ? Buffer.concat([...fragments, piece]) : piece
        fragments = []
        length = 0
        if (!line || (!line.includes('"session_meta"') && !line.includes('"event_msg"') && !line.includes('"response_item"'))) continue
        let record
        try { record = JSON.parse(line.toString()) } catch { continue }
        if (record?.payload) yield record
      } while (start < n)
      if (!n) break
    }
  } finally { await fd.close() }
}

// These rows are matching evidence only. Keep the public summary and tool
// identifiers, never raw reasoning, model input, tool arguments or output.
export async function codexReplayTime(file, id, visible) {
  const rows = []
  let owned = true, turn, turnId, started
  const points = new Map()
  const items = new Map()
  function reset() {
    turn = turnId = started = undefined
    for (const [part, time] of points) {
      // A standalone summary has an observation time, not an interval.
      if (!part.start && !part.end) part.start = part.end = time
    }
    points.clear()
    items.clear()
  }
  function part(type, key, time) {
    if (!turn) {
      turn = { type: "assistant", id: turnId, start: started ?? time, parts: [] }
      rows.push(turn)
    }
    turn.start ??= time
    if (time && (!turn.end || time > turn.end)) turn.end = time
    const known = key && items.get(key)
    if (known) return known.type === type ? known : undefined
    const value = { type, id: key }
    if (key) items.set(key, value)
    turn.parts.push(value)
    return value
  }
  for await (const { type, payload: p, timestamp } of records(file)) {
    if (type === "session_meta") {
      reset()
      owned = p.id === id
      continue
    }
    if (type === "event_msg" && p.type === "task_started" && p.thread_id) owned = p.thread_id === id
    if (!owned || p.thread_id && p.thread_id !== id) continue
    const at = recordedTime(timestamp)
    if (type === "event_msg") {
      if (p.type === "task_started") {
        reset()
        turnId = p.turn_id
        started = at ?? recordedTime(p.started_at)
        continue
      }
      if (turnId && p.turn_id && turnId !== p.turn_id) continue
      if (p.type === "task_complete" || p.type === "turn_aborted") {
        if (turn && turnId && turnId === p.turn_id) {
          const end = at ?? recordedTime(p.completed_at)
          if (end && (!turn.start || end >= turn.start)) turn.end = end
          if (Number.isSafeInteger(p.duration_ms) && p.duration_ms >= 0) turn.durationMs = p.duration_ms
        }
        reset()
        continue
      }
      if (p.type !== "item_started" && p.type !== "item_completed") continue
      if (typeof p.item?.type !== "string" || p.item.type.toLowerCase() !== "reasoning" || !p.item.id) continue
      turnId ??= p.turn_id
      const start = recordedTime(p.started_at_ms ?? p.item.started_at_ms)
      const end = recordedTime(p.completed_at_ms ?? p.item.completed_at_ms)
      const thought = part("reasoning", p.item.id, start ?? at)
      if (!thought || thought.end) continue
      if (start) thought.start = start
      if (p.type === "item_started") thought.start ??= at
      else {
        const completed = end ?? at
        if (!thought.start || completed >= thought.start) thought.end = completed
        if (thought.end && (!turn.end || thought.end > turn.end)) turn.end = thought.end
      }
    } else if (type === "response_item") {
      if (p.type === "message") {
        const text = visible(p.role, p.content)
        if (!text) continue
        if (p.role === "user") {
          // A follow-up can have its own displayed reply within a task.
          // Preserve that boundary. The replay can rejoin parts by ID.
          if (turn) reset()
          rows.push({ type: "user", id: p.id, text, time: at })
        } else {
          const message = part("text", p.id, at)
          if (message) message.text = text
        }
      } else if (p.type === "reasoning") {
        const summary = Array.isArray(p.summary) && p.summary.filter(s => s?.type === "summary_text" && typeof s.text === "string")
          .map(s => s.text).join("\n\n").trim()
        if (!summary) continue
        const thought = part("reasoning", p.id, at)
        if (thought) {
          thought.text = summary
          if (at) points.set(thought, at)
        }
      } else if (p.type === "function_call" || p.type === "custom_tool_call") {
        const tool = part("tool", p.call_id || p.id, at)
        if (tool) tool.start ??= at
      } else if (p.type === "function_call_output" || p.type === "custom_tool_call_output") {
        const tool = items.get(p.call_id)
        if (tool?.type === "tool" && at >= tool.start) tool.end ??= at
      }
    }
  }
  reset()
  if (rows.some(row => row.type === "user")) return rows
}
