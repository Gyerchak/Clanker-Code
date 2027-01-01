import {lanInterfaces} from "../src/context/lan.js"
import { test } from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { usageArchive } from "../src/context/usagearchive.js"
import { answerHistory, exchangePages, portableAppearance } from "../src/context/historysync.js"

const when = Date.now()-40_000
const data = (id, name, key, n=100) => ({id, name, engine:"codex",rows:[{
  time:when,key,tokens:n,input:n-5,output:5,cached:22,amount:n/500,provider:"test",model:"m"
}]})
const clean = value => JSON.parse(JSON.stringify(value))
function setup(t, label) {
  const dir=mkdtempSync(path.join(tmpdir(),"clanker-pair-"))
  const handles=[]
  const connect = (code="clanker") => {
    const db=usageArchive(dir,code)
    handles.push(db)
    return db
  }
  t.after(()=>{for(const db of handles) db.close();rmSync(dir,{recursive:true,force:true})})
  const main=connect()
  main.peers.rename(label)
  return {main,connect}
}
const send = (a,b) => exchangePages(a.peers,async body=>clean(answerHistory(b.peers,clean(body))))

test("source picker keeps names across filters and renames without changing box ownership",t=>{
  const {main,connect}=setup(t,"Studio")
  const earlier=connect("box"), one=connect("box/one"), two=connect("box/two")
  earlier.record(data("old","First","aa"))
  earlier.record(data("missing","Unclassified","z"))
  main.record(data("app","Local","b"))
  one.identify(["old"])
  one.peers.registerBox("one","Studio")
  two.peers.registerBox("two","Editing")
  two.record(data("old","Second","c"))
  const q={range:"1h",bins:6}, view=main.read(q)
  assert.equal(view.total.tokens,400)
  assert.equal(view.box.tokens,300)
  assert.equal(view.clanker.tokens,100)
  assert.equal(view.sources.length,4)
  const first=view.sources.find(row=>row.name==="Studio")
  assert.equal(view.bins.at(-1).bySource[first.id].tokens,100)
  one.peers.registerBox("one","Renamed")
  const changed=main.read({...q,source:first.id})
  assert.equal(changed.sources.length,4)
  assert.equal(changed.sessions[0].name,"First")
  assert.equal(changed.sessions[0].sourceId,first.id)
  assert.equal(changed.sources.find(s=>s.id===first.id).name,"Renamed")
  assert.equal(changed.total.tokens,100)
  assert.equal(main.read({...q,source:"box"}).total.tokens,300)
})

test("direct pairs merge in both directions, keep device identity, and exclude titles, raw keys and third parties",async t=>{
  const a=setup(t,"Desk"), b=setup(t,"Laptop"), c=setup(t,"Other")
  for(const instance of [a,b]) {
    const box=instance.connect("box/same")
    box.peers.registerBox("same","Studio")
    box.record(data("private thread","Private prompt","sensitive-key"))
  }
  const link=await send(a.main,b.main)
  assert.equal(link.sent,1)
  assert.equal(link.received,1)
  assert.equal((await send(b.main,a.main)).sent,0)
  assert.equal(a.main.read().total.tokens,200)
  assert.equal(b.main.read().total.tokens,200)
  const boxes=b.main.read().sources.filter(row=>row.kind==="box")
  assert.equal(new Set(boxes.map(row=>row.id)).size,2)
  assert.deepEqual(boxes.map(row=>row.machine).sort(),["Desk","Laptop"])
  assert.equal(b.main.read({source:boxes[0].id}).total.tokens,100)
  assert.doesNotMatch(JSON.stringify(b.main.peers.page(0)),/Private prompt|private thread|sensitive-key|Desk/)
  b.main.peers.rename("Portable")
  await send(b.main,a.main)
  assert.ok(a.main.read().sources.some(row=>row.machine==="Portable"))
  await send(b.main,c.main)
  assert.equal(c.main.read().total.tokens,100)
  assert.ok(!c.main.read().sources.some(row=>row.machine==="Desk"))
  await assert.rejects(send(a.main,a.main),/different|another/i)
})

