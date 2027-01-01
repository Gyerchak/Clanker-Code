import { clankerEnv } from "./environment.js"
import { normalizeClankerSettings } from "./identity.js"
import { randomUUID } from "node:crypto"
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs"
import path from "node:path"
import { isDeepStrictEqual } from "node:util"
import { createSignal } from "solid-js"
import { log } from "./log"
import { configDir } from "./paths"
import { syncToolPath } from "./tool-path.js"
import { freshProfileDefaults } from "./presetdefaults.js"


























































































export const COMPACT_AT = 90_000
export const CONTEXT_WARN_AT = 100_000

export { configDir }
const file = path.join(configDir, "config.json")

function read()         {
  return normalizeClankerSettings(JSON.parse(readFileSync(file, "utf8")))
}

function load()         {
  try {
    return read()
  } catch (error) {
    // A config that doesn't parse (hand edit, cut-off write) is kept aside instead of being overwritten.
    if (existsSync(file)) {
      try {
        copyFileSync(file, `${file}.broken-${Date.now()}`)
      } catch {}
      process.stderr.write(`Clanker-Code: ${file} could not be read (${error instanceof Error ? error.message : error}); a copy was kept beside it.\n`)
    }
    return {}
  }
}

export const config         = load()
/** The config as last read or written: what this process changed since is what it writes back. */
let base                      = structuredClone(config)
if (!existsSync(file)) Object.assign(config, freshProfileDefaults())
// The old `sidebar` key could be stuck on "hide"; start over from opencode's auto default.
delete (config       ).sidebar
// v2.5: "Different providers" became per-tier switches; keep what it allowed (provider models of any kind).
if ((config       ).subagentProviders === true && !config.subagentTiers) config.subagentTiers = { local: true, free: true, go: true, zen: true, paid: true }
delete (config       ).subagentProviders

/** Read config.json again (after an edit outside Clanker-Code): what this process had pending is written first. */
export function reloadConfig() {
  flushConfig()
  const fresh = load()
  const changedQueue = liveKeys.some(key => config[key] !== fresh[key])
  for (const key of Object.keys(config)) delete config[key]
  Object.assign(config, fresh)
  base = structuredClone(config)
  syncToolPath(config)
  if (changedQueue) setRevision(n => n + 1)
}

// ---------------------------------------------------------------------------
// Saved settings: named copies of the settings, and a reset to the defaults. What Clanker-Code keeps for itself (open
// tabs, prompt history, session models, connected providers, one-time markers) is not a setting: a reset or a
// restore leaves it as it is. Keys live in auth.json and are never touched here.
// ---------------------------------------------------------------------------

const STATE_KEYS = new Set([
  "repoWorkspaces",
  "tabs",
  "harnessTitles",
  "sessionModels",
  "sessionEffort",
  "sessionAgentMode",
  "promptHistory",
  "recentModels",
  "stash",
  "providers",
  "providersImported",
  "mcpImported",
  "dropTipShown",
  "plugin",
])
export const savedSettingsDir = path.join(configDir, "saved-settings")

/** The settings part of the config (what Save stores and Reset clears). */
export function currentSettings(source = config) {
  const settings = Object.fromEntries(Object.entries(source).filter(([key]) => !isState(key)))
  if (settings.stopAfter?.tabs) settings.stopAfter = { ...settings.stopAfter, tabs: {} }
  return settings
}

