import { spendTimeline, transcriptList, transcriptUsage } from "./transcripts"
import { readFileSync } from "node:fs"
import { stat } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { createSignal } from "solid-js"
import { modelMeta } from "./catalog"
import { log } from "./log"
import { atomicText } from "./conversations"
import { claudeLoginStamp, claudeStateDir, currentPlanStamp, readSpendRates, storeSpendRates } from "./usage"
import { WEEK, claudeLedger, claudeCost, planEstimate } from "./claudeplan.js"

// Boxes link to the same Claude projects tree as ordinary windows. Scan its
// root once per process, including subagents, never add per-window totals.
const cacheFile = path.join(claudeStateDir, "plan-spend.json")
const projects = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "projects")
const [spendTick, setSpendTick] = createSignal(0)
let ledger, stamp, since, rates, anchors, pending
const projection = new Map()
let files = new Map(), active = []
let ready = false, busy = false, listedAt = 0, savedAt = 0

// Fallback list prices are relative weights, never a provider quota formula.
const FAMILY = [
  ["fable", 10, 50],
  ["opus", 4, 20],
  ["sonnet", 2, 10],
  ["haiku", 0.1, 0.5],
]
function priceOf(model) {
  const price = modelMeta(model, model)?.price
  if (price?.input) return price
  const family = FAMILY.find(([name]) => model.includes(name))
  return family ? { input: family[1], output: family[2] } : undefined
}

async function readNew(file, size) {
  const previous = files.get(file) ?? 0
  const start = previous > size ? 0 : previous
  if (start === size) return false
  const { offset, rows } = await transcriptUsage(file, start, size)
  let changed = false
  const now = Date.now()
  for (const row of rows) {
    const event = claudeCost(row, priceOf, now, since)
    if (event && ledger.add(event)) changed = true
  }
  files.set(file, offset)
  return changed
}

function loadCache(current) {
  since = stamp ? Date.now() : 0
  stamp = current
  ready = false
  files = new Map()
  ledger = claudeLedger(spendTimeline())
  listedAt = savedAt = 0
  active = []
  anchors = {}
  projection.clear()
  rates = readSpendRates(stamp)
  pending = undefined
  try {
    const data = JSON.parse(readFileSync(cacheFile, "utf8"))
    if (data.v !== 2) return
    if (data.stamp !== stamp) {
      since = Date.now()
      return
    }
    const now = Date.now()
    since = Number.isFinite(data.since) && data.since <= now ? data.since : since
    for (const { ids, points } of data.records) {
      if (!ids?.length || !ids.every(id => typeof id === "string")) continue
      if (!(points.at(-1)?.[0] > now - WEEK)) continue
      for (const [at, cost] of points) {
        if (at >= since && at <= now && Number.isFinite(at) && cost > 0 && Number.isFinite(cost))
          ledger.add({ ids, at, cost })
      }
    }
    for (const [file, offset] of Object.entries(data.files ?? {}))
      if (Number.isSafeInteger(offset) && offset >= 0) files.set(file, offset)
  } catch {}
}

// The cache is a restart optimization, never another source of spend. If a
// slower window publishes an earlier cursor, the reader replays idempotently.
function saveCache() {
  savedAt = Date.now()
  ledger.discard(savedAt - WEEK)
  try {
    atomicText(cacheFile, JSON.stringify({ v: 2, stamp, since, files: Object.fromEntries(files), records: [...ledger.records] }))
  } catch (error) {
    log("plan spend cache", error)
  }
}

async function pass(running) {
  if (busy) return
  busy = true
  const begun = Date.now()
  try {
    const current = claudeLoginStamp()
    if (current !== stamp) loadCache(current)
    let changed = false
    // Discover newly launched workers even when only a sibling window is active.
    if (Date.now() - listedAt > (running ? 2000 : 5000)) {
      listedAt = Date.now()
      const list = await transcriptList(projects, Math.max(since, Date.now() - WEEK))
      for (const item of list) {
        try { if (await readNew(item.file, item.size)) changed = true } catch {}
      }
      active = list.filter(item => item.mtime > Date.now() - 15 * 60_000).map(item => item.file)
    } else {
      for (const file of active) {
        try { if (await readNew(file, (await stat(file)).size)) changed = true } catch {}
      }
    }
    if (current !== claudeLoginStamp()) return
    const shared = readSpendRates(stamp)
    if (JSON.stringify(rates) !== JSON.stringify(shared)) {
      rates = shared
      changed = true
    }
    if (!ready) {
      log("plan spend: first pass", `${Date.now() - begun} ms`, `${ledger.records.size} requests`, `${files.size} transcripts`)
      ready = changed = true
    }
    if (changed) setSpendTick(value => value + 1)
    if (Date.now() - savedAt > 60_000) saveCache()
  } catch (error) {
    log("plan spend", error)
  } finally {
    busy = false
  }
}

export function startSpendLedger(working) {
  let stopped = false, timer
  async function tick() {
    await pass(working())
    if (stopped) return
    timer = setTimeout(tick, working() ? 350 : 1000)
    timer.unref?.()
  }
  void tick()
  return () => { stopped = true; clearTimeout(timer) }
}

// Record both rates in one atomic update after the current render.
function saveRate(kind, value, observedAt) {
  if (!pending) {
    const batch = pending = {}
    queueMicrotask(() => {
      if (pending !== batch) return
      pending = undefined
      storeSpendRates(stamp, batch)
    })
  }
  pending[kind] = { value, observedAt }
}

export function liveWindow(window, kind) {
  const tick = spendTick()
  if (!ready || !window || window.hit || window.estimated || window.model || window.name ||
      stamp !== currentPlanStamp()) return window
  const now = Date.now()
  const { observedAt, resetsAt, utilization } = window
  if (!(observedAt >= since && observedAt <= now && resetsAt > now && utilization >= 0 && utilization < 100)) return window
  // The JS fallback scans the ledger. Repeated reads by the terminal, web
  // and phone clients should share one projection per actual spend change.
  const cached = projection.get(kind)
  if (cached?.tick === tick && cached.observedAt === observedAt &&
      cached.resetsAt === resetsAt && cached.utilization === utilization)
    return cached.estimated == null ? window : { ...window, utilization: cached.estimated, estimated: true }
  const anchor = anchors[kind]
  const estimate = planEstimate(window, kind, ledger.sum, rates[kind], now, since, anchor)
  projection.set(kind, { tick, observedAt, resetsAt, utilization,
    estimated: estimate.window.estimated ? estimate.window.utilization : undefined })
  if (!anchor || anchor.resetsAt !== resetsAt || utilization < anchor.utilization)
    anchors[kind] = { observedAt, resetsAt, utilization }
  const value = estimate.measured
  if (value && (value !== rates[kind]?.value || observedAt !== rates[kind]?.observedAt))
    saveRate(kind, value, observedAt)
  return estimate.window
}
