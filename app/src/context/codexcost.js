import { realpath, stat } from "node:fs/promises"
import { addThoughtTime } from "./transcriptparts.js"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { codexPrice } from "./catalog"
import { descendants, rolloutPath } from "./codexworkers"
import { harnessHome } from "./harnesshome"
import { codexChildRows } from "./harnesssessions"
import { providerPercent } from "./quotasync"
import { portableRead } from "./transcripts"
import { boxHistoryDirs, boxHistoryScope } from "./boxidentity.js"

// Standard API equivalent. Codex input includes reads from cache, and its
// output includes reasoning. Apply the long-context tier per inference.
function dollars(card, input, cached, output, context = input) {
  if (!card || ![input, cached, output].every((n) => Number.isFinite(n) && n >= 0)) return
  let price = card.price
  for (const tier of card.tiers)
    if (context > tier.above && tier.above > (price.above ?? 0)) price = tier
  const read = Math.min(input, cached)
  const amount = (input - read) * price.input + read * (price.cacheRead ?? price.input) + output * price.output
  return Number.isFinite(amount) ? amount / 1e6 : undefined
}

// For in-flight work, select the tier with the full prompt size while
// charging only the additional tokens estimated since the last reading.
export function codexDollars(model, input, cached, output, context) {
  return dollars(codexPrice(model), input, cached, output, context)
}

const root = harnessHome("codex")
const stores = ["sessions", "archived_sessions"].map((dir) => path.resolve(root, dir) + path.sep)
const cache = new Map()
const pending = new Map()

// Each worker has its own rollout, including nested and completed workers.
// Use the owning store and exact thread links. Never sum unrelated tabs.
function threads(id, cwd) {
  const db = new DatabaseSync(path.join(root, "state_5.sqlite"), { readOnly: true })
  try {
    const main = db.prepare("SELECT id, cwd, model, rollout_path, tokens_used FROM threads WHERE id=?").get(id)
    if (!main || !boxHistoryDirs(cwd).includes(main.cwd)) return []
    let children = []
    try {
      children = descendants(codexChildRows(db, undefined, true), [{ engine: "codex", sessionID: id, cwd: main.cwd }])
    } catch {} // Older CLI indexes lack worker metadata.
    // Normalize once while the index is open. Do not retain native result
    // objects across the awaits in the per-thread spend reader.
    return [main, ...children].map(row => ({
      id: row.id, model: row.model, file: rolloutPath(row.rollout_path),
      tokens_used: Number.isSafeInteger(row.tokens_used) ? row.tokens_used : 0,
    }))
  } finally { db.close() }
}

// A weekly allowance can occupy either slot. Match the pool and duration,
// independent of billing counters and of whether the window is still active.
function quotaObservation(meter, observedAt, rows) {
  const windowMinutes = meter?.window_minutes
  if (windowMinutes !== 300 && windowMinutes !== 10080) return
  const utilization = providerPercent(meter.used_percent, meter.used_percent_precise)
  if (!Number.isFinite(utilization) || utilization < 0 || utilization > 100) return
  const raw = meter.resets_at
  if (!Number.isSafeInteger(raw) || raw <= 0) return
  const resetsAt = raw < 1e12 ? raw * 1000 : raw
  rows.push({ time: observedAt, meter: { observedAt, utilization, resetsAt, windowMinutes } })
}

