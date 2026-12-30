import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync, symlinkSync, writeFileSync, renameSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { z } from "zod"
import { activeTestingPreferences, testingControl, reviewAllowed, setTestingChoice, testingChoices, testingKinds, testingPrompt, testingStrategies } from "../src/context/testing.js"
import { cancelReview, startReview, reviewTools } from "../src/context/humanreview.js"

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(),"clanker-review-"))
  t.after(() => rmSync(cwd,{recursive:true,force:true}))
  return cwd
}
const allowed = () => true
const parts = [{kind:"text",question:"Is the title clear?",file:"readme.txt"}]
function send(url,body,origin=new URL(url).origin) {
  return fetch(url+"answers",{method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify(body)})
}

test("testing choices stay exclusive and global access takes precedence",()=>{
  assert.deepEqual(testingKinds.map(k=>k.title),["Debug","Text","Photo","Video","Sound","Other"])
  assert.deepEqual(testingStrategies.slice(-2).map(s=>s.key),["human","never"])
  const values=testingChoices({photo:"human",video:"never",sound:"full",debug:"focused",other:"bogus"})
  assert.equal(values.other,"auto")
  assert.equal(values.text,"auto")
  assert.equal(testingPrompt(values,{runTests:false}),undefined)
  assert.equal(testingPrompt({}, {runTests:true}),undefined)
  const prompt=testingPrompt(values,{runTests:true})
  assert.match(prompt,/Photo · Use human_review/)
  assert.match(prompt,/Video · Skip testing/)
  assert.match(prompt,/Listen through/)
  assert.match(prompt,/Reproduce the failure/)
})

test("testing depth is ordered and each active strategy gives category-specific examples", () => {
  assert.deepEqual(testingStrategies.map(s => s.key),
    ["always", "full", "repeat", "compare", "edges", "risk", "focused", "auto", "human", "never"])
  assert.equal(testingStrategies.find(s => s.key === "auto").title, "Default")
  const access = { runTests: true }
  for (const strategy of testingStrategies) {
    const saved = setTestingChoice({}, "all", strategy.key)
    assert.deepEqual(Object.keys(saved), testingKinds.map(k => k.key))
    const prompt = testingPrompt(saved, access)
    assert.equal(testingPrompt(saved, { runTests: false }), undefined)
    if (strategy.key === "auto") {
      assert.equal(prompt, undefined)
      continue
    }
    assert.match(prompt, /Never claim an unperformed check passed/)
    assert.equal(prompt.includes("human_review"), strategy.key === "human")
    for (const kind of testingKinds) {
      assert.equal(saved[kind.key], strategy.key)
      assert.equal(reviewAllowed(kind.key, saved, access), strategy.key === "human")
      assert.equal(reviewAllowed(kind.key, saved, { runTests: false }), false)
      if (["human", "never"].includes(strategy.key)) assert.doesNotMatch(prompt, / example · /)
      else {
        assert.ok(strategy.examples[kind.key])
        assert.ok(prompt.includes(kind.title + " example · " + strategy.examples[kind.key]))
        assert.ok(prompt.includes(strategy.hint))
      }
    }
  }
})

test("one category overrides All without mutating saved choices or enabling review elsewhere", () => {
  const saved = setTestingChoice({}, "all", "compare")
  const mixed = setTestingChoice(saved, "sound", "human")
  assert.equal(saved.sound, "compare")
  assert.equal(mixed.sound, "human")
  assert.equal(mixed.video, "compare")
  const prompt = testingPrompt(mixed, { runTests: true })
  assert.match(prompt, /Sound · Use human_review/)
  assert.match(prompt, /Video example/)
  assert.doesNotMatch(prompt, /Sound example/)
  assert.deepEqual(setTestingChoice(mixed, "bogus", "never"), mixed)
  assert.deepEqual(setTestingChoice(mixed, "all", "bogus"), mixed)
  assert.deepEqual(setTestingChoice(mixed, "all", "auto"), testingChoices({}))
})

test("loopback review pins attachments and returns bounded answers only",async t=>{
  const cwd=fixture(t)
  writeFileSync(join(cwd,"readme.txt"),"<script>hi</script>")
  const review=await startReview({cwd,parts,allowed})
  t.after(review.cancel)
  const {url,result}=review
  assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/[a-f0-9]{48}\/$/)
  const page=await fetch(url)
  assert.match(page.headers.get("content-security-policy"),/default-src 'none'/)
  assert.doesNotMatch(await page.text(),/readme.txt|<script>hi/)
  assert.equal((await fetch(new URL("/",url))).status,403)
  assert.equal((await fetch(url+"part/7")).status,404)
  assert.equal((await fetch(url+"part/0",{headers:{range:"bytes=999-"}})).status,416)
  assert.deepEqual(await (await fetch(url+"parts")).json(),[{kind:"text",question:parts[0].question,name:"readme.txt",type:"text"}])
  if (process.platform!=="win32"){
    renameSync(join(cwd,"readme.txt"),join(cwd,"old.txt"))
    writeFileSync(join(cwd,"readme.txt"),"replacement")
  }
  const bytes=await fetch(url+"part/0",{headers:{range:"bytes=8-9"}})
  assert.equal(bytes.status,206)
  assert.equal(await bytes.text(),"hi")
  assert.equal(await (await fetch(url+"part/0")).text(),"<script>hi</script>")
  assert.equal((await send(url,{cancel:true},"https://example.invalid")).status,403)
  assert.equal((await send(url,{answers:[]})).status,400)
  assert.equal((await send(url,{answers:[{verdict:"pass",note:"x".repeat(161)}]})).status,400)
  assert.equal((await send(url,{answers:[{verdict:"fix",note:"Title\nwraps",command:"ignored"}]})).status,204)
  assert.equal(await result,'Reviewer feedback only · [[1,"fix","Title wraps"]]')
  await assert.rejects(fetch(url))
})

