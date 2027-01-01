import { CLANKER_ENGINE, LEGACY_ENGINE, canonicalEngine, canonicalModel } from "./identity.js"
import { usagePeers, legacyCode, legacyKey } from "./usagepeers.js"
import { calendarYear, intervalAxis, quotaAttribution } from "./usagecalendar.js"
// Local history uses the same state root as the shared quota cache. Store
// numeric readings and short session labels only. Never copy a transcript.
import { createHash } from "node:crypto"
import { chmodSync, closeSync, mkdirSync, openSync } from "node:fs"
import path from "node:path"
import { hostname } from "node:os"
import { DatabaseSync } from "node:sqlite"
import { deserialize, serialize } from "node:v8"

const HOUR = 3600000
const ranges = new Map([["1h", HOUR], ["5h", 5 * HOUR], ["24h", 24 * HOUR], ["3d", 72 * HOUR], ["7d", 168 * HOUR], ["30d", 720 * HOUR], ["90d", 2160 * HOUR], ["365d", 8760 * HOUR], ["all", 0]])
const hash = text => createHash("sha256").update(text).digest("hex").slice(0, 32)
const short = (value, size = 100) => String(value ?? "").replace(/[\x00-\x1f\x7f-\x9f]/g, " ").trim().slice(0, size)
// Titles can be generated from the start of the first prompt. Only keep
// the displayed line, skipping internal instructions and credential-like text.
function label(value) {
  const name = short(String(value ?? "").split("\n")[0], 80)
  if (/^\[(Clanker-Code|Agent Code|Mode )|bearer\s+|(?:api[_ -]?key|password|token)\s*[:=]|(?:sk-|gh[pousr]_|github_pat_)[a-zA-Z0-9_-]{10}/i.test(name)) return ""
  return name
}
const integer = n => Number.isSafeInteger(n) && n > 0 ? n : 0
const field = (value, min, max, fallback) => Number.isInteger(Number(value)) ? Math.max(min, Math.min(max, Number(value))) : fallback
export const sessionKey = (source, id) => id ? hash(legacyCode(source) + "/" + id) : undefined

// Meter names can be localized, shortened or changed by the provider. A
// known period identifies a Codex window across live and recorded samples.
export function meterInfo(engine, window, slot) {
  const minutes = window.windowMinutes
  const codex = engine === "codex" && (window.primary || window.poolId === "codex") && [300, 10080].includes(minutes)
  const key = codex ? String(minutes) : slot ?? [window.poolId, window.meterId || window.name || window.label].filter(Boolean).join("/")
  const provider = ({ codex: "openai", claude: "anthropic", go: "opencode-go", dsh: "deepseek" })[engine] ?? engine
  const name = ({ codex: "Codex", claude: "Claude", go: "OpenCode Go", dsh: "DeepSeek" })[engine] ?? engine
  const label = codex ? (minutes === 300 ? "5-hour" : "Weekly") :
    ({ fiveHour: "5-hour", week: "Weekly", weekly: "Weekly", monthly: "Monthly", rolling: "Rolling" })[slot] ||
    window.name || window.label || window.meterId || key
  return { id: short(engine + "/" + key, 180), name: short(name + " · " + label), provider, engine }
}

const totals = () => ({ tokens: 0, input: 0, output: 0, cached: 0, write: 0, subTokens: 0, amount: 0, partial: false })
const fields = ["tokens", "input", "output", "cached", "write", "subTokens", "amount"]
function add(target, row) {
  for (const key of fields) target[key] += row[key] || 0
  target.partial ||= !!row.partial
}
const aggregate = `sum(tokens) tokens, sum(input) input, sum(output) output, sum(cached) cached,
  sum(written) AS "write", sum(child * tokens) subTokens, sum(coalesce(amount, 0)) amount,
  max(partial) partial`

function open(directory) {
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const file = path.join(directory, "usage-history.sqlite")
  closeSync(openSync(file, "a", 0o600))
  if (process.platform !== "win32") chmodSync(file, 0o600)
  const db = new DatabaseSync(file)
  try {
    db.exec(`PRAGMA busy_timeout = 150;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY, source TEXT NOT NULL, engine TEXT NOT NULL, name TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS activity (
        event TEXT PRIMARY KEY, session TEXT NOT NULL, at INTEGER NOT NULL,
        provider TEXT NOT NULL, model TEXT NOT NULL, tokens INTEGER NOT NULL,
        input INTEGER NOT NULL, output INTEGER NOT NULL, cached INTEGER NOT NULL,
        written INTEGER NOT NULL, child INTEGER NOT NULL, amount REAL, partial INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS activity_time ON activity(at);
      CREATE INDEX IF NOT EXISTS activity_session ON activity(session, at);
      CREATE TABLE IF NOT EXISTS imports (session TEXT PRIMARY KEY, modified REAL NOT NULL);
      CREATE TABLE IF NOT EXISTS meters (
        id TEXT PRIMARY KEY, name TEXT NOT NULL, provider TEXT NOT NULL, engine TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS readings (
        meter TEXT NOT NULL, at INTEGER NOT NULL, used REAL NOT NULL, deadline INTEGER,
        estimated INTEGER NOT NULL, PRIMARY KEY(meter, at)
      ) WITHOUT ROWID;`)
    return db
  } catch (error) { db.close(); throw error }
}

function sameRow(a, b) {
  return a && b && a.key === b.key && a.tokens === b.tokens && a.input === b.input &&
    a.output === b.output && a.cached === b.cached && a.write === b.write &&
    a.amount === b.amount && a.partial === b.partial && a.child === b.child && a.model === b.model && a.provider === b.provider
}

export function usageArchive(directory, source) {
  source = canonicalEngine(source)
  const db = open(directory)
  const recent = new Map(), latest = new Map()
  const putSession = db.prepare(`INSERT INTO sessions VALUES (?,?,?,?)
    ON CONFLICT(id) DO UPDATE SET name=excluded.name WHERE name = '' AND excluded.name != ''`)
  // Windows can read the same native log concurrently. The stable request
  // key fixes ownership on first observation and lets late usage replace a
  // partial record without counting the turn twice.
  const putEvent = db.prepare(`INSERT INTO activity VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(event) DO UPDATE SET tokens=excluded.tokens, input=excluded.input, output=excluded.output,
      cached=excluded.cached, written=excluded.written, amount=excluded.amount,
      partial=excluded.partial, model=excluded.model, provider=excluded.provider
    WHERE excluded.tokens > tokens OR (excluded.tokens = tokens AND
      (excluded.partial < partial OR (amount IS NULL AND excluded.amount IS NOT NULL)))`)
  const putMeter = db.prepare("INSERT OR IGNORE INTO meters VALUES (?,?,?,?)")
  const putReading = db.prepare(`INSERT INTO readings VALUES (?,?,?,?,?)
    ON CONFLICT(meter,at) DO UPDATE SET used=excluded.used, deadline=excluded.deadline, estimated=excluded.estimated
    WHERE excluded.estimated < estimated OR (excluded.estimated = estimated AND used < 100 AND
      (excluded.used = 100 OR (used = CAST(used AS INTEGER) AND excluded.used != CAST(excluded.used AS INTEGER))))`)
  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE")
    try { fn(); db.exec("COMMIT") }
    catch (error) { db.exec("ROLLBACK"); throw error }
  }
  const peers = usagePeers(db, transaction)
  const legacySession = db.prepare("SELECT engine,name FROM sessions WHERE id=? AND source='box'")
  // Only an owned replay file or a live sample can identify an older box.
  // Leave ambiguous rows in Earlier boxes instead of assigning by guesswork.
  function hasEarlierBoxes() {
    return !!db.prepare("SELECT 1 FROM sessions LEFT JOIN history_origin ON session_id=id WHERE source='box' AND session_id IS NULL LIMIT 1").get()
  }
  function identify(ids, owner=source) {
    if (!/^box\/[a-zA-Z0-9_-]{1,96}$/.test(owner)) return
    const pending = []
    for (const id of ids) {
      const old = sessionKey("box",id)
      if (legacySession.get(old)) pending.push([old,sessionKey(owner,id)])
    }
    if (!pending.length) return
    const move = db.prepare("UPDATE activity SET session=? WHERE session=?")
    const clear = db.prepare("DELETE FROM sessions WHERE id=? AND source='box'")
    transaction(() => {
      for (const [old,sid] of pending) {
        const prior = legacySession.get(old)
        if (!prior) continue
        putSession.run(sid,"box",prior.engine,prior.name)
        peers.attribute(sid,owner)
        move.run(sid,old)
        clear.run(old)
      }
    })
  }
  function reading(info, w) {
    if (!integer(w.observedAt) || !Number.isFinite(w.utilization) || w.observedAt > Date.now() + 60000) return
    const used = w.hit ? 100 : Math.min(100, Math.max(0, w.utilization))
    putMeter.run(info.id, info.name, info.provider, info.engine)
    putReading.run(info.id, w.observedAt, used, integer(w.resetsAt) || null, Number(!!w.estimated))
  }
  function observe(engine, window, slot) {
    if (!window || !Number.isFinite(window.utilization)) return
    const info = meterInfo(engine, window, slot)
    const prev = latest.get(info.id)
    const at = integer(window.observedAt) || Date.now()
    const same = prev && prev.resetsAt === window.resetsAt && prev.estimated === !!window.estimated
    if (same && ((at === prev.at && window.utilization === prev.value && !!window.hit === prev.hit) ||
      (window.estimated && at - prev.at < 60000 && !window.hit))) return
    transaction(() => reading(info, { ...window, observedAt: at }))
    latest.set(info.id, { at, resetsAt: window.resetsAt, value: window.utilization, estimated: !!window.estimated, hit: !!window.hit })
  }
  function record({ id, engine, name, rows = [], meters = [] }) {
    if (!id || !engine || (!rows.length && !meters.length)) return
    const sid = sessionKey(source, id)
    const previous = recent.get(sid)
    if (!previous) identify([id])
    const title = label(name)
    const changes = []
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]
      if (!row.key || !integer(row.time) || row.time > Date.now() + 60000 || sameRow(previous?.rows[i], row)) continue
      changes.push(row)
    }
    const samples = meters.filter((w, index) => {
      const prior = previous?.meters[index]
      return !prior || w.observedAt !== prior.observedAt || w.utilization !== prior.utilization ||
        w.windowMinutes !== prior.windowMinutes || w.resetsAt !== prior.resetsAt
    })
    if (!changes.length && !samples.length && previous?.title === title) return
    transaction(() => {
      if (rows.length) {
        putSession.run(sid, source === CLANKER_ENGINE ? CLANKER_ENGINE : "box", canonicalEngine(short(engine, 40)), title)
        peers.attribute(sid,source)
      }
      for (const r of changes) {
        const amount = Number.isFinite(r.amount) && r.amount >= 0 ? r.amount : null
        putEvent.run(hash(legacyKey(r.key)), sid, r.time, short(r.provider), canonicalModel(short(r.model, 180)), integer(r.tokens),
          integer(r.input), integer(r.output), integer(r.cached), integer(r.write), Number(!!r.child), amount,
          Number(!!r.partial || amount === null))
      }
      for (const meter of samples) reading(meterInfo("codex", { ...meter, primary: true }), meter)
    })
    recent.delete(sid)
    recent.set(sid, { title, rows, meters })
    if (recent.size > 128) recent.delete(recent.keys().next().value)
  }
  function rename(id, name) {
    if (!id || !label(name)) return
    const sid = sessionKey(source, id)
    db.prepare("UPDATE sessions SET name=? WHERE id=?").run(label(name), sid)
    if (recent.has(sid)) recent.get(sid).title = label(name)
  }
  const imported = db.prepare("SELECT modified FROM imports WHERE session=?")
  const mark = db.prepare("INSERT OR REPLACE INTO imports VALUES (?, ?)")
  function indexed(id, at) { return imported.get(sessionKey(source, id))?.modified === at }
  function markIndexed(id, at) { mark.run(sessionKey(source, id), at) }
  const version = db.prepare("SELECT total_changes() local, data_version peer FROM pragma_data_version")
  let snapshot, page, catalog, fixed
  function read(query = {}, now) {
    const at = now === undefined ? Date.now() : now
    const change = version.get()
    const host = hostname()
    const sameVersion = other => other?.local === change.local && other.peer === change.peer
    if (!sameVersion(snapshot) || snapshot.host !== host) {
      snapshot = {...change,host}
      page = catalog = fixed = undefined
    }
    const calendar = query.range === "year" ? calendarYear(query.year,query.timezone,at) : undefined
    // A custom interval has fixed edges. A calendar changes when its displayed
    // year changes or another of its days starts in the selected time zone.
    const timeKey = calendar ? ["calendar",calendar.currentYear,calendar.edges.findLastIndex(edge => edge <= at)] :
      query.range === "custom" ? ["fixed"] : now === undefined ? ["live"] : ["exact",now]
    const {pan:requested, pageSize, ...filters} = query
    const key = now === undefined || Number.isFinite(now) ? historyKey(filters,timeKey) : undefined
    const paged = pageSize != null && !calendar
    const size = field(pageSize,1,120,120)
    const pan = field(requested,0,Number.MAX_SAFE_INTEGER,0)
    // Keep the existing short-lived block for a trackpad gesture. Different
    // filters or committed writes always require a fresh block.
    if (paged && key !== undefined && page?.key === key && Date.now() < page.expires) {
      const view = sliceWindow(deserialize(page.data),size,pan)
      if (view) return view
    }
    const offset = paged ? Math.max(0,pan-Math.floor((120-size)/2)) : pan
    const stable = key !== undefined && (calendar || query.range === "custom" || now !== undefined)
    if (!paged && stable && fixed?.key === key && fixed.offset === offset) return deserialize(fixed.data)
    const choices = catalog ?? historyCatalog(db,peers)
    const block = queryHistory(db, choices, {...filters,pan:offset}, at, calendar)
    // A different connection can commit during a read. Never retain a
    // snapshot built across versions, even if the caller got usable rows.
    if (sameVersion(version.get())) {
      if (!catalog && choices.routes.length + choices.windows.length + choices.locations.size <= 1024 &&
          serialize(choices).byteLength <= 256*1024) catalog = choices
      if ((paged && key !== undefined || stable) && block.sessions.length <= 2048) {
        const data = serialize(block)
        if (data.byteLength <= 1024*1024) {
          if (paged) page = {key,data,expires:stable ? Infinity : Date.now()+10000}
          else fixed = {key,offset,data}
        }
      }
    }
    return paged ? sliceWindow(block,size,pan) : block
  }
  return { observe, record, rename, indexed, markIndexed, identify, hasEarlierBoxes, peers, read, close() {
    page = catalog = fixed = undefined
    db.close()
  } }

}

