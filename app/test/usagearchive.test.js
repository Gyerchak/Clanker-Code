import { createHash } from "node:crypto"
import { DatabaseSync } from "node:sqlite"
import test from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { usageArchive, sessionKey } from "../src/context/usagearchive.js"
import { usageBins } from "../phone/usagebins.js"
import { importUsage, savedUsageSessions } from "../src/context/usageimport.js"

const minute = 60000
const now = Date.UTC(2025, 11, 12, 12)
function fixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "clanker-usage-"))
  const app = usageArchive(dir, "clanker"), box = usageArchive(dir, "box")
  t.after(() => {
    app.close()
    box.close()
    rmSync(dir, { recursive: true, force: true })
  })
  return { dir, app, box }
}
function row(key, time, overrides) {
  return { key, time, model: "test", provider: "openai", input: 80, output: 20, tokens: 100, cached: 30, amount: 0.125, ...overrides }
}
const window = (observedAt, utilization, extra) => ({ primary: true, windowMinutes: 300, observedAt, utilization, resetsAt: now + 600000, ...extra })

test("separate windows merge actual requests by stable id and preserve manual session names", t => {
  const { dir, app, box } = fixture(t)
  const a = { id: "thread", name: "Build menus", engine: "codex", rows: [
    row("start", now - 90000), row("request", now - 1000, { child: true, output: 0, tokens: 80, partial: true, amount: undefined }),
  ] }
  app.record(a)
  app.rename("thread", "New menus")
  app.record(a)
  box.record({ ...a, name: "Other session", rows: [a.rows[0], row("other", now - 75000, { write: 3 })] })
  app.record({ ...a, rows: [a.rows[0], row("request", now - 900, { child: true })] })
  const reopen = usageArchive(dir, "clanker")
  try {
    reopen.record(a)
    const result = reopen.read({}, now)
    assert.deepEqual(result.sessions.map(s => [s.name, s.source, s.tokens]), [["New menus","clanker",200],["Other session","box",100]])
    assert.equal(result.total.amount, .375)
    assert.equal(result.total.subTokens, 100)
    assert.equal(result.total.cached, 90)
    assert.equal(result.total.write, 3)
    assert.equal(result.total.partial, false)
    const id = sessionKey("box","thread")
    assert.equal(reopen.read({session:id},now).total.tokens, 100)
    assert.equal(reopen.read({session:id,source:"clanker"},now).total.tokens, 0)
    assert.equal(reopen.read({source:"box"},now).sessions.length, 1)
    if (process.platform !== "win32") assert.equal(statSync(path.join(dir,"usage-history.sqlite")).mode & 0o777, 0o600)
  } finally { reopen.close() }
})

test("quota belongs to the account, preserves gaps, exact observations, resets and separate billing routes", t => {
  const { app, box } = fixture(t)
  const a = now - 51*minute, b = now - 31*minute
  app.observe("codex", window(a, 61, {resetsAt:b}))
  box.observe("codex", window(a, 60.84, {resetsAt:b}))
  app.observe("codex", window(b, 3, { estimated: true }))
  app.observe("codex", window(now, 23.29))
  box.observe("codex", window(now, 23.7, { estimated: true }))
  app.observe("claude", window(now, 57), "week")
  app.record({id:"native",engine:"codex",rows:[row("one",now)]})
  box.record({id:"paid",engine:"clanker",rows:[row("two",now)]})
  const query = {meter:"codex/300", range:"1h", bins:"6"}
  const data = app.read(query, now)
  assert.deepEqual(data.bins.map(b=>b.quota),[60.84,null,3,null,null,23.29])
  assert.equal(data.bins[2].reset,true)
  assert.equal(data.bins[2].estimated,true)
  assert.equal(data.bins[5].estimated,false)
  assert.equal(data.total.tokens,100)
  assert.equal(app.read({},now).total.tokens,200)
  const filtered = box.read({...query,source:"box"},now)
  assert.equal(filtered.total.tokens,0)
  assert.equal(filtered.bins[5].quota,23.29)
  assert.equal(filtered.meters.length,2)
})

test("selected times use adjacent half-open intervals and bounded graph resolution", t => {
  const {app} = fixture(t)
  const times = [-61,-60,-59,-30,-1,0].map(offset=>now+offset*minute)
  app.record({id:"a",engine:"codex",rows: times.map((at,i)=>row(String(i),at))})
  const q = {range:"custom",from:String(times[1]),to:String(now),bins:6}
  const page = app.read(q,now)
  assert.equal(page.total.tokens,400)
  assert.deepEqual(page.bins.map(b=>b.clanker.tokens), [200,0,0,100,0,100])
  assert.equal(app.read({...q, offset:"1"}, now).total.tokens,100)
  assert.equal(app.read({range:"all",bins:99999},now).bins.length,120)
  assert.equal(app.read({range:"all"},now).total.tokens,600)
  assert.throws(()=>app.read({...q,to:"not a date"},now),RangeError)
  for(const [range,hours] of [["1h",1],["5h",5],["24h",24],["7d",168],["30d",720]]) {
    const data=app.read({range},now)
    assert.equal(data.end-data.start,hours*3600000)
    assert.equal(data.bins.at(-1).end,data.end)
  }
})

