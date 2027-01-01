import assert from "node:assert/strict"
import {test} from "node:test"
import {mkdtempSync, rmSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {usageArchive} from "../src/context/usagearchive.js"
import {calendarYear, quotaAttribution} from "../src/context/usagecalendar.js"
import {calendarCells, quotaSources} from "../phone/usagebins.js"

const now = Date.UTC(2024,11,30,12)
const minute = 60000
function archives(t) {
  const dir=mkdtempSync(join(tmpdir(),"usage-calendar-"))
  const app=usageArchive(dir,"clanker"), box=usageArchive(dir,"box/studio")
  const unknown=usageArchive(dir,"box"), peer=usageArchive(join(dir,"paired"),"clanker")
  box.peers.registerBox("studio","Studio")
  t.after(()=>{for(const store of [app,box,unknown,peer]) store.close(); rmSync(dir,{recursive:true,force:true})})
  return {app,box,unknown,peer}
}
function record(archive,key,time,tokens,engine="codex") {
  archive.record({id:key,engine, rows:[{key,time,tokens,model:"fixture",provider:"openai",input:tokens,amount:0.1}]})
}

test("daily calendar preserves leap day, DST boundaries, and source filters",t=>{
  const calendar=calendarYear(2024,"Europe/Warsaw",now)
  assert.equal(calendar.dates.length,366)
  assert.equal(calendar.edges.length,367)
  assert.ok(calendar.dates.includes("2024-02-29"))
  const spring=calendar.dates.indexOf("2024-03-31"), autumn=calendar.dates.indexOf("2024-10-27")
  assert.equal((calendar.edges[spring+1]-calendar.edges[spring])/3600000,23)
  assert.equal((calendar.edges[autumn+1]-calendar.edges[autumn])/3600000,25)
  assert.throws(()=>calendarYear(2024,"not-a-timezone",now),/time zone/)
  const {app,box}=archives(t)
  record(app,"before",calendar.edges[spring+1]-1,80)
  record(box,"after",calendar.edges[spring+1],20)
  const q={range:"year",year:2024,timezone:"Europe/Warsaw"}
  const result=app.read(q,now)
  assert.equal(result.year,2024)
  assert.equal(result.timezone,"Europe/Warsaw")
  assert.equal(result.total.tokens,100)
  assert.equal(result.bins[spring].clanker.tokens,80)
  assert.equal(result.bins[spring+1].box.tokens,20)
  assert.equal(app.read({...q,source:"box"},now).bins[spring].clanker.tokens,0)
  assert.equal(calendarCells(result.bins,"tokens")[spring].day,0)
  assert.equal(calendarCells(result.bins,"tokens")[spring].level,4)
})

test("shared account attribution excludes peers and unrelated billing, and never doubles reported usage",t=>{
  const {app,box,unknown,peer}=archives(t)
  const base=now-55*minute
  record(app,"local",base+5*minute,25)
  record(box,"named box",base+6*minute,75)
  record(unknown,"legacy",base+7*minute,100)
  record(app,"paid",base+8*minute,1000,"clanker")
  record(peer,"paired",base+9*minute,1000)
  app.peers.ingest(peer.peers.page(0))
  const point=(at,utilization,resetsAt)=>app.observe("codex",{primary:true,windowMinutes:300,observedAt:at,utilization,resetsAt})
  point(base,10,now+minute)
  point(base+20*minute,30,now+minute)
  point(base+40*minute,3,now+300*minute)
  const q={range:"1h",meter:"codex/300",bins:12}
  const history=app.read(q,base+25*minute)
  const bin=history.bins.findLast(bin=>bin.quota!=null)
  const portions=quotaSources(history,bin)
  assert.equal(bin.quota,30)
  assert.equal(bin.quotaSplit.unallocated,20)
  assert.equal(portions.find(source=>source.kind==="clanker")?.value,2.5)
  assert.equal(portions.find(source=>source.name==="Studio")?.value,7.5)
  assert.ok(portions.every(source=>source.local!==false))
  assert.equal(portions.reduce((sum,source)=>sum+source.value,0),30)
  const scoped=app.read({...q,source:"box"},base+25*minute)
  assert.deepEqual(scoped.bins.findLast(bin=>bin.quota!=null).quotaSplit,bin.quotaSplit)
  const reset=app.read(q,now).bins.findLast(bin=>bin.quota!=null)
  assert.equal(reset.reset,true)
  assert.deepEqual(reset.quotaSplit,{bySource:{},unallocated:3})
})

test("quota corrections and uncertain readings remain unallocated",()=>{
  const split=quotaAttribution(()=>({weights:[["a",100]],total:100}))
  assert.deepEqual(split({at:1,used:5,deadline:50000,estimated:0}),{bySource:{},unallocated:5})
  assert.deepEqual(split({at:2,used:10,deadline:50000,estimated:1}),{bySource:{},unallocated:10})
  assert.deepEqual(split({at:3,used:12,deadline:50000,estimated:0}),{bySource:{},unallocated:12})
  assert.deepEqual(split({at:4,used:20,deadline:50000,estimated:0}),{bySource:{a:8},unallocated:12})
  assert.deepEqual(split({at:5,used:11,deadline:50000,estimated:0}),{bySource:{},unallocated:11})
})
