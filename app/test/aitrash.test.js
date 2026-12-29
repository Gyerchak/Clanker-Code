import assert from "node:assert/strict"
import { appendFile, mkdtemp, mkdir, readFile, realpath, rm, stat } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { setTimeout as wait } from "node:timers/promises"
import test from "node:test"
import { createTrashSession } from "../src/context/aitrash.js"
import { trashLocations } from "../src/context/aitrash-locations.js"
import { startTrashServer } from "../src/context/aitrash-server.js"

const day=86_400_000
const local={mode:"local",rootIds:["clanker"],categories:["cache","temporary","logs"]}
const prompt={...local,mode:"prompt",prompt:"Suggest old rotated logs"}
async function fixture(t,overrides={}) {
  const dir=await realpath(await mkdtemp(path.join(os.tmpdir(),"clanker-trash-")))
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}))
  const directory=path.join(dir,"reports")
  const root={id:"cache",kind:"clanker",path:dir}
  const groups=[{id:"clanker",kind:"clanker",label:"Clanker-Code",roots:[root]}]
  let clock=Date.now(), scans=0, reviews=0
  const moved=[]
  const items=["a.cache","old.tmp","run.log"].map((file,index)=>({
    path:path.join(dir,file),id:file,rootId:root.id,size:10,mtimeMs:clock-8*day,
    category:local.categories[index],confidence:index===2?"review":"high",reason:"mock",
  }))
  const options={
    directory,groups,model:"mock",now:()=>clock,move:async file=>moved.push(file),
    prepare:async()=>async()=>true,
    scan:async()=>{scans++;return {items,visited:3,skipped:0,truncated:false}},
    review:async()=>{reviews++;return {ids:["run.log","not-an-item"]}},
    ...overrides,
  }
  const session=await createTrashSession(options)
  return {...session,options,dir,directory,moved,items,tick(ms){clock+=ms},counts:()=>[scans,reviews]}
}
async function scan(act,settings=local) {
  let state=await act({action:"scan",settings,confirmed:true})
  for (let i=0;state.phase==="scanning" && i<300;i++) {
    await wait(5)
    state=await act({action:"state"})
  }
  assert.equal(state.phase,"review",state.warning)
  return state.report
}
async function confirm(act,id,selected) {
  const {ticket}=await act({action:"preview",id,selected})
  return {action:"trash",confirmed:true,ticket,id,selected}
}

test("AiTrash requires consent, registered locations, valid age bounds and known types before a scan",async t=>{
  const {act,counts}=await fixture(t)
  assert.equal((await act({action:"state"})).phase,"setup")
  await assert.rejects(act({action:"scan",settings:prompt}),/Confirm/)
  for(const change of [{rootIds:[".."]},{rootIds:[]},{rootIds:["clanker","clanker"]},
    {categories:["install"]},{categories:[]},{minDays:30,maxDays:5},{minDays:1.5,maxDays:9},{prompt:" "}])
    await assert.rejects(act({action:"scan",confirmed:true,settings:{...prompt,...change}}))
  assert.deepEqual(counts(),[0,0])
  const report=await scan(act,prompt)
  assert.deepEqual(counts(),[1,1])
  assert.deepEqual(report.items.filter(i=>i.recommended).map(i=>i.id),["run.log"])
  assert.equal(JSON.parse(await readFile(report.path,"utf8")).settings.prompt,prompt.prompt)
  if (process.getuid) assert.equal((await stat(report.path)).mode&0o077,0)
})

test("AiTrash binds confirmation to the exact selection, expiry and immutable report",async t=>{
  const {act,moved,tick}=await fixture(t)
  const {id,path:file}=await scan(act)
  const selected=["a.cache","old.tmp"]
  const submit=()=>confirm(act,id,selected)
  await assert.rejects(act({action:"preview",id,selected:["../other"]}))
  await assert.rejects(act({action:"preview",id,selected:["a.cache","a.cache"]}))
  await assert.rejects(act({action:"preview",id,selected:[]}))
  await assert.rejects(act({action:"trash",id,selected,confirmed:true}))
  const ticket=await submit()
  await assert.rejects(act({...ticket,confirmed:false}))
  await assert.rejects(act(ticket))
  for (const change of [{selected:["a.cache"]},{selected:[...selected].reverse()},{ticket:"wrong"},{id:"wrong"}])
    await assert.rejects(act({...await submit(),...change}))
  const expired=await submit()
  tick(300_000)
  await assert.rejects(act(expired),/expired/)
  const ready=await submit()
  await appendFile(file," ")
  await assert.rejects(act(ready),/Report changed/)
  assert.equal((await act({action:"reset"})).reports.length,0)
  assert.deepEqual(moved,[])
})

test("AiTrash reopens reports locally, moves just checked IDs once across windows and saves a receipt",async t=>{
  const {act,moved,counts,options,dir}=await fixture(t)
  const {id}=await scan(act,prompt)
  const second=await createTrashSession(options)
  assert.equal((await second.act({action:"open",id})).phase,"review")
  const a=await confirm(act,id,["old.tmp"]), b=await confirm(second.act,id,["run.log"])
  const state=await act({...a,path:"other"})
  assert.equal(state.result.moved,1)
  await assert.rejects(second.act(b),/already submitted/)
  assert.deepEqual(moved,[path.join(dir,"old.tmp")])
  await second.act({action:"reset"})
  assert.deepEqual((await second.act({action:"open",id})).result,state.result)
  assert.deepEqual(counts(),[1,1])
})

