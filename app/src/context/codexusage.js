import { createHash, randomUUID } from "node:crypto"
import { readdir, readFile, stat, unlink } from "node:fs/promises"
import { atomicText } from "./conversations"
import { sharedStateDir } from "./usage"
import { loginStamp, quotaLogin } from "./quotasync"
import { combinedSamples, estimateQuota, fresherSample, pendingUsage, periodOf, planThreads, sameWindow, storeSample, usageRecord, validPending } from "./codexestimate.js"
import { codexChildRows } from "./harnesssessions"
import { descendants, workerRows } from "./codexworkers"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { createSignal } from "solid-js"
import { harnessHome } from "./harnesshome"
import { codexUsage } from "./transcripts"
import { hitCounts, recordHit } from "./codexhits.js"

// Some Codex endpoints report whole percentages. Interpolate only inside the current percentage
// point using all matching stores and active workers. Never feed an
// estimate back into the harness, pause logic or the provider's quota snapshot.
const root = harnessHome("codex")
const sessions = path.resolve(root, "sessions") + path.sep
const archived = path.resolve(root, "archived_sessions") + path.sep
const files = new Map()
// Shared snapshots are small. Keep the prior signal when the idle poll
// produces the same readings so every meter stays mounted.
const [samples, publish] = createSignal({ samples: [], streams: [] }, {
  equals: (a, b) => JSON.stringify(a) === JSON.stringify(b),
})
const [lastHits, publishHits] = createSignal({}, { equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) })
const [indexed, setIndexed] = createSignal([])
export function indexedChildren(store) {
  if (store.engine !== "codex" || !store.sessionID) return []
  return descendants(indexed(), [store])
}

// session/load may omit usage. Use only the most recent request's size
// as a provisional count. The thread index's tokens_used is cumulative.
export async function savedCodexTokens(id, cwd) {
  if (!id || !cwd) return
  let db
  try {
    db = new DatabaseSync(path.join(root, "state_5.sqlite"), { readOnly: true })
    const row = db.prepare("SELECT rollout_path FROM threads WHERE id = ? AND cwd = ?").get(id, cwd)
    if (!row?.rollout_path || !path.isAbsolute(row.rollout_path)) return
    const file = path.resolve(row.rollout_path)
    if (!file.startsWith(sessions) || !file.endsWith(".jsonl")) return
    db.close()
    db = undefined
    const { size } = await stat(file)
    const { rows } = await codexUsage(file, Math.max(0, size - 2 * 1024 * 1024), size)
    return rows.findLast((row) => row[2]?.total_tokens > 0 && Number.isSafeInteger(row[2].total_tokens))?.[2].total_tokens
  } catch {
    // Older indexes and API-key sessions may have no local usage samples.
  } finally { db?.close() }
}

let listed = 0
let started = false
let active = []
const directory = path.join(sharedStateDir, "codex-meters-v2")
const login = quotaLogin("codex")
let currentLogin = loginStamp(login)
let since = 0
const filename = createHash("sha256").update(root).digest("hex").slice(0, 20) + ".json"
const liveFile = "live-" + randomUUID() + ".json"
let lastSaved, lastLive, checkedLogin
let inputs = [], merged = []
let local = { windows: [], buckets: [] }
let lastShared = 0
let checkpoints = {}
let observations = {}
let requests = []
let eligible = new Set()
let anchors = []
const workers = new WeakMap()

// Live child output is separate from the parent's context. usage_update
// reports context occupancy, so it retires the proxy and is never added.
export function workerStream(store, key, chars) {
  if (!key) return workers.delete(store)
  if (store.engine !== "codex") return
  const id = key.replace(/^acp:/, "")
  let live = workers.get(store)
  if (!chars) return live?.delete(id)
  if (!live) workers.set(store, live = new Map())
  const now = Date.now()
  const item = live.get(id) ?? { since: now, units: 0, tokens: 0 }
  item.tokens += chars / 4
  item.units += chars / 4 * 5
  item.updated = now
  live.set(id, item)
}

// Only accepted provider snapshots can mark a hit. Unchanged status polls
// must not keep pushing the start of the interpolation interval forward.
export function observeCodexHits(windows) {
  for (const window of windows) {
    if (!window.primary || window.estimated || !window.resetsAt || window.observedAt < since || loginStamp(login) !== currentLogin) continue
    const period = periodOf(window)
    if (window.hit || window.utilization >= 100)
      recordHit(observations, period, window.observedAt, window.resetsAt)
    const next = { period, reset: window.resetsAt, time: window.observedAt, used: window.utilization }
    const last = anchors.findLast(a => sameWindow(a, next))
    if (last && last.used === next.used) continue
    anchors.push(next)
    anchors = anchors.filter(a => a.reset > Date.now()).slice(-64)
    lastShared = 0
  }
}

