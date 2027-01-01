// Clanker-Code owns one portable conversation directory per installation or
// box. Only its explicit headers identify the source of historical usage.
// Never infer that from the working directory or a shared provider login.
import { CLANKER_ENGINE, canonicalEngine, canonicalModel } from "./identity.js"
import { open, readdir } from "node:fs/promises"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { setImmediate } from "node:timers/promises"

export async function savedUsageSessions(stateDir) {
  const directory = path.join(stateDir, "harness-chats")
  const sessions = new Map()
  let files
  try { files = await readdir(directory, { withFileTypes: true }) } catch { return sessions }
  for (const file of files) {
    if (!file.isFile() || !file.name.endsWith(".json")) continue
    let fd
    try {
      fd = await open(path.join(directory, file.name), "r")
      const { buffer, bytesRead } = await fd.read(Buffer.alloc(8192), 0, 8192, 0)
      const prefix = buffer.toString("utf8", 0, bytesRead)
      const cut = prefix.indexOf(',"messages":')
      if (cut < 0) continue
      const { version, id, cwd, engine: storedEngine } = JSON.parse(prefix.slice(0, cut) + "}")
      const engine = canonicalEngine(storedEngine)
      if (version !== 1 || typeof id !== "string" || !/^[\w-]{1,160}$/.test(id) || file.name !== id + ".json" ||
          typeof cwd !== "string" || !path.isAbsolute(cwd) || ![CLANKER_ENGINE,"claude","codex","opencode","dsh"].includes(engine)) continue
      sessions.set(id, { id, cwd, engine, modified: (await fd.stat()).mtimeMs })
    } catch { /* Skip unreadable or older formats without source metadata. */ }
    finally { await fd?.close().catch(() => {}) }
  }
  return sessions
}

// Codex's separate name column contains the UI name. The title field can
// contain an entire first turn, including system instructions. Never use it.
function savedNames(sessions, directory) {
  if (!directory || !sessions.size) return
  let db
  try {
    db = new DatabaseSync(path.join(directory, "state_5.sqlite"), { readOnly: true })
    const lookup = db.prepare("SELECT substr(name, 1, 80) AS name FROM threads WHERE id=? AND cwd=?")
    for (const row of sessions.values())
      if (row.engine === "codex") row.name = lookup.get(row.id, row.cwd)?.name
  } catch { /* Older databases don't have a separate name column. */ }
  finally { db?.close() }
}

// A copied box may contain the same history as the original. Do not
// attribute legacy usage to either copy until ownership is clear.
export async function identifyEarlierBoxes(db, boxes) {
  if (!boxes.length || !db.hasEarlierBoxes()) return
  const owners = new Map()
  for (const box of boxes) {
    const state = path.join(box.dir,"sessions","state")
    let sessions = await savedUsageSessions(path.join(state,"clanker-code"))
    if (!sessions.size) sessions = await savedUsageSessions(path.join(state,"agent-code"))
    const roots = new Set([box.dir,...(box.aliases ?? [])])
    for (const row of sessions.values()) {
      if (!roots.has(row.cwd)) continue
      owners.set(row.id,owners.has(row.id) ? null : box.id)
    }
  }
  const groups = new Map()
  for (const [id,owner] of owners) if (owner) {
    if (!groups.has(owner)) groups.set(owner,[])
    groups.get(owner).push(id)
  }
  for (const [box,ids] of groups) db.identify(ids,"box/"+box)
}

export async function importUsage(stateDir, db, config, cumulativeSpend, codexDir) {
  const sessions = await savedUsageSessions(stateDir)
  savedNames(sessions, codexDir)
  const visited = new Set()
  const resolve = id => sessions.get(id)?.engine ?? canonicalEngine(config.sessionEngines?.[id])
  for (const { id, cwd, engine, modified } of [...sessions.values()].sort((a, b) => b.modified - a.modified)) {
    if (visited.has(id) || db.indexed(id, modified)) continue
    await setImmediate()
    try {
      await cumulativeSpend(id, cwd, engine, canonicalModel(config.sessionModels?.[id]), resolve, [], undefined, segment => {
        const saved = sessions.get(segment.id)
        if (!saved || visited.has(segment.id) || !segment.rows.length && !segment.meters?.length) return
        db.record({ ...segment, name: config.harnessTitles?.[segment.id] || saved.name })
        db.markIndexed(segment.id, saved.modified)
        visited.add(segment.id)
      })
    } catch { /* A missing native store never blocks the rest of the graph. */ }
  }
  return visited.size
}
