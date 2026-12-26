import { sharedStateDir } from "./usage"
import { stateDir } from "./paths"
import { config } from "./config"
import { harnessHome } from "./harnesshome"
import { importUsage } from "./usageimport.js"
import { log } from "./log"
import { meterInfo, sessionKey, usageArchive } from "./usagearchive.js"

const source = process.env.ACODE_BOX_DIR ? "box" : "acode"
export const usageSessionId = id => sessionKey(source, id)
let database, lastError
function history() {
  database ??= usageArchive(sharedStateDir, source)
  return database
}

// History is optional telemetry on disk. A read-only filesystem must never
// stop an inference or prevent the provider's limit from being enforced.
function write(fn) {
  try { fn(history()) }
  catch (error) {
    if (!lastError || Date.now() - lastError > 60000) {
      lastError = Date.now()
      log("Local usage history unavailable", error.code)
    }
  }
}

export function recordUsage(sample, title) {
  if (!sample.rows?.length && !sample.meters?.length) return
  const name = title?.split("\n")[0]
  write(db => db.record({ ...sample, name }))
}
export function renameUsage(id, title) {
  if (id && title) write(db => db.rename(id, title))
}

export const historyId = (engine, window, slot) => meterInfo(engine, window, slot).id
export function observeMeter(engine, window, slot) {
  if (!window || !Number.isFinite(window.utilization)) return
  // The estimate is for now, not for the prior provider observation.
  const at = window.estimated ? Date.now() : window.observedAt
  if (!at && !window.hit) return
  write(db => db.observe(engine, { ...window, observedAt: at || Date.now() }, slot))
}

export function observePlan(limits) {
  if (!limits.available) return
  if (limits.rolling !== false) observeMeter("claude", limits.fiveHour, "fiveHour")
  observeMeter("claude", limits.week, "week")
  for (const window of limits.scoped ?? []) observeMeter("claude", window, "model/" + window.name)
}

// Import old local records lazily, once per changed conversation. No live
// sessions need to be resumed and no provider is contacted by this path.
let backfill
export async function readUsageHistory(query) {
  try {
    const db = history()
    backfill ??= import("./cumulative").then(({ cumulativeSpend }) =>
      importUsage(stateDir, db, config, cumulativeSpend, harnessHome("codex"))).catch(() => { backfill = undefined })
    await backfill
    return db.read(query)
  }
  catch { throw new Error("Cannot read local usage history. Check the Agent Code state directory.") }
}