test("one-time import uses only owned metadata, ignores undated totals and never archives prompt bodies", async t => {
  const {app,dir} = fixture(t)
  const folder=path.join(dir,"harness-chats")
  mkdirSync(folder)
  const saved = {version:1,id:"test",engine:"codex",cwd:dir,messages:[{text:"PRIVATE BODY"}]}
  writeFileSync(path.join(folder,"test.json"),JSON.stringify(saved))
  writeFileSync(path.join(folder,"other.json"),JSON.stringify(saved))
  writeFileSync(path.join(folder,"legacy.json"),"[]")
  assert.equal((await savedUsageSessions(dir)).size,1)
  let calls=0
  const run=()=>importUsage(dir,app,{harnessTitles:{test:"Build sidebar"}},async(id,cwd,engine,model,resolve,pending,activity,report)=>{
    calls++
    assert.equal(resolve(id),engine)
    report({id,engine,rows:[row("zero",0),row("one",now,{text:"PRIVATE BODY"})],meters:[window(now,25)]})
  })
  await run()
  await run()
  assert.equal(calls,1)
  const result=app.read({range:"all",meter:"codex/300"},now)
  assert.equal(result.sessions[0].name,"Build sidebar")
  assert.equal(result.total.tokens,100)
  assert.equal(result.bins.at(-1).quota,25)
  assert.equal(JSON.stringify(result).includes("PRIVATE BODY"),false)
  for (const suffix of ["","-wal"]) assert.equal(readFileSync(path.join(dir,"usage-history.sqlite"+suffix)).includes("PRIVATE BODY"),false)
})

test("meter histories stay distinct and a redacted label never exposes a token", t => {
  const {app} = fixture(t)
  app.observe("go", window(now,18),"weekly")
  app.observe("claude", window(now,21),"model/Fable")
  app.observe("codex", window(now,31,{windowMinutes:10080}))
  app.observe("codex", window(now,36))
  app.record({id:"local",engine:"clanker",name:"API key: PRIVATE_PLACEHOLDER",rows:[row("a",now,{provider:"opencode-go"})]})
  app.record({id:"claude",engine:"claude",name:"Package the model\nPRIVATE_PLACEHOLDER",rows:[row("b",now,{provider:"anthropic"})]})
  const data = app.read({},now)
  assert.equal(data.meters.length,4)
  assert.ok(!JSON.stringify(data).includes("PRIVATE_PLACEHOLDER"))
  assert.equal(app.read({meter:"go/weekly"},now).bins.at(-1).quota,18)
  assert.equal(app.read({meter:"go/weekly"},now).total.tokens,100)
  assert.equal(app.read({meter:"claude/model/Fable"},now).bins.at(-1).quota,21)
  assert.equal(app.read({meter:"codex/10080"},now).bins.at(-1).quota,31)
  assert.equal(app.read({meter:"codex/300"},now).bins.at(-1).quota,36)
})

test("provider, harness and model filter requests before grouping sessions, totals and bars", t => {
  const { app, box } = fixture(t)
  app.record({ id: "mixed", engine: "clanker", rows: [
    row("first", now - 61 * minute, { provider: "local", model: "small" }),
    row("second", now - minute, { provider: "local", model: "large", child: true }),
    row("third", now, { model: "large", amount: undefined }),
  ] })
  box.record({ id: "more", engine: "opencode", rows: [
    row("fourth", now, { provider: "local", model: "small" }),
  ] })
  app.observe("claude", window(now, 15), "week")
  const query = { range: "1h", provider: "local" }
  const data = app.read(query, now)
  assert.deepEqual(data.providers, ["anthropic", "local", "openai"])
  assert.deepEqual(data.engines, ["clanker", "opencode"])
  assert.deepEqual(data.models, ["large", "small"])
  assert.deepEqual(data.meters, [])
  assert.equal(data.earliest, now - 61 * minute)
  assert.equal(data.total.tokens, 200)
  assert.equal(data.total.subTokens, 100)
  assert.equal(data.total.amount, .25)
  assert.equal(data.total.partial, false)
  assert.deepEqual(data.sessions.map(s => [s.engine, s.tokens, s.last]),
    [["opencode", 100, now], ["clanker", 100, now - minute]])
  assert.equal(data.bins.at(-1).box.tokens, 100)
  assert.equal(data.bins.at(-1).clanker.tokens, 100)
  assert.equal(app.read({ ...query, source: "box" }, now).total.tokens, 100)
  assert.equal(app.read({ ...query, session: sessionKey("clanker", "mixed") }, now).total.tokens, 100)
  assert.equal(app.read({ ...query, engine: "clanker", model: "small" }, now).total.tokens, 0)
  assert.deepEqual(app.read({ ...query, engine: "opencode" }, now).models, ["small"])
  assert.equal(app.read({ ...query, model: "large" }, now).total.tokens, 100)
  assert.equal(app.read({ ...query, offset: 1 }, now).total.tokens, 100)
  assert.equal(app.read({ ...query, provider: "" }, now).total.tokens, 300)
  assert.equal(app.read({ ...query, provider: "local' OR 1=1" }, now).total.tokens, 0)
})