function provisional(tabs, now) {
  const confirmed = new Map()
  for (const state of files.values()) {
    const time = state.usage.at(-1)?.time
    if (time) confirmed.set(state.id, time)
  }
  const sources = new Map()
  for (const { store } of tabs) {
    if (store.engine !== "codex" || !store.sessionID || !store.quota?.some(m => m.primary && m.resetsAt > now)) continue
    if (store.codexStream) sources.set(store.sessionID, store.codexStream)
    for (const [id, stream] of workers.get(store) ?? []) {
      if (stream.updated <= now - 60_000 || stream.since <= (confirmed.get(id) ?? 0)) workers.get(store).delete(id)
      else sources.set(id, { ...stream, child: true })
    }
  }
  return pendingUsage(sources, confirmed, since)
}

const cached = new Map()
async function readMeter(file) {
  const source = path.join(directory, file)
  const { ino, size, mtimeMs } = await stat(source)
  const prior = cached.get(file)
  if (prior && prior.ino === ino && prior.size === size && prior.mtimeMs === mtimeMs) return prior.data
  const data = JSON.parse(await readFile(source, "utf8"))
  cached.set(file, { ino, size, mtimeMs, data })
  return data
}

async function share(tabs) {
  const now = lastShared = Date.now()
  const stamp = currentLogin
  if (loginStamp(login) !== stamp) return
  const pending = provisional(tabs, now)
  // Different UI processes may share one transcript store. Publish one
  // completed record per store and a short-lived live total per process.
  const streams = [], stores = [local], siblings = []
  let concurrent
  try {
    const names = new Set(await readdir(directory).catch(() => []))
    for (const name of cached.keys()) if (!names.has(name)) cached.delete(name)
    for (const file of [...names].sort()) {
      if (file === liveFile || !/^(?:[a-f0-9]{20}|live-[a-f0-9-]{36})\.json$/.test(file)) continue
      try {
        const data = await readMeter(file)
        if (data.stamp !== stamp) continue
        if (file.startsWith("live-")) {
          if (validPending(data, now)) streams.push(data)
          else if (data.at < now - 60000) await unlink(path.join(directory, file)).catch(() => {})
        } else if (file === filename) {
          concurrent = data.hits
          stores[0] = fresherSample(local, data.sample, now)
          if (stores[0] !== local) listed = 0
        } else {
          stores.push(data.sample)
          if (data.hits) siblings.push(data.hits)
        }
      } catch {}
    }
    if (!lastSaved && !concurrent) {
      try {
        const previous = JSON.parse(await readFile(path.join(sharedStateDir, "codex-meters", filename), "utf8"))
        if (previous.stamp === stamp) concurrent = previous.hits
      } catch {}
    }
    if (loginStamp(login) !== stamp) return
    const result = hitCounts(checkpoints, observations, requests.filter(row => eligible.has(row.owner)), siblings, now, concurrent)
    checkpoints = result.local
    observations = {}
    requests = requests.filter(row => row.time > now - 30_000)
    publishHits(result.combined)
    const data = JSON.stringify({ stamp, since, sample: stores[0], hits: checkpoints })
    if (data !== lastSaved && (local.windows.length || local.buckets.length || lastSaved || Object.keys(checkpoints).length)) {
      atomicText(path.join(directory, filename), data)
      lastSaved = data
    }
    if (pending.tokens) {
      if (!lastLive || now - lastLive.at >= 1500 || pending.tokens !== lastLive.tokens || pending.units !== lastLive.units || pending.children !== lastLive.children) {
        lastLive = { stamp, at: now, ...pending }
        atomicText(path.join(directory, liveFile), JSON.stringify(lastLive))
      }
      streams.push(lastLive)
    } else if (lastLive) {
      lastLive = undefined
      await unlink(path.join(directory, liveFile)).catch(() => {})
    }
  } catch {}
  if (loginStamp(login) !== stamp) return
  // Active streams change several times per second. Recalculate the median
  // only when a store changes its confirmed history or a window expires.
  if (stores.length !== inputs.length || stores.some((data,i) => data !== inputs[i]) || merged.some(m => m.reset <= now)) {
    inputs = stores
    merged = combinedSamples(stores, now)
  }
  streams.sort((a,b) => a.at-b.at || a.tokens-b.tokens || a.units-b.units)
  publish({ samples: merged, streams })
}

function discover() {
  let db
  try {
    db = new DatabaseSync(path.join(root, "state_5.sqlite"), { readOnly: true })
    const columns = new Set(db.prepare("PRAGMA table_info(threads)").all().map(row => row.name))
    const select = ["id", "rollout_path", "created_at", "model", "model_provider"].filter(name => columns.has(name))
    // Completion/archiving does not refund a worker. Include every recently
    // updated thread, independent of which tab or project is currently open.
    const rows = db.prepare("SELECT " + select.join(",") + " FROM threads WHERE updated_at >= ? ORDER BY updated_at DESC")
      .all(Math.floor(Date.now()/1000) - 7*86400)
    let children = []
    try { children = codexChildRows(db, undefined, true) } catch {}
    const parents = new Map(children.map(row => [row.id, row.parent]))
    const paths = new Map()
    for (const row of rows) {
      const file = row.rollout_path
      if (!file || !path.isAbsolute(file) || !row.id || row.model === "codex-auto-review") continue
      if (row.model_provider && row.model_provider !== "openai") continue
      const resolved = path.resolve(file)
      if ((!resolved.startsWith(sessions) && !resolved.startsWith(archived)) || !resolved.endsWith(".jsonl")) continue
      paths.set(resolved, { file: resolved, id: row.id, created: (row.created_at || 0)*1000, child: parents.has(row.id), parent: parents.get(row.id) })
    }
    active = [...paths.values()]
    listed = Date.now()
    for (const file of files.keys()) if (!paths.has(file)) files.delete(file)
    return children
  } finally { db?.close() }
}