// Key only scalar and string-array filters so invalid inputs still reach validation.
function historyKey(filters, time) {
  const values = Object.entries(filters).sort(([a],[b]) => a.localeCompare(b))
  if (values.length > 32 || values.some(([,value]) =>
    value != null && typeof value !== "string" && typeof value !== "boolean" &&
    !Number.isFinite(value) && !(Array.isArray(value) && value.length <= 80 && value.every(item => typeof item === "string")))) return
  const key = JSON.stringify([values.map(([name,value])=>[name,typeof value,value]),time])
  if (key.length <= 16384) return key
}

// Read both generations without rewriting old rows (updates to activity
// trigger peer sync). Normalize before filtering, ranking and grouping.
const engineSQL = `CASE engine WHEN '${LEGACY_ENGINE}' THEN '${CLANKER_ENGINE}' ELSE engine END`
const modelSQL = `CASE WHEN model GLOB '${LEGACY_ENGINE}/*' THEN '${CLANKER_ENGINE}' || substr(model,${LEGACY_ENGINE.length+1}) ELSE model END`
const sourceSQL = `coalesce(replace(history_origin.code, ':${LEGACY_ENGINE}', ':${CLANKER_ENGINE}'),
  CASE sessions.source WHEN '${LEGACY_ENGINE}' THEN '${CLANKER_ENGINE}' ELSE sessions.source END)`