test("provider selection spans billing routes, while quota stays specific to a compatible account", t => {
  const { app } = fixture(t)
  app.observe("codex", window(now, 41))
  app.observe("go", window(now, 77), "weekly")
  app.record({ id: "native", engine: "codex", rows: [row("native", now)] })
  app.record({ id: "api", engine: "clanker", rows: [row("api", now)] })
  const query = { provider: "openai" }
  const data = app.read(query, now)
  assert.deepEqual(data.meters.map(m => m.id), ["codex/300"])
  assert.equal(data.total.tokens, 200)
  assert.equal(data.bins.at(-1).quota, null)
  const plan = { ...query, meter: "codex/300" }
  assert.equal(app.read(plan, now).total.tokens, 100)
  assert.equal(app.read(plan, now).bins.at(-1).quota, 41)
  for (const patch of [{ engine: "clanker" }, { model: "test" }, { provider: "opencode-go" }]) {
    const filtered = app.read({ ...plan, ...patch }, now)
    assert.equal(filtered.meter, "")
    assert.equal(filtered.bins.at(-1).quota, null)
  }
})

test("cumulative activity carries each source and incomplete prices across empty intervals", t => {
  const { app, box } = fixture(t)
  const at = i => now - (6 - i) * 10 * minute
  app.record({ id: "desktop", engine: "codex", rows: [
    row("before", at(-1)), row("unknown", at(1), { amount: undefined }),
    row("paid", at(3)), row("after", at(6)),
  ] })
  box.record({ id: "sandbox", engine: "codex", rows: [
    row("free", at(0), { amount: 0 }), row("box", at(2), { amount: .5, tokens: 200 }),
  ] })
  app.observe("codex", window(at(1), 50, { resetsAt: at(4) }))
  app.observe("codex", window(at(4), 2))
  const query = { range: "custom", from: at(0), to: now, bins: 6, meter: "codex/300" }
  const data = app.read(query, now)
  const original = structuredClone(data.bins)
  const bins = usageBins(data.bins, "amount", true)
  assert.deepEqual(bins.map(b => b.clanker.amount), [0, 0, 0, .125, .125, .125])
  assert.deepEqual(bins.map(b => b.clanker.partial), [false, true, true, true, true, true])
  assert.deepEqual(bins.map(b => b.box.amount), [0, 0, .5, .5, .5, .5])
  assert.ok(bins.every(b => !b.box.partial))
  assert.deepEqual(bins.map(b => b.box.tokens), [100, 100, 300, 300, 300, 300])
  assert.deepEqual(bins.map(b => b.clanker.tokens), [0, 100, 100, 200, 200, 200])
  assert.deepEqual(bins.map(b => b.quota), [null, 50, null, null, 2, null])
  assert.equal(bins[4].reset, true)
  assert.deepEqual(bins.map(b => [b.start, b.end]), data.bins.map(b => [b.start, b.end]))
  assert.equal(usageBins(data.bins, "quota", true), data.bins)
  assert.equal(usageBins(data.bins, "tokens", false), data.bins)
  assert.deepEqual(data.bins, original)
  const previous = app.read({ ...query, offset: 1 }, now)
  assert.deepEqual(usageBins(previous.bins, "tokens", true).map(b => b.clanker.tokens), [0, 0, 0, 0, 0, 100])
})

test("running totals are scoped to provider, harness, model, source and focused session", t => {
  const { app, box } = fixture(t)
  const time = now - minute
  app.record({ id: "first", engine: "clanker", rows: [
    row("one", time), row("two", time, { provider: "local" }), row("three", time, { model: "other" }),
  ] })
  app.record({ id: "second", engine: "codex", rows: [row("four", time)] })
  box.record({ id: "third", engine: "clanker", rows: [row("five", time)] })
  const scoped = { provider: "openai", engine: "clanker", model: "test" }
  for (const [filters, desktop, sandbox] of [
    [{}, 400, 100], [{ provider: "openai" }, 300, 100], [{ engine: "codex" }, 100, 0],
    [scoped, 100, 100], [{ ...scoped, source: "box" }, 0, 100],
    [{ ...scoped, session: sessionKey("clanker", "first") }, 100, 0], [{ provider: "missing" }, 0, 0],
  ]) {
    const data = app.read({ ...filters, range: "1h", bins: 6 }, now)
    const last = usageBins(data.bins, "tokens", true).at(-1)
    assert.deepEqual([last.clanker.tokens, last.box.tokens], [desktop, sandbox])
    assert.equal(last.clanker.amount + last.box.amount, data.total.amount)
    assert.equal(last.clanker.tokens + last.box.tokens, data.total.tokens)
    if (filters.session) assert.equal(data.sessions.length, 2)
  }
})

