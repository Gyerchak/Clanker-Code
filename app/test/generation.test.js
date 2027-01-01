import test from "node:test"
import assert from "node:assert/strict"
import {join} from "node:path"
import {tmpdir} from "node:os"
import {mkdtemp, writeFile, rm} from "node:fs/promises"
import {creatorState} from "../tools/studio/creative.mjs"
import {allowedSources, sourceOrder, changeSource, generationInstruction, generationDenial} from "../tools/studio/generation-policy.mjs"
import {assessTake, generateMedia, generationPlan} from "../tools/studio/generation.mjs"
import {mcpPlan} from "../src/context/mcp-routing.js"
import {filmProfile} from "../src/context/filmprofile.js"
import {selectedQuality} from "../tools/studio/direction.mjs"
import {copilotImage} from "../src/context/copilot.js"
import {builtInSetup} from "../src/context/setupchoices.js"

const fresh=()=>creatorState({creative:{enabled:true}})
const request={kind:"image",source:"gpt",prompt:"One red kite"}
const media={bytes:Buffer.from("mock"),mime:"image/png",negativeMode:"instruction"}
const server={command:"test",args:[],env:[{name:"secret",value:"private"}]}
const run=(input,overrides)=>generateMedia(input,{
  current:()=>({state:fresh(),web:true}),connection:()=>undefined,key:()=>"test",
  approve:async()=>true,api:async()=>media,...overrides,
},AbortSignal.timeout(2000))

test("Preset generation choices are separate from ordinary Creative defaults",()=>{
  const ready=creatorState(builtInSetup("preset-coding").mix)
  assert.equal(ready.enabled,false)
  assert.equal(ready.negativePrompts,"always")
  assert.equal(generationInstruction(ready),undefined)
  for(const id of ["video","gamedev"]){
    const state=creatorState(builtInSetup(id).mix)
    assert.equal(state.enabled,id==="video")
    assert.deepEqual(allowedSources(state,"image"),["local","copilot","gpt","gemini","qwen"])
    assert.deepEqual(allowedSources(state,"video"),["local","gpt","gemini","qwen"])
  }
  for (const state of [ready,fresh()]) {
    assert.deepEqual(allowedSources(state,"image"),["local","copilot","gpt"])
    assert.deepEqual(allowedSources(state,"video"),["local","gpt"])
  }
  assert.ok(!sourceOrder.video.includes("copilot"))
  assert.doesNotMatch(generationInstruction(fresh(),false),/copilot|gpt|gemini|qwen/)
})

test("Only checked choices can affect a request, direction or native tool permission",async t=>{
  const state=fresh()
  const apply=(source,patch)=>Object.assign(state,changeSource(state,"image",source,patch))
  assert.equal(generationDenial(state,"image_gen__imagegen",{}),undefined)
  apply("gpt",{model:"gpt-image-2",settings:{quality:"high",unrelated:"private"}})
  assert.ok(generationDenial(state,"image_gen__imagegen",{}))
  assert.deepEqual(generationPlan(state,"image","gpt").settings,{size:"1024x1024",quality:"high"})
  apply("gpt")
  assert.throws(()=>apply("gpt",{model:"incorrect"}),/Enable/)
  assert.throws(()=>generationPlan(state,"image","gpt"),/disabled/)
  assert.ok(generationDenial(state,"mcp__clanker__creative_generate",request))
  assert.ok(generationDenial(state,"mcp__acode__creative_generate",request))
  assert.ok(generationDenial(state,"mcp__unrelated__generate_video",{}))
  assert.equal(generationDenial(state,"Bash",{}),undefined)
  apply("local");apply("copilot")
  assert.match(generationInstruction(state),/images: none/)
  assert.deepEqual(allowedSources(state,"video"),["local","gpt"])
  const direction=filmProfile({creative:state},[],{id:"possible",text:"when possible"})
  assert.doesNotMatch(JSON.stringify(direction),/private|gpt-image-2|advanced/)
  const dir=await mkdtemp(join(tmpdir(),"direction-"))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const file=join(dir,"direction.json")
  await writeFile(file,JSON.stringify(direction))
  assert.throws(()=>selectedQuality(file,{localImage:true}),/disabled/)
  assert.equal(selectedQuality(file).negativePrompts,"always")
  apply("gpt")
  assert.equal(generationPlan(state,"image","gpt").model,"gpt-image-2")
  assert.deepEqual(allowedSources({generation:{video:{}}},"video"),[])
})

