import { watchFile } from "node:fs"
import path from "node:path"
import { config, configDir, configRevision, flushConfig, saveConfig, syncQueuePreference } from "./config"
import { batchTogether, followupMode } from "./followups"
import { saveSidebarChoice, sidebarChoice } from "./setupchoices.js"

// Boxes with private settings watch their own file. Shared boxes and web
// windows follow the same preference even during long, otherwise idle turns.
watchFile(path.join(configDir, "config.json"), { interval: 500, persistent: false }, syncQueuePreference)

export function queuePolicy(store) {
  configRevision()
  return sidebarChoice(config, store.sessionID, "queueBatch")
}

export function queueTogether(store) {
  return batchTogether(store.engine, queuePolicy(store))
}

// Never select Queue on behalf of a user flipping this switch. That would
// promote held notes and could start a paid turn.
export function setQueuePolicy(store, policy) {
  if (!["default", "one", "all", "organized"].includes(policy)) return
  syncQueuePreference()
  if (queuePolicy(store) === policy) return
  saveSidebarChoice(config, store.sessionID, "queueBatch", policy)
  saveConfig()
  flushConfig()
}

export function setQueueTogether(store, value) {
  if (typeof value === "boolean") setQueuePolicy(store, value ? "all" : "one")
}

export function queueOrganized(store) {
  return queuePolicy(store) === "organized"
}

export function setQueueOrganized(store, value) {
  if (typeof value === "boolean" && value !== queueOrganized(store))
    setQueuePolicy(store, value ? "organized" : "all")
}

export function currentFollowupMode() {
  configRevision()
  return followupMode(config.codexQueue).value
}

export function setFollowupMode(value, session) {
  syncQueuePreference()
  const mode = followupMode(value).value
  if (config.codexQueue !== mode) {
    config.codexQueue = mode
    saveConfig()
    flushConfig()
  }
  // Only release a confirmed hold on the tab where Queue was explicitly
  // selected. Merely receiving the setting from a sibling never sends a note.
  const released = mode === "queue" ? session?.queueHeld?.() ?? 0 : 0
  return { mode, released }
}
