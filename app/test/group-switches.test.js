import test from "node:test"
import assert from "node:assert/strict"
import { groupControl, toggleGroup } from "../src/context/group-switches.js"
import { communicationBody } from "../src/context/communication.js"
import { includedMix, contextReference } from "../src/context/profile-policy.js"
import { filmProfile } from "../src/context/filmprofile.js"
import { productionMix } from "../tools/studio/creative.mjs"

const keys = { styles:"creativeStyle", studio:"toolWorkflows", dictionary:"dictionary", expressions:"expressions" }
const layers = ["creativeStyle", "toolWorkflows", "toolSkills"].map(key=>({key}))
const original = {
  creativeStyle:["ink","rim"], toolWorkflows:["assets","blender"], toolSkills:["build-test"],
  communication:{
    languages:["English","Polish"], display:"Polish", dictionary:["software","physics"],
    expressions:["caps","own-example"], customExpressions:[{id:"own-example",name:"Mine",entries:[["++","Extra detail"]]}],
    answers:{on:true,languages:["Polish"]},
  },
  contextRules:{when:{"creativeStyle:ink":"always","toolWorkflows:assets":"exclude"}},
}

test("sidebar toggles keep every choice, priority, language and rule across a saved round trip",()=>{
  for (const [id,key] of Object.entries(keys)) {
    const row = groupControl(original,id)
    assert.equal(row.icon,"◉")
    assert.equal(row.click,"preferences."+id+".toggle")
    assert.equal(row.right,"preferences."+id)
    const paused = JSON.parse(JSON.stringify({...original,pausedGroups:toggleGroup(original,id)}))
    assert.deepEqual(paused.pausedGroups,{[key]:true})
    for (const other of Object.keys(keys))
      assert.equal(groupControl(paused,other).on,other!==id)
    assert.match(groupControl(paused,id).extra,/off/)
    assert.equal(toggleGroup(paused,id),undefined)
    delete paused.pausedGroups
    assert.deepEqual(paused,original)
  }
  assert.equal(groupControl(original,"dictionary").ctrl,"preferences.dictionary.cycle")
  assert.match(groupControl(original,"dictionary").extra,/Polish/)
})

test("empty groups open the existing picker and the Preferences switch overrides all four",()=>{
  for (const id of Object.keys(keys)) {
    const empty = groupControl({},id)
    assert.equal(empty.on,false)
    assert.equal(empty.click,empty.right)
    const paused = groupControl({...original,preferencesPaused:true},id)
    assert.equal(paused.on,false)
    assert.match(paused.extra,/paused/)
  }
})

test("dictionary and expression pauses affect only their own prompt text",()=>{
  const text = communicationBody(original)
  assert.match(text,/idempotence/)
  assert.match(text,/FULL CAPITAL LETTERS/)
  assert.match(text,/Extra detail/)
  const mix = {...original,pausedGroups:toggleGroup(original,"dictionary")}
  assert.doesNotMatch(communicationBody(mix),/idempotence/)
  assert.match(communicationBody(mix),/Extra detail/)
  mix.pausedGroups = toggleGroup(mix,"expressions")
  assert.equal(communicationBody(mix),communicationBody(original,"answers"))
  mix.pausedGroups = toggleGroup(mix,"dictionary")
  assert.match(communicationBody(mix),/idempotence/)
  assert.doesNotMatch(communicationBody(mix),/FULL CAPITAL LETTERS|Extra detail/)
  assert.equal(communicationBody({...mix,pausedGroups:toggleGroup(mix,"expressions")}),text)
})

test("paused groups stay out of automatic workflow and style context while unrelated choices remain active",()=>{
  const creative = {enabled:true,video:true,output:"animation",renderer:"Blender"}
  const mix = {...original,creative,pausedGroups:{toolWorkflows:true,creativeStyle:true}}
  const automatic = productionMix(mix)
  assert.ok(automatic.toolWorkflows.length>original.toolWorkflows.length)
  const view = includedMix(automatic,layers)
  assert.deepEqual(view.toolWorkflows,[])
  assert.deepEqual(view.creativeStyle,[])
  assert.deepEqual(view.toolSkills,original.toolSkills)
  assert.deepEqual(view.creative,creative)
  const choices = original.creativeStyle.map(slug=>({slug,title:slug,body:slug}))
  const mode = {id:"possible",text:"Use when possible"}
  assert.deepEqual(filmProfile(mix,choices,mode).profile,[])
  const resumed = includedMix({...automatic,pausedGroups:undefined},layers)
  assert.deepEqual(filmProfile(resumed,choices,mode).profile.map(x=>x.slug),original.creativeStyle)
  assert.ok(resumed.toolWorkflows.includes("blender"))
  assert.ok(!resumed.toolWorkflows.includes("assets"))
  const refs = layers.map(({key})=>({key,domain:"library",title:key,items:()=>[{slug:"other",title:key+" example"}]}))
  const reference = contextReference({...mix,contextRules:{knowledge:{library:"full"}}},refs)
  assert.doesNotMatch(reference,/toolWorkflows example|creativeStyle example/)
  assert.match(reference,/toolSkills example/)
})