test("the enabled dedicated MCP is preferred, stays private and never falls back on error",async()=>{
  const servers={"media-gpt":{command:"test",env:{token:"private"}}}
  for (const engine of ["codex","clanker","claude"]) {
    const plan=media=>mcpPlan(servers,{mcpAccess:{[engine]:{"media-gpt":true}}},engine,true,x=>x,media)
    assert.equal(plan().entries["media-gpt"],undefined)
    assert.doesNotMatch(JSON.stringify(plan().rows),/private/)
    assert.equal(plan("media-gpt").entries["media-gpt"].command,"test")
  }
  let calls=0
  await assert.rejects(run(request,{connection:()=>server,key:()=>assert.fail(),
    approve:plan=>{assert.equal(plan.method,"mcp");assert.doesNotMatch(JSON.stringify(plan),/private/);return true},
    mcp:async()=>{calls++;throw Error("provider failed")},api:()=>assert.fail()}),/provider failed/)
  assert.equal(calls,1)
  await assert.rejects(run({...request,kind:"video"},{}),/media-gpt/)
})

test("denial, offline mode, missing credentials or changed settings prevent dispatch",async()=>{
  let sends=0
  const guarded=options=>run(request,{api:()=>{sends++;return media},...options})
  await assert.rejects(guarded({approve:()=>false}),/cancelled/)
  await assert.rejects(guarded({key:()=>undefined}),/Connect/)
  await assert.rejects(guarded({current:()=>({state:fresh(),web:false})}),/web access off/)
  const state=fresh()
  await assert.rejects(guarded({current:()=>({state,web:true}),approve:()=>{
    state.imageMatch="off";return true
  }}),/changed/)
  await assert.rejects(guarded({current:()=>({state,web:true}),approve:()=>{
    Object.assign(state,changeSource(state,"image","gpt"));return true
  }}),/disabled/)
  assert.equal(sends,0)
})

test("automatic exclusions and review choices stay independent of user exclusions",async()=>{
  const result=await run(request,{})
  assert.ok(result.plan.negative)
  assert.deepEqual(result.checks.map(([id])=>id),["brief","reference","detail"])
  const current=()=>({state:{...fresh(),negativePrompts:"off",imageMatch:"off"},web:true})
  const off=await run(request,{current})
  assert.equal(off.plan.negative,"")
  assert.deepEqual(off.checks,[])
  const explicit=await run({...request,negative:"second kite"},{current})
  assert.equal(explicit.plan.negative,"second kite")
})

test("review requires evidence for every check, including timed motion and continuity",()=>{
  const plan={kind:"video",review:"strict"}
  const observations={brief:{pass:true,observed:"One blue ball rolls left."},motion:{pass:true,observed:"Roll starts."},
    reference:{pass:true,observed:"The blue matches the guide."},detail:{pass:true,observed:"Inside edge in focus."}}
  assert.throws(()=>assessTake(plan,observations),/timestamp/)
  observations.motion.observed="Roll starts at frame 10."
  assert.throws(()=>assessTake(plan,observations),/continuity/)
  observations.continuity={pass:false,observed:"Missing contact at 1.4s."}
  assert.deepEqual(assessTake(plan,observations).failures,["continuity"])
  observations.continuity={pass:true,observed:"Contact throughout, checked at F35."}
  assert.ok(assessTake(plan,observations).passed)
  assert.throws(()=>assessTake({...plan,review:"off"},{}),/off/)
})

test("Copilot image requires an actual file from a separate CLI turn",{skip:process.platform==="win32"},async t=>{
  const dir=await mkdtemp(join(tmpdir(),"copilot-picture-"))
  const prior={...process.env}
  const env={PATH:dir,HOME:dir,XDG_DATA_HOME:dir,COPILOT_HOME:dir,GH_TOKEN:"private",COPILOT_GITHUB_TOKEN:""}
  t.after(async()=>{
    for (const key of Object.keys(env)) {
      if (key in prior) process.env[key]=prior[key]
      else delete process.env[key]
    }
    await rm(dir,{recursive:true,force:true})
  })
  Object.assign(process.env,env)
  const cli=join(dir,"copilot")
  const stub='#!'+process.execPath+'\nconst fs=process.getBuiltinModule("node:fs")\n'
  await writeFile(cli,stub+'console.log("An answer")',{mode:0o700})
  const input={prompt:"red kite",negative:"string",settings:{aspectRatio:"1:1"},signal:AbortSignal.timeout(5000)}
  await assert.rejects(copilotImage(input),/exactly one picture/)
  await writeFile(cli,stub+
    'const input=fs.readFileSync(0,"utf8");if(!input.includes("red kite")||!input.includes("string")||process.env.GH_TOKEN)process.exit(1)\n'+
    'fs.writeFileSync("image.png",Buffer.from("89504e470d0a1a0a","hex"))')
  const result=await copilotImage(input)
  assert.equal(result.mime,"image/png")
  assert.equal(result.negativeMode,"instruction")
})