/** Store the current settings under a name; returns the file. */
export function saveSettings(name) {
  const safe = (name || new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")).replace(/[^\w.-]+/g, "-").slice(0, 60)
  mkdirSync(savedSettingsDir, { recursive: true })
  const file = path.join(savedSettingsDir, `${safe}.json`)
  writeFileSync(file, JSON.stringify({ savedAt: new Date().toISOString(), settings: currentSettings() }, null, 2) + "\n")
  return file
}

/** Saved settings, newest first. */
export function listSavedSettings() {
  if (!existsSync(savedSettingsDir)) return []
  return readdirSync(savedSettingsDir)
    .filter((file) => file.endsWith(".json"))
    .map((file) => {
      const full = path.join(savedSettingsDir, file)
      try {
        const data = JSON.parse(readFileSync(full, "utf8"))
        return { name: file.slice(0, -5), file: full, savedAt: data.savedAt ?? statSync(full).mtime.toISOString(), count: Object.keys(data.settings ?? {}).length, profile: !!data.profile }
      } catch {
        return undefined
      }
    })
    .filter(Boolean)
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
}

// Every per-conversation record ("session…": engines, chains, held messages, pauses, drafts, instructions…) is state,
// not a setting: a reset or a restored save must not drop it or bring back an old copy.
const isState = (key) => STATE_KEYS.has(key) || key.startsWith("session") || key === "codeModeSessions"

function replaceSettings(next) {
  const tabRules = config.stopAfter?.tabs
  for (const key of Object.keys(config)) if (!isState(key)) delete config[key]
  for (const [key, value] of Object.entries(next ?? {})) if (!isState(key)) config[key] = structuredClone(value)
  // Stop after: the rule for every tab is a setting, each tab's own rule is that tab's.
  if (tabRules) config.stopAfter = { ...(config.stopAfter ?? {}), tabs: tabRules }
  else if (config.stopAfter) config.stopAfter = { ...config.stopAfter, tabs: {} }
  saveConfig()
}

/** Put saved settings back (the current ones are saved first, as "before-restore"). */
export function restoreSettings(file) {
  const data = JSON.parse(readFileSync(file, "utf8"))
  if (data.profile) {
    const {id, mix} = data.profile
    if (typeof id !== "string" || !id || !isObject(mix)) throw Error("Invalid conversation profile backup.")
    return updateProfileSettings("before-restore", current => ({
      patch:{sessionAgentMix:{...current.sessionAgentMix,[id]:mix}},
    }))
  }
  saveSettings("before-restore")
  replaceSettings(normalizeClankerSettings(data.settings))
}

// A shared box resets a private copy. Never merge its changes into this process's main config on exit.
export function resetSettings({factory = false, sessionId, privateBox} = {}) {
  const target = privateBox?.file ?? file
  const dir = path.dirname(target)
  if (clankerEnv("BOX_DIR") && path.resolve(target) !== path.resolve(clankerEnv("BOX_DIR"),"cfg","clanker-code","config.json"))
    throw Error("Reset must use the box's own settings.")
  const present = lstatSync(target,{throwIfNoEntry:false})
  if (present && !present.isFile()) throw Error("Reset needs a local configuration file.")
  const disk = present ? JSON.parse(readFileSync(target,"utf8")) : {}
  if (!isObject(disk)) throw Error("Invalid settings. Restore the configuration file first.")
  const before = privateBox ? (present ? disk : privateBox.initial()) : merge(base, config, copy(disk))
  const backupDir = path.join(dir,"saved-settings")
  mkdirSync(backupDir,{recursive:true, mode:0o700})
  if (!lstatSync(backupDir).isDirectory()) throw Error("Saved settings must be a local directory.")
  const savedAt = new Date().toISOString()
  const backup = path.join(backupDir,"before-reset-" + savedAt.replace(/[:.]/g,"-") + ".json")
  const record = sessionId
    ? {profile:{id:sessionId, mix:before.sessionAgentMix?.[sessionId] ?? before.agentMix ?? {}}}
    : {settings:currentSettings(before)}
  writeFileSync(backup,JSON.stringify({savedAt,...record},null,2)+"\n",{flag:"wx",mode:0o600})
  const next = {...before}
  if (sessionId) {
    next.sessionAgentMix = {...before.sessionAgentMix,[sessionId]:{}}
  } else {
    if (factory) {
      for (const key of Object.keys(next)) if (!isState(key)) delete next[key]
      if (before.stopAfter?.tabs) next.stopAfter = {tabs:before.stopAfter.tabs}
    }
    Object.assign(next,freshProfileDefaults())
    delete next.agentMix
  }
  if (!!present !== existsSync(target) || (present && !isDeepStrictEqual(JSON.parse(readFileSync(target,"utf8")),disk)))
    throw Error("Settings changed on disk. Try again.")
  if (privateBox) {
    const undo = privateBox.activate()
    try { writeConfigFile(target,next) } catch (error) { undo(); throw error }
  } else {
    commitConfig(next)
    clearTimeout(timer)
    timer = undefined
    setRevision(n=>n+1)
  }
  return backup
}

// `config` is a plain object: views that show a setting read configRevision() to redraw when one is saved.
const [revision, setRevision] = createSignal(0)
export const configRevision = revision

// A preference changed in another window must reach the next send. Keep
// pending local edits and avoid loading unrelated state into a live tab.
const liveKeys = ["codexQueue", "queueBatch", "codexNativeDefault"]
export function syncQueuePreference() {
  let latest
  try { latest = read() } catch { return }
  let changed = false
  for (const key of liveKeys) {
    if (base[key] !== config[key] || latest[key] === config[key]) continue
    for (const target of [base, config]) {
      if (latest[key] === undefined) delete target[key]
      else target[key] = latest[key]
    }
    changed = true
  }
  if (changed) setRevision(n => n + 1)
}

// A dormant tab may be older than a delivery in another window. Only
// refresh its own backlog, and never replace pending edits in this process.
export function syncSavedQueue(id) {
  if (!id || !same(base.sessionUnsent?.[id], config.sessionUnsent?.[id])) return
  let latest
  try { latest = read().sessionUnsent?.[id] } catch { return }
  if (same(latest, config.sessionUnsent?.[id])) return
  for (const target of [base, config]) {
    if (latest === undefined) delete target.sessionUnsent?.[id]
    else target.sessionUnsent = { ...target.sessionUnsent, [id]: copy(latest) }
  }
}

let timer
export function saveConfig() {
  syncToolPath(config)
  setRevision((n) => n + 1)
  scheduleWrite()
}

// Focusing an existing tab changes the next launch, not the current
// preferences. Keep normal multi-window merging and the exit flush.
export function saveTabState(value) {
  config.tabs = value
  scheduleWrite()
}

function scheduleWrite() {
  clearTimeout(timer)
  timer = setTimeout(writeConfig, 100)
}

/** Write any pending config change immediately (used on exit). */
export function flushConfig() {
  if (!timer) return
  clearTimeout(timer)
  writeConfig()
}

// A JSON copy: the config only holds JSON, and a value taken from a Solid store (a proxy) can't go through
// structuredClone — it threw, and the config stopped being written at all.
const copy = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)))
const isObject = (value         )                               => !!value && typeof value === "object" && !Array.isArray(value)
const same = (a         , b         ) => JSON.stringify(a) === JSON.stringify(b)

