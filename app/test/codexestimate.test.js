import test from "node:test"
import assert from "node:assert/strict"
import { combinedSamples, estimateQuota, fresherSample, pendingUsage, planThreads, storeSample, usageRecord, validPending } from "../src/context/codexestimate.js"

const now = 1_800_000_000_000
const reset = now+100_000
const meter = {primary:true,meterId:"primary",windowMinutes:10080,resetsAt:reset,utilization:42,observedAt:now-12000}
const reading = (time, used, period="weekly",offset=0) => ({time:now+time,used,period,reset:reset+offset})
const req = (time,tokens,child=false) => ({time:now+time,tokens,units:tokens*10,total:tokens*100,child,direct:true})
const sample = (readings,usage) => storeSample([{readings,usage}],now)
const a=sample([reading(-50000,40),reading(-30000,41),reading(-15000,42)],[req(-35000,120),req(-20000,100),req(-7000,50)])
const b=sample([reading(-45000,40,"weekly",3000),reading(-29000,41,"weekly",3000),reading(-13000,42,"weekly",3000)],
  [req(-32000,120),req(-18000,300,true),req(-3000,70,true)])
const estimate = (data,options={},streams=[]) => estimateQuota({...meter,...options},combinedSamples(data,now),streams,now)

test("main and box pool their spending per point before calibration, independent of order and slot",()=>{
  assert.deepEqual(combinedSamples([a,b],now),combinedSamples([b,a],now))
  const result=estimate([a,b])
  assert.equal(result.utilization,42.3)
  assert.equal(result.intervalTokens,120)
  assert.equal(result.subagentTokens,70)
  assert.equal(estimate([b,a],{meterId:"secondary",resetsAt:reset+3000}).utilization,result.utilization)
  assert.equal(estimate([a,b],{windowMinutes:300}).estimated,undefined)
  assert.equal(estimate([a,b],{resetsAt:reset+90000}).estimated,undefined)
  assert.equal(estimate([a,b],{resetsAt:now}).estimated,undefined)
})

test("a lagging worker percentage cannot erase a billable inference or revive a stale rate",()=>{
  const lag=sample([reading(-1900,41)],[req(-1900,40,true)])
  const result=estimate([a,b,lag])
  assert.equal(result.reported,42)
  assert.equal(result.utilization,42.4)
  assert.equal(result.subagentTokens,110)
  assert.equal(estimate([a,b],{utilization:40.982}).utilization,40.982)
  assert.equal(estimate([a,b],{utilization:39}).utilization,39)
  assert.equal(estimate([a,b],{hit:true}).estimated,undefined)
  assert.equal(estimate([a,b],{primary:false}).estimated,undefined)
  assert.equal(estimate([a,b],{utilization:100}).utilization,100)
  assert.equal(estimate([a,b, sample([reading(-100,40.1234)],[])]).utilization,40.1234)
})

test("worker records with no meter count once, separate from the parent and the legacy counter",()=>{
  const row = (n,owner,input=100) => [new Date(now-2000).toISOString(),{total_tokens:n},
    {input_tokens:input,cached_input_tokens:80,output_tokens:10,reasoning_output_tokens:6},null,null,owner]
  const thread={id:"test-worker",child:true}
  const state={}
  const take=(r)=>usageRecord(r,thread,state,0,now)?.request
  assert.equal(take(row(230,"foreign")),undefined)
  const direct=take(row(1200,thread.id))
  assert.equal(direct.tokens,110)
  assert.equal(direct.units,780)
  assert.equal(take(row(990)),undefined)
  assert.equal(take(row(1200,thread.id)),undefined)
  assert.equal(take(row(1390)),undefined)
  assert.equal(take(row(1310,thread.id)).tokens,110)
  assert.equal(usageRecord(row(1600,thread.id),thread,state,now,now),undefined)
  const other=sample([], [direct,{...direct,child:false}])
  assert.equal(estimate([a,b,other]).intervalTokens,340)
  assert.equal(estimate([a,b,other]).subagentTokens,180)
  assert.equal(JSON.stringify(other).includes(thread.id),false)
})

test("legacy replays, repeated notifications and partial first intervals",()=>{
  const first={...req(-6000,30),direct:false}
  const legacy=sample([reading(-20000,41),reading(-14000,42)],[req(-15500,100),first,first])
  assert.equal(estimate([legacy]).intervalTokens,30)
  assert.equal(estimate([legacy]).utilization,42.3)
  assert.equal(estimate([sample([reading(-20000,42)],[first])]).learningTokens,30)
  const large=estimate([a,b,sample([],[req(-10,1e7)])])
  assert.ok(large.utilization < 43)
})

test("in-flight spending retires per thread and stops on expiry or account changes",()=>{
  const main={since:now-400,tokens:10,units:50}
  const child={...main,child:true}
  const streams=new Map([["main",main],["child",child]])
  const pending=pendingUsage(streams,new Map([["main",now-100]]),0)
  assert.deepEqual(pending,{tokens:10,children:10,units:500})
  assert.equal(pendingUsage(streams,new Map(),now).tokens,0)
  const live={...pending,at:now}
  assert.equal(estimate([a,b],{},[live]).utilization,42.425)
  for(const stale of [{...live,at:now-4100},{...live,units:Infinity},{...live,tokens:-5}]) {
    assert.equal(validPending(stale,now),false)
    assert.equal(estimate([a,b],{},[stale]).utilization,42.3)
  }
})

test("an older store with an overlapping but distinct deadline stays separate",()=>{
  const retired=sample([reading(-10000,42,"weekly",-45000)],[req(-500,40000)])
  assert.equal(estimate([a,b,retired]).utilization,42.3)
  assert.equal(estimate([a,b],{observedAt:now-60000,utilization:40.876}).utilization,40.876)
})

test("unmetered children require a plan ancestor and unrelated API sessions stay out",()=>{
  const states=[
    {id:"grandchild",parent:"child",readings:[]},
    {id:"child",parent:"main",readings:[]},
    {id:"apiChild",parent:"api",readings:[]},
    {id:"api",readings:[]},
    {id:"main",readings:[reading(-100,42)]},
    {id:"liveChild",parent:"live",readings:[]},
  ]
  assert.deepEqual([...planThreads(states,["live"])].sort(),["child","grandchild","live","liveChild","main"])
})

test("an idle reader uses one newer same-store snapshot until its next discovery",()=>{
  assert.equal(fresherSample(a,b,now),b)
  assert.equal(fresherSample(b,a,now),b)
  assert.equal(fresherSample(a,{windows:[],buckets:[[now+30000,1,1,0]]},now),a)
  assert.equal(fresherSample(a,undefined,now),a)
})