// Only usage, timing, identifiers and model names survive this read.
// Unlike the quota meter, API-key sessions need no rate_limits object.
function parseUsage(bytes, rows) {
  const tool = bytes.includes('"function_call"') || bytes.includes('"custom_tool_call"')
  if (!tool && !bytes.includes('"token_count"') && !bytes.includes('"turn_context"') && !bytes.includes('"session_meta"')
    && !bytes.includes('"task_started"') && !bytes.includes('"task_complete"') && !bytes.includes('"turn_aborted"')
    && !bytes.includes('"token_usage_record"') && !bytes.includes('"item_completed"') && !bytes.includes('"item_started"')) return
  let entry
  try { entry = JSON.parse(bytes.toString("utf8")) } catch { return }
  const p = entry?.payload
  const at = Date.parse(entry?.timestamp)
  if (entry?.type === "event_msg" && ["item_started", "item_completed"].includes(p?.type) &&
      String(p.item?.type).toLowerCase() === "reasoning" && p.item?.id) {
    // Codex exposes item timings even when there is no public summary.
    // Keep only identifiers and the elapsed duration.
    rows.push({ timing: p.item.id, timingTurn: p.turn_id, thread: p.thread_id, first: p.type === "item_started",
      start: p.started_at_ms ?? p.item.started_at_ms, end: p.completed_at_ms ?? p.item.completed_at_ms, time: at })
    return
  }
  if (entry?.type === "event_msg" && p?.type === "task_started" && p.turn_id)
    rows.push({ started: p.turn_id, thread: p.thread_id, time: at })
  if (entry?.type === "event_msg" && ["task_complete", "turn_aborted"].includes(p?.type) && p.turn_id)
    rows.push({ finished: p.turn_id, thread: p.thread_id, time: at })
  if (entry?.type === "response_item" && (p?.type === "function_call" || p?.type === "custom_tool_call"))
    rows.push({ calls: [p.call_id, p.id].filter(id => typeof id === "string" && id.length) })
  if (entry?.type === "token_usage_record" && p?.thread_id && p.turn_id) {
    const usage = p.turn_token_usage
    rows.push({ thread: p.thread_id, turn: p.turn_id, reasoning: usage?.reasoning_output_tokens, output: usage?.output_tokens })
  }
  if (entry?.type === "session_meta") rows.push({ id: p?.id, start: Date.parse(p?.timestamp) })
  if (entry?.type === "turn_context" && typeof p?.model === "string")
    rows.push({ model: p.model, time: Date.parse(entry.timestamp) })
  // The thread's usage record precedes token_count, which sometimes arrives
  // only at the next prompt. Quota readings can arrive without usage.
  const direct = entry?.type === "token_usage_record"
  if (!direct && (entry?.type !== "event_msg" || p?.type !== "token_count")) return
  const time = Date.parse(entry.timestamp)
  if (!direct && p.rate_limits?.limit_id === "codex" && time > 0) {
    quotaObservation(p.rate_limits.primary, time, rows)
    quotaObservation(p.rate_limits.secondary, time, rows)
  }
  const last = direct ? p?.usage : p.info?.last_token_usage
  const total = direct ? p?.thread_token_usage?.total_tokens : p.info?.total_token_usage?.total_tokens
  if (!Number.isSafeInteger(total) || !last) return
  rows.push({
    time, total,
    owner: direct ? p.thread_id : undefined, requestModel: direct ? p.model : undefined,
    input: last.input_tokens ?? 0, cached: last.cached_input_tokens ?? 0, output: last.output_tokens ?? 0,
  })
}

async function ingest(file, thread, key) {
  const { size, ino, mtimeMs } = await stat(file)
  let state = cache.get(key)
  if (state?.ino !== ino || size < state.size || (state.size === size && mtimeMs !== state.mtimeMs))
    state = { offset: 0, model: thread.model, requests: [], meters: [], lastTotal: 0, calls: [],
      turns: new Map(), byCall: new Map(), timed: new Set(), opened: new Map(), thinkingMs: 0,
      ended: new Set(), elapsedMs: 0 }
  if (size === state.size) return state
  const { rows, offset } = await portableRead(file, state.offset, size, false, parseUsage)
  for (const row of rows) {
    if (row.id === thread.id && Number.isFinite(row.start)) state.start = row.start
    const owned = row.thread ? row.thread === thread.id : state.start != null && row.time >= state.start
    if (row.timing) {
      if (!owned || state.timed.has(row.timing)) continue
      if (row.first) {
        const start = row.start ?? row.time
        if (Number.isSafeInteger(start) && start >= 0) state.opened.set(row.timing, start)
        if (state.opened.size > 256) state.opened.delete(state.opened.keys().next().value)
        continue
      }
      const start = row.start ?? state.opened.get(row.timing), end = row.end ?? row.time
      if (Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && end >= start) {
        state.timed.add(row.timing)
        state.opened.delete(row.timing)
        state.thinkingMs += end - start
        const active = state.started
        if (active?.owned && (!row.timingTurn || row.timingTurn === active.started)) {
          active.info ??= { start: active.time }
          addThoughtTime(active.info, start, end)
        }
      }
      continue
    }
    if (row.owner && row.owner !== thread.id) continue
    if (row.started && (!row.thread || row.thread === thread.id)) {
      state.calls = []
      state.started = { ...row, owned }
    }
    if (row.finished && owned && state.started?.owned && state.started.started === row.finished &&
        Number.isSafeInteger(row.time) && Number.isSafeInteger(state.started.time) &&
        row.time >= state.started.time && !state.ended.has(row.finished)) {
      state.ended.add(row.finished)
      state.elapsedMs += row.time - state.started.time
    }
    if (row.calls) state.calls.push(...row.calls)
    if (row.turn) {
      // These totals already include all earlier inferences in this turn.
      // Associate both ACP and provider tool ids without retaining arguments.
      if (row.thread === thread.id && Number.isSafeInteger(row.reasoning) && row.reasoning >= 0) {
        const info = state.turns.get(row.turn) ?? (state.started?.started === row.turn
          ? state.started.info ??= { start: state.started.time } : {})
        info.reasoning = row.reasoning
        info.output = row.output
        state.turns.set(row.turn, info)
        for (const call of state.calls) state.byCall.set(call, info)
      }
      state.calls = []
    }
    // A fork can contain the earlier thread's metadata and history.
    if (!Number.isFinite(row.time) || row.time < state.start) continue
    if (row.meter) {
      state.meters.push(row.meter)
      continue
    }
    if (row.model) state.model = row.model
    if (!(row.total > 0)) continue
    if (![row.input, row.cached, row.output].every((n) => Number.isSafeInteger(n) && n >= 0)) continue
    if (!row.input && !row.output) continue
    // After compaction the legacy counter may advance faster than the
    // owning thread's direct stream. Switch once, keeping the previous
    // high-water mark so an older session's history isn't billed again.
    if (row.owner) state.direct = true
    else if (state.direct) continue
    if (row.total <= state.lastTotal) continue
    state.lastTotal = row.total
    state.requests.push({ ...row, model: row.requestModel || state.model })
  }
  Object.assign(state, { offset, ino, size, mtimeMs })
  cache.set(key, state)
  if (cache.size > 256) cache.delete(cache.keys().next().value)
  return state
}

