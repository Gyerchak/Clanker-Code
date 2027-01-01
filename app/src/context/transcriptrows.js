import { recordedDuration, recordedTime } from "./transcript-time.js"
import { isSubagentTool } from "./tasklist.js"
import { createMemo, mapArray } from "solid-js"

const VISIBLE = 1
const HAS_SUMMARY = 2

// Keep each part's visibility calculation while the turn grows. Solid
// disposes it when that part leaves the list or the message view unmounts.
export function visibleTranscriptParts(message, showThinking) {
  const hasFallback = createMemo(() => !!message().reasoningActivity)
  const steps = mapArray(() => message().parts, part => {
    const visibility = createMemo(() => {
      if (part.type === "text") return /\S/.test(part.text ?? "") ? VISIBLE : 0
      if (part.type !== "reasoning") return VISIBLE
      if (!showThinking()) return 0
      const text = part.text ?? ""
      const summary = hasFallback() && /\S/.test(text) ? HAS_SUMMARY : 0
      return part.end === undefined || text.replaceAll("[REDACTED]", "").trim()
        ? summary | VISIBLE : summary
    })
    return { part, visibility }
  })
  return createMemo(() => {
    const visible = []
    let hasSummary = false
    for (const { part, visibility } of steps()) {
      const flags = visibility()
      if (flags & VISIBLE) visible.push(part)
      if (flags & HAS_SUMMARY) hasSummary = true
    }
    const fallback = message().reasoningActivity
    if (fallback && showThinking() && !hasSummary) visible.unshift(fallback)
    return visible
  })
}

// Fold old steps on each side of a boundary separately. A very long turn
// still shows when its context changed without mounting hundreds of rows.
export function foldedHistory(parts, start, count) {
  const rows = []
  let hidden = 0
  for (let i = start; i < start + count; i++) {
    if (parts[i].type !== "compaction") {
      hidden++
      continue
    }
    if (hidden) rows.push(hidden)
    hidden = 0
    rows.push(parts[i])
  }
  if (hidden) rows.push(hidden)
  return rows
}

// Key a disclosure by its first part. Its children mount only when opened.
// A token count describes the turn, never a provider-supplied thought.
export function transcriptRows(parts, detail) {
  const groups = new Map()
  if (detail !== "low") return { rows: parts, groups }
  const rows = []
  let run
  for (const part of parts) {
    if (part.type === "tool" && !isSubagentTool(part.name) ||
        part.type === "reasoning" && !part.reasoningTokens) {
      if (!run) {
        run = []
        groups.set(part, run)
        rows.push(part)
      }
      run.push(part)
    } else {
      run = undefined
      rows.push(part)
    }
  }
  return { rows, groups }
}

// Keep status changes local to one disclosure. Output streams and summary
// text never invalidate the counts or the list of mounted rows.
export function activityStatus(parts) {
  let commands = 0, thoughts = 0, failed = 0, background = 0
  let last, running, thinking = false
  let thinkingStart, thoughtAt, thoughtMs = 0
  for (const part of parts) {
    if (part.type === "reasoning") {
      thoughts++
      const start = recordedTime(part.start)
      if (part.end === undefined) {
        thinking = true
        thinkingStart ??= start
      }
      thoughtAt ??= start ?? recordedTime(part.end)
      // Only display a total if every thought in the group was measured.
      const ms = recordedDuration(part)
      thoughtMs = thoughtMs === undefined || ms === undefined ? undefined : thoughtMs + ms
      continue
    }
    commands++
    last = part
    if (part.status === "error" || part.result?.exitCode) failed++
    if (part.background || part.input?.run_in_background) background++
    else if (part.status === "running" || part.status === "pending") running = part
  }
  const labels = []
  if (commands) labels.push(commands + (commands === 1 ? " command" : " commands"))
  if (thoughts) labels.push(thoughts + (thoughts === 1 ? " thought" : " thoughts"))
  return { label: labels.join(", "), running, last, thinking, thinkingStart, thoughts, thoughtAt, thoughtMs, failed, background }
}

// Bound the preview even for a single huge line. Count omitted whole lines
// separately from a clipped first line, without allocating a line array.
export function shellTail(output, maxChars) {
  let start = 0, earlier = 0
  for (let i = output.length - 1, lines = 1; i >= 0; i--) {
    if (output[i] !== "\n") continue
    if (++lines === 8) start = i + 1
    if (i < start || i < output.length - maxChars) earlier++
  }
  const clipped = output.length - maxChars > start
  return { earlier, text: clipped ? "…" + output.slice(-maxChars) : output.slice(start), overflow: clipped || earlier > 0 }
}
