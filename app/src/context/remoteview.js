import { randomBytes } from "node:crypto"
import { waitingPrompt } from "./promptqueue.js"
import { createReaction, createRoot } from "solid-js"
import { isWorker, recentWork, taskEntries } from "./tasklist.js"
import { workflowSnapshot } from "./workflow.js"

// Review a fresh projection only on demand. Streaming tokens don't change
// completed tools, and a burst of tool events needs just one recalculation.
function lazyProjection(build, invalidate) {
  let value, dirty = true
  const track = createReaction(() => { dirty = true; invalidate?.() })
  return () => {
    if (dirty) track(() => {
      value = build()
      dirty = false
    })
    return value
  }
}

export function followupSnapshot(messages) {
  let heldCount = 0, queuedCount = 0
  const flags = [], waiting = []
  for (const msg of messages) {
    if (msg.type !== "user") continue
    if (waitingPrompt(msg)) waiting.push(msg)
    if (msg.followup === "hold") heldCount++
    else if (msg.queued) queuedCount++
    if (msg.queued || msg.unsent) flags.push([msg.id, msg.followup, !!msg.queued, !!msg.unsent, msg.queueRevision, msg.solo])
  }
  return { heldCount, queuedCount, waiting, signature: JSON.stringify(flags) }
}

// Held and scheduled prompts can predate the rolling transcript window.
export function transcriptWindow(messages, limit, waiting) {
  const tail = messages.slice(-limit)
  if (messages.length <= limit || !waiting.length) return tail
  const shown = new Set(tail.map(row => row.id))
  return [...waiting.filter(row => !shown.has(row.id)), ...tail]
}

function taskCard({ key, kind, title, detail, running, failed, harness, model, variant, indexed, owner, start, end, mode, profile }) {
  return {
    ...(mode && { mode }), ...(profile && { profile }),
    key, kind, title, detail, running, failed, ...(harness && { harness }), model, variant, owner: owner ?? null, start, end,
    saved: !!indexed && !end && !running, worker: isWorker({ kind }),
  }
}

// The regular activity view has all workers but limits completed calls.
// Only a user opening the full map needs the remaining task summaries.
export function workflowTasks(entries) {
  return entries.filter(entry => !isWorker(entry)).map(taskCard)
}

export function taskSnapshot(entries, now) {
  const workers = [], calls = []
  for (const entry of entries) (isWorker(entry) ? workers : calls).push(entry)
  const tasks = [...workers, ...recentWork(calls, 32)].map(taskCard)
  const workflow = workflowSnapshot(entries, now)
  const timed = workflow.nodes.some(node => node.running && node.start)
  return { tasks, workflow, timed }
}

// Don't retain live controls, media players or unusually large detached DOM
// trees in the browser. Check the projection once, never on a validator hit.
function reusable(messages) {
  let chars = 0, parts = 0
  for (const row of messages) {
    if (row.queued || row.unsent || row.followup || row.attachments?.length ||
        row.voiceNotes?.length || row.variant === "local-record") return false
    chars += (row.text?.length ?? 0) + (row.error?.length ?? 0)
    parts += row.parts?.length ?? 0
    if (parts > 2000) return false
    for (const part of row.parts ?? []) {
      chars += (part.text?.length ?? 0) + (part.output?.length ?? 0) + (part.input?.length ?? 0)
    }
    if (chars > 512 * 1024) return false
  }
  return true
}

export function createRemoteView(s, indexed) {
  return createRoot(dispose => {
    // Keep only a validator. Solid tracks the actual projection (including older
    // parts and same-length edits), and the queue tracks prompts outside its window.
    let stamp, scope, edits = 0
    const invalidate = () => {
      if (stamp) edits++
      stamp = undefined
    }
    const watch = createReaction(invalidate)
    const queue = lazyProjection(() => followupSnapshot(s.messages), invalidate)
    let time, revision = 0
    // A worker can report new settings without adding a chat message.
    const work = lazyProjection(() => taskSnapshot(taskEntries(s, indexed(s)), time), () => revision++)
    return {
      queue, dispose, workRevision: () => revision, transcriptRevision: () => edits,
      transcript(identity, known, build) {
        if (stamp && scope === identity && stamp === known) return { messagesRevision: stamp }
        let messages
        watch(() => { messages = build() })
        if (!reusable(messages)) {
          invalidate()
          return { messages }
        }
        if (!stamp || scope !== identity) stamp = randomBytes(16).toString("hex")
        scope = identity
        return { messages, messagesRevision: stamp }
      },
      activity(now = Date.now()) {
        time = now
        const { tasks, workflow, timed } = work()
        const { heldCount, queuedCount } = queue()
        const current = timed ? { ...workflow, elapsedMs: Math.max(workflow.elapsedMs, now - workflow.startedAt) } : workflow
        return { tasks, counts: workflow.counts, workflow: current, heldCount, queuedCount }
      },
    }
  })
}

// A frame can change with identical glyphs (cursor movement or a resize).
// Renderer revisions are an optimization only. Re-sample periodically even
// on a revision hit to accommodate native cursor changes between paints.
export function screenReader() {
  let seq = 0, last, prevSource, prevRevision, sampled, signature
  return (source, now = performance.now()) => {
    if (!source) return
    const revision = source.revision?.()
    if (source === prevSource && revision != null && revision === prevRevision &&
        last && now - sampled < 250) return last
    let frame
    try { frame = source.capture() }
    catch (error) {
      if (source === prevSource && last && /OutputBusy|buffer_lease/i.test(String(error?.message ?? error))) return last
      throw error
    }
    const { cols, rows, cursor } = frame
    const cursorVisible = frame.cursorVisible !== false
    const lines = frame.lines.map(line => (line.spans ?? line).map(span => Array.isArray(span) ? span :
      [span.text, rgb(span.fg), rgb(span.bg), span.attributes ?? 0]))
    const next = JSON.stringify([cols, rows, cursor, cursorVisible, lines])
    if (source !== prevSource || next !== signature) {
      signature = next
      last = { id: ++seq, cols, rows, cursor, cursorVisible, lines }
    }
    prevSource = source
    prevRevision = revision
    sampled = now
    return last
  }
}

function rgb(color) {
  if (!color) return ""
  const [r, g, b, a] = typeof color.toInts === "function" ? color.toInts() : color
  return a === 0 ? "" : ((r << 16) | (g << 8) | b).toString(16).padStart(6, "0")
}
