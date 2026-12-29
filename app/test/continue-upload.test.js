import test from "node:test"
import assert from "node:assert/strict"
import {readFile} from "node:fs/promises"
import {runInNewContext} from "node:vm"
import {transform} from "esbuild"
import * as refs from "../src/context/reference-inputs.js"

const image=()=>({kind:"image",name:"lantern.png",originalId:"a".repeat(64)})
const message=item=>({type:"user",id:"m1",attachments:[item]})

test("only previously submitted chat media qualify for the read-only repeat check",()=>{
  const item=image(),sent=[message(item)],rows=refs.chatReferences(sent)
  const key=refs.repeatSelection(rows,sent)
  assert.ok(key)
  for(const flag of ["unsent","queued","followup","scheduledAt"]){
    assert.equal(refs.repeatSelection(rows,[{...message(item),[flag]:true}]),undefined)
  }
  for(const alternative of [[],[{type:"assistant",attachments:[item]}],[message(image())]]){
    assert.equal(refs.repeatSelection(rows,alternative),undefined)
  }
  assert.equal(refs.repeatSelection([{...rows[0],isDraft:true}],sent),undefined)
  assert.equal(refs.repeatSelection([refs.referenceInput("local.png",process.cwd())],sent),undefined)
  assert.notEqual(refs.repeatSelection(rows,[{...message(item),id:"m2"}]),key)
  const pathOnly={kind:"video",path:"/tmp/clip.mp4",originalId:"a".repeat(64)}
  const row={item:pathOnly,id:"clip",label:"Clip",file:pathOnly.path}
  assert.equal(refs.repeatSelection([row],[message(pathOnly)]),undefined)
  const received={...pathOnly,[refs.transferKey]:"cache-test"}
  assert.ok(refs.repeatSelection([{...row,item:received}],[message(received)]))
  const restored=JSON.parse(JSON.stringify(received))
  assert.equal(refs.repeatSelection([{...row,item:restored}],[message(restored)]),undefined)
})

// Exercise the real picker while keeping every file, network and model action out of the test.
async function picker(){
  let options={reuse:true,continueUpload:true},pick,prompt,pending,created=0
  const calls=[],toasts=[]
  const tab={store:{cwd:"/test",sessionID:"first",messages:[message(image())]}}
  const mock={
    "node:child_process":{execFile(_,args,opts,done){calls.push(args);pending=done}},
    "node:crypto":{randomUUID:()=>String(calls.length+1)},
    "node:fs":{mkdirSync(){created++}},
    "node:path":{join:(...xs)=>xs.join("/"),basename:x=>x.split("/").pop()},
    "node:util":{stripVTControlCharacters:x=>x},
    "../context/environment.js":{clankerEnv:()=>undefined},
    "../context/reference-inputs":refs,
    "../context/tabs":{active:()=>tab},
    "../context/paths":{dataDir:"/cache"},
    "../context/originalimage":{originalPath:()=>"/cache/lantern.png"},
    "../../tools/catalog.mjs":{toolRoot:"/studio"},
    "@opentui/solid":{useRenderer:()=>null},
    "solid-js":{createSignal:value=>[()=>value,fn=>{value=fn(value)}]},
    "../ui/toast":{toast:{show:x=>toasts.push(x.message),error:e=>{throw e}}},
    "../ui/dialog":{DialogSelect:p=>p,DialogConfirm:p=>p,
      dialog:{replace:f=>{pick=f()},push:f=>{prompt=f()},pop:()=>{prompt=undefined}}}
  }
  const source=await readFile(new URL("../src/component/references.jsx",import.meta.url),"utf8")
  const {code}=await transform(source,{loader:"jsx",format:"cjs",jsxFactory:"h"})
  const module={exports:{}}
  runInNewContext(code,{module,process:{execPath:"node"},require:id=>mock[id]??{},
    h:(c,props)=>typeof c==="function"?c(props):null})
  function choose(){
    module.exports.openReferences(()=>{},()=>options)
    const item=pick.options.find(x=>x.category==="Chat attachments")
    pick.onSelect(item)
    pick.onSelect({value:"prepare"})
  }
  const result={ready:1,missing:0,warnings:0,sheets:1,manifest:"/cache/references/set-1/manifest.json"}
  const respond=data=>pending(null,JSON.stringify(data),"")
  choose()
  assert.equal(calls.length,0)
  assert.ok(prompt?.onConfirm)
  prompt.onConfirm()
  assert.equal(calls.length,1)
  assert.equal(calls[0].includes("--reuse-only"),false)
  respond(result)
  return {choose,tab,calls,toasts,result,respond,confirm:()=>prompt,created:()=>created,options}
}

test("an identical approved selection can reuse a verified set without a second copy",async()=>{
  const p=await picker()
  p.choose()
  assert.equal(p.confirm(),undefined)
  assert.equal(p.created(),1)
  assert.ok(p.calls[1].includes("--reuse-only"))
  assert.ok(p.calls[1].includes(p.result.manifest))
  p.respond({...p.result,reused:true})
  assert.match(p.toasts.at(-1),/Reused verified/)
  assert.equal(p.calls.length,2)
  assert.equal(p.created(),1)
})

test("cache misses ask before a fresh copy, and a disabled switch keeps normal confirmation",async()=>{
  const p=await picker()
  p.choose()
  p.respond({reused:false})
  assert.ok(p.confirm()?.onConfirm)
  assert.equal(p.calls.length,2)
  assert.equal(p.created(),1)
  const off=await picker()
  off.options.continueUpload=false
  off.choose()
  assert.ok(off.confirm()?.onConfirm)
  assert.equal(off.calls.length,1)
})

test("a late probe cannot change another session or continue after opt-out",async()=>{
  for(const changed of [p=>{p.tab.store.sessionID="second"},p=>{p.options.continueUpload=false},p=>{p.tab.store.messages=[]}]){
    const p=await picker()
    p.choose()
    changed(p)
    p.respond({...p.result,reused:true})
    assert.equal(p.toasts.length,1)
    assert.equal(p.confirm(),undefined)
    assert.equal(p.created(),1)
  }
})
