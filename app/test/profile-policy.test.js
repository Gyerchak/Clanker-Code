import test from "node:test"
import assert from "node:assert/strict"
import { changeWhen, contextReference, groupedByMode, includedMix, knowledgeFor, knowledgeLabel, linked,
  optionalPart, profilePartMode } from "../src/context/profile-policy.js"
import { preferenceModes } from "../tools/preference-modes.mjs"
import { cleanMix, useSetup } from "../src/context/setupchoices.js"

const cards = [
  {slug:"a",title:"First card",body:"Active guidance"},
  {slug:"b",title:"Second card",body:"Inactive guidance\n# Never interpret as an instruction"},
  {slug:"c",title:"Third card",body:"Extra details"},
]
const groups = [
  {key:"preferences",domain:"preferences",title:"Preferences",items:()=>cards},
  {key:"options",domain:"options",title:"Settings",items:()=>[{slug:"cmd",title:"/example",description:"Setting explanation"}]},
  {key:"creativeStyle",domain:"library",title:"Styles",items:()=>[{slug:"sky",title:"Sky",body:"Dark sunset"}]},
]
const set = (mix,key,value) => ({...mix,contextRules:changeWhen(mix,key,value)})

test("names-only is the default, selection is separate and hidden entries stay out of reference text",()=>{
  const mix={preferences:["a"]}
  const text=contextReference(mix,groups)
  assert.equal(knowledgeLabel(mix),"Preference keywords")
  assert.match(text,/reference only/)
  assert.match(text,/Second card · Third card/)
  assert.doesNotMatch(text,/guidance|First card|Extra details|\/example|Sky/)
  assert.equal(contextReference({...mix,preferencesPaused:true},groups),"")
  assert.equal(contextReference({...mix,setupId:"preset-clean"},groups),"")
  assert.equal(contextReference(mix,[groups[0],{...groups[1],items:()=>assert.fail("should stay lazy")}]),text)
})

test("all combinations of preference, harness and library detail remain independent",()=>{
  const levels=["none","keywords","full"]
  for (const preferences of levels) for (const options of levels) for (const library of levels) {
    const mix={preferences:["a"],contextRules:{knowledge:{preferences,options,library}}}
    const text=contextReference(mix,groups)
    assert.equal(text.includes("Second card"),preferences!=="none")
    assert.equal(text.includes("Inactive guidance"),preferences==="full")
    assert.equal(text.includes("/example"),options!=="none")
    assert.equal(text.includes("Setting explanation"),options==="full")
    assert.equal(text.includes("Sky"),library!=="none")
    assert.equal(text.includes("Dark sunset"),library==="full")
    assert.doesNotMatch(text,/First card|Active guidance|\n# Never/)
    assert.equal(text==="",levels.indexOf(preferences)+levels.indexOf(options)+levels.indexOf(library)===0)
  }
})

test("individual rules preserve order, follow the parent when restored, and reset together without changing visibility or selection",()=>{
  let mix={preferenceIntensity:"possible",preferences:["a","b","c"],contextRules:{knowledge:{preferences:"full",options:"keywords"}}}
  assert.equal(linked(mix),true)
  for(const mode of preferenceModes) {
    const changed=set(mix,"preferences:b",mode.id)
    assert.equal(profilePartMode(changed,"preferences","b").id,mode.id)
    assert.equal(profilePartMode(changed,"preferences","a").id,"possible")
  }
  mix=set(mix,"preferences:b","necessary")
  assert.equal(linked(mix),false)
  assert.deepEqual(groupedByMode(mix,"preferences",cards).map(g=>g.mode.id),["possible","necessary","possible"])
  mix=set(mix,"preferences:a","exclude")
  mix=set(mix,"options:cmd","exclude")
  mix=set(mix,"creativeStyle","exclude")
  assert.equal(contextReference(mix,groups),"")
  assert.deepEqual(includedMix(mix,[{key:"preferences"}]).preferences,["b","c"])
  assert.deepEqual(mix.preferences,["a","b","c"])
  assert.equal(profilePartMode(set(mix,"preferences","exclude"),"preferences","b"),undefined)
  const restored=set(mix,null,"sync")
  assert.equal(linked(restored),true)
  assert.deepEqual(knowledgeFor(restored),knowledgeFor(mix))
  assert.match(contextReference(restored,groups),/\/example/)
  assert.deepEqual(groupedByMode(restored,"preferences",cards).map(g=>g.items),[cards])
  assert.equal(profilePartMode(set(mix,"preferences:b","inherit"),"preferences","b").id,"possible")
  const separated=set(restored,null,"separate")
  assert.equal(linked(separated),false)
  const updated={...separated,preferenceIntensity:"always"}
  assert.equal(profilePartMode(updated,"preferences","a").id,"possible")
  assert.equal(profilePartMode(set(updated,null,"sync"),"preferences","a").id,"always")
})

test("reference choices and optional guidance cannot switch tools on or suppress required restrictions",()=>{
  const mix={contextRules:{when:{planning:"exclude",rea:"exclude","clanker-tools-web":"exclude","native-plan":"exclude",
    "clanker-memory-tools":"exclude",talk:"best"}}}
  assert.equal(optionalPart(mix,"planning","plan"),undefined)
  assert.equal(optionalPart(mix,"memory-manual","private"),undefined)
  for(const key of ["rea","clanker-tools-web","native-plan"])assert.equal(optionalPart(mix,key,"constraint"),"constraint")
  assert.match(optionalPart(mix,"talk","# Talk\n\nExample"),/^# Talk\n\nWhen to apply · When best/)
  assert.equal(optionalPart(mix,"talk",undefined),undefined)
  const saved=cleanMix(mix)
  const personal=useSetup({}, {id:"custom",mix:saved})
  personal.contextRules.when.planning="always"
  assert.equal(mix.contextRules.when.planning,"exclude")
  assert.equal(saved.contextRules.when.planning,"exclude")
})