async function ingest(thread) {
  const { file } = thread
  const { size, ino, mtimeMs } = await stat(file)
  let state = files.get(file)
  const replaced = !!state && (state.id !== thread.id || state.ino !== ino || size < state.offset ||
    (size === state.readSize && mtimeMs !== state.mtimeMs))
  if (!state || replaced) {
    state = { id: thread.id, child: thread.child, parent: thread.parent, ino, offset: Math.max(0, size - 8*1024*1024), readings: [], usage: [] }
    files.set(file, state)
  }
  if (thread.child && !state.child) {
    state.child = true
    state.parent = thread.parent
    for (const request of state.usage) request.child = true
    if (state.offset === size || state.readSize === size) return true
  }
  if (state.offset === size || state.readSize === size) return replaced
  const { rows, offset } = await codexUsage(file, state.offset, size)
  Object.assign(state, { offset, readSize: size, mtimeMs })
  const now = Date.now()
  for (const row of rows) {
    const event = usageRecord(row, thread, state, since, now)
    if (!event) continue
    if (event.request) {
      state.usage.push(event.request)
      requests.push({ ...event.request, owner: thread.id })
    }
    for (const meter of event.readings) {
      if (meter.hit) recordHit(observations, meter.period, meter.time, meter.reset)
      if (meter.reset > now) state.readings.push(meter)
    }
  }
  if (state.readings.length > 4096) state.readings.splice(0, state.readings.length-4096)
  if (state.usage.length > 4096) state.usage.splice(0, state.usage.length-4096)
  return replaced || rows.length > 0
}

// One reader per process regardless of tab count. An idle window still follows
// work in other windows using the same store. No API calls or generated text.
export function startCodexLedger(activity, tabs) {
  if (started) return
  started = true
  async function tick() {
    const running = activity()
    if (running === undefined) {
      if (lastLive) await unlink(path.join(directory, liveFile)).catch(() => {})
      lastLive = undefined
      started = false
      return
    }
    const stamp = loginStamp(login)
    if (stamp !== currentLogin) {
      currentLogin = stamp
      since = Date.now()
      files.clear()
      local = { windows: [], buckets: [] }
      anchors = []
      lastLive = undefined
      cached.clear()
      checkpoints = {}
      requests = []
      eligible.clear()
      observations = {}
      publishHits({})
      inputs = merged = []
      publish({ samples: [], streams: [] })
      listed = 0
      lastSaved = undefined
    }
    try {
      if (checkedLogin !== stamp) {
        try {
          const previous = await readMeter(filename)
          if (previous?.stamp !== stamp) since = Date.now()
          else if (Number.isFinite(previous.since)) since = Math.max(since, previous.since)
        } catch {}
        checkedLogin = stamp
      }
      const before = files.size
      const refresh = Date.now() - listed > (running || indexed().some(row => row.running) ? 1000 : 8000)
      if (refresh) {
        const rows = discover()
        const workers = await workerRows(rows, [...tabs].map(tab => tab.store), sessions)
        if (JSON.stringify(indexed()) !== JSON.stringify(workers)) {
          setIndexed(workers)
          for (const tab of tabs) if (tab.store.child) tab.refreshIndexedChild()
        }
      }
      let changed = files.size !== before || lastShared === 0
      for (const file of refresh ? active : active.slice(0, 12)) {
        try { if (await ingest(file)) changed = true } catch {}
      }
      if (changed || !lastShared) {
        const current = new Set([...tabs].filter(t => t.store.engine === "codex" && t.store.quota?.some(m => m.primary))
          .map(t => t.store.sessionID))
        eligible = planThreads(files.values(), current)
        const included = [...files.values()].filter(state => eligible.has(state.id))
        local = storeSample([...included, { readings: anchors, usage: [] }])
      }
      if (changed || refresh || Date.now() - lastShared >= 300) await share(tabs)
    } catch {
      // A new/locked SQLite store should still see other windows.
      listed = Date.now()
      if (Date.now() - lastShared >= 300) await share(tabs)
    }
    setTimeout(tick, running ? 200 : 500).unref?.()
  }
  void tick()
}

export function displayQuota(store) {
  const quota = store.quota ?? []
  if (store.engine !== "codex") return quota
  const latest = samples()
  const hits = lastHits()
  const now = Date.now()
  return quota.map(meter => {
    if (!meter.primary) return meter
    const hit = hits[periodOf(meter)]
    return estimateQuota(hit ? { ...meter, ...hit } : meter, latest.samples, latest.streams, now)
  })
}
