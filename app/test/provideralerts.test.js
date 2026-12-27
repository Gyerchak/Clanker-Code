
import test from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { configuredBrand, activeBrand, createAlertClock } from "../src/context/provideralerts.js"
import { incidents, sections } from "../src/context/incidentlog.js"
import { privateExhibit, records, localChat, localRecordCommand, recordNotice, remoteNotice } from "../src/context/localrecord.js"
import { modelBrand, modelChoices, discoveredModels, routeBrand, routeExcluded } from "../src/context/modelpolicy.js"

test("route warnings are based on selected identities, never on a conversation or an API key",()=>{
  for (const [name,brand] of [["Cursor/Composer","Cursor"],["grok-build/alpha","Cursor"],["acode/spaceXAI/model","Grok"],
    ["opencode/x.ai/reasoner","Grok"],["xAI","Grok"],["ollama/GROK4fast","Grok"],["https://api.%63ursor.sh","Cursor"]]) {
    assert.equal(modelBrand(name),brand)
    assert.equal(routeExcluded(name),true)
  }
  for(const name of ["groq","xair","grokking","precursor","Cursorless","agrok"])assert.equal(modelBrand(name),undefined)
  const providers={safe:{name:"Other",baseURL:"https://example.test?key=grok",apiKey:"xai"}}
  assert.equal(configuredBrand({providers,promptHistory:["grok"],sessionModels:{old:"cursor"}},[{model:"clean",messages:[{text:"grok"}]}],[],{API_KEY:"cursor"}),undefined)
  assert.equal(configuredBrand({providers:{foo:{models:["xai/grok-4"]}}}),"Grok")
  assert.equal(configuredBrand({providers:{foo:{baseURL:"https://api.cursor.sh"}}}),"Cursor")
  assert.equal(configuredBrand({providers:{foo:{name:"Cursor",enabled:false}}}),undefined)
  assert.equal(configuredBrand({},[],[{id:"ordinary",bin:"cursor-agent"}]),"Cursor")
  assert.equal(configuredBrand({},[{store:{model:"opencode/grok"}}]),"Grok")
  assert.equal(configuredBrand({},[],[],{ANTHROPIC_BASE_URL:"https://api.x.ai"}),"Grok")
  assert.equal(activeBrand({engine:"cursor-cli",model:"opaque"}),"Cursor")
  const choices = modelChoices([{name:"Cursor",id:"opaque"}],"opaque")
  assert.equal(activeBrand({model:"opencode/@current"},{},choices),"Cursor")
  assert.equal(routeBrand("opencode/opaque/name",{opaque:{name:"xAI"}}),"Grok")
  discoveredModels("unit-test-provider",[{name:"Cursor",id:"alias"}])
  assert.equal(routeBrand("acode/unit-test-provider/alias"),"Cursor")
  discoveredModels("unit-test-provider",[])
})

test("one startup scan, one per hour, separate one-minute warnings and cleanup",()=>{
  const timers=new Map()
  const add=kind=>(fn,ms)=>{const id={kind,fn,ms};timers.set(id,id);return id}
  const del=id=>timers.delete(id)
  const fire=type=>{
    const timer=Array.from(timers.keys()).find(v=>v.kind===type)
    assert.ok(timer)
    if(type==="timeout")del(timer)
    timer.fn()
  }
  const state=[]
  const clock=createAlertClock(value=>state.push(value),{
    setTimeout:add("timeout"),setInterval:add("interval"),clearTimeout:del,clearInterval:del,
  },()=>0)
  let count=0,name="Grok"
  const stop=clock.start(()=>{count++;return name})
  assert.equal(count,1)
  assert.match(state.at(-1).title,/Grok/)
  assert.deepEqual([...timers.keys()].map(row=>row.ms).sort((a,b)=>a-b),[60000,3600000])
  clock.show("Cursor")
  assert.match(state.at(-1).title,/Cursor/)
  assert.notEqual(state.at(-1).text,state[0].text)
  assert.equal(timers.size,2)
  fire("timeout")
  assert.equal(state.at(-1),undefined)
  fire("interval")
  assert.equal(count,2)
  assert.equal(state.at(-1).brand,"Grok")
  fire("timeout")
  name=undefined
  fire("interval")
  assert.equal(count,3)
  assert.equal(state.at(-1),undefined)
  stop()
  assert.equal(timers.size,0)
})

test("local reading list has attributed facts, selected public excerpts and a machine-only optional title",t=>{
  for(const command of ["/grok"," /GROK ","/grok now"])assert.ok(localRecordCommand(command))
  for(const text of ["chat /grok","/grokking","/gro"])assert.equal(localRecordCommand(text),false)
  const notice=recordNotice()
  assert.equal(notice.type,"notice")
  for(const entry of sections.flatMap(s=>s.entries)){
    assert.equal(new URL(entry.href).protocol,"https:")
    assert.ok(notice.text.includes(entry.fact))
  }
  assert.ok(incidents.length>=10)
  assert.equal(records().length,2)
  const dir=mkdtempSync(join(tmpdir(),"local-notes-"))
  t.after(()=>rmSync(dir,{force:true,recursive:true}))
  assert.equal(localChat(dir),undefined)
  const local=join(dir,"local-record")
  mkdirSync(local)
  writeFileSync(join(local,"title.txt"),"Personal title\n")
  writeFileSync(join(local,"chat.png"),readFileSync(records()[0].path))
  assert.equal(localChat(dir).title,"Personal title")
  writeFileSync(join(local,"source.txt"),"javascript:invalid")
  const visible=[{...notice,id:"xyz"}]
  const image=privateExhibit(dir,true,visible,"xyz")
  assert.equal(image.title,"Personal title")
  assert.equal(image.href,undefined)
  assert.deepEqual(Buffer.from(image.png,"base64"),readFileSync(records()[0].path))
  assert.equal(privateExhibit(dir,false,visible,"xyz"),undefined)
  assert.equal(privateExhibit(dir,true,visible,"wrong"),undefined)
  assert.equal(privateExhibit(dir,true,[{type:"user",id:"xyz",variant:"local-record"}],"xyz"),undefined)
  assert.ok(sections.flatMap(s=>s.entries).every(e=>e.status))
  assert.equal(sections.flatMap(s=>s.entries).filter(e=>incidents.includes(e)).length,incidents.length)
  const sent=remoteNotice({...notice,private:localChat(dir)})
  assert.equal(sent.excerpts.length,2)
  assert.ok(!JSON.stringify(sent).includes("Personal title"))
  for(const {png} of sent.excerpts)assert.equal(Buffer.from(png,"base64").subarray(1,4).toString(),"PNG")
  assert.equal(remoteNotice({type:"notice",text:"test"}).excerpts,undefined)
})