function sourceId(id) {
  return typeof id === "string" && id.endsWith(":"+LEGACY_ENGINE)
    ? id.slice(0,-LEGACY_ENGINE.length) + CLANKER_ENGINE : canonicalEngine(id)
}

function historyCatalog(db, peers) {
  // Discover choices across periods so an empty interval keeps its filter.
  return {
    locations: peers.locations(),
    routes: db.prepare(`SELECT DISTINCT provider, ${engineSQL} AS engine, ${modelSQL} AS model
      FROM activity JOIN sessions ON sessions.id=activity.session`).all(),
    windows: db.prepare("SELECT id,name,provider,engine FROM meters ORDER BY name").all(),
  }
}

function revision(db) {
  return db.prepare("SELECT total_changes() local, data_version peer FROM pragma_data_version").get()
}

function sliceWindow(data, limit, pan) {
  const {count,offset} = data.viewport
  const size = Math.min(count,limit), max = count-size
  const skip = Math.min(max,pan)
  const left = data.bins.length-size-(skip-offset)
  if (left<0 || left+size>data.bins.length) return
  const bins = data.bins.slice(left,left+size)
  const viewport = {count,size,max,offset:skip,start:bins[0].start,end:bins.at(-1).end}
  if (!left) return {...data,bins,viewport}
  const before = {clanker:totals(),box:totals(),bySource:{}}
  for (const row of [data.before,...data.bins.slice(0,left)]) {
    if (!row) continue
    add(before.clanker,row.clanker)
    add(before.box,row.box)
    for (const kind of ["bySource","byGroup","bySession"]) {
      if (!row[kind]) continue
      before[kind] ??= {}
      for (const [id,part] of Object.entries(row[kind])) add(before[kind][id] ??= totals(),part)
    }
  }
  return {...data,bins,viewport,before}
}

