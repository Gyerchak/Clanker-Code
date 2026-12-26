import {test} from "node:test"
import assert from "node:assert/strict"
import {allFilters,instructions,inspect,policy,presetTitle,presets,reviewText} from "../tools/anti-slop/preferences.mjs"
import {captureMix,saveSidebarChoice,sidebarChoice,useSetup} from "../src/context/setupchoices.js"

test("anti-slop starts off and only selected guidance can use prompt space",()=>{
  assert.equal(policy().on,false)
  assert.equal(instructions(),undefined)
  assert.equal(instructions({on:true,guidance:false}),undefined)
  assert.equal(instructions({on:true,enabled:[]}),undefined)
  const active=policy({on:true,level:"bogus",enabled:["code","code","wrong"]})
  assert.deepEqual(active.enabled,["code"])
  assert.equal(active.level,"balanced")
  assert.match(instructions(active),/existing APIs/)
  assert.doesNotMatch(instructions(active),/filler|conservative prose/)
  assert.equal(presetTitle(allFilters),"Everything")
  assert.equal(presetTitle(["evidence"]),"Custom")
  for(const preset of presets)assert.equal(presetTitle(preset.enabled),preset.title)
})

test("editing a saved working profile does not change the global filter selection",()=>{
  const settings={antiSlop:{on:true,enabled:["prose"]}}
  const saved=captureMix(settings,{})
  settings.sessionAgentMix={one:useSetup({}, {id:"custom",mix:saved})}
  saveSidebarChoice(settings,"one","antiSlop",{on:false})
  assert.equal(sidebarChoice(settings,"one","antiSlop").on,false)
  assert.equal(sidebarChoice(settings,"two","antiSlop").on,true)
  assert.deepEqual(saved.sidebar.antiSlop,{on:true,enabled:["prose"]})
})

test("recheck the suggested revision and preserve examples and fenced source",()=>{
  const code=["```js","try { read() } catch (e) {}","```"].join("\n")
  const result=inspect("Certainly! In order to start, click Run.\n"+code,{on:true},"reply.md")
  assert.equal(result.text,"To start, click Run.\n"+code)
  assert.ok(result.total>result.after)
  assert.ok(result.findings.some(row=>row.line===3&&row.filter==="code"))
  assert.ok(result.after>0)
  assert.match(reviewText(result),/L3:/)
  assert.equal(inspect(result.text,{},"reply.md").text,result.text)
  assert.equal(inspect(code,{enabled:["prose"]},"reply.md").total,0)
})
