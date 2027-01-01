import { clankerEnv } from "./environment.js"
import { sharedStateDir } from "./usage"
import { stateDir } from "./paths"
import { config } from "./config"
import { harnessHome } from "./harnesshome"
import { identifyEarlierBoxes, importUsage } from "./usageimport.js"
import { log } from "./log"
import { meterInfo, sessionKey, usageArchive } from "./usagearchive.js"

import { currentBox, listBoxes } from "./boxidentity.js"

let activeBox
try { activeBox = currentBox() } catch (error) { log("Cannot identify this box",error.code) }
const source = activeBox ? "box/" + activeBox.id : clankerEnv("BOX_DIR") ? "box" : "clanker"
export const usageSessionId = id => sessionKey(source, id)
let database, lastError
function history() {
  if (!database) {
    database = usageArchive(sharedStateDir, source)
    if (activeBox) database.peers.registerBox(activeBox.id,activeBox.name)
  }
  return database
}

export function historyPeers() {
  const {peers} = history()
  for (const box of listBoxes()) peers.registerBox(box.id, box.name)
  return peers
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
let backfill, earlier, checkedBoxes
export async function readUsageHistory(query) {
  try {
    const db = history()
    const boxes = listBoxes()
    for (const box of boxes) db.peers.registerBox(box.id,box.name)
    const stamp = JSON.stringify(boxes)
    if (stamp !== checkedBoxes) {
      checkedBoxes = stamp
      earlier = identifyEarlierBoxes(db,boxes).catch(() => { checkedBoxes = undefined })
    }
    await earlier
    backfill ??= import("./cumulative").then(({ cumulativeSpend }) =>
      importUsage(stateDir, db, config, cumulativeSpend, harnessHome("codex"))).catch(() => { backfill = undefined })
    await backfill
    return db.read(query)
  }
  catch { throw new Error("Cannot read local usage history. Check the Clanker-Code state directory.") }
}
