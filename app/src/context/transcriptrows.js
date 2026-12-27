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

// A folded run occupies a single mounted row, keyed by its first tool.
// Opening it keeps that row in place and adds the remaining tools in order.
export function transcriptRows(parts, detail, openRuns) {
  const groups = new Map()
  if (detail !== "low") return { rows: parts, groups }
  const rows = []
  let run = []
  function flush() {
    if (!run.length) return
    const first = run[0]
    if (run.length > 1) groups.set(first, run)
    if (openRuns.has(first)) for (const part of run) rows.push(part)
    else rows.push(first)
    run = []
  }
  for (const part of parts) {
    if (part.type === "tool" && part.status === "completed" && !part.result?.exitCode &&
        !part.background && !part.input?.run_in_background && !isSubagentTool(part.name)) run.push(part)
    else {
      flush()
      rows.push(part)
    }
  }
  flush()
  return { rows, groups }
}
