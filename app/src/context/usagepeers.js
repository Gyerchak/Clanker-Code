// A trusted pair exchanges dated accounting rows only. Machine and box
// names are labels. Paths, session titles, prompts and credentials stay local.
import { randomBytes, createHash } from "node:crypto"
import { CLANKER_ENGINE, CLANKER_MODEL_PREFIX, LEGACY_ENGINE, canonicalEngine, canonicalModel } from "./identity.js"
import { hostname } from "node:os"

const batch = 512
const idPattern = /^[a-f0-9]{32}$/
// V1 peers without clankerIds still require the original source code. The
// same spelling is part of the pre-existing session and event hash inputs.
export const legacyCode = code => code === CLANKER_ENGINE ? LEGACY_ENGINE : code
export const legacyKey = key => typeof key === "string" && key.startsWith(CLANKER_MODEL_PREFIX)
  ? LEGACY_ENGINE + key.slice(CLANKER_ENGINE.length) : key
const validSource = code => canonicalEngine(code) === CLANKER_ENGINE || /^box(?:\/[a-zA-Z0-9_-]{1,96})?$/.test(code)
const valid = n => Number.isSafeInteger(n) && n >= 0
const clean = (s, max=80) => typeof s === "string" ? s.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, " ").trim().slice(0,max) : ""
const digest = s => createHash("sha256").update(s).digest("hex").slice(0,32)
const localLabel = code => code === CLANKER_ENGINE ? "Clanker-Code" : code === "box" ? "Earlier boxes" : "Box"
const kind = code => code === CLANKER_ENGINE ? CLANKER_ENGINE : "box"
const fail = () => { throw new RangeError("Invalid usage history page") }

