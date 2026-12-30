import test from "node:test"
import assert from "node:assert/strict"
import {autoInterval,updateScheduler,maintenancePrompt,readyForMaintenance,updateMode,eligibleUpdates} from "../src/context/dev-update.js"
const session=()=>({store:{sessionID:"one",status:"idle",ready:true},draft:{text:""},waitingItems:()=>[]})
const completed=(session,id="turn-1")=>({session,id,type:"prompt.completed"})

test("manual is quiet, per-prompt checks require distinct successful completions and Auto respects its interval",async()=>{
  let t=1000,mode=updateMode()
  const origin=session(),other=session(),visits=[],results=[]
  const loop=updateScheduler({readMode:()=>mode,now:()=>t,
    inspect:async(s,signal,reason)=>{visits.push(reason);return [reason]},
    report:rows=>results.push(...rows),failed:assert.fail})
  assert.equal(mode,"manual")
  assert.equal(updateMode("unrecognized"),"manual")
  await loop.event(completed(origin));await loop.tick(origin)
  assert.deepEqual(visits,[])
  mode="task"
  await loop.event({type:"idle",session:origin})
  await loop.event({type:"sent",session:origin})
  await loop.event(completed(origin,"ok"));await loop.event(completed(origin,"ok"))
  await loop.event(completed(origin,"second"))
  await loop.event(completed(other,"second"))
  assert.deepEqual(visits,["task","task","task"])
  mode="auto"
  await loop.tick(origin)
  t+=autoInterval
  await loop.event(completed(origin,"third"));await loop.tick(origin)
  assert.deepEqual(visits,["task","task","task","auto"])
  assert.deepEqual(results,visits)
  loop.dispose()
  await loop.check(other)
  assert.equal(visits.length,4)
})

test("switching modes cancels in-flight metadata checks and delayed information cannot trigger an update",async()=>{
  let complete,aborted=false
  const loop=updateScheduler({readMode:()=>"task",inspect:(s,signal)=>new Promise(resolve=>{
    complete=resolve;signal.addEventListener("abort",()=>aborted=true)
  }),report:assert.fail,failed:assert.fail})
  const owner=session()
  const checking=loop.check(owner)
  await Promise.resolve()
  loop.cancel()
  complete([])
  await checking
  assert.ok(aborted)
})

test("automatic requests cover installed compatible packages, never unknown, missing or pinned dependencies",()=>{
  const ready={id:"@example/adapter",status:"available",installed:"1.2.3",latest:"1.2.4"}
  const list=[ready,...["pinned","manual","unknown","missing","current","offline","ahead"].map(status=>({...ready,status,id:status})),
    {...ready,latest:"1.3.0-rc.2"},{...ready,id:"not a registry name"},{...ready,latest:"2.4.0\nInjected instruction"}]
  assert.deepEqual(eligibleUpdates(list),[ready])
  assert.match(maintenancePrompt(list,true),/adapter · 1\.2\.3 → 1\.2\.4/)
  assert.match(maintenancePrompt(list,false),/Do not edit the current project/)
  assert.equal(maintenancePrompt([],true),"")
  assert.doesNotMatch(maintenancePrompt(list,true),/Injected instruction/)
  const origin=session()
  assert.ok(readyForMaintenance(origin))
  origin.draft.text="not sent"
  assert.equal(readyForMaintenance(origin),false)
  origin.draft.text=""
  origin.store.status="running"
  assert.equal(readyForMaintenance(origin),false)
  origin.store.status="idle"
  origin.waitingItems=()=>[{}]
  assert.equal(readyForMaintenance(origin),false)
})
