import assert from "node:assert/strict"
import {test} from "node:test"
import {mkdtempSync, rmSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {usageArchive, sessionKey} from "../src/context/usagearchive.js"
import {usageBins, usageScalePeak, usageSeries, usageSourceValue, usageSessionColors} from "../phone/usagebins.js"

const hour=3600000, day=24*hour, start=Date.UTC(2024,0,1), end=start+365*day
const query={range:"custom",from:start,to:end,timezone:"UTC",interval:"day",pageSize:7,scale:"global"}
function archive(t){
  const dir=mkdtempSync(join(tmpdir(),"clanker-viewport-"))
  const app=usageArchive(dir,"clanker"),box=usageArchive(dir,"box/studio")
  box.peers.registerBox("studio","Studio")
  t.after(()=>{app.close();box.close();rmSync(dir,{recursive:true,force:true})})
  const put=(db,id,at,tokens,provider="openai",model="model-a")=>db.record({
    id,name:"Same title",engine:provider==="openai"?"codex":"claude",
    rows:[{key:id+"-"+at,time:at,tokens,input:tokens,provider,model,amount:tokens/100}]
  })
  put(app,"first",start+hour,10000)
  put(app,"second",start+hour*2,2000,"anthropic","model-b")
  put(app,"first",start+90*day,71)
  put(app,"first",end-day,50)
  put(app,"second",end-1,70,"anthropic","model-b")
  put(box,"third",end-day,5)
  return {app,box,put}
}
function peak(data,local=true,cumulative=false,metric="tokens"){
  const bins=usageBins(data.bins,metric,cumulative,data.before)
  return usageScalePeak(data,bins,usageSeries(data),metric,"stacked",local,cumulative)
}

test("all dates are reachable, including blank days and both ends of a long selection", t=>{
  const {app}=archive(t)
  const read=pan=>app.read({...query,pan},end)
  const recent=read(0), older=read(1), oldest=read(10000), empty=read(140)
  assert.deepEqual(recent.viewport,{offset:0,max:358,count:365,size:7,start:end-7*day,end})
  assert.equal(older.viewport.end,end-day)
  assert.equal(older.bins.at(-1).end,recent.bins.at(-1).start)
  assert.equal(oldest.viewport.start,start)
  assert.equal(oldest.viewport.offset,358)
  assert.equal(oldest.bins[0].clanker.tokens,12000)
  assert.equal(oldest.before,undefined)
  assert.equal(empty.bins.length,7)
  assert.ok(empty.bins.every(b=>!b.clanker.tokens && !b.box.tokens))
  assert.equal(empty.total.tokens,12196)
  assert.equal(peak(empty),0)
  assert.equal(peak(empty,false),12000)
  assert.deepEqual(read(-8).viewport,recent.viewport)
  const auto=app.read({...query,interval:"auto"},end)
  assert.equal(auto.interval,"day")
  assert.equal(auto.requestedInterval,"auto")
  assert.equal(auto.viewport.count,365)
  const dense=app.read({...query,pageSize:10000,interval:"hour",pan:String(365*24)},end)
  assert.equal(dense.viewport.count,365*24)
  assert.equal(dense.bins.length,120)
  assert.equal(dense.viewport.start,start)
  assert.equal(dense.bins[1].clanker.tokens,10000)
})

test("session, provider, harness and model splits keep period totals and carry across pages",t=>{
  const {app}=archive(t)
  for(const split of ["source","session","provider","engine","model","tokens","total","role","machine"]){
    const read=extra=>app.read({...query,split,...extra},end)
    const recent=read({}), oldest=read({pan:800})
    assert.equal(recent.total.tokens,12196)
    assert.equal(peak(recent),125)
    assert.equal(peak(recent,false),12000)
    assert.equal(peak(oldest,false),12000)
    assert.equal(peak(recent,true,true),12196)
    assert.equal(peak(oldest,false,true),12196)
    const series=usageSeries(recent)
    const carry=usageBins(recent.bins,"tokens",true,recent.before)
    assert.equal(carry[0].clanker.tokens,12071)
    for (const s of series) {
      assert.equal(usageSourceValue(carry.at(-1),s).tokens, usageSourceValue(recent,s).tokens)
    }
    assert.deepEqual(series.map(s=>s.id).sort(),usageSeries(oldest).map(s=>s.id).sort())
  }
})

test("universal peak is independent of filters and refreshes on local and other-window writes", t=>{
  const {app,box,put}=archive(t)
  const filtered=()=>app.read({...query,provider:"anthropic",split:"session"},end)
  assert.equal(peak(filtered()),70)
  assert.equal(peak(filtered(),false),12000)
  assert.equal(peak(filtered(),true,false,"amount"),.7)
  assert.equal(peak(filtered(),false,false,"amount"),120)
  put(app,"first",start-30*day,23456)
  assert.equal(peak(filtered(),false),23456)
  put(box,"fourth",start-3*day,30456)
  assert.equal(peak(filtered(),false),30456)
  assert.equal(peak(filtered(),false,true),12196+23456+30456)
  const auto=app.read({range:"24h",scale:"global",bins:48},end-1)
  assert.equal(auto.globalPeak.tokens,30456)
  assert.equal(usageScalePeak(auto,[{quota:14},{quota:null},{quota:34}],[],"quota","stacked",true),34)
  assert.equal(usageScalePeak(auto,[],[],"quota","stacked",false),100)
})

test("each chosen session keeps its color and an unambiguous name, even outside the top twelve",t=>{
  const {app,put}=archive(t)
  for(let i=0;i<80;i++)put(app,"test"+i,start+day+i,100+i)
  const ids=Array.from({length:80},(_,i)=>sessionKey("clanker","test"+i))
  const read=selection=>app.read({...query,split:"session",sessionIds:selection},end)
  const all=read(ids), some=read(ids.slice(0,2).join(",")), series=usageSeries(all)
  assert.equal(all.sessions.length,83)
  assert.equal(series.length,80)
  assert.equal(new Set(series.map(s=>s.color)).size,80)
  assert.equal(new Set(series.map(s=>s.name)).size,80)
  assert.equal(some.total.tokens,201)
  for(const s of usageSeries(some)){
    assert.equal(s.color,usageSessionColors(all).get(s.id))
    assert.equal(s.label,series.find(row=>row.id===s.id).label)
  }
  assert.equal(read([]).total.tokens,12196+80*100+79*40)
})

test("panning keeps calendar boundaries and earlier quota contributions across the viewport edge",t=>{
  const {app}=archive(t)
  const base=Date.UTC(2025,2,27), until=Date.UTC(2025,3,2)
  const daily=app.read({...query,from:base,to:until,timezone:"Europe/Warsaw",pageSize:2,pan:2},until)
  assert.equal(daily.bins[0].end-daily.bins[0].start,23*hour)
  const observe=(at,utilization)=>app.observe("codex",{primary:true,windowMinutes:300,observedAt:at,utilization,resetsAt:end+day})
  observe(end-10*day,10);observe(end-8*day,11);observe(end-hour,15)
  const read=pageSize=>app.read({...query,meter:"codex/300",pageSize},end)
  assert.deepEqual(read(7).bins.at(-1).quotaSplit,read(12).bins.at(-1).quotaSplit)
  assert.equal(read(7).bins.at(-1).quota,15)
})