/** Apply what changed from `before` to `mine` onto `disk` (key by key, into nested records). */
function merge(before                     , mine                     , disk                     ) {
  for (const key of new Set([...Object.keys(before), ...Object.keys(mine)])) {
    if (same(before[key], mine[key])) continue
    // Two windows may both create the first per-session records from an
    // empty config. Merge those additions by ID just like existing records.
    if ((before[key] === undefined || isObject(before[key])) && isObject(mine[key]) && isObject(disk[key]))
      merge(before[key] ?? {}, mine[key], disk[key])
    else if (key in mine) disk[key] = copy(mine[key])
    else delete disk[key]
  }
  return disk
}

/**
 * Several Clanker-Code windows share config.json: each writes only what it changed onto the file as it is now
 * (and takes the others' changes), so one window no longer reverts another's settings or saved tabs.
 */
let unreadable = 0
function writeConfigFile(destination,merged) {
  mkdirSync(path.dirname(destination), { recursive: true })
  const temp = `${destination}.${randomUUID()}.tmp`
  try {
    writeFileSync(temp, JSON.stringify(merged, null, 2) + "\n", {flag:"wx",mode:0o600})
    renameSync(temp, destination)
  } finally { rmSync(temp, {force:true}) }
}

function commitConfig(merged) {
  normalizeClankerSettings(merged)
  writeConfigFile(file,merged)
  for (const key of Object.keys(config)) if (!(key in merged)) delete config[key]
  Object.assign(config, copy(merged))
  base = copy(merged)
  syncToolPath(config)
}

/** Snapshot exactly the settings this explicit operation will change. */
export function updateProfileSettings(label, prepare) {
  const existed = existsSync(file)
  const disk = existed ? read() : {}
  if (!isObject(disk)) throw Error("The configuration on disk is not an object. Restore its contents first.")
  const snapshot = merge(base, config, copy(disk))
  const plan = prepare(snapshot)
  if (!plan) return
  const keys = Object.keys(plan.patch).filter(key=>!isDeepStrictEqual(snapshot[key],plan.patch[key]))
  if (!keys.length && !plan.recover) return
  const root = path.join(configDir, "profile-recovery")
  mkdirSync(root, {recursive:true, mode:0o700})
  if (!lstatSync(root).isDirectory()) throw Error("Profile recovery needs a local directory, without links.")
  const backup = mkdtempSync(path.join(root, label + "-"))
  writeFileSync(path.join(backup,"settings.json"), JSON.stringify({
    savedAt:new Date().toISOString(),
    settings:Object.fromEntries(keys.filter(key=>Object.hasOwn(snapshot,key)).map(key=>[key,snapshot[key]])),
    absent:keys.filter(key=>!Object.hasOwn(snapshot,key)),
  }, null, 2) + "\n", {flag:"wx",mode:0o600})
  const undo = plan.recover?.(backup)
  try {
    if (existsSync(file)!==existed || (existed && !isDeepStrictEqual(read(), disk)))
      throw new Error("Configuration changed on disk. Try again.")
    if (keys.length) commitConfig({...snapshot,...plan.patch})
  } catch (error) {
    undo?.()
    throw error
  }
  if (keys.length) {
    clearTimeout(timer)
    timer = undefined
    setRevision(n=>n+1)
  }
  return backup
}

function writeConfig() {
  timer = undefined
  let disk                      = {}
  try {
    disk = read()
  } catch (error) {
    // There but unreadable right now (another program mid-write): try again shortly instead of replacing the whole
    // file with only this window's changes.
    if (existsSync(file) && ++unreadable <= 20) {
      timer = setTimeout(writeConfig, 250)
      return
    }
    if (existsSync(file)) log("config unreadable, writing this window's copy", error)
    disk = copy(config)
  }
  unreadable = 0
  try {
    const merged = merge(base, config                       , disk)
    const changedQueue = liveKeys.some(key => config[key] !== merged[key])
    commitConfig(merged)
    if (changedQueue) setRevision(n => n + 1)
  } catch (error) {
    log("config write failed", error)
    timer = setTimeout(writeConfig, 3000)
  }
}











