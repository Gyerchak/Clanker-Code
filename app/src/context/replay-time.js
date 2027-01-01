import { recordedDuration, recordedTime } from "./transcript-time.js"

// Only explicit event clocks belong to history. Receiving a session/load
// notification tells us nothing about the time at which it was recorded.
export function eventTime(event) {
  const meta = event?._meta
  const time = event?.time ?? meta?.time
  const at = recordedTime(event?.timestamp ?? meta?.timestamp) ?? recordedTime(time)
  const start = recordedTime(time?.start ?? event?.startedAt ?? event?.started_at_ms ?? event?.createdAt) ?? at
  const end = recordedTime(time?.end ?? event?.completedAt ?? event?.completed_at_ms) ?? at
  const durationMs = event?.durationMs ?? event?.duration_ms ?? meta?.durationMs
  return { start: start ?? end, end: end ?? start, durationMs: recordedDuration({ durationMs }) }
}

export function recordChunk(turn, part, event) {
  const { start, end, durationMs } = eventTime(event)
  for (const row of [turn, part]) {
    if (start && (!row.start || start < row.start)) row.start = start
    if (end && (!row.end || end > row.end)) row.end = end
  }
  if (durationMs !== undefined) part.durationMs = durationMs
}

// Claude's compact local fallback deliberately omits tools and thought
// text. Keep just the measured intervals for the visible SDK summaries.
export function compactReply(row) {
  if (row.type !== "assistant") return row
  const parts = row.parts.filter(p => p.type === "text" || p.type === "compaction")
  const thoughtTimes = row.parts.filter(p => p.type === "reasoning" && p.text?.trim())
    .map(({ start, end, durationMs }) => ({ start, end, durationMs }))
  return thoughtTimes.length ? { ...row, parts, thoughtTimes } : { ...row, parts }
}

function copyInterval(row, source) {
  if (!source) return
  const known = recordedDuration(row)
  if (known !== undefined && (recordedTime(row.start) || recordedTime(row.end))) return
  const start = recordedTime(source.start)
  const end = recordedTime(source.end)
  const duration = recordedDuration(source)
  if (known === undefined && duration !== undefined && Number.isFinite(source.durationMs)) row.durationMs = duration
  if ((start && end && end > start) || !(recordedTime(row.start) || recordedTime(row.end))) {
    row.start = start ?? end ?? 0
    row.end = end ?? start ?? 0
  }
}

// A repeated prompt or summary is not a unique identifier. Match such
// rows through their reply or a stable tool / provider id instead.
function index() {
  const map = new Map()
  return {
    add(key, row) {
      if (key && map.get(key) !== row) map.set(key, map.has(key) ? null : row)
    },
    get: key => key ? map.get(key) : undefined,
  }
}

