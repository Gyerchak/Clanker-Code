import { CLANKER_ENGINE, canonicalEngine } from "./identity.js"
import { applyVoiceLinks, voiceLinks } from "./voicelinks.js"
import { discardVoiceNote, validateVoiceNote } from "./voicenote.js"
// A native thread is one segment of an Clanker-Code conversation. Each segment
// keeps its own replay data, while all segments point at the same memory list.
// The state directory belongs to the current installation or box.
import { randomUUID, createHash } from "node:crypto"
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync, rmSync } from "node:fs"
import path from "node:path"
import { createSignal } from "solid-js"
import { config, configRevision, saveConfig } from "./config"
import { stateDir } from "./paths"
import { log } from "./log"
import { acpClient } from "./acpclients"
import { boxHistoryDirs, boxHistoryScope } from "./boxidentity.js"

export function atomicText(file, text) {
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const tmp = file + "." + randomUUID() + ".tmp"
  try {
    writeFileSync(tmp, text, { flag: "wx", mode: 0o600 })
    renameSync(tmp, file)
  } finally { rmSync(tmp, { force: true }) }
}

const root = path.join(stateDir, "conversations")
const key = (id) => /^[\w-]{1,160}$/.test(id) ? id : createHash("sha256").update(id).digest("hex")
const manifest = (id) => path.join(root, key(id) + ".json")
const history = (id) => path.join(stateDir, "harness-chats", key(id) + ".json")
const indexDir = path.join(stateDir, "acp-index")
const indexFile = id => path.join(indexDir, key(id) + ".json")
const [revision, bump] = createSignal(0)
export const openMemoriesChanged = revision

function record(id) {
  if (!id) return
  try {
    const value = JSON.parse(readFileSync(manifest(id), "utf8"))
    if (value.version === 1 && value.id === id && Array.isArray(value.previous)) return value
  } catch {}
}

export function sessionChain(id) {
  if (!id) return []
  return record(id)?.previous ?? config.sessionChains?.[id] ?? []
}

function identity(id) {
  const saved = record(id)
  return saved?.conversation ?? config.sessionChains?.[id]?.[0] ?? id
}

// Memory follows the logical conversation, including a change of harness.
export { identity as conversationIdentity }

function memoryPreferences(id) {
  revision()
  return id ? record(identity(id))?.memoryPreferences ?? {} : {}
}
export const hasMemoryPreferences = id => Object.keys(memoryPreferences(id)).length > 0
export const chatMemoryBudget = id => memoryPreferences(id).tokens
export const boxMemoryPreference = id => memoryPreferences(id).box ?? {}

function setMemoryPreference(id, key, value) {
  if (!id) throw Error("Start a conversation first.")
  updateSelection(id, { open:openMemories(id), memoryPreferences:{...memoryPreferences(id), [key]:value} })
}
export function setChatMemoryBudget(id, tokens) {
  if (tokens !== undefined && (!Number.isSafeInteger(tokens) || tokens<256 || tokens>64000))
    throw Error("Choose a budget from 256 to 64,000 tokens.")
  setMemoryPreference(id,"tokens",tokens)
}
export function setBoxMemoryPreference(id, box) {
  setMemoryPreference(id,"box",box)
}

// A completed compaction is infrequent. Check other windows' persisted
// selections here, without reading any transcripts or loading inactive tabs.
export function otherMemorySelections(id) {
  const own = identity(id)
  const names = new Set()
  const known = new Set()
  if (existsSync(root)) for (const file of readdirSync(root,{withFileTypes:true})) {
    if (!file.isFile() || !file.name.endsWith(".json")) continue
    const saved = JSON.parse(readFileSync(path.join(root,file.name),"utf8"))
    if (!Array.isArray(saved.open)) continue
    known.add(saved.conversation ?? saved.id)
    if (saved.conversation !== own && saved.id !== own)
      for (const name of saved.open) names.add(name)
  }
  for (const [sid, entries] of Object.entries(config.sessionMemories ?? {})) {
    const linked = config.sessionChains?.[sid]?.[0] ?? sid
    if (linked !== own && !known.has(linked) && Array.isArray(entries))
      for (const name of entries) names.add(name)
  }
  return names
}

// Old per-model names can collide when stores are merged. Resolve the saved
// filename against its original namespace before the first handover.
export function migrateSelection(id, library) {
  if (!id || !library.entries || !config.sessionMemories?.[id] || record(identity(id))?.open) return
  const model = config.sessionModels?.[id] ?? ""
  const slug = model.replace(/[^a-zA-Z0-9.]+/g, "-").replace(/^-|-$/g, "")
  const scope = model.startsWith("codex/") ? "codex" : slug
  const sources = (config.memoryFullAccess ?? []).includes(model) ? ["claude"] : [scope, "model-" + slug, "claude"]
  const names = config.sessionMemories[id].map((name) =>
    sources.map((source) => library.entries.get(source + "/" + name)).find(Boolean) ?? name)
  setOpen(id, names)
}

