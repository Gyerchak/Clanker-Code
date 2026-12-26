import { isSubagentTool } from "./tasklist.js"
import { createMemo } from "solid-js"

// Keep text streams reactive inside their renderer. Rebuild the surrounding
// list only when a part appears/disappears or the fallback is superseded.
export function visibleTranscriptParts(message, showThinking) {
  const structure = createMemo(() => {
    const summaries = []
    const steps = message().parts.map(part => {
      if (part.type === "text") return createMemo(() => /\S/.test(part.text ?? "") ? part : undefined)
      if (part.type !== "reasoning") return part
      summaries.push(createMemo(() => /\S/.test(part.text ?? "")))
      return createMemo(() => showThinking() && (part.end === undefined ||
        part.text?.replaceAll("[REDACTED]", "").trim()) ? part : undefined)
    })
    return { steps, summaries }
  })
  return createMemo(() => {
    const { steps, summaries } = structure()
    const visible = steps.map(step => typeof step === "function" ? step() : step).filter(Boolean)
    const fallback = message().reasoningActivity
    if (fallback && showThinking() && !summaries.some(hasText => hasText())) visible.unshift(fallback)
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