test("review refuses unrelated files, unsupported formats, hidden names and links",async t=>{
  const cwd=fixture(t)
  writeFileSync(join(cwd,".hidden.txt"),"private")
  writeFileSync(join(cwd,"index.html"),"<style>")
  const files=[".hidden.txt","index.html","../private.txt",join(cwd,"f.txt"),"https://example.invalid/a.txt"]
  if (process.platform!=="win32"){
    symlinkSync(join(cwd,".hidden.txt"),join(cwd,"link.txt"))
    files.push("link.txt")
  }
  for(const file of files)await assert.rejects(startReview({cwd,parts:[{...parts[0],file}],allowed}))
  await assert.rejects(startReview({cwd,parts,allowed:()=>false}),/off/)
  const short=await startReview({cwd,parts:[{kind:"debug",question:"Was this fixed?"}],allowed,timeout:15})
  assert.match(await short.result,/expired/)
})

test("registered tool rechecks live permissions and cancels with its session",async t=>{
  const cwd=fixture(t)
  writeFileSync(join(cwd,"readme.txt"),"sample")
  const session={store:{cwd}}
  const settings={preferences:{text:"human"},access:{runTests:false}}
  const sdk={tool:(name,description,schema,run)=>({name,schema,run}),z}
  const controller=new AbortController()
  let launches=0
  const get=()=>reviewTools(session,sdk,()=>settings,controller.signal,async url=>{
    launches++
    if (launches===1)await send(url,{answers:[{verdict:"pass"}]})
    else controller.abort()
  })
  assert.deepEqual(get(),[])
  settings.access.runTests=true
  const [tool]=get()
  assert.equal(tool.name,"human_review")
  const input=z.object(tool.schema).parse({parts})
  settings.preferences.text="never"
  assert.equal((await tool.run(input)).isError,true)
  settings.preferences.text="human"
  settings.access.runTests=false
  assert.equal((await tool.run(input)).isError,true)
  assert.equal(launches,0)
  settings.access.runTests=true
  assert.match((await tool.run(input)).content[0].text,/pass/)
  assert.match((await tool.run(input)).content[0].text,/cancelled/)
  assert.equal(launches,2)
})

test("Testing pauses the active setup while keeping its choices editable and other tabs live", async () => {
  const { saveSidebarChoice, sidebarChoice, captureMix } = await import("../src/context/setupchoices.js")
  const access = { runTests:true }
  const saved = { text:"human", video:"compare", debug:"risk" }
  const settings = { testingPreferences:saved, sessionAgentMix:{ one:{setupId:"build"}, two:{setupId:"debug"} } }
  const current = id => activeTestingPreferences(settings,id)
  const row = () => testingControl(settings,"one")
  assert.equal(row().on,true)
  assert.equal(row().click,"testing.toggle")
  assert.match(testingPrompt(current("one"),access),/Compare frames/)
  saveSidebarChoice(settings,"one","testingEnabled",false)
  assert.equal(row().on,false)
  assert.equal(row().right,"testing.open")
  assert.match(row().extra,/Off · Mixed/)
  assert.equal(testingPrompt(current("one"),access),undefined)
  assert.equal(reviewAllowed("text",current("one"),access),false)
  assert.equal(reviewAllowed("text",current("two"),access),true)
  assert.equal(sidebarChoice(settings,"one","testingPreferences"),saved)
  const edited = setTestingChoice(saved,"debug","always")
  saveSidebarChoice(settings,"one","testingPreferences",edited)
  const captured = captureMix(settings,settings.sessionAgentMix.one)
  assert.equal(captured.sidebar.testingEnabled,false)
  assert.deepEqual(captured.sidebar.testingPreferences,edited)
  assert.equal(testingPrompt(current("one"),access),undefined)
  saveSidebarChoice(settings,"one","testingEnabled",true)
  assert.equal(reviewAllowed("text",current("one"),access),true)
  assert.equal(reviewAllowed("text",current("one"),{runTests:false}),false)
  assert.match(testingPrompt(current("one"),access),/Replay after each edit/)
  assert.equal(current("two").debug,"risk")
})

test("pausing Testing cancels pending feedback and blocks an already registered reviewer",async t=>{
  const session={store:{cwd:fixture(t)}}
  const config={testingPreferences:{text:"human"}}
  const sdk={tool:(name,description,schema,run)=>({run}),z}
  let launches=0
  const get=()=>reviewTools(session,sdk,()=>({
    preferences:activeTestingPreferences(config),
    access:{runTests:true},
  }),undefined,async()=>{
    launches++
    config.testingEnabled=false
    cancelReview(session)
  })
  const [tool]=get()
  const input={parts:[{kind:"text",question:"Clear?"}]}
  assert.match((await tool.run(input)).content[0].text,/cancelled/)
  assert.deepEqual(get(),[])
  assert.equal((await tool.run(input)).isError,true)
  assert.equal(launches,1)
  config.testingEnabled=true
  assert.equal(get().length,1)
})