export function openMemories(id) {
  revision()
  if (!id) return []
  const primary = identity(id)
  const saved = record(primary)
  if (Array.isArray(saved?.open)) return saved.open
  // Older builds moved the list to the newest segment. Also find it when
  // reopening an earlier segment, before the first write in this version.
  const legacy = config.sessionMemories
  if (!legacy) return []
  if (legacy[id]) return legacy[id]
  const last = Object.keys(legacy).reverse().find((other) => config.sessionChains?.[other]?.[0] === primary)
  return (last && legacy[last]) || legacy[primary] || []
}

export function memoryEnabled(id) {
  revision()
  configRevision()
  if (config.memoryUse === false) return false
  if (!id) return true
  const saved = record(id)
  const primary = saved?.conversation ?? config.sessionChains?.[id]?.[0] ?? id
  return !(primary === id ? saved : record(primary))?.memoryPaused
}

export function setMemoryPaused(id, paused) {
  updateSelection(id, { memoryPaused: paused, open: openMemories(id) })
}

export function setOpen(id, names) {
  updateSelection(id, { open: [...new Set(names)] })
}

function updateSelection(id, changes) {
  if (!id) return
  const primary = identity(id)
  const current = record(primary) ?? { version: 1, id: primary, conversation: primary, previous: [] }
  atomicText(manifest(primary), JSON.stringify({ ...current, ...changes }))
  bump((n) => n + 1)
}

export function linkConversation(previous, id) {
  const chain = [...new Set([...sessionChain(previous), previous])].filter((part) => part !== id)
  const primary = identity(previous)
  if (!record(primary)) setOpen(previous, openMemories(previous))
  atomicText(manifest(id), JSON.stringify({ version: 1, id, conversation: primary, previous: chain }))
  return chain
}

// A fork inherits the selection by value. Future opens and closes are independent.
export function forkConversation(source, id) {
  if (!source || !id || source === id) return
  const previous = sessionChain(source)
  const memoryPaused = record(identity(source))?.memoryPaused
  atomicText(manifest(id), JSON.stringify({ version: 1, id, conversation: id, previous, open: openMemories(source), memoryPaused, memoryPreferences:memoryPreferences(source) }))
  bump((n) => n + 1)
}

// Keep a small index for adapters which rebuild their own transcript and IDs.
// No microphone data or additional copy of the user's text goes into the index.
const voiceIndex = id => path.join(stateDir, "voice-messages", key(id) + ".json")

export function historyRecordMatches(record, cwd) {
  if (!record || typeof record.cwd !== "string" || !path.isAbsolute(record.cwd)) return false
  if (record.boxId && record.boxId !== boxHistoryScope(cwd)?.id) return false
  return boxHistoryDirs(cwd).includes(path.resolve(record.cwd))
}

function boxOwner(cwd) {
  const boxId = boxHistoryScope(cwd)?.id
  return boxId ? { boxId } : {}
}

function readVoiceLinks(id, cwd) {
  try {
    const saved = JSON.parse(readFileSync(voiceIndex(id), "utf8"))
    if (saved.id === id && (!cwd || historyRecordMatches(saved, cwd)) && Array.isArray(saved.links)) return saved.links
  } catch {}
  return []
}

export function saveVoiceLinks(id, cwd, messages) {
  if (!id) return
  try {
    const links = voiceLinks(messages)
    // Standalone spoken answers have no provider transcript. Store their
    // display text next to the validated clip link, never in the next prompt.
    const local = messages.filter(row=>row.localSpeech && !row.fromChain)
    for (const row of local) {
      let link=links.find(item=>item.id===row.id)
      if (!link) { link={id:row.id,role:"assistant",notes:[]}; links.push(link) }
      link.spoken={time:row.start,text:row.parts[0].text}
    }
    if (links.length) atomicText(voiceIndex(id), JSON.stringify({id, cwd:path.resolve(cwd), links, ...boxOwner(cwd)}))
  } catch (error) {
    log("voice message links", error)
  }
}

