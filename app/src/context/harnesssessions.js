import { CLANKER_ENGINE, canonicalEngine } from "./identity.js"
import { spawn } from "node:child_process"
import { existsSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"
import path from "node:path"
import { zstdDecompressSync } from "node:zlib"
import { config, saveConfig } from "./config"
import { harnessHome } from "./harnesshome"
import { log } from "./log"
import { findBinary } from "./platform"
import { acpClient } from "./acpclients"
import { acpConversationIndex, restoreVoiceLinks } from "./conversations"
import { boxHistoryDirs, boxHistoryScope } from "./boxidentity.js"
import { compactionNotice } from "./compaction.js"
import { codexReplayTime } from "./codex-replay-time.js"
import { recordedTime } from "./transcript-time.js"
import { stateDir } from "./paths.js"

// ---------------------------------------------------------------------------
// Session history for the other harnesses (DeepSeek Harness, opencode, Codex). Their sessions live in Clanker-Code's
// own store for this window (harnesshome.js: <dataDir>/harnesses, or a box's sessions/harnesses), so the Sessions
// dialog and the web app list them beside the Claude Code transcripts of the same directory.
// ---------------------------------------------------------------------------

const norm = (dir) => {
  const value = path.resolve(String(dir))
  return process.platform === "win32" ? value.toLowerCase() : value
}
const sameDir = (a, b) => !!a && !!b && norm(a) === norm(b)

function directPath(file) {
  try { return sameDir(realpathSync(file), file) } catch { return false }
}

function historyMatcher(cwd, source) {
  const aliases = new Set(boxHistoryDirs(cwd).slice(1).map(norm))
  let owned
  return (saved, local = source) => sameDir(saved, cwd) ||
    (typeof saved === "string" && path.isAbsolute(saved) && aliases.has(norm(saved)) &&
      (local === source ? (owned ??= directPath(local)) : directPath(local)))
}

function codexRollout(home, cwd, stored) {
  if (typeof stored !== "string" || stored.includes("\0") || !path.isAbsolute(stored)) return
  const sessions = path.resolve(home, "sessions")
  const file = path.resolve(stored)
  if (!file.endsWith(".jsonl")) return undefined
  if (file.startsWith(sessions + path.sep)) return file
  // v5 recorded absolute rollout paths. Accept a compatibility link
  // only when it resolves back into this installation's own sessions.
  if (file.includes(path.sep+"agent-code"+path.sep)) {
    try {
      const current = realpathSync(file)
      if (current.startsWith(realpathSync(sessions)+path.sep)) return current
    } catch {}
  }
  const box = boxHistoryScope(cwd)
  if (!box || !sessions.startsWith(box.root + path.sep)) return undefined
  const suffix = path.relative(box.root, sessions)
  for (const root of box.aliases) {
    const previous = path.join(root, suffix)
    if (file.startsWith(previous + path.sep)) {
      const candidate = path.join(sessions, path.relative(previous, file))
      return directPath(candidate) ? candidate : undefined
    }
  }
  return undefined
}

/** What the user typed, without Clanker-Code's notes in front of it (session.js cleanUserText, kept here to avoid a cycle). */
function cleanPrompt(text) {
  let value = String(text ?? "")
  for (let pass = 0; pass < 2; pass++) {
    value = value.replace(/^\[(?:Clanker-Code|Agent Code) instructions[^\]]*\][\s\S]*?\[End of (?:Clanker-Code|Agent Code) instructions\]\s*/, "")
    value = value.replace(/^\[(?:Clanker-Code|Agent Code) memory\][^\n]*\n[^\n]*\n\[End of (?:Clanker-Code|Agent Code) memory\]\s*/, "")
    value = value.replace(/^\[(?:Clanker-Code|Agent Code)\] This conversation went on with [\s\S]*?\[End of the earlier conversation\.\]\s*/, "")
    value = value.replace(/^(\[Mode "[^"]*": [\s\S]*?\](?:\n\n|\s*$))+/, "")
  }
  return value.trim()
}

/** A one-line session title from a prompt (or a stored title), or empty. */
function titleOf(text) {
  const clean = cleanPrompt(text).replace(/\s+/g, " ").trim()
  return clean.slice(0, 120)
}

const renamed = (id) => (config.harnessTitles?.[id] ? { customTitle: config.harnessTitles[id] } : {})

// ---------------------------------------------------------------------------
// DeepSeek Harness: sessions/<escaped cwd>/<id>/session.v4.jsonl.zstd. Its event log is a run of zstd frames
// (one per write), which Node's zstdDecompressSync reads only the first of: split the frames first.
// ---------------------------------------------------------------------------

const ZSTD_MAGIC = 0xfd2fb528

export function zstdFrameEnd(buf, start) {
  if (start + 4 > buf.length || buf.readUInt32LE(start) !== ZSTD_MAGIC) return -1
  let p = start + 4
  const descriptor = buf[p++]
  const single = (descriptor >> 5) & 1
  const checksum = (descriptor >> 2) & 1
  const dictSize = [0, 1, 2, 4][descriptor & 3]
  const fcsFlag = (descriptor >> 6) & 3
  if (!single) p += 1
  p += dictSize
  p += fcsFlag === 0 ? (single ? 1 : 0) : [0, 2, 4, 8][fcsFlag]
  for (;;) {
    if (p + 3 > buf.length) return -1
    const header = buf[p] | (buf[p + 1] << 8) | (buf[p + 2] << 16)
    p += 3
    const last = header & 1
    const type = (header >> 1) & 3
    const size = header >> 3
    if (type === 0 || type === 2) p += size
    else if (type === 1) p += 1
    else return -1
    if (p > buf.length) return -1
    if (last) break
  }
  if (checksum) p += 4
  return p <= buf.length ? p : -1
}

function decodeZstdFrames(buf) {
  const out = []
  let p = 0
  while (p < buf.length) {
    const end = zstdFrameEnd(buf, p)
    if (end < 0) {
      // A stream that is not a run of plain frames: let zlib try what it can.
      out.push(zstdDecompressSync(buf.subarray(p)))
      break
    }
    out.push(zstdDecompressSync(buf.subarray(p, end)))
    p = end
  }
  return Buffer.concat(out)
}

const GENERIC_TITLE = /^\[(Clanker-Code|Agent Code|Mode "|resource_link|Clanker-Code instructions)/

function parseDshLog(text) {
  const lines = text.split("\n")
  let head
  try {
    head = JSON.parse(lines[0])
  } catch {
    return undefined
  }
  if (!head || head.type !== "session") return undefined
  let title
  let titleGenerated = false
  let firstPrompt
  let hasMessage = false
  let lastTime = Number(head.createdAt) || 0
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i]
    if (!line) continue
    if (line.includes('"type":"user/message"')) {
      try {
        const event = JSON.parse(line)
        if (event.time) lastTime = Math.max(lastTime, event.time)
        hasMessage = true
        const content = event.data?.content
        const value =
          typeof content === "string"
            ? content
            : Array.isArray(content)
              ? content
                  .filter((block) => block?.type === "text" && typeof block.text === "string")
                  .map((block) => block.text)
                  .join("\n")
              : ""
        if (firstPrompt === undefined && value.trim()) {
          const clean = cleanPrompt(value)
          if (clean && !clean.startsWith("<system-reminder>") && !clean.startsWith("Agent lead sent a message:")) firstPrompt = titleOf(clean)
        }
      } catch {}
    } else if (line.includes('"type":"session/title"')) {
      try {
        const event = JSON.parse(line)
        if (event.time) lastTime = Math.max(lastTime, event.time)
        if (typeof event.data?.title === "string" && event.data.title.trim()) {
          title = event.data.title.trim()
          titleGenerated = event.data.source?.kind && event.data.source.kind !== "fallback"
        }
      } catch {}
    } else if (line.includes('"type":"assistant/message"')) hasMessage = true
  }
  let validTail = 0
  for (let i = lines.length - 1; i > 0 && validTail < 20; i--) {
    const line = lines[i].trim()
    if (!line) continue
    try {
      const event = JSON.parse(line)
      if (event.time) lastTime = Math.max(lastTime, event.time)
      validTail++
    } catch {}
    if (validTail) break
  }
  return {
    cwd: head.cwd,
    createdAt: Number(head.createdAt) || 0,
    parent: head.parentSession,
    origin: head.origin,
    delegation: Number(head.delegationDepth) || 0,
    title: titleGenerated ? title : undefined,
    fallbackTitle: title,
    firstPrompt,
    lastTime,
    hasMessage,
  }
}

const dshLogs = new Map()

function readDshLog(folder, id) {
  let name
  try {
    name = readdirSync(folder).find((file) => /^session\..*\.jsonl(\.zstd)?$/.test(file))
  } catch {
    return undefined
  }
  if (!name) return undefined
  const file = path.join(folder, name)
  let stat
  try {
    stat = statSync(file)
  } catch {
    return undefined
  }
  const stamp = `${stat.mtimeMs}:${stat.size}`
  const cached = dshLogs.get(id)
  if (cached?.file === file && cached.stamp === stamp) return cached.value
  let value
  try {
    const raw = readFileSync(file)
    const text = (name.endsWith(".zstd") ? decodeZstdFrames(raw) : raw).toString("utf8")
    value = parseDshLog(text)
  } catch (error) {
    log("dsh session read", id, String(error))
    value = undefined
  }
  dshLogs.set(id, { file, stamp, value })
  if (dshLogs.size > 200) dshLogs.delete(dshLogs.keys().next().value)
  return value
}

function readDshCache(id) {
  try {
    const file = path.join(harnessHome("dsh"), "storages", "session_projcache", "sessions", `${id}.json`)
    const parsed = JSON.parse(readFileSync(file, "utf8"))
    const record = parsed?.record
    const rows = record?.rows ?? {}
    return {
      cwd: record?.identity?.cwd,
      createdAt: Number(record?.identity?.createdAt) || 0,
      blank: rows.sessionListMetadata?.val?.blank,
      lastPromptAt: Number(rows.sessionListMetadata?.val?.lastPromptAt) || 0,
      title: typeof rows.title?.val === "string" ? rows.title.val : undefined,
      subagent: !!rows.subagent?.val?.identity,
    }
  } catch {
    return undefined
  }
}

export function dshFolder(id) {
  const root = path.join(harnessHome("dsh"), "sessions")
  try {
    for (const group of readdirSync(root)) {
      const folder = path.join(root, group, id)
      if (existsSync(folder)) return folder
    }
  } catch {}
  return undefined
}

function listDsh(cwd, selected) {
  const wanted = selected && new Set(selected)
  const out = []
  const root = path.join(harnessHome("dsh"), "sessions")
  const matches = historyMatcher(cwd)
  let groups
  try {
    groups = readdirSync(root)
  } catch {
    return out
  }
  for (const group of groups) {
    let ids
    try {
      ids = readdirSync(path.join(root, group))
    } catch {
      continue
    }
    for (const id of ids) {
      if (wanted && !wanted.has(id)) continue
      const folder = path.join(root, group, id)
      try {
        if (!statSync(folder).isDirectory()) continue
      } catch {
        continue
      }
      const cache = readDshCache(id)
      if (cache?.subagent || cache?.blank) continue
      if (cache?.cwd && !matches(cache.cwd, folder)) continue
      const needsLog = !cache || !cache.title || GENERIC_TITLE.test(cache.title)
      const log = needsLog ? readDshLog(folder, id) : undefined
      if (log && (log.parent || log.origin === "subagent" || log.delegation > 0)) continue
      if (log && !log.hasMessage && !cache?.title) continue
      const sessionCwd = log?.cwd ?? cache?.cwd
      if (!matches(sessionCwd, folder)) continue
      const title =
        (log?.title && titleOf(log.title)) || log?.firstPrompt || (log?.fallbackTitle && !GENERIC_TITLE.test(log.fallbackTitle) ? titleOf(log.fallbackTitle) : "") || (cache?.title ? titleOf(cache.title) : "") || id
      let lastModified = Number(log?.lastTime) || 0
      if (!lastModified) {
        try {
          const stat = statSync(folder)
          lastModified = stat.mtimeMs
        } catch {}
      }
      if (!lastModified) lastModified = cache?.lastPromptAt || cache?.createdAt || Date.now()
      if (cache?.lastPromptAt) lastModified = Math.max(lastModified, cache.lastPromptAt)
      out.push({ sessionId: id, summary: title, firstPrompt: title, lastModified, engine: "dsh", ...renamed(id) })
    }
  }
  return out
}

// ---------------------------------------------------------------------------
// opencode: session_v2 table in the window's opencode.db (written by the opencode engine).
// ---------------------------------------------------------------------------

function listOpencode(cwd, ids) {
  const out = []
  const file = path.join(harnessHome("opencode"), "opencode.db")
  const matches = historyMatcher(cwd, file)
  if (!existsSync(file)) return out
  let db
  try {
    db = new DatabaseSync(file, { readOnly: true })
    if (!db.prepare("select 1 from sqlite_master where type = 'table' and name = 'session_v2'").get()) return out
    const select = "select id, parent_id, title, directory, time_created, time_updated from session_v2"
    const rows = ids?.length ? db.prepare(select + " WHERE id IN (" + ids.map(() => "?").join(",") + ")").all(...ids)
      : db.prepare(select).all()
    let maxMessage
    let hasRealMessage
    let firstUser
    try {
      maxMessage = db.prepare("select max(time_created) as t from session_message where session_id = ? and type in ('user', 'assistant')")
      hasRealMessage = db.prepare("select 1 as ok from session_message where session_id = ? and type in ('user', 'assistant') limit 1")
    } catch {}
    try {
      firstUser = db.prepare("select data from session_message where session_id = ? and type = 'user' order by seq limit 1")
    } catch {}
    for (const row of rows) {
      if (row.parent_id) continue
      if (!matches(row.directory)) continue
      let lastMessage = 0
      let hasMessage = false
      try {
        const result = maxMessage?.get(row.id)
        lastMessage = Number(result?.t) || 0
        hasMessage = lastMessage > 0 || !!hasRealMessage?.get(row.id)?.ok
      } catch {}
      let title = typeof row.title === "string" ? row.title.trim() : ""
      if (!title && hasMessage) {
        try {
          const data = JSON.parse(firstUser?.get(row.id)?.data ?? "{}")
          title = titleOf(data?.text ?? "")
        } catch {}
      }
      if (!title && !hasMessage) continue
      if (!title) title = row.id
      const lastModified = hasMessage ? Math.max(lastMessage, Number(row.time_created) || 0) : Number(row.time_updated || row.time_created) || 0
      out.push({ sessionId: row.id, summary: titleOf(title) || row.id, firstPrompt: titleOf(title) || row.id, lastModified, engine: "opencode", ...renamed(row.id) })
    }
  } catch (error) {
    log("opencode sessions list", String(error))
  } finally {
    try {
      db?.close()
    } catch {}
  }
  return out
}

function opencodeSessionExists(id) {
  const file = path.join(harnessHome("opencode"), "opencode.db")
  if (!existsSync(file)) return false
  let db
  try {
    db = new DatabaseSync(file, { readOnly: true })
    return !!db.prepare("select 1 from sqlite_master where type = 'table' and name = 'session_v2'").get() && !!db.prepare("select 1 from session_v2 where id = ?").get(id)
  } catch {
    return false
  } finally {
    try {
      db?.close()
    } catch {}
  }
}

// ---------------------------------------------------------------------------
// Codex: threads table in the window's CODEX_HOME/state_5.sqlite.
// ---------------------------------------------------------------------------

function spawnColumns(db) {
  const columns = new Set(db.prepare("PRAGMA table_info(thread_spawn_edges)").all().map(row => row.name))
  if (columns.has("child_thread_id") && columns.has("parent_thread_id")) return columns
}

function listCodex(cwd, ids, workerIds, factoryWorkers) {
  const out = []
  const file = path.join(harnessHome("codex"), "state_5.sqlite")
  const matches = historyMatcher(cwd, file)
  if (!existsSync(file)) return out
  let db
  try {
    db = new DatabaseSync(file, { readOnly: true })
    if (!db.prepare("select 1 from sqlite_master where type = 'table' and name = 'threads'").get()) return out
    // A restore only needs the rows for the open tabs. Avoid loading large
    // unrelated thread bodies and subagent prompts into the UI process.
    const columns = new Set(db.prepare("PRAGMA table_info(threads)").all().map(row => row.name))
    // The local game also needs children that have their own portable replay
    // or an open tab. Some Codex versions record only a spawn edge.
    if (workerIds && spawnColumns(db)) {
      for (const edge of db.prepare("SELECT child_thread_id FROM thread_spawn_edges WHERE parent_thread_id IS NOT NULL").iterate())
        workerIds.add(edge.child_thread_id)
    }
    // Factory reads the local spawn graph once for the whole catalog.
    // Other session pickers continue to omit archives and pay no scan cost.
    const tree=factoryWorkers && workerTree(db,matches)
    const fields = ["id", "cwd", "title", "name", "first_user_message", "preview", "archived", "source",
      "attached_thread_parent_id", "has_user_event", "updated_at_ms", "updated_at", "created_at"].filter(key => columns.has(key))
    const select = "SELECT " + fields.join(",") + " FROM threads"
    const rows = ids?.length ? db.prepare(select + " WHERE id IN (" + ids.map(() => "?").join(",") + ")").all(...ids)
      : db.prepare(select).iterate()
    for (const row of rows) {
      if (row.attached_thread_parent_id || String(row.source ?? "").toLowerCase().includes("subagent")) {
        workerIds?.add(row.id)
        continue
      }
      if (workerIds?.has(row.id) || !matches(row.cwd)) continue
      const children=tree?.(row.id)
      if(children?.length) factoryWorkers.set(row.id,children)
      const factoryOnly=row.archived || (!row.has_user_event && !row.name && !row.title && !row.first_user_message && !config.harnessTitles?.[row.id])
      if(factoryOnly && !children?.length) continue
      const raw = row.name || row.title || row.first_user_message || row.preview || row.id
      const title = titleOf(raw) || row.id
      let lastModified = Number(row.updated_at_ms) || 0
      if (!lastModified && row.updated_at) lastModified = Number(row.updated_at) * (Number(row.updated_at) > 1e12 ? 1 : 1000)
      if (!lastModified && row.created_at) lastModified = Number(row.created_at) * (Number(row.created_at) > 1e12 ? 1 : 1000)
      out.push({ sessionId: row.id, summary: title, firstPrompt: title, lastModified, engine: "codex", ...(factoryOnly && {factoryOnly:true}), ...renamed(row.id) })
    }
  } catch (error) {
    log("codex sessions list", String(error))
  } finally {
    try {
      db?.close()
    } catch {}
  }
  return out
}

function codexHasSession(id) {
  const file = path.join(harnessHome("codex"), "state_5.sqlite")
  if (!existsSync(file)) return false
  let db
  try {
    db = new DatabaseSync(file, { readOnly: true })
    return !!db.prepare("select 1 from sqlite_master where type = 'table' and name = 'threads'").get() && !!db.prepare("select 1 from threads where id = ?").get(id)
  } catch {
    return false
  } finally {
    try {
      db?.close()
    } catch {}
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/** Every session the window's harness stores hold for this directory (main + clanker-box each their own store). */
export function listHarnessSessions(cwd, ids, { codexWorkers, factoryWorkers } = {}) {
  if (!cwd) return []
  const all = new Map()
  const engines = ids && new Set(ids.map(id => config.sessionEngines?.[id]))
  const matches = historyMatcher(cwd, path.join(stateDir, "acp-index"))
  const scope = boxHistoryScope(cwd)
  for (const { id, engine, cwd: folder, title, lastModified, boxId } of acpConversationIndex(ids)) {
    if ((boxId && boxId !== scope?.id) || !matches(folder)) continue
    const summary = titleOf(title) || acpClient(engine)?.name || "Clanker-Code"
    all.set(id, { sessionId: id, engine, summary, firstPrompt: summary, lastModified, ...renamed(id) })
  }
  for (const [engine, read] of [["dsh", listDsh], ["opencode", listOpencode], ["codex", listCodex]]) {
    if (engines && !engines.has(undefined) && !engines.has(engine)) continue
    const list = engine==="codex" ? read(cwd,ids,codexWorkers,factoryWorkers) : read(cwd,ids)
    for (const item of list) if (!all.has(item.sessionId)) all.set(item.sessionId, item)
  }
  // Native exclusions also apply to portable index entries merged earlier.
  const sessions = [...all.values()]
  return codexWorkers ? sessions.filter(item => !codexWorkers.has(item.sessionId)) : sessions
}

/** Which harness made this session, from this window's stores (undefined when it is Claude Code's or unknown). */
export function harnessSessionEngine(id) {
  if (!id) return undefined
  const indexed = acpConversationIndex([id])[0]
  if (indexed) return indexed.engine
  if (dshFolder(id)) return "dsh"
  if (id.startsWith("ses_")) return "opencode"
  if (opencodeSessionExists(id)) return "opencode"
  if (codexHasSession(id)) return "codex"
  return undefined
}

/** Rename a harness session in Clanker-Code's own list (the harness's own log keeps its title). */
export function renameHarnessSession(id, title) {
  if (!id) return
  const all = { ...(config.harnessTitles ?? {}) }
  const value = String(title ?? "").trim()
  if (value) all[id] = value
  else delete all[id]
  config.harnessTitles = all
  saveConfig()
}

function forgetHarnessTitle(id) {
  if (!config.harnessTitles || !(id in config.harnessTitles)) return
  const all = { ...config.harnessTitles }
  delete all[id]
  config.harnessTitles = all
  saveConfig()
}

function run(file, args, env, cwd, timeout = 60_000) {
  return new Promise((resolve) => {
    let err = ""
    let child
    try {
      child = spawn(file, args, { cwd, env, stdio: ["ignore", "ignore", "pipe"] })
    } catch (error) {
      return resolve({ ok: false, err: String(error) })
    }
    child.stderr?.on("data", (data) => (err = (err + data).slice(-2000)))
    const timer = setTimeout(() => child.kill("SIGKILL"), timeout)
    let ended = false
    const done = (ok) => {
      if (ended) return
      ended = true
      clearTimeout(timer)
      resolve({ ok, err })
    }
    child.on("error", (error) => done(String(error)))
    child.on("exit", (code) => done(code === 0))
  })
}

/** Delete a harness session from this window's store. */
export async function deleteHarnessSession(id, engine = harnessSessionEngine(id)) {
  engine = canonicalEngine(engine)
  if (!id) return false
  if (engine === CLANKER_ENGINE || acpClient(engine)) {
    // The caller forgets Clanker-Code's index and transcript. Native deletion
    // isn't portable across these adapters and needs their own interface.
    forgetHarnessTitle(id)
    return true
  }
  if (engine === "dsh") {
    const folder = dshFolder(id)
    if (folder) rmSync(folder, { recursive: true, force: true })
    rmSync(path.join(harnessHome("dsh"), "storages", "session_projcache", "sessions", `${id}.json`), { force: true })
    dshLogs.delete(id)
    forgetHarnessTitle(id)
    return !!folder
  }
  if (engine === "opencode") {
    const binary = findBinary("opencode")
    if (!binary) return false
    const env = { ...process.env, OPENCODE_DB: path.join(harnessHome("opencode"), "opencode.db") }
    const cwd = path.join(harnessHome("opencode"), "discovery")
    const result = await run(binary, ["session", "delete", "--standalone", id], env, existsSync(cwd) ? cwd : harnessHome("opencode"))
    if (!result.ok) {
      log("opencode session delete", id, result.err.trim().split("\n")[0])
      return false
    }
    forgetHarnessTitle(id)
    return true
  }
  if (engine === "codex") {
    const file = path.join(harnessHome("codex"), "state_5.sqlite")
    let db
    let rollout
    try {
      db = new DatabaseSync(file)
      const row = db.prepare("select rollout_path from threads where id = ?").get(id)
      rollout = row?.rollout_path
      db.prepare("delete from threads where id = ?").run(id)
    } catch (error) {
      log("codex session delete", id, String(error))
      return false
    } finally {
      try {
        db?.close()
      } catch {}
    }
    if (rollout) {
      const relative = path.relative(harnessHome("codex"), path.resolve(rollout))
      if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) rmSync(rollout, { force: true })
    }
    forgetHarnessTitle(id)
    return true
  }
  return false
}

/** Local snapshot only. Do not start a second writer or read prompt bodies for /codex. */
export function codexChildRows(db, parent, rollouts = false) {
  const columns = new Set(db.prepare("PRAGMA table_info(threads)").all().map((row) => row.name))
  const edges = spawnColumns(db)
  const attached = columns.has("attached_thread_parent_id")
  if (!edges && !attached) return []
  const parentId = edges && attached ? "coalesce(e.parent_thread_id,t.attached_thread_parent_id)" : edges ? "e.parent_thread_id" : "t.attached_thread_parent_id"
  const fields = ["id", "cwd", "model", "agent_nickname", "agent_role", "tokens_used"]
  if (rollouts) fields.push("rollout_path", "created_at", "archived")
  const selected = fields.filter(key => columns.has(key)).map(key => "t." + key)
  const order = columns.has("updated_at") ? "t.updated_at" : columns.has("updated_at_ms") ? "t.updated_at_ms" : "t.id"
  const query = db.prepare(`SELECT ${selected.join(",")}, ${parentId} AS parent,
    ${columns.has("reasoning_effort") ? "t.reasoning_effort" : "null"} AS variant,
    ${edges?.has("status") ? "e.status" : "null"} AS status FROM threads t
    ${edges ? "LEFT JOIN thread_spawn_edges e ON t.id = e.child_thread_id" : ""}
    WHERE ${parentId} ${parent ? "= ?" : "IS NOT NULL"}
    ${columns.has("model") ? "AND coalesce(t.model, '') != 'codex-auto-review'" : ""}
    ORDER BY ${order} DESC ${rollouts ? "" : "LIMIT 256"}`)
  return parent ? query.all(parent) : query.all()
}

function workerTree(db,matches) {
  const byParent=new Map()
  for (const row of codexChildRows(db, undefined, true)) {
    if(!matches(row.cwd)) continue
    if (!byParent.has(row.parent)) byParent.set(row.parent,[])
    byParent.get(row.parent).push(row)
  }
  return id=>{
    if(!byParent.has(id))return []
    const seen=new Set([id]), children=[]
    for (const parent of seen) for (const row of byParent.get(parent) ?? []) {
      if (seen.has(row.id)) continue
      seen.add(row.id)
      children.push({...row,start:row.created_at*1000})
    }
    return children
  }
}

// Archived sessions are not in the live worker monitor. Read only their
// local spawn tree, including nested workers, without opening child rollouts.
export function recordedWorkers(id,cwd) {
  let db
  try {
    const file=path.join(harnessHome("codex"),"state_5.sqlite")
    const matches=historyMatcher(cwd,file)
    db=new DatabaseSync(file,{readOnly:true})
    if (!matches(db.prepare("SELECT cwd FROM threads WHERE id=?").get(id)?.cwd)) return []
    return workerTree(db,matches)(id)
  } catch { return [] }
  finally { db?.close() }
}

export function codexStats(id, cwd) {
  if (!id) return
  let db
  try {
    const file = path.join(harnessHome("codex"), "state_5.sqlite")
    const matches = historyMatcher(cwd, file)
    db = new DatabaseSync(file, { readOnly: true })
    const thread = db.prepare("SELECT cwd, tokens_used, model, reasoning_effort, approval_mode, git_branch FROM threads WHERE id = ?").get(id)
    if (!matches(thread?.cwd)) return
    const children = codexChildRows(db, id).filter((child) => matches(child.cwd))
    return { ...thread, children }
  } catch {
    // Older versions may have no index, or lack child-session metadata.
    return undefined
  } finally {
    db?.close()
  }
}

// Older native threads may predate Clanker-Code's portable record. Import visible
// messages only, excluding tool output, environment instructions and reasoning.
// This is used on demand when opening a chat, never while listing sessions.
export function nativeHistory(engine, id, cwd) {
  return readNativeHistory(engine, id, cwd, false)
}

// Match against the adapter replay only. This must not replace the visible
// transcript or feed provider-specific metadata back into future prompts.
export async function nativeTimingHistory(engine, id, cwd) {
  try {
    return await readNativeHistory(engine, id, cwd, true)
  } catch (error) {
    // Loss of an optional timing source must not prevent reopening a chat.
    log("native conversation timing", engine, String(error))
  }
}

// OpenCode keeps a separate assistant row per inference. The adapter
// presents those rows together until the next prompt. Extract only timing
// and matching fields from the blocks, never a tool payload or native data.
function openCodeTiming(rows, msg, data, visible) {
  const at = recordedTime(data.time?.created) ?? recordedTime(msg.time_created)
  if (msg.type === "user") {
    const text = visible("user", data.text ?? data.content)
    if (text) rows.push({ type: "user", id: msg.id, text, time: at })
    return
  }
  let turn = rows.at(-1)
  if (turn?.type !== "assistant") {
    turn = { type: "assistant", parts: [], start: at }
    rows.push(turn)
  }
  turn.start ??= at
  turn.end = recordedTime(data.time?.completed) ?? at ?? turn.end
  const blocks = Array.isArray(data.content) ? data.content : [{ type: "text", text: data.text ?? data.content }]
  for (const p of blocks) {
    if (p?.type === "text" && typeof p.text === "string") turn.parts.push({ type: "text", text: p.text })
    if (p?.type !== "tool" && p?.type !== "reasoning") continue
    const start = recordedTime(p.time?.created ?? p.time?.start)
    const end = recordedTime(p.time?.completed ?? p.time?.end)
    if (p.type === "tool" && p.id) turn.parts.push({ type: "tool", id: p.id, start, end })
    if (p.type === "reasoning" && typeof p.text === "string" && p.text.trim())
      turn.parts.push({ type: "reasoning", text: p.text, start, end })
  }
}

// DeepSeek records thinking boundaries as per-message stream events.
// Pair the block index within that message only. No reasoning text is
// needed here, since the adapter preserves the provider message ID.
function deepSeekTiming(rows, event, visible) {
  const { message, stream } = event.data ?? {}
  if (!message) return
  const at = recordedTime(event.time)
  const parts = []
  const starts = new Map()
  let start
  if (Array.isArray(stream)) for (const entry of stream) {
    const chunk = entry?.chunk, time = recordedTime(entry?.time)
    if (!chunk || !time || !Number.isInteger(chunk.index)) continue
    if (chunk.type === "block-start") {
      start ??= time
      if (chunk.blockType === "reasoning") starts.set(chunk.index, time)
    } else if (chunk.type === "block-end" && chunk.block?.type === "reasoning") {
      const first = starts.get(chunk.index)
      if (message.id && first && first <= time)
        parts.push({ type: "reasoning", id: message.id, start: first, end: time, durationMs: time - first })
      starts.delete(chunk.index)
    }
  }
  const text = visible("assistant", message.content)
  if (text) parts.push({ type: "text", text })
  if (Array.isArray(message.content)) for (const p of message.content)
    if (p?.type === "tool-call" && p.id) parts.push({ type: "tool", id: p.id })
  if (parts.length) rows.push({ type: "assistant", parts, start: start ?? at, end: at })
}

function readNativeHistory(engine, id, cwd, timing) {
  if (!id || !/^[\w-]+$/.test(id)) return
  const messages = []
  const matches = historyMatcher(cwd)
  function visible(role, content) {
    if (role !== "assistant" && role !== "user") return
    const raw = typeof content === "string" ? content : Array.isArray(content)
      ? content.filter((part) => ["text", "input_text", "output_text"].includes(part?.type)).map((part) => part.text).join("\n")
      : ""
    const text = role === "user" ? cleanPrompt(raw) : raw
    if (!text.trim() || role === "user" && /^(<environment_context>|<system-reminder>|<permissions instructions>|<turn_aborted>|# AGENTS\.md instructions for )/.test(text)) return
    return text
  }
  function add(role, content, at) {
    const text = visible(role, content)
    if (!text) return
    const time = recordedTime(at) ?? 0
    if (timing) {
      if (role === "user") messages.push({ type: role, text, time })
      else messages.push({ type: role, start: time, end: time, parts: [{ type: "text", text }] })
      return
    }
    const key = "history-" + id + "-" + messages.length
    if (role === "user") messages.push({ type: "user", id: key, text, files: [], time })
    else messages.push({ type: "assistant", id: key, start: time, end: time, parts: [{ type: "text", id: key + "-text", text, done: true }] })
  }
  let db
  try {
    if (engine === "dsh") {
      const folder = dshFolder(id)
      if (!folder) return
      const name = readdirSync(folder).find((file) => /^session\..*\.jsonl(\.zstd)?$/.test(file))
      if (!name) return
      const file = path.join(folder, name)
      const raw = readFileSync(file)
      const lines = (name.endsWith(".zstd") ? decodeZstdFrames(raw) : raw).toString("utf8").split("\n")
      if (!matches(JSON.parse(lines[0]).cwd, file)) return
      for (const line of lines) {
        if (!line.includes('"user/message"') && !line.includes('"assistant/message"')) continue
        let event
        try { event = JSON.parse(line) } catch { continue }
        if (event.type === "user/message") add("user", event.data?.content, event.time)
        if (event.type === "assistant/message") {
          if (timing) deepSeekTiming(messages, event, visible)
          else add("assistant", event.data?.message?.content, event.time)
        }
      }
    } else if (engine === "opencode") {
      const file = path.join(harnessHome(engine), "opencode.db")
      db = new DatabaseSync(file, { readOnly: true })
      const row = db.prepare("select directory from session_v2 where id = ?").get(id)
      if (!matches(row?.directory, file)) return
      const query = db.prepare("select * from session_message where session_id = ? and type in ('user','assistant') order by seq")
      for (const msg of query.iterate(id)) {
        let data
        try { data = JSON.parse(msg.data) } catch { continue }
        if (!data) continue
        if (timing) openCodeTiming(messages, msg, data, visible)
        else add(msg.type, data.text ?? data.content, msg.time_created)
      }
    } else if (engine === "codex") {
      const home = harnessHome(engine)
      const index = path.join(home, "state_5.sqlite")
      db = new DatabaseSync(index, { readOnly: true })
      const row = db.prepare("select cwd, rollout_path from threads where id = ?").get(id)
      if (!matches(row?.cwd, index) || !row.rollout_path) return
      const file = codexRollout(home, cwd, row.rollout_path)
      if (!file) return
      if (timing) {
        const sessions = realpathSync(path.join(home, "sessions"))
        const local = realpathSync(file)
        if (!local.startsWith(sessions + path.sep)) return
        return codexReplayTime(local, id, visible)
      }
      for (const line of readFileSync(file, "utf8").split("\n")) {
        if (!line.includes('"compacted"') && (!line.includes('"response_item"') || !line.includes('"message"'))) continue
        let item
        try { item = JSON.parse(line) } catch { continue }
        if (item.type === "compacted") messages.push(compactionNotice(item.payload?.compaction_response_id))
        else if (item.type === "response_item" && item.payload?.type === "message")
          add(item.payload.role, item.payload.content, item.timestamp)
      }
    }
    if (messages.some((msg) => msg.type === "user")) return timing ? messages : restoreVoiceLinks(id, cwd, messages)
  } catch (error) {
    log("native conversation import", engine, String(error))
  } finally { db?.close() }
}
