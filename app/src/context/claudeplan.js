// Confirmed Claude transcript records only. Copies of the same assistant
// message turn up in parent, worker and fork transcripts. A cumulative update
// contributes only the increase at its own timestamp, including after reload.
export const WEEK = 7 * 86_400_000
const spans = { fiveHour: 5 * 3_600_000, week: WEEK }

export function claudeCost(row, priceOf, now, since = 0) {
  const [message, model, time, , request, input, output, read, write] = row
  if (typeof model !== "string" || !/^claude-[\w.-]+(?:\[\w+\])?$/.test(model)) return
  const at = Date.parse(time)
  if (!(at > now - WEEK && at >= since && at <= now)) return
  if (![input, output, read, write].every(n => Number.isSafeInteger(n) && n >= 0)) return
  const ids = []
  if (typeof message === "string" && message) ids.push("m:" + message)
  if (typeof request === "string" && request) ids.push("r:" + request)
  if (!ids.length) return
  const price = priceOf(model)
  if (!price) return
  const cost = (input * price.input + output * price.output +
    read * (price.cacheRead ?? price.input * 0.1) + write * (price.cacheWrite ?? price.input * 1.25)) / 1e6
  if (Number.isFinite(cost) && cost > 0) return { ids, at, cost }
}

// Both the optional native timeline and the fallback use [from, to).
export function claudeLedger(timeline) {
  const byId = new Map(), records = new Set()
  function apply(points, sign) {
    if (!timeline) return
    let previous = 0
    for (const [at, total] of points) {
      timeline.add(at, (total - previous) * sign)
      previous = total
    }
  }
  function add({ ids, at, cost }) {
    const matches = new Set(ids.map(id => byId.get(id)).filter(Boolean))
    const record = matches.values().next().value ?? { ids: [], points: [] }
    for (const id of ids) {
      if (!byId.has(id)) record.ids.push(id)
      byId.set(id, record)
    }
    const last = record.points.at(-1)
    if (matches.size === 1 && last && at >= last[0]) {
      if (cost <= last[1]) return false
      timeline?.add(at, cost - last[1])
      if (at === last[0]) last[1] = cost
      else record.points.push([at, cost])
      return true
    }
    if (matches.size === 1 && record.points.some(([time,total]) => time <= at && total >= cost)) return false
    // A late worker record may precede the parent's copy. Rebuild only
    // this request's increases, preserving all other timestamps.
    const all = [[at, cost]]
    for (const old of matches) {
      apply(old.points, -1)
      for (const point of old.points) all.push(point)
      if (old === record) continue
      records.delete(old)
      for (const id of old.ids) {
        byId.set(id, record)
        record.ids.push(id)
      }
    }
    record.points = []
    for (const point of all.sort((a,b) => a[0] - b[0] || b[1] - a[1])) {
      if (point[1] > (record.points.at(-1)?.[1] ?? 0)) record.points.push(point)
    }
    records.add(record)
    apply(record.points, 1)
    return true
  }
  function sum(from, to) {
    if (timeline) return timeline.sum(from, to)
    let dollars = 0
    for (const { points } of records) {
      let previous = 0
      for (const [at, total] of points) {
        if (at >= to) break
        if (at >= from) dollars += total - previous
        previous = total
      }
    }
    return dollars
  }
  function discard(cutoff) {
    for (const record of records) {
      if (record.points.at(-1)[0] > cutoff) continue
      for (const id of record.ids) byId.delete(id)
      records.delete(record)
    }
    timeline?.discard(cutoff)
  }
  return { records, add, sum, discard }
}

// A calibration is bounded by the observation. In particular a subagent
// finishing after the poll cannot both dilute the rate and add to the estimate.
export function planEstimate(window, kind, sum, rate, now, since = 0, anchor) {
  const span = spans[kind]
  const at = window?.observedAt
  const end = window?.resetsAt
  const used = window?.utilization
  const unchanged = { window }
  if (!span || !Number.isFinite(at) || !Number.isFinite(end) || !Number.isFinite(used) ||
      at > now || at < since || end <= now || at < end - span || used < 0 || used >= 100 ||
      window.hit || window.estimated || window.model || window.name) return unchanged
  const start = end - span
  const known = rate && rate.observedAt <= at && rate.observedAt > now - WEEK ? rate.value : undefined
  // After a login change the old transcript prefix is unattributed. In
  // that case calibrate only on a pair of readings from this login.
  const partial = start < since
  const usable = anchor?.resetsAt === end && anchor.observedAt >= since && anchor.observedAt < at
  const change = partial ? (usable ? used - anchor.utilization : 0) : used
  const cost = change >= 1 ? sum(partial ? anchor.observedAt + 1 : start, at + 1) : 0
  const measured = cost > 0 ? cost / change : undefined
  const per = known && rate.observedAt === at ? Math.max(known, measured ?? 0) : measured ?? known
  if (!(per > 0) || !Number.isFinite(per)) return unchanged
  const extra = sum(at + 1, now + 1) / per
  return {
    measured,
    window: extra > 0 && Number.isFinite(extra)
      ? { ...window, utilization: Math.max(used, Math.min(99.999, used + extra)), estimated: true }
      : window,
  }
}

export function mergePlanUsage(previous, incoming, now) {
  const resetAt = Math.max(previous?.resetAt ?? 0, incoming.resetAt ?? 0) || undefined
  const merged = { ...incoming, resetAt }
  for (const key of ["fiveHour", "week"]) {
    const prior = previous?.[key]
    const next = incoming[key]
    const reset = key === "fiveHour" && resetAt > (previous?.resetAt ?? 0)
    const valid = w => w && !w.estimated && Number.isFinite(w.utilization) && w.utilization >= 0 &&
      w.utilization <= 100 && (w.resetsAt == null || Number.isFinite(w.resetsAt) && w.resetsAt > now) &&
      (w.observedAt == null || Number.isFinite(w.observedAt) && w.observedAt <= now)
    const preReset = key === "fiveHour" && resetAt && (next?.observedAt ?? 0) < resetAt && next?.utilization > 0
    const stale = (prior?.observedAt ?? 0) > (next?.observedAt ?? 0)
    if (!reset && valid(prior) && (!valid(next) || stale || preReset)) merged[key] = prior
    else if (!valid(next) || preReset) merged[key] = undefined
  }
  return merged
}
