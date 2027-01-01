import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { sessionKey, usageArchive } from "../src/context/usagearchive.js"
import { intervalEdges } from "../src/context/usagecalendar.js"
import { quotaSources, usageBins, usageSeries, usageSourceValue, usageSplits } from "../phone/usagebins.js"

const hour=3600000, now=Date.UTC(2025,9,26,13,35)
function fixture(t) {
  const dir=mkdtempSync(path.join(tmpdir(),"usage-groups-"))
  const app=usageArchive(dir,"clanker"), box=usageArchive(dir,"box/studio")
  const remote=usageArchive(path.join(dir,"other"),"clanker")
  t.after(()=>{
    for(const db of [app,box,remote])db.close()
    rmSync(dir,{recursive:true,force:true,maxRetries:3})
  })
  app.peers.rename("Desk")
  app.peers.registerBox("studio","Studio")
  remote.peers.rename("Mobile")
  function add(db,id,engine,props) {
    db.record({id,name:"Chat "+id,engine,rows:[{key:id,time:now-hour,provider:"openai",model:"model-a",
      tokens:100,input:80,output:20,cached:40,write:10,amount:1,...props}]})
  }
  add(app,"alpha","codex",{})
  add(box,"bravo","clanker",{provider:"anthropic",model:"model-b",input:60,output:40,write:0,cached:30,child:true,amount:3})
  add(remote,"charlie","codex",{time:now-2*hour,amount:2})
  app.peers.ingest(remote.peers.page(0))
  return {app,add}
}
const sums = (data,metric="tokens") => Object.fromEntries(usageSeries(data).map(s=>[s.label,usageSourceValue(data,s)[metric]]))

test("each split preserves the same events, prices, filters and running totals",t=>{
  const {app}=fixture(t)
  const read=(split,extra={})=>app.read({split,interval:"hour",range:"24h",timezone:"Europe/Warsaw",...extra},now)
  assert.deepEqual(sums(read("role")),{"Main agent":200,Subagents:100})
  assert.deepEqual(sums(read("machine")),{Desk:200,Mobile:100})
  assert.deepEqual(sums(read("engine")),{Codex:200,"Clanker-Code":100})
  assert.deepEqual(sums(read("provider")),{OpenAI:200,Anthropic:100})
  assert.deepEqual(sums(read("model")),{"model-a":200,"model-b":100})
  assert.deepEqual(sums(read("tokens")),{"Uncached input":90,"Cached input":110,"Cache writes":20,Output:80})
  assert.deepEqual(sums(read("total")),{Total:300})
  for(const split of Object.keys(usageSplits)) {
    const data=read(split), series=usageSeries(data)
    assert.equal(data.total.tokens,300)
    assert.equal(data.total.amount,6)
    assert.equal(new Set(series.map(s=>s.color)).size,series.length)
    for(const metric of split==="tokens"?["tokens"]:["tokens","amount"]) {
      const cumulative=usageBins(data.bins,metric,true)
      for(const row of [data,...data.bins])
        assert.equal(series.reduce((a,s)=>a+usageSourceValue(row,s)[metric],0),row.clanker[metric]+row.box[metric])
      for(const s of series)assert.equal(usageSourceValue(cumulative.at(-1),s)[metric],usageSourceValue(data,s)[metric])
    }
    const ids=[sessionKey("clanker","alpha"), sessionKey("box/studio","bravo")]
    const selected=read(split,{sessionIds:ids.join(","),provider:"anthropic",source:"box"})
    assert.equal(selected.total.tokens,100)
    assert.equal(Object.values(sums(selected)).reduce((a,b)=>a+b,0),100)
    const yearly=read(split,{range:"year",year:2025,sessionIds:ids})
    assert.equal(yearly.interval,"day")
    assert.equal(yearly.bins.length,365)
    assert.equal(Object.values(sums(yearly)).reduce((a,b)=>a+b,0),200)
  }
  assert.equal(read("bogus").split,"source")
})

test("missing and inconsistent token categories cannot inflate the chart",t=>{
  const {app,add}=fixture(t)
  add(app,"legacy","clanker",{tokens:77,input:0,output:0,write:0,cached:0,amount:null})
  add(app,"inconsistent","codex",{tokens:15,input:15,output:0,cached:14,write:6})
  const data=app.read({split:"tokens"},now)
  assert.equal(sums(data).Unclassified,92)
  assert.equal(data.total.tokens,392)
  assert.equal(Object.values(sums(data)).reduce((a,b)=>a+b,0),392)
  assert.equal(data.total.partial,true)
})