export function usagePeers(db, transaction) {
  db.exec(`CREATE TABLE IF NOT EXISTS history_machine (slot INTEGER PRIMARY KEY, id TEXT NOT NULL, label TEXT);
    CREATE TABLE IF NOT EXISTS history_origin (session_id TEXT PRIMARY KEY, code TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS history_boxes (code TEXT PRIMARY KEY, label TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS history_peers (id TEXT PRIMARY KEY, label TEXT NOT NULL, cursor INTEGER NOT NULL, updated INTEGER);
    CREATE TABLE IF NOT EXISTS history_targets (address TEXT PRIMARY KEY, target TEXT, next INTEGER, success INTEGER, detail TEXT);
    CREATE TABLE IF NOT EXISTS peer_sources (machine TEXT, code TEXT, label TEXT NOT NULL, PRIMARY KEY(machine,code));`)
  db.prepare("INSERT OR IGNORE INTO history_machine VALUES (1,?,NULL)").run(randomBytes(16).toString("hex"))
  // Keep the original sessions.source values readable by other running
  // windows while they wait for their own live update.
  const link = db.prepare("INSERT OR IGNORE INTO history_origin VALUES (?,?)")
  function attribute(session,code) {
    if (code !== CLANKER_ENGINE && code !== "box") link.run(session,code)
  }
  const getMachine = db.prepare("SELECT id,label FROM history_machine WHERE slot=1")
  function machine() {
    const {id,label} = getMachine.get()
    return {id, name:label || clean(hostname()) || "Computer " + id.slice(0,6)}
  }
  function rename(name) {
    const label = clean(name)
    if (!label) throw new RangeError("Choose a name for this computer")
    db.prepare("UPDATE history_machine SET label=? WHERE slot=1").run(label)
  }
  const register = db.prepare(`INSERT INTO history_boxes VALUES (?,?) ON CONFLICT(code)
    DO UPDATE SET label=excluded.label WHERE excluded.label!=label`)
  function registerBox(id,name) {
    const code = "box/" + id
    if (validSource(code) && clean(name)) register.run(code,clean(name))
  }
  function localSources() {
    const sources = new Map([[CLANKER_ENGINE,"Clanker-Code"]])
    for (const {source} of db.prepare("SELECT DISTINCT coalesce(o.code,s.source) AS source FROM sessions s LEFT JOIN history_origin o ON o.session_id=s.id WHERE o.code IS NULL OR o.code NOT LIKE 'peer:%'").iterate())
      if (validSource(source)) sources.set(canonicalEngine(source),localLabel(canonicalEngine(source)))
    for (const {code,label} of db.prepare("SELECT * FROM history_boxes ORDER BY code").iterate()) sources.set(code,label)
    return Array.from(sources, ([code,name])=>({code,name}))
  }
  function locations() {
    const home = machine()
    const rows = new Map()
    const put = (id,machine,code,name,local) => {
      code = canonicalEngine(code)
      if (code === CLANKER_ENGINE) name = localLabel(code)
      const key = local ? code : "peer:"+id+":"+code
      rows.set(key, {id:id+":"+code,name,kind:kind(code),machineId:id,machine,local})
    }
    for (const {code,name} of localSources()) put(home.id,home.name,code,name,true)
    for (const row of db.prepare(`SELECT p.id,p.label AS machine,s.code,s.label AS name
      FROM history_peers p JOIN peer_sources s ON s.machine=p.id ORDER BY p.id,s.code`).iterate())
      put(row.id,row.machine,row.code,row.name,false)
    return rows
  }

  // Pay for the change index only on installations which actually sync.
  // Updates to old requests get fresh sequence numbers, so corrections
  // are sent even if they precede the previous sync by several months.
  let ready = false
  function journal() {
    if (ready) return
    transaction(() => {
      if (db.prepare("SELECT 1 FROM sqlite_schema WHERE name='history_changes'").get()) return
      db.exec(`CREATE TABLE history_changes (seq INTEGER PRIMARY KEY AUTOINCREMENT, event TEXT UNIQUE);
        INSERT INTO history_changes(event) SELECT event FROM activity WHERE length(event)=32 ORDER BY rowid;
        CREATE TRIGGER history_insert AFTER INSERT ON activity WHEN length(NEW.event)=32 BEGIN
          INSERT INTO history_changes(event) VALUES(NEW.event);
        END;
        CREATE TRIGGER history_update AFTER UPDATE ON activity WHEN length(NEW.event)=32 BEGIN
          DELETE FROM history_changes WHERE event=OLD.event;
          INSERT INTO history_changes(event) VALUES(NEW.event);
        END;`)
    })
    ready = true
  }
  const last = db.prepare("SELECT cursor FROM history_peers WHERE id=?")
  function cursor(id) {
    if (!idPattern.test(id) || id === machine().id) throw new RangeError("Select a different Clanker-Code computer")
    return last.get(id)?.cursor ?? 0
  }
  function page(after, clankerIds=true) {
    if (!valid(after)) fail()
    journal()
    const rows = db.prepare(`SELECT c.seq,a.event,a.session,coalesce(o.code,s.source) AS source,s.engine,a.at,a.provider,a.model,
      a.tokens,a.input,a.output,a.cached,a.written,a.child,a.amount,a.partial
      FROM history_changes c JOIN activity a ON a.event=c.event JOIN sessions s ON s.id=a.session LEFT JOIN history_origin o ON o.session_id=s.id
      WHERE c.seq>? ORDER BY c.seq LIMIT ?`).all(after,batch + 1)
    const more = rows.length > batch
    if (more) rows.pop()
    const code = clankerIds ? canonicalEngine : legacyCode
    const sources = localSources().map(s => ({...s,code:code(s.code)}))
    for (const row of rows) {
      row.source = code(row.source)
      row.engine = code(row.engine)
      row.model = clankerIds ? canonicalModel(row.model) : legacyKey(row.model)
    }
    return {version:1,machine:machine(),sources,after,more,rows}
  }

  function ingest(packet) {
    const id = packet?.machine?.id, name = clean(packet?.machine?.name)
    if (!packet || packet.version !== 1 || typeof id !== "string" || !idPattern.test(id) || !name ||
      !valid(packet.after) || !Array.isArray(packet.rows) || packet.rows.length > batch ||
      !Array.isArray(packet.sources) || packet.sources.length > 4096) fail()
    const codes = new Map()
    for (const s of packet.sources) {
      if (typeof s?.code !== "string" || !validSource(s.code) || !clean(s.name) || codes.has(canonicalEngine(s.code))) fail()
      codes.set(canonicalEngine(s.code),clean(s.name))
    }
    let previous = packet.after
    for (const row of packet.rows) {
      if (!row || !valid(row.seq) || row.seq <= previous || !codes.has(canonicalEngine(row.source)) ||
        typeof row.event !== "string" || !idPattern.test(row.event) ||
        typeof row.session !== "string" || !idPattern.test(row.session) ||
        !valid(row.at) || !row.at || row.at > Date.now()+60000 ||
        ![row.tokens,row.input,row.output,row.cached,row.written].every(n=>valid(n) && n <= 1e12) ||
        ![0,1].includes(row.child) || ![0,1].includes(row.partial) ||
        (row.amount !== null && (!Number.isFinite(row.amount) || row.amount<0 || row.amount>1e10)) ||
        !clean(row.engine) || typeof row.model !== "string" || typeof row.provider !== "string") fail()
      previous = row.seq
    }
    let imported = 0
    transaction(() => {
      const latest = cursor(id)
      if (packet.after > latest) throw new RangeError("Usage sync is missing a page. Reconnect to retry.")
      db.prepare(`INSERT OR REPLACE INTO history_peers VALUES(?,?,?,?)`).run(id,name,Math.max(latest,previous),Date.now())
      const location = db.prepare("INSERT OR REPLACE INTO peer_sources VALUES (?,?,?)")
      for (const [code,label] of codes) location.run(id,code,label)
      const session = db.prepare("INSERT OR IGNORE INTO sessions VALUES (?,?,?,'')")
      const activity = db.prepare("INSERT OR REPLACE INTO activity VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
      for (const r of packet.rows) {
        if (r.seq <= latest) continue
        const source = canonicalEngine(r.source)
        const sid = digest("peer:"+id+":"+legacyCode(source)+":"+r.session)
        session.run(sid,kind(source),canonicalEngine(clean(r.engine,40)))
        attribute(sid,"peer:"+id+":"+source)
        // Prefix all imported IDs. They cannot overwrite or be exported
        // as local rows, even if a peer sends an identical native ID.
        activity.run(id+":"+r.event,sid,r.at,clean(r.provider,100),canonicalModel(clean(r.model,180)),
          r.tokens,r.input,r.output,r.cached,r.written,r.child,r.amount,r.partial)
        imported++
      }
    })
    return imported
  }
  // Share retry times across the main application, boxes and multiple windows.
  function claim(address,force) {
    const now = Date.now()
    const result=db.prepare(`INSERT INTO history_targets (address,next) VALUES (?,?)
      ON CONFLICT(address) DO UPDATE SET next=excluded.next
      WHERE history_targets.next<=? OR history_targets.next>? OR ?`).run(address,now+120000,now,now+180000,Number(!!force))
    return result.changes===1
  }
  function status(address) {return db.prepare("SELECT target,next,success,detail FROM history_targets WHERE address=?").get(address)}
  function forgetTarget(address) {db.prepare("DELETE FROM history_targets WHERE address=?").run(address)}
  function complete(address,result,error) {
    const now=Date.now()
    const detail = result ? "↑ " + result.sent + "  ↓ " + result.received + (result.more ? " · more pending" : "") : error
    db.prepare(`UPDATE history_targets SET target=coalesce(?,target),next=?,success=coalesce(?,success),detail=?
      WHERE address=?`).run(result?.target ?? null,now + (result?.more ? 0 : 55000),result ? now : null,detail,address)
  }
  return {machine,rename,registerBox,locations,page,cursor,ingest,claim,complete,status,forgetTarget,attribute}
}