// The web client sends comma-separated IDs. The terminal sends arrays.
// Never widen a malformed selection to include every session.
function selectedIds(value, limit, pattern) {
  if (value == null || value === "") return []
  const ids = typeof value === "string" ? value.split(",") : value
  if (!Array.isArray(ids) || ids.length > limit ||
      ids.some(id => typeof id !== "string" || !pattern.test(id))) throw new RangeError("Invalid history selection")
  return [...new Set(ids)]
}

const placeholders = keys => keys.map(() => "?").join(",")

// A new breakdown never alters request ownership or the workspace and
// session filters. Only these fixed expressions can enter the SQL statement.
const dimensions = new Map([
  ["provider","provider"], ["engine",engineSQL], ["model",modelSQL], ["role","child"],
  ["machine",null], ["total",null],
  // Test consistency per request. A partial legacy record with no category
  // counts must not erase the cache breakdown of another request in its bin.
  ["tokens","cached + written <= input AND input + output <= tokens"],
])
const others = {provider:"Other providers", engine:"Other harnesses", model:"Other models"}
const display = {
  __proto__:null, [CLANKER_ENGINE]:"Clanker-Code", claude:"Claude", codex:"Codex", dsh:"DeepSeek",
  openai:"OpenAI", anthropic:"Anthropic", google:"Google Gemini", antigravity:"Google Antigravity",
  opencode:"OpenCode", ollama:"Ollama",
  "opencode-zen":"OpenCode Zen", "opencode-go":"OpenCode Go",
}
function groupLabel(split, value) {
  if (!value) return "Unknown " + (split === "engine" ? "harness" : split)
  if (split === "model") return value.replace(/^clanker[/]/,"Clanker-Code/")
  return display[value] || value
}