test("long model lists fold into a distinct remainder, and filters recover any model",t=>{
  const {app,add}=fixture(t)
  for(let i=1;i<=16;i++) add(app,"s"+i,"codex",{model:"m"+i,tokens:100+i})
  const data=app.read({split:"model"},now)
  assert.equal(usageSeries(data).length,13)
  assert.equal(sums(data)["Other models"],100+101+102+103+104+105)
  assert.deepEqual(sums(app.read({split:"model",model:"m1"},now)),{m1:101})
  assert.equal(Object.values(sums(data)).reduce((a,b)=>a+b,0),data.total.tokens)
})

test("time buckets keep boundaries, local calendar changes, clipped periods and meter resets",t=>{
  const {app}=fixture(t)
  const edges=(from,to,interval,zone="Europe/Warsaw")=>
    intervalEdges(Date.parse(from),Date.parse(to),interval,zone).map(n=>new Date(n).toISOString())
  assert.deepEqual(edges("2025-03-29T22:30Z","2025-03-30T22:15Z","day"),
    ["2025-03-29T22:30:00.000Z","2025-03-29T23:00:00.000Z","2025-03-30T22:00:00.000Z","2025-03-30T22:15:00.000Z"])
  assert.deepEqual(edges("2025-10-25T23:40Z","2025-10-26T01:10Z","hour"),
    ["2025-10-25T23:40:00.000Z","2025-10-26T00:00:00.000Z","2025-10-26T01:00:00.000Z","2025-10-26T01:10:00.000Z"])
  assert.deepEqual(edges("2025-03-02T00:16Z","2025-03-04T00:01Z","week"),
    ["2025-03-02T00:16:00.000Z","2025-03-02T23:00:00.000Z","2025-03-04T00:01:00.000Z"])
  assert.deepEqual(edges("2024-02-20T00:00Z","2024-03-03T00:00Z","month","Asia/Kathmandu"),
    ["2024-02-20T00:00:00.000Z","2024-02-29T18:15:00.000Z","2024-03-03T00:00:00.000Z"])
  const dense=app.read({range:"30d",interval:"hour",bins:33},now)
  assert.equal(dense.requestedInterval,"hour")
  assert.equal(dense.interval,"hour")
  assert.equal(dense.bins.length,120)
  assert.equal(dense.viewport.count,721)
  assert.equal(dense.viewport.max,601)
  assert.equal(dense.viewport.end,now+1)
  assert.equal(dense.bins.at(-1).end,now+1)
  assert.throws(()=>app.read({interval:"month",timezone:"Not/AZone"},now),RangeError)
  const from=Date.UTC(2025,9,25,21,30), to=Date.UTC(2025,9,26,2)
  for(const [i,time] of [from,from+hour/2,to-1].entries())
    app.observe("codex",{primary:true,windowMinutes:300,observedAt:time,utilization:[50,60,10][i],resetsAt:now+i*hour})
  const history=app.read({range:"custom",from,to,interval:"day",timezone:"Europe/Warsaw",meter:"codex/300"},now)
  assert.deepEqual(history.bins.map(b=>b.quota),[50,10])
  assert.equal(history.bins[1].reset,true)
})

test("quota groups apportion only observed local increases and leave unrelated usage unallocated",t=>{
  const {app,add}=fixture(t)
  const t0=now-20*60000, t1=now-5*60000
  add(app,"new-main","codex",{time:t0+1000,model:"alpha",tokens:30})
  add(app,"new-worker","codex",{time:t0+5000,model:"beta",child:true,tokens:70})
  for(const [at,value] of [[t0,30],[t1,40]]) app.observe("codex",{
    primary:true,windowMinutes:300,observedAt:at,utilization:value,resetsAt:now+hour,
  })
  const portions=(split,extra={})=>{
    const data=app.read({range:"1h",meter:"codex/300",interval:"hour",split,...extra},now)
    const bin=data.bins.findLast(b=>b.quota!=null)
    assert.equal(bin.quota,40)
    const weights=quotaSources(data,bin)
    if(split!=="total")assert.equal(weights.reduce((n,r)=>n+r.value,0),40)
    return Object.fromEntries(weights.map(item=>[item.label,item.value]))
  }
  assert.deepEqual(portions("model"),{Unallocated:30,alpha:3,beta:7})
  assert.deepEqual(portions("role"),{Unallocated:30,"Main agent":3,Subagents:7})
  assert.deepEqual(portions("role",{session:sessionKey("clanker","new-main")}),{Unallocated:37,"Main agent":3})
  assert.deepEqual(portions("machine"),{Unallocated:30,Desk:10})
  assert.deepEqual(portions("session"),{Unallocated:30,"Chat new-main · Clanker-Code · Desk":3,"Chat new-worker · Clanker-Code · Desk":7})
  assert.deepEqual(portions("total"),{})
})
