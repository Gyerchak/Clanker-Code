// Display-only, never an input to scheduling or quota publication. Cost units
// are tenths of a weighted token so combining stores is order-independent.
import { hitKey } from "./codexhits.js"
import { providerPercent } from "./quotasync.js"

const jitter = 5000
const week = 7 * 86400000
const within = (value, lo, hi) => Number.isFinite(value) && value >= lo && value <= hi
export const periodOf = meter => hitKey(meter.meterId, meter.windowMinutes)
export function sameWindow(a, b) {
  return a.period === b.period && Math.abs(a.reset - b.reset) <= jitter
}

export function usageRecord(row, thread, state, since, now) {
  const [stamp, total, last, primary, secondary, owner] = row
  if (owner && owner !== thread.id) return
  const time = Date.parse(stamp)
  if (!within(time, Math.max(since, thread.created ?? 0, now - week), now + 1000)) return
  // Direct and legacy cumulative counters can diverge after compaction.
  // Switch once to the owning thread's direct stream and keep reading
  // token_count for quota observations, never as a second billing stream.
  const count = total?.total_tokens
  if (owner && !state.direct && Number.isSafeInteger(count) && last) {
    state.direct = true
    if (count < state.total) state.total = 0
  }
  let request
  if ((owner || !state.direct) && Number.isSafeInteger(count) && count > (state.total ?? 0) && last) {
    const input = last.input_tokens ?? 0, output = last.output_tokens ?? 0
    const cached = Math.min(input, last.cached_input_tokens ?? 0)
    if ([input, output, cached].every(n => Number.isSafeInteger(n) && n >= 0) && input + output > 0) {
      // The direct usage row and its subsequent limit event describe the
      // same inference. Cache reads and reasoning are already in the totals.
      state.total = count
      request = { time, total: count, tokens: input + output, units: 10 * input - 9 * cached + 50 * output, child: thread.child, direct: !!owner }
    }
  }
  const readings = []
  for (const [slot, meter] of [["primary", primary], ["secondary", secondary]]) {
    const reset = meter?.resets_at * 1000
    const used = providerPercent(meter?.used_percent, meter?.used_percent_precise)
    if (!within(used, 0, 100) || !Number.isSafeInteger(reset) || reset <= 0) continue
    readings.push({ period: hitKey(slot, meter.window_minutes), reset, time, used, hit: meter.status === "exceeded" || used >= 100 })
  }
  return { request, readings }
}

// Keep the first observation of each percentage, in time order. Parallel
// workers can repeat older whole numbers long after the meter has moved on.
// Their spending is independent of the timestamp of their last quota sample.
function transitions(readings) {
  const points = []
  for (const [time, used] of readings.sort((a,b) => a[0]-b[0] || a[1]-b[1])) {
    const prev = points.at(-1)?.[1]
    if (used === prev || (Number.isInteger(used) && Number.isInteger(prev) && used < prev)) continue
    points.push([time, used])
  }
  return points.slice(-12)
}

function groups(records, now) {
  const list = []
  for (const record of records.sort((a,b) => a.reset - b.reset)) {
    if (!within(record.reset, now + 1, now + week + 60000)) continue
    let group = list.find(g => sameWindow(g, record))
    if (!group) {
      group = { period: record.period, reset: record.reset, items: [] }
      list.push(group)
    }
    group.items.push(record)
  }
  return list
}

// Publish only small numeric time buckets. No paths, model text, thread
// identifiers, cumulative thread totals or individual rollout rows are shared.
export function storeSample(states, now = Date.now()) {
  const readings = [], usage = [], seen = new Set()
  for (const state of states) {
    for (const event of state.readings) if (event.reset > now) readings.push(event)
    for (const req of state.usage) {
      // A copied fork can replay earlier token_count rows. Direct records
      // already have an owner check, including for simultaneous children.
      const id = [req.time, req.total, req.units, req.tokens].join("/")
      if (!req.direct && seen.has(id)) continue
      seen.add(id)
      usage.push(req)
    }
  }
  let earliest = now
  const windows = groups(readings, now).map(({ period, reset, items }) => {
    const points = transitions(items.map(r => [r.time, r.used]))
    earliest = Math.min(earliest, points[0][0])
    return { period, reset, points }
  })
  // Include recent work from a new store before its first local quota
  // notification. A sibling may have already observed the active interval.
  const cutoff = Math.min(earliest, now - 3600000)
  const boundaries = windows.flatMap(w => w.points.map(p => p[0])).sort((a,b)=>a-b)
  const buckets = []
  let edge = 0
  for (const r of usage.sort((a,b) => a.time-b.time)) {
    if (r.time < cutoff) continue
    let split = false
    while (edge < boundaries.length && boundaries[edge] < r.time) { edge++; split = true }
    let bin = buckets.at(-1)
    if (!bin || split || Math.floor(bin[0]/5000) !== Math.floor(r.time/5000)) {
      bin = [r.time,0,0,0]
      buckets.push(bin)
    }
    bin[0] = r.time
    bin[1] += r.units
    bin[2] += r.tokens
    if (r.child) bin[3] += r.tokens
  }
  return { windows, buckets }
}

