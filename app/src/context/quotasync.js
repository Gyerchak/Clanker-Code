import { createHash } from "node:crypto"
import { readFileSync, realpathSync, statSync, watchFile, unwatchFile } from "node:fs"
import os from "node:os"
import path from "node:path"

// Quota channels follow the shared login, never a project, prompt or thread.
// Use file identity only. A login change detaches existing listeners from the
// new login's readings. A channel never opens the credential file.
export function loginStamp(file) {
  let stamp
  try {
    stamp = statSync(file, { bigint: true })
    file = realpathSync(file)
  } catch {}
  return createHash("sha256").update([file, stamp?.dev, stamp?.ino, stamp?.mtimeNs].join("/")).digest("hex").slice(0, 20)
}

export function quotaLogin(engine, dataDir) {
  const home = os.homedir()
  if (engine === "codex") return path.join(process.env.CODEX_HOME || path.join(home, ".codex"), "auth.json")
  if (engine === "dsh") return path.join(process.env.DSH_HOME || path.join(home, ".dsh"), ".credentials.yaml")
  if (engine === "opencode") return path.join(process.env.XDG_DATA_HOME || path.join(home, ".local", "share"), "opencode", "auth.json")
  return path.join(dataDir, "auth.json")
}

// Retain full precision, including a precise sibling of a rounded field.
// A provider's explicit 100% refusal takes precedence.
export function providerPercent(value, precise) {
  if (Number.isFinite(value) && value >= 100) return 100
  return Number.isFinite(precise) ? precise : value
}

// A primary Codex slot may itself be the weekly limit. Only duration
// identifies the period. Some adapters express a week in hours or minutes.
function durationMinutes(duration) {
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(duration)
  if (!match) return
  const minutes = (Number(match[1]) || 0) * 1440 + (Number(match[2]) || 0) * 60 + (Number(match[3]) || 0)
  return Number.isSafeInteger(minutes) && minutes > 0 ? minutes : undefined
}

// ACP quota pools may include credits or currency. Only actual percentages are usage bars.
export function quotaWindows(snapshot, observedAt = Date.now()) {
  const windows = []
  for (const pool of snapshot?.pools ?? []) {
    for (const meter of pool.meters ?? []) {
      const used = providerPercent(meter.usedPercent, meter.usedPercentPrecise)
      if (!Number.isFinite(used)) continue
      const duration = meter.window
      const primary = pool.poolId === "codex"
      const minutes = durationMinutes(duration)
      const label = minutes === 10080 ? "wk" : minutes === 300 ? "5h" : duration?.match(/^PT?(\d+[DHM])$/)?.[1]?.toLowerCase()
      const title = primary && (minutes === 10080 ? "Weekly" : minutes === 300 ? "5-hour" : undefined)
      const name = title || meter.label || label || meter.meterId
      windows.push({
        name: primary ? name : [pool.label || pool.poolId, name].join(" · "),
        label: label || String(name).slice(0, 5),
        primary,
        poolId: pool.poolId,
        meterId: meter.meterId,
        windowMinutes: minutes,
        observedAt,
        hit: meter.status === "exceeded",
        utilization: Math.max(0, Math.min(100, used)),
        resetsAt: Date.parse(meter.resetsAt) || undefined,
      })
    }
  }
  return windows.sort((a, b) => Number(b.primary) - Number(a.primary))
}

const keyOf = meter => JSON.stringify([meter.poolId, meter.meterId])
const reading = m => Number.isFinite(m?.utilization) && m.utilization >= 0 && m.utilization <= 100 &&
  Number.isFinite(m.observedAt) && m.observedAt <= Date.now() + 1000 &&
  typeof m.meterId === "string" && Number.isFinite(m.resetsAt) && !m.estimated
const valid = m => reading(m) && m.resetsAt > Date.now()
const samePeriod = (a, b) => a.poolId === "codex" && a.windowMinutes > 0 && a.windowMinutes === b.windowMinutes

// Carry the last observed change through updates of this exact window.
// A lower percentage on the same deadline is only a correction.
function rememberChange(m, prior) {
  if (!prior || !valid(m) || !reading(prior) || !samePeriod(m, prior) || prior.observedAt > m.observedAt) return m
  if (Math.abs(m.resetsAt - prior.resetsAt) <= 5000)
    return prior.change ? { ...m, change: prior.change } : m
  if (m.resetsAt > prior.resetsAt && m.utilization < prior.utilization)
    return { ...m, change: { at: m.observedAt, from: prior.utilization, to: m.utilization } }
  return m
}