// Global scale is independent of the selected dates, filters and split.
// Cache just the peaks, never histories. Invalidate for writes on this
// connection and commits made by a different Clanker window.
const scales = new WeakMap()
function archiveScale(db, axis, width) {
  const change = revision(db)
  let cache = scales.get(db)
  if (!cache || change.local !== cache.local || change.peer !== cache.peer) {
    cache = { ...change, peaks:new Map() }
    scales.set(db,cache)
  }
  const key = axis ? axis.interval+"@"+axis.timezone : "auto/"+width
  if (cache.peaks.has(key)) return structuredClone(cache.peaks.get(key))
  let tokens = 0, amount = 0
  if (axis) {
    // All calendar edges occur on minute boundaries. Iterate occupied
    // minutes only, including archived periods outside the visible range.
    const rows = db.prepare("SELECT (at/60000)*60000 at_min, sum(tokens) tokens, sum(coalesce(amount,0)) amount FROM activity GROUP BY at_min ORDER BY at_min")
    let prior, count = 0, cost = 0
    for (const row of rows.iterate()) {
      const current = axis.slot(row.at_min)
      if (current !== prior) { prior = current; count = cost = 0 }
      tokens = Math.max(tokens, count += row.tokens)
      amount = Math.max(amount, cost += row.amount)
    }
  } else {
    // Auto bins move with the live clock. Use the largest rolling sum of
    // the same duration so shifting the view cannot clip a peak.
    const peak = db.prepare(`SELECT max(n) tokens, max(cost) amount FROM (
      SELECT sum(tokens) OVER span n, sum(coalesce(amount,0)) OVER span cost
      FROM activity WINDOW span AS (ORDER BY at RANGE BETWEEN ? PRECEDING AND CURRENT ROW))`).get(width-1)
    tokens = peak.tokens ?? 0
    amount = peak.amount ?? 0
  }
  const total = db.prepare("SELECT total(tokens) tokens, total(amount) amount FROM activity").get()
  const scale = {globalPeak:{tokens,amount,quota:100}, globalTotal:{...total}}
  if (cache.peaks.size >= 12) cache.peaks.delete(cache.peaks.keys().next().value)
  cache.peaks.set(key,structuredClone(scale))
  return scale
}