// Merge before calibrating. All readers see the same point boundaries and
// the same median, even if the stores completed very different amounts of work.
export function combinedSamples(stores, now = Date.now()) {
  const windows = [], sources = []
  for (const store of stores) {
    if (!Array.isArray(store?.windows) || !Array.isArray(store.buckets)) continue
    const source = { windows: [], buckets: [] }
    for (const w of store.windows) {
      if (!w || !["weekly","fiveHour","primary","secondary"].includes(w.period) || !Array.isArray(w.points)) continue
      windows.push(w)
      source.windows.push(w)
    }
    for (const b of store.buckets) {
      if (Array.isArray(b) && b.length === 4 && b.every(n => Number.isSafeInteger(n) && n >= 0) &&
          within(b[0], now-week, now+1000) && b[3] <= b[2]) source.buckets.push(b)
    }
    sources.push(source)
  }
  const samples = []
  for (const { period, reset, items } of groups(windows, now)) {
    const points = transitions(items.flatMap(w => w.points).filter(p => Array.isArray(p) &&
      within(p[0], now-week, now+1000) && within(p[1],0,100)))
    if (!points.length) continue
    // A previous deadline can remain unexpired after an early reset.
    // Do not mix a store on that old window into the replacement.
    const buckets = []
    for (const source of sources) {
      const known = source.windows.filter(w => w.period === period)
      if (known.length && !known.some(w => sameWindow(w, { period, reset }))) continue
      for (const bucket of source.buckets) buckets.push(bucket)
    }
    buckets.sort((a,b) => a[0]-b[0])
    const steps = []
    let index = 0, partial, tokens, units, children
    for (let i=0; i<points.length; i++) {
      const [at, used] = points[i]
      const next = points[i+1]
      tokens = units = children = 0
      while (index < buckets.length && buckets[index][0] <= (next?.[0] ?? Infinity)) {
        const [time, weight, count, sub] = buckets[index++]
        if (time <= at) continue
        units += weight
        tokens += count
        children += sub
      }
      if (!Number.isInteger(used) || !next || next[1] !== used+1 || units <= 0) continue
      if (i === 0) partial = units
      else steps.push(units)
    }
    const sorted = steps.slice(-7).sort((a,b)=>a-b)
    const per = sorted[Math.floor(sorted.length/2)] ?? partial
    const [changedAt, used] = points.at(-1)
    samples.push({ period, reset, used, changedAt, per, tokens, units, children })
  }
  return samples
}

export function estimateQuota(meter, samples, streams, now = Date.now()) {
  if (!meter.primary || meter.hit || !Number.isInteger(meter.utilization) || meter.utilization >= 100 || !(meter.resetsAt > now)) return meter
  const period = periodOf(meter)
  const sample = samples.find(s => sameWindow(s, { period, reset: meter.resetsAt }))
  if (!sample) return meter
  if (sample.used !== meter.utilization && sample.changedAt <= meter.observedAt) return meter
  const base = sample.used === meter.utilization ? meter : { ...meter, utilization: sample.used, hit: sample.used >= 100 }
  if (!Number.isInteger(sample.used) || sample.used >= 100) return base
  let { tokens, units, children } = sample
  for (const pending of streams) {
    if (!validPending(pending, now) || pending.at <= sample.changedAt) continue
    units += pending.units
    tokens += pending.tokens
    children += pending.children
  }
  if (!tokens) return base
  if (!sample.per) return { ...base, learningTokens: tokens }
  const ratio = units / sample.per
  const extra = ratio <= .9 ? ratio : 1 - .1 / (1 + (ratio-.9)*10)
  return { ...base, reported: sample.used, utilization: sample.used + Math.min(.99, extra),
    estimated: true, intervalTokens: tokens, subagentTokens: children }
}

export function pendingUsage(sources, confirmed, since) {
  const pending = { tokens: 0, units: 0, children: 0 }
  for (const [id, stream] of sources) {
    if (!stream || !(stream.since > Math.max(since, confirmed.get(id) ?? 0)) ||
        !Number.isFinite(stream.units) || !Number.isFinite(stream.tokens) || stream.units < 0 || stream.tokens < 0) continue
    const tokens = Math.round(stream.tokens)
    pending.units += Math.round(stream.units * 10)
    pending.tokens += tokens
    if (stream.child) pending.children += tokens
  }
  return pending
}

export function validPending(row, now) {
  return within(row?.at, now-4000, now+1000) && [row.units, row.tokens, row.children]
    .every(n => Number.isSafeInteger(n) && n >= 0) && row.children <= row.tokens
}

// A direct usage row may have no rate-limit payload. Admit unmetered
// children only through an identified plan thread, including nested workers.
export function planThreads(states, active = []) {
  const allowed = new Set(active)
  const children = new Map()
  for (const state of states) {
    if (state.readings.length) allowed.add(state.id)
    if (!state.parent) continue
    if (!children.has(state.parent)) children.set(state.parent, [])
    children.get(state.parent).push(state.id)
  }
  for (const id of allowed) for (const child of children.get(id) ?? []) allowed.add(child)
  return allowed
}

// An idle reader can discover a new thread several seconds after the window
// that created it. Until then use the fresher copy, never both stores' copies.
export function fresherSample(local, other, now) {
  const latest = sample => {
    if (!Array.isArray(sample?.buckets) || !Array.isArray(sample.windows)) return 0
    const through = sample.buckets.at(-1)?.[0]
    return within(through, now-week, now+1000) ? through : 0
  }
  return latest(other) > latest(local) ? other : local
}