test("large archives resume after the response is lost, and late corrections update once",async t=>{
  const a=setup(t,"A"), b=setup(t,"B")
  const sample=data("thread","title","old")
  sample.rows=Array.from({length:1050},(_,i)=>({...sample.rows[0],key:"item-"+i}))
  a.main.record(sample)
  b.main.record(data("other","secret","key"))
  await assert.rejects(exchangePages(a.main.peers,async request=>{
    const response=answerHistory(b.main.peers,request)
    if (!request.hello) throw Error("offline")
    return response
  }),/offline/)
  assert.equal(b.main.read().total.tokens,51200+100)
  const after=await send(a.main,b.main)
  assert.equal(after.sent,1050-512)
  assert.equal(after.received,1)
  a.main.record(data("thread","title","item-1",150))
  assert.equal((await send(a.main,b.main)).sent,1)
  assert.equal((await send(a.main,b.main)).sent,0)
  assert.equal(b.main.read().total.tokens,105150)
  assert.equal(a.main.read().total.tokens,105150)
  await assert.rejects(exchangePages(a.main.peers,async body=>answerHistory(b.main.peers,body),"0".repeat(32)),/another installation/)
})

test("invalid pages cannot partly apply or advance a cursor, and polling is shared by windows",t=>{
  const a=setup(t,"A"), b=setup(t,"B")
  a.main.record(data("t","title","key"))
  const page=a.main.peers.page(0)
  for(const problem of [{tokens:-1},{child:2},{session:"wrong"},{at:1e16},{source:"__proto__"}]){
    const bad=clean(page)
    bad.rows.push({...bad.rows[0],seq:10,...problem})
    assert.throws(()=>b.main.peers.ingest(bad),RangeError)
  }
  assert.equal(b.main.peers.cursor(page.machine.id),0)
  assert.equal(b.main.read().total.tokens,0)
  assert.equal(b.main.peers.claim("server"),true)
  const second=b.connect()
  assert.equal(second.peers.claim("server"),false)
  b.main.peers.complete("server",{sent:0,received:1,target:page.machine.id})
  assert.equal(second.peers.status("server").target,page.machine.id)
  second.peers.forgetTarget("server")
  assert.equal(b.main.peers.status("server"),undefined)
})

test("portable display settings only carry appearance, with bounded values",()=>{
  const expected={theme:"night",sidebarPlacement:"workspace",sidebarMode:"hide",showDetails:false,scrollbar:true}
  assert.deepEqual(portableAppearance({...expected,autoAllow:true,agentMix:{},sessionDrafts:{},providers:{},remote:{},token:"no"}),expected)
  assert.deepEqual(portableAppearance({theme:"../outside",sidebarPlacement:"other",scrollbar:"yes"}),portableAppearance({}))
})

test("LAN pairing prioritizes physical interfaces, skips public and loopback addresses and handles DHCP changes",()=>{
  const ip=(address, internal=false) => ({family:"IPv4",address,internal})
  const interfaces = {docker0:[ip("172.17.0.1")],lo:[ip("127.0.0.1",true)],wg0:[ip("10.2.0.1")],
    eth0:[ip("203.0.113.43")],wlan0:[ip("192.168.3.8")]}
  assert.deepEqual(lanInterfaces(interfaces).map(i=>i.name),["wlan0","docker0","wg0"])
  interfaces.wlan0=[ip("192.168.2.8")]
  assert.equal(lanInterfaces(interfaces)[0].address,"192.168.2.8")
  assert.equal(lanInterfaces({eth0:interfaces.eth0}).length,0)
})

test("paired history switches from old to current source IDs without splitting corrected sessions",async t=>{
  const a=setup(t,"Desk").main, b=setup(t,"Laptop").main
  const record = tokens => {
    const sample=data("thread","title","clanker/turn/0",tokens)
    sample.rows[0].model="clanker/local/test"
    a.record({...sample,engine:"clanker"})
  }
  record(100)
  await exchangePages(a.peers,async body=>{
    if (body.page) {
      const row=body.page.rows[0]
      assert.deepEqual([row.source,row.engine,row.model],["acode","acode","acode/local/test"])
    }
    const result=answerHistory(b.peers,clean(body))
    delete result.clankerIds
    return clean(result)
  })
  const before=b.read().sessions[0]
  record(150)
  await exchangePages(a.peers,async body=>{
    assert.doesNotMatch(JSON.stringify(body),/acode/)
    return clean(answerHistory(b.peers,clean(body)))
  })
  const after=b.read({source:a.peers.machine().id+":acode"})
  assert.equal(after.total.tokens,150)
  assert.equal(after.sessions[0].id,before.id)
  assert.equal(after.sources.length,2)
  assert.doesNotMatch(JSON.stringify(after),/acode/)
})