// Time windows are half-open, with one additional millisecond at the live
// edge so a just-arrived record is included. Only dated requests make bars.
function queryHistory(db, {locations,routes,windows}, query, now, calendar) {
  const custom = query.range === "custom"
  const first = Number(query.from), until = Number(query.to)
  if (custom && (!Number.isSafeInteger(first) || !Number.isSafeInteger(until) || first < 0 ||
      until > Date.UTC(2101, 0, 1) || until - first < 60000)) throw new RangeError("Choose a valid time range of at least one minute.")
  const range = custom || calendar || ranges.has(query.range) ? query.range : "24h"
  const span = custom ? until - first : ranges.get(range)
  const offset = span ? field(query.offset, 0, Math.floor((custom ? first : now) / span), 0) : 0
  const sources = [...locations.values()].map(item => ({...item}))
  const requestedSource = sourceId(query.source)
  const source = [CLANKER_ENGINE, "box"].includes(requestedSource) || sources.some(item => item.id === requestedSource) ? requestedSource : "all"
  const sourceIds = [...new Set(selectedIds(query.sourceIds, 48, /^[a-zA-Z0-9:_\/-]{1,160}$/).map(sourceId))]
  const sessionIds = selectedIds(query.sessionIds, 80, /^[a-f0-9]{32}$/)
  const session = !sessionIds.length && /^[a-f0-9]{32}$/.test(query.session) ? query.session : ""
  const focus = session ? [session] : sessionIds
  const split = query.split === "session" || dimensions.has(query.split) ? query.split : "source"
  const requestedInterval = ["hour","day","week","month"].includes(query.interval) ? query.interval : "auto"
  const choices = values => [...new Set(values.filter(Boolean))].sort()
  const provider = short(query.provider)
  const engine = canonicalEngine(short(query.engine, 40))
  const model = canonicalModel(short(query.model, 180))
  const providers = choices([...routes.map(r => r.provider), ...windows.map(w => w.provider)])
  const matching = routes.filter(r => !provider || r.provider === provider)
  const engines = choices(matching.map(r => r.engine))
  const models = choices(matching.filter(r => !engine || r.engine === engine).map(r => r.model))
  // Model-level activity cannot be converted into a plan reading. Go is
  // shared across harnesses, other meters belong to one harness.
  const meters = windows.filter(w => !model && (!provider || w.provider === provider) &&
    (!engine || w.engine === "go" || w.engine === engine)).map(window => ({...window}))
  const selected = !calendar && meters.find(m => m.id === query.meter)
  const meter = selected?.id || ""
  const args = [], where = []
  if (source !== "all" || sourceIds.length) {
    const keys = [...locations].filter(([,item]) => (source === "all" || item.kind === source || item.id === source)
      && (!sourceIds.length || sourceIds.includes(item.id))).map(([key]) => key)
    where.push(keys.length ? sourceSQL + " IN (" + placeholders(keys) + ")" : "0")
    args.push(...keys)
  }
  if (provider) { where.push("provider=?"); args.push(provider) }
  if (engine) { where.push(engineSQL+"=?"); args.push(engine) }
  if (model) { where.push(modelSQL+"=?"); args.push(model) }
  // An OpenAI API key and a Codex login are different billing routes.
  // Never claim that tokens in a session imply a specific quota percentage.
  if (selected) {
    if (selected.engine !== "go") { where.push(engineSQL+"=?"); args.push(selected.engine) }
    if (["go", "claude", "codex"].includes(selected.engine)) {
      where.push("provider=?")
      args.push(selected.provider)
    }
  }
  const filter = where.length ? " AND " + where.join(" AND ") : ""
  const from = " FROM activity JOIN sessions ON sessions.id=activity.session LEFT JOIN history_origin ON session_id=sessions.id WHERE "
  const firstUsage = db.prepare("SELECT min(at) AS at" + from + "1" + filter).get(...args).at
  const firstMeter = meter && db.prepare("SELECT min(at) AS at FROM readings WHERE meter=?").get(meter).at
  const earliest = Math.min(firstUsage || Infinity, firstMeter || Infinity)
  const end = calendar?.edges.at(-1) ?? ((custom ? until : now + 1) - (span ?? 0) * offset)
  const start = calendar?.edges[0] ?? (span ? end - span : Math.min(end - HOUR, Number.isFinite(earliest) ? earliest : end - 24 * HOUR))
  const resolution = requestedInterval === "auto" && end-start > 30*24*HOUR ? "day" : requestedInterval
  const axis = !calendar && intervalAxis(start,end,resolution,query.timezone)
  const count = calendar?.dates.length ?? axis?.count ?? field(query.bins, 6, 120, 48)
  const size = calendar ? count : Math.min(count,120)
  const max = count-size
  const pan = field(query.pan,0,max,0)
  const left = max-pan
  const edge = i => calendar?.edges[i] ?? axis?.edge(i) ?? start + Math.ceil((end-start)*i/count)
  const edges = Array.from({length:size+1},(_,i)=>edge(left+i))
  const viewport = {offset:pan,max,count,size,start:edges[0],end:edges.at(-1)}
  const empty = () => ({bySource:{},clanker:totals(),box:totals()})
  const bins = Array.from({length:size}, (_,i) => ({
    start:edges[i], end:edges[i+1], ...(calendar ? {date:calendar.dates[i]} : {}),
    quota:null, estimated:false, reset:false, ...empty(),
  }))
  const result = { start, end, earliest: Number.isFinite(earliest) ? earliest : null,
    range, offset, source, sourceIds, session, sessionIds, split, provider, providers, engine, engines, model, models, meter, meters,
    requestedInterval, interval:calendar ? "day" : resolution, viewport,
    ...(query.scale==="global" && !calendar ? archiveScale(db,axis,Math.ceil((end-start)/count)) : {}),
    ...(calendar ? {year:calendar.year,currentYear:calendar.currentYear,timezone:calendar.timezone} : {}),
    bins, sources, bySource:{}, clanker: totals(), box: totals(), total: totals() }
  const interval = from + "at>=? AND at<?" + filter
  const params = [start, end, ...args]
  // A page or selection must never hide other sessions in this period.
  const sessions = db.prepare(`SELECT session AS id, ${sourceSQL} AS source, ${engineSQL} AS engine, name, max(at) AS last, ${aggregate}` +
    interval + " GROUP BY session ORDER BY tokens DESC, last DESC, session").all(...params)
  const names = new Map()
  for (const {name} of sessions) names.set(name,(names.get(name) ?? 0)+1)
  result.sessions = sessions.map(s => {
    const origin = locations.get(s.source)
    const name = s.name || (s.engine === CLANKER_ENGINE ? "Clanker-Code" : s.engine) + " · " + s.id.slice(0,8)
    return { ...s, source:origin?.kind ?? "box", sourceId:origin?.id, name,
      ...(s.name && names.get(s.name)>1 ? {label:name+" · "+s.id.slice(-6)} : {}), partial:!!s.partial }
  })
  const divide = split === "session"
  const dimension = dimensions.get(split)
  const focused = focus.length ? " AND session IN (" + placeholders(focus) + ")" : ""
  const scoped = interval + focused
  const leaders = divide && !focus.length ? result.sessions.slice(0,12).map(s => s.id) : []
  // Cap high-cardinality stacks before aggregating bins. A filtered model
  // always appears individually, even if it was previously in Other models.
  if (others[split] && ({provider:providers, engine:engines, model:models})[split].length > 12) {
    const top = db.prepare("SELECT " + dimension + " AS name" + scoped +
      " GROUP BY 1 ORDER BY sum(tokens) DESC, 1 LIMIT 12").all(...params,...focus)
    leaders.push(...top.map(row=>row.name))
  }
  const column = divide ? "session" : dimension
  const selector = leaders.length ? "CASE WHEN " + column + " IN (" + placeholders(leaders) + ") THEN " + column + " END" : column
  const grouped = db.prepare(`SELECT ${sourceSQL} AS source, ` +
    (selector ? selector + " AS series, " : "") + aggregate + scoped +
    " GROUP BY 1" + (selector ? ", series" : ""))
  const series = new Map()
  if (divide) {
    const chosen = new Set(focus.length ? focus : leaders)
    for (const {id, name, label, sourceId} of result.sessions) {
      if (chosen.has(id)) series.set(id, {id, name, sourceId, ...(label && {label})})
    }
    result.bySession = {}
  }
  if (dimensions.has(split)) result.byGroup = {}
  function group(bin, key, name, amount, slot, other=false) {
    const id = split + ":" + key
    if (!series.has(id)) series.set(id, {id,name,slot,other})
    bin.byGroup ??= {}
    add(bin.byGroup[id] ??= totals(),amount)
    add(result.byGroup[id] ??= totals(),amount)
  }
  function addBucket(bin,row) {
    const origin = locations.get(row.source)
    if (!origin) return
    if (divide) {
      const key = row.series ?? "other:" + origin.id
      if (!series.has(key)) series.set(key, {id:key, sourceId:origin.id, name:"Other sessions", other:true})
      bin.bySession ??= {}
      add(bin.bySession[key] ??= totals(),row)
      add(result.bySession[key] ??= totals(),row)
    } else if (split === "machine") {
      group(bin,origin.machineId,origin.machine || "Unknown machine",row)
    } else if (split === "role") {
      group(bin,row.series,row.series ? "Subagents" : "Main agent",row,row.series)
    } else if (split === "total") {
      group(bin,"all","Total",row,0)
    } else if (split === "tokens") {
      const part = (key,name,tokens,slot) => {
        if (tokens>0) group(bin,key,name,{tokens,partial:true},slot)
      }
      if (row.series) {
        part("input","Uncached input",row.input-row.cached-row.write,0)
        part("cached","Cached input",row.cached,2)
        part("write","Cache writes",row.write,3)
        part("output","Output",row.output,1)
      }
      part("unknown","Unclassified",row.series ? row.tokens-row.input-row.output : row.tokens,4)
    } else if (dimension) {
      if (row.series === null) group(bin,"other",others[split],row,undefined,true)
      else group(bin,"value:"+row.series,groupLabel(split,row.series),row)
    }
    add(bin.bySource[origin.id] ??= totals(),row)
    add(result.bySource[origin.id] ??= totals(),row)
    add(bin[origin.kind], row)
    add(result[origin.kind], row)
    add(result.total, row)
  }
  function collect(bin,lo,hi) {
    if (lo>=hi) return
    for (const row of grouped.iterate(...leaders,lo,hi,...args,...focus)) addBucket(bin,row)
  }
  // Aggregate both hidden tails only once each. Keep full-period totals,
  // series and session ordering stable without returning off-screen bins.
  if (viewport.start>start) collect(result.before=empty(), start, viewport.start)
  for (const bin of bins) if (!calendar || bin.start<=now) collect(bin,bin.start,bin.end)
  if (viewport.end<end) collect(empty(),viewport.end,end)
  if (divide) result.sessionSeries = [...series.values()]
  if (result.byGroup) result.groupSeries = [...series.values()].sort((a,b) =>
    Number(a.other)-Number(b.other) || (a.slot??0)-(b.slot??0) ||
    result.byGroup[b.id].tokens-result.byGroup[a.id].tokens || a.id.localeCompare(b.id))
  if (meter) {
    let previous = db.prepare("SELECT deadline FROM readings WHERE meter=? AND at<? ORDER BY at DESC LIMIT 1").get(meter, start)
    const points = db.prepare("SELECT at,used,deadline,estimated FROM readings WHERE meter=? AND at>=? AND at<? ORDER BY at")
    const attributable = ["go","claude","codex"].includes(selected.engine)
    const weightArgs = selected.engine === "go" ? [selected.provider] : [selected.provider,selected.engine]
    // Account totals always use all local activity in the same billing
    // window. A narrower selection leaves the excluded share unallocated.
    const breakdown = divide || split==="machine" || !!dimension && split!=="tokens"
    const breakdownSQL = breakdown ? ", " + (column || "NULL") + " AS part, " +
      "sum(CASE WHEN 1" + filter + focused + " THEN tokens ELSE 0 END) AS included" : ""
    const weightsQuery = attributable && db.prepare(`SELECT ${sourceSQL} AS source, sum(tokens) AS tokens` +
      breakdownSQL + from + "at>? AND at<=? AND provider=?" + (selected.engine==="go" ? "" : " AND engine=?") +
      " GROUP BY 1" + (breakdown ? ", part" : ""))
    const selectedArgs = breakdown ? [...args,...focus] : []
    const attribute = attributable && quotaAttribution((from,to)=>{
      let total = 0
      const weights = [], portions = []
      for (const row of weightsQuery.iterate(...selectedArgs,from,to,...weightArgs)) {
        const origin = locations.get(row.source)
        // Paired history identifies a machine, not its provider account.
        if (!origin?.local || !row.tokens) continue
        total += row.tokens
        if (row.source==="box") continue
        weights.push([origin.id,row.tokens])
        if (!row.included) continue
        let key = divide ? row.part : split==="machine" ? "machine:"+origin.machineId :
          split==="role" ? "role:"+row.part : split+":value:"+row.part
        if (!series.has(key)) key = divide ? "other:"+origin.id : split+":other"
        if (series.has(key)) portions.push([key,row.included])
      }
      return {weights,total,breakdown:portions}
    })
    let pointIndex = 0
    for (const point of points.iterate(meter, start, viewport.end)) {
      if (point.at < viewport.start) {
        if (attribute && split !== "total") attribute(point)
        previous = point
        continue
      }
      while (pointIndex+1<bins.length && point.at>=bins[pointIndex].end) pointIndex++
      const bucket = bins[pointIndex]
      if (previous?.deadline && point.deadline && Math.abs(point.deadline - previous.deadline) > 5000) bucket.reset = true
      bucket.quota = point.used
      bucket.estimated = !!point.estimated
      if (attribute && split !== "total") bucket.quotaSplit = attribute(point)
      previous = point
    }
  }
  return result
}