export function spokenAnswer(id, time, text) {
  return {type:"assistant",localSpeech:true,id,start:time,end:time,model:"Voice",agent:"Speaker",
    parts:[{id:id+"-text",type:"text",text:text.slice(0,6000)}]}
}
export function restoreVoiceLinks(id, cwd, messages) {
  const links=readVoiceLinks(id,cwd)
  // Portable snapshots can outlive the audio retention period.
  for (const row of messages) {
    if (row.voiceNotes?.length) row.voiceNotes=row.voiceNotes.filter(note=>validateVoiceNote(note?.file))
  }
  for (const link of links) {
    if (!link?.spoken || typeof link.spoken.text!=="string" || !Number.isFinite(link.spoken.time) ||
        typeof link.id!=="string" || !link.id.startsWith("speech:") || messages.some(m=>m.id===link.id)) continue
    const time=link.spoken.time
    const position=messages.findIndex(m=>(m.start??m.time)>time)
    messages.splice(position<0?messages.length:position,0,spokenAnswer(link.id,time,link.spoken.text))
  }
  return applyVoiceLinks(messages, links, validateVoiceNote)
}

export function readConversation(id, cwd) {
  if (!id) return
  try {
    const value = JSON.parse(readFileSync(history(id), "utf8"))
    if (Array.isArray(value)) return value // v5.39 and earlier
    if (value.version === 1 && value.id === id && historyRecordMatches(value, cwd) && Array.isArray(value.messages))
      return restoreVoiceLinks(id, cwd, value.messages)
  } catch {}
}

/** A legacy shared tab key needs evidence in this box's local state. */
export function hasPortableBoxHistory(id, cwd) {
  if (!id) return false
  if (readVoiceLinks(id, cwd).length) return true
  try {
    const saved = JSON.parse(readFileSync(history(id), "utf8"))
    return saved.version === 1 && saved.id === id && Array.isArray(saved.messages) && historyRecordMatches(saved, cwd)
  } catch { return false }
}

export function writeConversation(id, cwd, engine, messages) {
  if (!id) return
  engine = canonicalEngine(engine)
  try {
    const value = { version: 1, id, conversation: identity(id), cwd: path.resolve(cwd), engine: engine || "claude", messages, ...boxOwner(cwd) }
    atomicText(history(id), JSON.stringify(value))
    if (messages.some(row => row.voiceNotes?.length)) saveVoiceLinks(id, cwd, messages)
    // Keep /sessions local and cheap for adapters without a native DB reader.
    // Never launch all four agents or parse entire chats to list one folder.
    if (engine === CLANKER_ENGINE || acpClient(engine)) {
      const first = messages.find(message => message.type === "user" && !message.unsent && !message.queued)
      if (first) atomicText(indexFile(id), JSON.stringify({
        id, engine, cwd: value.cwd, lastModified: Date.now(), title: String(first.text ?? "").slice(0, 250), ...boxOwner(cwd),
      }))
    }
  } catch (error) {
    log("conversation save", error)
  }
}

export function acpConversationIndex(ids) {
  const rows = []
  let names
  try { names = ids ? ids.map(id => path.basename(indexFile(id))) : readdirSync(indexDir) } catch { return rows }
  for (const name of names) {
    if (!name.endsWith(".json")) continue
    try {
      const row = JSON.parse(readFileSync(path.join(indexDir, name), "utf8"))
      row.engine = canonicalEngine(row.engine)
      if (typeof row.id === "string" && row.id && (row.engine === CLANKER_ENGINE || acpClient(row.engine)) && path.basename(indexFile(row.id)) === name)
        rows.push(row)
    } catch {}
  }
  return rows
}

// Native deletion also removes the replay copy. Keep the shared selection
// while another segment of this conversation is still using it.
export function forgetConversation(id) {
  const primary = identity(id)
  for (const [cwd, ids] of Object.entries(config.sessionClosedTabs ?? {})) {
    if (!ids.includes(id)) continue
    config.sessionClosedTabs[cwd] = ids.filter(other => other !== id)
    if (!config.sessionClosedTabs[cwd].length && !cwd.startsWith("box:")) delete config.sessionClosedTabs[cwd]
  }
  rmSync(indexFile(id), { force: true })
  rmSync(history(id), { force: true })
  for (const link of readVoiceLinks(id)) {
    if (Array.isArray(link?.notes)) for (const note of link.notes) discardVoiceNote(note?.file)
  }
  for (const item of config.sessionUnsent?.[id] ?? [])
    for (const note of item.voiceNotes ?? []) discardVoiceNote(note?.file)
  rmSync(voiceIndex(id), {force:true})
  const all = { ...config.sessionChains }
  delete all[id]
  const linked = Object.values(all).some((chain) => chain.includes(id))
  if (primary !== id || !linked) rmSync(manifest(id), { force: true })
  config.sessionChains = all
  if (config.sessionMemories?.[id]) {
    const saved = { ...config.sessionMemories }
    delete saved[id]
    config.sessionMemories = saved
  }
  saveConfig()
}