// Match only meters the local harness actually announced. In particular a
// stale snapshot cannot recreate a removed meter or survive a window reset.
export function mergeQuota(local, shared) {
  if (!Array.isArray(shared) || !shared.length) return local
  const available = shared.filter(valid)
  const byId = new Map(available.map(m => [keyOf(m), m]))
  let changed = false
  const next = local.map(m => {
    // Codex can put a weekly-only plan in primary. Match a moved
    // slot only when both sides identify one unambiguous period.
    const options = m.poolId === "codex" && [300,10080].includes(m.windowMinutes)
      ? available.filter(item => samePeriod(m, item) && item.poolId === m.poolId) : []
    const other = options.length === 1 && local.filter(item => samePeriod(m, item) && item.poolId === m.poolId).length === 1
      ? options[0] : byId.get(keyOf(m))
    if (!other || !reading(m)) return m
    if (m.windowMinutes && other.windowMinutes && m.windowMinutes !== other.windowMinutes) return m
    const rollover = Math.abs(m.resetsAt - other.resetsAt) > 5000
    // A replacement must identify the same duration, advance the deadline
    // and be strictly newer. Old clients lacking durations only sync in-window.
    if (rollover && (!samePeriod(m, other) || other.resetsAt <= m.resetsAt || other.observedAt <= m.observedAt)) return m
    if (other.observedAt < m.observedAt) return m
    if (other.observedAt === m.observedAt) {
      // Break simultaneous callbacks identically in every process.
      const priority = item => item.hit || item.utilization === 100 ? 2 : Number.isInteger(item.utilization) ? 0 : 1
      const diff = priority(other) - priority(m)
      if (diff < 0 || (!diff && other.utilization <= m.utilization)) return m
    }
    if (!rollover && other.observedAt === m.observedAt && other.utilization === m.utilization && !!other.hit === !!m.hit) return m
    changed = true
    return { ...m, utilization: other.utilization, observedAt: other.observedAt, hit: other.hit === true,
      resetsAt: rollover ? other.resetsAt : m.resetsAt, change: other.change ?? (rollover ? undefined : m.change) }
  })
  return changed ? next : local
}

// A tiny atomic snapshot, pushed only by provider callbacks. No polling of
// the provider, and no inferred usage enters the scheduling/limits store.
export function quotaChannel({ directory, engine, login, write, onChange }) {
  const stamp = loginStamp(login)
  const file = path.join(directory, "quota-" + engine + ".json")
  const read = () => {
    try {
      const data = JSON.parse(readFileSync(file, "utf8"))
      return data?.stamp === stamp && Array.isArray(data.meters) ? data.meters : undefined
    } catch {}
  }
  const receive = () => {
    if (loginStamp(login) !== stamp) return
    const meters = read()
    if (meters?.length) onChange(meters)
  }
  watchFile(file, { interval: 250, persistent: false }, receive)
  return {
    publish(windows) {
      if (loginStamp(login) !== stamp) return windows
      const shared = read()
      const next = mergeQuota(windows, shared).map(m => rememberChange(m, shared?.find(p => keyOf(p) === keyOf(m))))
      const meters = next.filter(valid).map(({ poolId, meterId, windowMinutes, utilization, observedAt, resetsAt, hit, change }) =>
        ({ poolId, meterId, windowMinutes, utilization, observedAt, resetsAt, hit, change }))
      if (meters.length) {
        try { write(file, JSON.stringify({ stamp, meters })) } catch {}
      }
      return next
    },
    close() { unwatchFile(file, receive) },
  }
}

// The adapter pushes changes during work, but idle tabs may receive no event
// on expiry. Check wall time locally (including wake from suspend). Only read
// status after a deadline, backing off on errors or unchanged expired data.
export function watchQuotaExpiry(refresh) {
  let timer, deadline, attempts = 0, closed = false, pending = false
  function schedule() {
    clearTimeout(timer)
    if (closed || pending || !deadline) return
    const delay = deadline - Date.now()
    const wait = delay > 0 ? Math.min(delay + 500, 30000) :
      attempts ? Math.min(300000, 5000 * 2 ** Math.min(attempts - 1, 6)) : 500
    timer = setTimeout(async () => {
      if (closed) return
      if (deadline <= Date.now()) {
        attempts++
        pending = true
        try { await refresh() } finally { pending = false }
      }
      schedule()
    }, wait)
    timer.unref?.()
  }
  return {
    update(windows) {
      const times = windows.filter(w => w.poolId === "codex" && w.resetsAt > 0).map(w => w.resetsAt)
      const next = times.length ? Math.min(...times) : undefined
      if (next === deadline) return
      deadline = next
      attempts = 0
      schedule()
    },
    close() { closed = true; clearTimeout(timer) },
  }
}
