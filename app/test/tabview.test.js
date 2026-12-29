import test from "node:test"
import assert from "node:assert/strict"
import { createRoot } from "solid-js"
import { createStore } from "solid-js/store"
import { childLookup } from "../src/context/codexworkers.js"
import { createTabViews, replyCache } from "../src/context/tabview.js"
import { waitingPrompt } from "../src/context/promptqueue.js"

function session(id) {
  const [store,set] = createStore({
    sessionID:id, engine:"codex", cwd:"fixture", tasks:{}, children:{},
    messages:[{type:"assistant", parts:[
      {type:"tool", name:"Read", id:"read", input:{file_path:"old.txt"}, status:"running"},
      {type:"tool", name:"ExitPlanMode", id:"plan", input:{plan:"alpha"}, status:"completed"},
    ]}],
  })
  return {store,set,waitingItems:()=>store.messages.filter(waitingPrompt)}
}

function reply(text, style = {}, blocks = 1) {
  const part = {text, done:true}
  const host = {ctx:{}, remove(node) { assert.equal(node.parent,this); node.parent=null }}
  const node = {content:text, ctx:host.ctx, parent:host, syntaxStyle:style,
    getChildrenCount:()=>blocks, destroyRecursively() { assert.ok(!this.isDestroyed); this.isDestroyed=true }}
  return {part,host,node,style}
}

test("a remount reuses task totals, plans and queue entries, including background updates", t => {
  let reads=0
  const views=createTabViews(()=>{ reads++; return [] })
  t.after(views.dispose)
  const one=session("one"), two=session("two")
  const first=createRoot(dispose=>{
    const view=views.visit(one)
    dispose()
    return view
  })
  const original=first.feed.entries()
  const count=first.work()
  const plan=first.feed.plan()
  const recent=first.recent()(false)
  assert.equal(plan.markdown,"alpha")
  assert.equal(count.tasks.running,1)
  const other=views.visit(two)
  one.set("messages",0,"parts",0,"output","new result")
  const back=views.visit(one)
  assert.equal(back.feed.entries(),original)
  assert.equal(back.work(),count)
  assert.equal(back.feed.plan(),plan)
  assert.equal(back.recent()(false),recent)
  assert.equal(reads,2)
  views.visit(two)
  one.set("messages",0,"parts",0,"status","completed")
  one.set("messages",0,"parts",1,"input","plan","omega")
  one.set("messages",1,{type:"user",queued:true,followup:"paused",text:"hold"})
  assert.equal(views.visit(one).work().tasks.running,0)
  assert.notEqual(first.recent()(false),recent)
  assert.equal(first.feed.plan().markdown,"omega")
  assert.equal(first.paused().length,1)
  assert.equal(other.work().tasks.running,1)
  assert.equal(other.paused().length,0)
  one.set("messages",[])
  assert.equal(first.feed.plan(),undefined)
  assert.equal(first.work(),undefined)
  assert.equal(first.paused().length,0)
})

test("closing, changing the thread and LRU eviction release detached replies", t=>{
  const views=createTabViews(()=>[],2)
  t.after(views.dispose)
  const a=session("shared"), b=session("shared"), c=session("three")
  function park(tab) {
    const view=views.visit(tab)
    const {part,host,node}=reply("cache")
    view.replies.keep(part,host,node)
    view.position={id:"saved"}
    return {view,node}
  }
  const first=park(a), second=park(b)
  assert.notEqual(first.view,second.view)
  views.visit(a)
  views.visit(c)
  assert.equal(second.node.isDestroyed,true)
  assert.equal(second.view.position,undefined)
  assert.ok(!first.node.isDestroyed)
  a.set("sessionID","new")
  assert.equal(first.node.isDestroyed,true)
  assert.equal(first.view.position,undefined)
  const owner=park(c)
  views.forget(c)
  assert.equal(owner.node.isDestroyed,true)
  assert.notEqual(views.visit(c),owner.view)
  views.dispose()
})

test("only exact completed text, renderer and theme matches reuse a detached node",()=>{
  const cache=replyCache()
  const {part,host,node,style}=reply("blue")
  cache.keep(part,host,node)
  assert.equal(node.parent,null)
  assert.equal(cache.take({...part},host,style),undefined)
  assert.equal(cache.take(part,host,style),node)
  assert.equal(cache.take(part,host,style),undefined)
  cache.clear()
  assert.ok(!node.isDestroyed)
  for(const change of [
    item=>{ item.part.text="pink" }, item=>{ item.part.done=false },
    item=>{ item.host.ctx={} }, item=>{ item.style={} },
  ]) {
    const item=reply("blue")
    cache.keep(item.part,item.host,item.node)
    change(item)
    assert.equal(cache.take(item.part,item.host,item.style),undefined)
    assert.equal(item.node.isDestroyed,true)
  }
})

test("streaming and over-budget replies remain owned by the active view",()=>{
  const cache=replyCache()
  const stream=reply("in progress")
  stream.node.streaming=true
  for(const {part,host,node} of [stream,reply("h".repeat(256*1024+1)),reply("many",{},1501)]) {
    cache.keep(part,host,node)
    assert.equal(node.parent,host)
  }
  const batch=Array.from({length:81},()=>reply("line"))
  for (const {part,host,node} of batch) cache.keep(part,host,node)
  assert.equal(batch.at(-1).node.parent,batch.at(-1).host)
  cache.clear()
  assert.equal(batch.filter(item=>item.node.isDestroyed).length,80)
})

test("the Codex worker lookup never shares a fork or a workspace with the wrong tab",()=>{
  const lookup=childLookup()
  const root={engine:"codex",sessionID:"root",cwd:"one"}
  const rows=[{id:"a",parent:"root",cwd:"one"},{id:"b",parent:"a",cwd:"one"},{id:"c",parent:"root",cwd:"two"}]
  const before=lookup(rows,root)
  assert.deepEqual(before.map(row=>row.id),["a","b"])
  assert.equal(lookup(rows,root),before)
  assert.deepEqual(lookup(rows.slice(1),root),[])
  root.cwd="two"
  assert.deepEqual(lookup(rows,root).map(row=>row.id),["c"])
  root.sessionID="other"
  assert.deepEqual(lookup(rows,root),[])
})
