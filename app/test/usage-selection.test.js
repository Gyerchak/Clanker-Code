import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { sessionKey, usageArchive } from "../src/context/usagearchive.js"
import { usageBins, usageSeries, usageSourceValue } from "../phone/usagebins.js"

const hour = 3600000, now = Date.UTC(2026, 1, 16, 13)
const keys = ["clanker", "box/a", "box/b"]
function fixture(t) {
  const dir = mkdtempSync(path.join(tmpdir(), "history-"))
  const stores = keys.map(key => usageArchive(dir, key))
  t.after(() => {
    stores.forEach(db => db.close())
    rmSync(dir, {recursive:true, force:true})
  })
  const [app] = stores
  app.peers.rename("Desk")
  app.peers.registerBox("a","River")
  app.peers.registerBox("b","Library")
  const add = (i,id,time,tokens) => stores[i].record({id,engine:"codex", name:"Session " + id, rows:[
    {key:i+"-"+id,time,tokens,input:tokens,model:"sample",provider:"openai",amount:tokens/100},
  ]})
  return {app,add}
}

test("3d uses 72-hour windows and includes live sessions exactly once", t => {
  const {app,add} = fixture(t)
  add(0,"older",now - 72*hour,8)
  add(1,"first",now - 72*hour + 1,10)
  add(2,"live",now,12)
  const current = app.read({range:"3d",bins:72}, now)
  assert.equal(current.end-current.start,72*hour)
  assert.equal(current.bins[0].box.tokens,10)
  assert.equal(current.bins.at(-1).box.tokens,12)
  const prior = app.read({range:"3d",offset:1},now)
  assert.equal(prior.end,current.start)
  assert.equal(prior.total.tokens,8)
})

test("multi-select accepts web and terminal IDs, keeps the picker and counts each selected session once", t => {
  const {app,add} = fixture(t)
  keys.forEach((key,i) => add(i,"shared",now-(i+1)*hour, (i+1)*100))
  const ids = keys.map(k => sessionKey(k,"shared"))
  const query = {range:"3d",split:"session", sessionIds:[ids[0],ids[2],ids[0]]}
  const data = app.read(query,now)
  assert.deepEqual(app.read({...query,sessionIds:query.sessionIds.join(",")},now),data)
  assert.equal(data.total.tokens,400)
  assert.equal(data.sessions.length,3)
  assert.equal(data.total.amount,4)
  assert.deepEqual(data.sessionIds,[ids[0],ids[2]])
  const series = usageSeries(data)
  assert.equal(series.length,2)
  assert.match(series[0].label,/Clanker-Code/)
  assert.match(series[1].label,/Library/)
  assert.notEqual(series[0].color,series[1].color)
  const last = usageBins(data.bins,"tokens",true).at(-1)
  for (const item of series) assert.equal(usageSourceValue(last,item).tokens, usageSourceValue(data,item).tokens)
  const selected = data.sources.filter(s=>s.kind==="box").map(s=>s.id)
  const narrowed = app.read({...query,sourceIds:selected.join(",")},now)
  assert.equal(narrowed.total.tokens,300)
  assert.equal(narrowed.sessions.length,2)
  assert.equal(app.read({sourceIds:selected},now).total.tokens,500)
  assert.equal(app.read({sourceIds:["missing"]},now).total.tokens,0)
  assert.throws(()=>app.read({sessionIds:"invalid"},now), RangeError)
  assert.throws(()=>app.read({sessionIds:Array(81).fill(ids[0])},now), RangeError)
})

test("per-workspace remainders preserve all usage, and a selection can bring any session back", t => {
  const {app,add} = fixture(t)
  for(let n=1;n<=30;n++) add(n%3,String(n),now-n*hour,n)
  for (const range of ["3d","year"]) {
    const query = {range,split:"session",timezone:"Europe/Warsaw",year:2026}
    const data = app.read(query,now)
    const series = usageSeries(data)
    assert.equal(series.filter(s=>s.other).length,3)
    assert.equal(series.filter(s=>!s.other).length,12)
    for (const bin of [data,...data.bins]) {
      const shown = series.reduce((sum,s)=>sum + usageSourceValue(bin,s).tokens,0)
      assert.equal(shown,bin.clanker.tokens+bin.box.tokens)
    }
    const selected = app.read({...query,sessionIds:[sessionKey("box/a","1"),sessionKey("box/b","2")]},now)
    assert.equal(selected.total.tokens,3)
    assert.ok(usageSeries(selected).every(row=>!row.other))
    const empty = app.read({...query,sessionIds:[sessionKey("box/a","absent")]},now)
    assert.equal(empty.total.tokens,0)
    assert.equal(usageSeries(empty).length,0)
  }
})