async function requests(thread, cwd) {
  let file = thread.file
  if (!file) return
  if (!stores.some(dir => file.startsWith(dir))) {
    const box = boxHistoryScope(cwd)
    if (!box || !root.startsWith(box.root + path.sep)) return
    const suffix = path.relative(box.root, root)
    const origin = box.aliases.map(alias => path.join(alias, suffix) + path.sep).find(base => file.startsWith(base))
    if (!origin) return
    file = path.resolve(root, path.relative(origin, file))
    if (!stores.some(dir => file.startsWith(dir)) || await realpath(file).catch(() => undefined) !== file) return
  }
  const key = file + "\0" + thread.id
  if (!pending.has(key))
    pending.set(key, ingest(file, thread, key).catch(() => undefined).finally(() => pending.delete(key)))
  return pending.get(key)
}

export async function codexSpend(id, cwd, { seen, record, onActivity, onTiming, meters } = {}) {
  if (!id || !cwd) return
  let family
  try { family = threads(id, cwd) } catch { return }
  if (!family.length) return
  const costs = { total: 0, sub: 0, input: 0, cached: 0, output: 0, tokens: 0, subTokens: 0, latest: 0, missing: 0, fallback: false }
  // Reprice cached usage when the OpenAI catalogue arrives after startup.
  const cards = new Map()
  for (const thread of family) {
    if (seen?.has(thread.id)) continue
    seen?.add(thread.id)
    const state = await requests(thread, cwd)
    if (meters && state) for (const meter of state.meters) meters.push(meter)
    const rows = state?.requests
    const child = thread.id !== id
    onTiming?.(child, { thinking: state?.timed.size ? state.thinkingMs : undefined,
      elapsed: state?.ended.size ? state.elapsedMs : undefined })
    if (state?.turns.size) onActivity?.(state, child ? thread.id : undefined)
    if (!rows?.length) {
      const n = Math.max(0, thread.tokens_used ?? 0)
      if (n || !rows) record?.({ model: thread.model, tokens: n, child, partial: true })
      costs.tokens += n
      if (child) costs.subTokens += n
      costs.missing += n
      continue
    }
    for (const { total, time, model, input, cached, output } of rows) {
      if (!cards.has(model)) cards.set(model, codexPrice(model))
      const card = cards.get(model)
      const amount = dollars(card, input, cached, output)
      record?.({ key: thread.id + "/" + total, model, input, cached, output, amount, child, time, fallback: card?.fallback })
      if (card?.fallback) costs.fallback = true
      if (amount === undefined) costs.missing += input + output
      costs.total += amount ?? 0
      costs.input += input
      costs.cached += Math.min(input, cached)
      costs.output += output
      costs.tokens += input + output
      if (child) {
        costs.sub += amount ?? 0
        costs.subTokens += input + output
      } else costs.latest = Math.max(costs.latest, time)
    }
  }
  return costs
}