test("cached date ranges retain accounting, filters and labels only at the same database revision", t => {
  const {app,box} = fixture(t)
  const range = {range:"custom",from:now-minute,to:now+minute}
  app.record({id:"local",engine:"codex",rows:[row("local",now)]})
  const first = app.read(range,now)
  first.total.tokens = 0
  first.sessions[0].name = "Modified in caller"
  assert.equal(app.read(range,now+1).total.tokens,100)
  assert.notEqual(app.read(range,now+1).sessions[0].name,first.sessions[0].name)
  assert.equal(app.read({...range,model:"another"},now).total.tokens,0)
  assert.equal(app.read({...range,sourceIds:[first.sources[0].id]},now).total.tokens,100)
  assert.throws(() => app.read({...range,sourceIds:["bad source"]},now),RangeError)

  app.rename("local","Renamed locally")
  assert.equal(app.read(range,now).sessions[0].name,"Renamed locally")
  box.record({id:"box",engine:"codex",rows:[row("remote window",now,{model:"elsewhere"})]})
  const changed = app.read(range,now)
  assert.equal(changed.total.tokens,200)
  assert.ok(changed.models.includes("elsewhere"))
  box.peers.rename("Renamed on the other connection")
  assert.equal(app.read(range,now).sources[0].machine,"Renamed on the other connection")
})

test("calendar cache changes at local midnight and its current year boundary", t => {
  const {app} = fixture(t)
  const midnight = Date.UTC(2025,11,31,23)
  app.record({id:"future",engine:"codex",rows:[row("first of January",midnight)]})
  const query = {range:"year",year:2026,timezone:"Europe/Warsaw"}
  assert.equal(app.read(query,midnight-1).total.tokens,0)
  assert.equal(app.read(query,midnight-1).currentYear,2025)
  assert.equal(app.read(query,midnight).total.tokens,100)
  assert.equal(app.read(query,midnight).currentYear,2026)
  assert.equal(app.read(query,midnight-1).total.tokens,0)
})

test("old session headers, archive hashes and filters merge with current Clanker-Code usage", async t => {
  const {app,dir,box} = fixture(t)
  const folder = path.join(dir,"harness-chats")
  mkdirSync(folder)
  writeFileSync(path.join(folder,"old.json"), JSON.stringify({version:1,id:"old",engine:"acode",cwd:dir,messages:[]}))
  assert.equal((await savedUsageSessions(dir)).get("old").engine,"clanker")

  const digest = key => createHash("sha256").update(key).digest("hex").slice(0,32)
  const sid = digest("acode/old")
  const db = new DatabaseSync(path.join(dir,"usage-history.sqlite"))
  try {
    db.prepare("INSERT INTO sessions VALUES (?,'acode','acode','Prior title')").run(sid)
    db.prepare("INSERT INTO imports VALUES (?,123)").run(sid)
    db.prepare("INSERT INTO activity VALUES (?,?,?,'openai','acode/local/test',100,80,20,30,0,0,0.125,0)")
      .run(digest("acode/turn/0"),sid,now)
  } finally { db.close() }

  assert.equal(app.indexed("old",123),true)
  app.record({id:"old",engine:"clanker",rows:[row("clanker/turn/0",now,{model:"clanker/local/test"})]})
  app.record({id:"new",engine:"clanker",rows:[row("clanker/turn/1",now,{model:"clanker/local/test"})]})
  box.record({id:"other",engine:"codex",rows:[row("other",now)]})
  const machine = app.peers.machine().id
  for (const id of ["acode","clanker"]) {
    const data = app.read({source:id,sourceIds:[machine+":"+id],engine:id,model:id+"/local/test",split:"model"},now)
    assert.equal(data.total.tokens,200)
    assert.deepEqual(data.groupSeries.map(s=>s.name),["Clanker-Code/local/test"])
    assert.equal(data.sessions.find(s=>s.id===sid).name,"Prior title")
    assert.doesNotMatch(JSON.stringify(data),/acode/)
  }
  assert.equal(app.read({},now).total.tokens,300)
  assert.doesNotMatch(JSON.stringify(app.peers.page(0)),/acode/)
})