test("AiTrash skips stale or inaccessible entries and reports a refused Trash move",async t=>{
  const calls=[]
  const {act}=await fixture(t,{
    prepare:async()=>async item=>{
      if (item.id==="old.tmp") throw Error("unavailable")
      return item.id!=="a.cache"
    },
    move:async file=>{calls.push(path.basename(file));throw Error("refused")},
  })
  const {id,items}=await scan(act)
  const {result}=await act(await confirm(act,id,items.map(i=>i.id)))
  assert.deepEqual([result.moved,result.failed,result.skipped],[0,1,2])
  assert.deepEqual(calls,["run.log"])
})

test("AiTrash respects time filters on reopen and tab closure while rechecking a path",async t=>{
  let active=true
  const {act,moved,tick}=await fixture(t,{allowed:()=>active,prepare:async()=>async()=>{active=false;return true}})
  const {id}=await scan(act,{...local,minDays:7,maxDays:8})
  tick(day)
  assert.equal((await act(await confirm(act,id,["old.tmp"]))).result.skipped,1)
  await act({action:"reset"})
  const report=await scan(act)
  assert.equal((await act(await confirm(act,report.id,["a.cache"]))).result.skipped,1)
  assert.deepEqual(moved,[])
  await assert.rejects(act({action:"state"}),/ended/)
})

test("AiTrash local learning can withhold similar suggestions and can be forgotten",async t=>{
  const {act,counts,directory,options}=await fixture(t)
  const settings={...local,learn:true}
  const initial=await scan(act,settings)
  const suggested=r=>r.items.filter(item=>item.recommended).map(item=>item.id)
  assert.deepEqual(suggested(initial),["a.cache","old.tmp"])
  await act(await confirm(act,initial.id,["a.cache"]))
  assert.doesNotMatch(await readFile(path.join(directory,"choices.json"),"utf8"),/old\.tmp|a\.cache|run\.log|clanker-trash-/)
  const again=await createTrashSession(options)
  assert.deepEqual(suggested(await scan(again.act,settings)),["a.cache"])
  await again.act({action:"reset"})
  assert.equal((await again.act({action:"forget"})).learned,0)
  assert.deepEqual(suggested(await scan(again.act,settings)),["a.cache","old.tmp"])
  assert.deepEqual(counts(),[3,0])
})

test("AiTrash leaves failed reviews unchecked and cancellation discards late results",async t=>{
  const {act}=await fixture(t,{review:async()=>{throw Error("offline")}})
  const result=await scan(act,prompt)
  assert.match(result.warning,/Nothing is selected/)
  assert.ok(result.items.every(item=>!item.recommended))
  const {promise,resolve}=Promise.withResolvers()
  const other=await fixture(t,{scan:()=>promise})
  await other.act({action:"scan",confirmed:true,settings:local})
  await other.act({action:"cancel"})
  resolve({items:other.items})
  await wait(20)
  const ready=await other.act({action:"reset"})
  assert.equal(ready.phase,"setup")
  assert.equal(ready.reports.length,0)
})

test("AiTrash lists distinct drives, protects nested Clanker data, and identifies the active box",async t=>{
  const {dir}=await fixture(t)
  const cacheDir=path.join(dir,"cache"),activeBox=path.join(dir,"desk")
  await mkdir(cacheDir)
  await mkdir(activeBox)
  const boxes=[{dir:activeBox,id:"b",name:"Sample"}]
  const groups=await trashLocations({activeBox,boxes,cacheDir,discover:async()=>[{id:"d",path:dir},{id:"duplicate",path:dir}]})
  assert.deepEqual(groups.map(group=>group.id),["clanker","active","boxes","d"])
  const drive=groups.at(-1).roots[0]
  assert.deepEqual(drive.exclude,[cacheDir,activeBox])
  assert.equal(drive.ino,(await stat(dir)).ino)
})

test("AiTrash loopback API requires its own bearer token, origin and JSON",async t=>{
  const session=await fixture(t)
  const server=await startTrashServer({session,webRoot:path.join(import.meta.dirname,"../web")})
  t.after(()=>server.close())
  const {origin,hash,hostname}=new URL(server.url)
  assert.equal(hostname,"127.0.0.1")
  const post=async headers=>fetch(origin+"/api",{method:"POST",body:'{"action":"state"}',headers:{
    origin,authorization:"Bearer "+hash.slice(1),"content-type":"application/json",...headers}})
  for(const headers of [{origin:"null"},{origin:"https://example.org"},{authorization:""},{'content-type':"text/plain"}])
    assert.equal((await post(headers)).status,403)
  const state=await post({})
  assert.equal(state.headers.get("cache-control"),"no-store")
  assert.equal((await state.json()).phase,"setup")
  assert.equal((await fetch(origin+"/api")).status,404)
  assert.equal((await fetch(origin+"/aitrash.js")).status,200)
  assert.deepEqual(session.counts(),[0,0])
})