function partId(p) {
  return typeof p.id === "string" ? p.id.replace(/#\d+$/, "") : undefined
}

const lastText = parts => parts.findLast(p => p.type === "text" && !p.plan)?.text?.trim()

function historyIndex(messages, native) {
  const users = index(), userIds = index(), answers = index(), uuids = index(), calls = index(), parts = index()
  const groups = new Map(), compact = index()
  const prompts = new Map(), responses = new Map(), replies = []
  let user
  for (const row of messages) {
    if (row.fromChain || row.queued || row.unsent || row.localSpeech) continue
    if (row.type === "user") {
      const text = row.text?.trim()
      if (native && text) {
        if (!groups.has(text)) groups.set(text, [])
        groups.get(text).push(row)
        compact.add(text.replace(/\s+/g, ""), row)
      }
      users.add(text, row)
      userIds.add(row.id, row)
      user = row
    } else if (row.type === "assistant" && Array.isArray(row.parts)) {
      prompts.set(row, user)
      if (user) responses.set(user, row)
      replies.push(row)
      user = undefined
      uuids.add(row.sdkUuid, row)
      for (const p of row.parts) {
        if (p.type === "tool") calls.add(p.id, row)
        if (p.type === "text" && !p.plan) answers.add(p.text?.trim(), row)
        if (native && p.type !== "tool" && partId(p)) parts.add(partId(p), { row, part: p })
      }
    }
  }
  return { users, userIds, answers, uuids, calls, parts, prompts, responses, replies, groups, compact }
}

function restoreParts(row, saved, native) {
  const byId = index(), byText = index(), calls = index()
  for (const p of saved.parts) {
    if (p.type === "tool") calls.add(p.id, p)
    if (p.type !== "reasoning") continue
    byId.add(partId(p), p)
    byText.add(p.text?.trim(), p)
  }
  const compact = saved.thoughtTimes
  const sameCount = Array.isArray(compact) && compact.length === row.parts.filter(p => p.type === "reasoning" && p.text?.trim()).length
  let i = 0
  for (const p of row.parts) {
    if (p.type === "tool" && calls.get(p.id)?.start) copyInterval(p, calls.get(p.id))
    if (p.type !== "reasoning" || !p.text?.trim()) continue
    const exact = byId.get(partId(p))
    const match = exact && (native || exact.text === p.text) ? exact : byText.get(p.text.trim())
    copyInterval(p, match ?? (sameCount ? compact[i] : undefined))
    i++
  }
}

// O(messages + parts). The caller has already checked session and workspace
// identity. Transfer timing fields only, never provider text or tool output.
export function restoreTimes(messages, saved, native = false) {
  if (!messages?.length || !saved?.length) return
  const src = historyIndex(saved, native), dst = historyIndex(messages, native)
  const paired = new Set()
  for (const row of dst.replies) {
    const prompt = dst.prompts.get(row)
    let match = src.uuids.get(row.sdkUuid)
    const linked = new Set()
    for (const p of row.parts) {
      if (p.type === "tool") {
        const tool = src.calls.get(p.id)
        if (tool) linked.add(tool)
      } else if (native) {
        // Several native records can be folded into one displayed reply,
        // especially around compactions. Item IDs survive the grouping.
        const item = src.parts.get(partId(p))
        if (item && item.part.type === p.type) {
          linked.add(item.row)
          if (p.type === "reasoning") copyInterval(p, item.part)
        }
      }
    }
    match ??= linked.values().next().value
    if (!match) {
      // A matching prompt ID resolves identical answers. Never use row
      // numbers, which shift after a rewind or partial history replay.
      const user = src.userIds.get(prompt?.id)
      const key = prompt?.text?.trim()
      const same = user && user.text === prompt.text && dst.userIds.get(prompt.id) === prompt
        ? user : dst.users.get(key) === prompt && src.users.get(key)
      const response = same && src.responses.get(same)
      if (response && lastText(row.parts) && lastText(row.parts) === lastText(response.parts)) match = response
    }
    if (!match) {
      for (const p of row.parts) {
        if (p.type !== "text" || p.plan) continue
        const text = p.text?.trim()
        if (dst.answers.get(text) === row) match = src.answers.get(text)
        if (match) break
      }
      const before = src.prompts.get(match)
      if (prompt && before && prompt.text?.trim() !== before.text?.trim()) continue
    }
    if (!match || paired.has(match)) continue
    paired.add(match)
    if (native && linked.size > 1) {
      let start, end
      for (const item of linked) {
        if (item.start && (!start || item.start < start)) start = item.start
        if (item.end && (!end || item.end > end)) end = item.end
      }
      copyInterval(row, { start, end })
    } else copyInterval(row, match)
    restoreParts(row, match, native)
    const previous = src.prompts.get(match)
    if (!prompt || !previous) continue
    const text = prompt.text?.trim()
    const compact = native && text?.replace(/\s+/g, "")
    // The adapter can concatenate adjacent text blocks without the native
    // newline. Accept that difference only for an independently linked turn.
    if (text === previous.text?.trim() || (native && linked.size &&
        dst.compact.get(compact) === prompt && src.compact.get(compact) === previous))
      prompt.time = recordedTime(prompt.time) ?? recordedTime(previous.time)
  }
  // A run of identical queued prompts may have no individual replies.
  // Align it only when the complete group survives in both histories.
  if (native) for (const [key, group] of dst.groups) {
    const source = src.groups.get(key)
    if (group.length > 1 && source?.length === group.length && group.every((m, i) =>
      !recordedTime(m.time) || m.time === source[i].time)) {
      for (const [i, row] of group.entries()) if (!recordedTime(row.time)) row.time = recordedTime(source[i].time)
    }
  }
  for (const row of messages) {
    if (row.type !== "user" || row.queued || row.unsent || row.fromChain || recordedTime(row.time)) continue
    const key = row.text?.trim()
    const exact = src.userIds.get(row.id)
    const match = exact && exact.text?.trim() === key ? exact : dst.users.get(key) === row && src.users.get(key)
    if (match) row.time = recordedTime(match.time)
  }
}

export function missingTimes(rows) {
  return rows?.some(row => !row.fromChain && !row.queued && !row.unsent && !row.localSpeech && (
    row.type === "user" && !recordedTime(row.time) ||
    row.type === "assistant" && (!recordedTime(row.start) || !recordedTime(row.end) ||
      row.parts.some(p => p.type === "reasoning" && p.text?.trim() &&
        (!recordedTime(p.start) || recordedDuration(p) === undefined)))))
}
