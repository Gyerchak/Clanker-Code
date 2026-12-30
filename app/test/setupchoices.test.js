import test from "node:test"
import assert from "node:assert/strict"
import {availableSetups,coreSetups,useSetup,restoreSetups,breakdown,enabledRows,localChoice,estimateText} from "../src/context/setupchoices.js"
import {readWorkflows,toolRoot} from "../tools/catalog.mjs"
import {skillText,toolChoices} from "../src/context/toolskills.js"
import {join} from "node:path"
import {readFileSync} from "node:fs"
test("setups use real workflows and local matching respects the selected pool",()=>{
  const workflow=new Set(readWorkflows([join(toolRoot,"workflows")]).map(row=>row.slug))
  for(const row of coreSetups)for(const card of row.mix.toolWorkflows??[])assert.ok(workflow.has(card),card)
  assert.match(readFileSync(join(toolRoot,"../agents/6-workflow/00-video-creator.md"),"utf8"),/production: video/)
  const all=availableSetups({agentSetups:[{id:"build",mix:{},name:"Override"}]})
  assert.equal(all.length,coreSetups.length)
  const rows=enabledRows(all,["build","video"])
  assert.equal(localChoice(rows,"Create an animation","build").id,"video")
  assert.equal(localChoice(rows,"Map relief","build").id,"build")
  assert.equal(localChoice(all,"Map relief and terrain","build").id,"maps")
})
test("reloading a template restores its snapshot without changing Live or saved text",()=>{
  const original={preferences:["delivery-quality"]}
  const row=coreSetups.find(x=>x.id==="video")
  const mix=useSetup(original,row)
  mix.toolWorkflows.splice(0,1)
  mix.setupDirty=true
  assert.equal(row.mix.toolWorkflows[0],"direct")
  const config={setupLifetime:"tab",sessionAgentMix:{one:mix}}
  assert.equal(restoreSetups(config,"restart"),false)
  assert.equal(restoreSetups(config,"tab"),true)
  assert.equal(config.sessionAgentMix.one.toolWorkflows[0],"direct")
  assert.deepEqual(useSetup(config.sessionAgentMix.one,{id:"live"}),original)
  const raw={id:"mine",mix:{handwritten:"# Greeting\n\nTwo lines.\n"}}
  assert.equal(useSetup(mix,raw).handwritten,raw.mix.handwritten)
  assert.equal(estimateText("abcd"),1)
  assert.equal(breakdown("# Intro\nFoo\n## App\nBar").length,2)
})
test("tool descriptions are included once even for overlapping skills and direct choices",()=>{
  const cards=[{title:"Photo",body:"Compare edges.",tools:["ffmpeg"],optional:["magick"]},
    {title:"Film",body:"Check the end.",tools:["ffmpeg","ffprobe"],optional:[]}]
  const calls=[]
  const body=skillText(cards,["ffmpeg","gdalinfo"],key=>{calls.push(key);return "local"})
  assert.deepEqual(calls,["ffmpeg","gdalinfo","ffprobe"])
  assert.equal(body.match(/- ffmpeg · /g).length,1)
  assert.match(body,/Photo[\s\S]*Film/)
  assert.equal(toolChoices(cards).filter(x=>x.slug==="ffmpeg").length,1)
})

test("sidebar snapshots isolate temporary changes and cannot copy permissions or services", async () => {
  const {captureMix, sidebarChoice, saveSidebarChoice} = await import("../src/context/setupchoices.js")
  const config={memoryLearn:false, testingPreferences:{video:"focused"},autoAllow:true,
    remote:{enabled:true},codexNativeDefault:"agent-full-access",setupLifetime:"tab"}
  const row={id:"mine",name:"Mine",mix:captureMix(config,{preferences:["delivery-quality"]})}
  config.agentSetups=[row]
  config.sessionAgentMix={a:useSetup({},row),b:useSetup({},row)}
  for(const key of ["autoAllow","remote","codexNativeDefault"]) {
    assert.ok(!(key in row.mix.sidebar))
    assert.throws(()=>saveSidebarChoice(config,"a",key,null))
  }
  config.testingPreferences.video="never"
  for(const id of ["a","b"])saveSidebarChoice(config,id,"memoryLearn",true)
  saveSidebarChoice(config,"a","queueBatch","all")
  assert.equal(sidebarChoice(config,"a","testingPreferences").video,"focused")
  assert.equal(sidebarChoice(config,"b","queueBatch"),"default")
  assert.equal(restoreSetups(config,"tab","a"),true)
  assert.equal(sidebarChoice(config,"a","memoryLearn"),false)
  assert.equal(sidebarChoice(config,"b","memoryLearn"),true)
  assert.equal(config.memoryLearn,false)
})
