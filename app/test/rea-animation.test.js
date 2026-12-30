import test from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, readdir, rm, stat, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { execFileSync } from "node:child_process"
import { reaAnimationInstalled } from "../tools/rea-animation/runtime.js"
import { reaAnimationCapabilities, reaAnimationStatus, runReaAnimation, shotGuide } from "../tools/rea-animation/index.js"
import { readWorkflows, toolRoot, workflowPrompt } from "../tools/catalog.mjs"
import { coreSetups, useSetup } from "../src/context/setupchoices.js"
import { reaAnimationInstructions, videoInspection } from "../src/context/rea-animation-policy.js"
import { inspectionReminders } from "../src/context/rea-policy.js"

const video = useSetup({},coreSetups.find(row => row.id === "video"))

test("VideoCreator keeps media discovery independent of optional legacy cards", () => {
  assert.equal(video.toolWorkflows.length,17)
  assert.ok(video.toolWorkflows.includes("rea"))
  assert.ok(!video.toolWorkflows.includes("rea-animation"))
  const config={sessionAgentMix:{one:video}}
  const never=()=>assert.fail("Do not probe for an explicit override or a removed REA card")
  assert.equal(videoInspection(config,"one",()=>true).enabled,true)
  assert.equal(videoInspection(config,"one",()=>false).enabled,false)
  assert.equal(videoInspection({...config,reaAnimation:{enabled:false}},"one",never).enabled,false)
  assert.equal(videoInspection({...config,reaAnimation:{enabled:true}},"one",never).enabled,true)
  for(const override of [{sidebar:{}},{toolWorkflows:video.toolWorkflows.filter(c=>c!=="rea")},{preferencesPaused:true}])
    assert.equal(videoInspection({agentMix:{...video,...override}},"two",never).enabled,undefined)
})

test("legacy VideoCreator uses the installed local runtime only in the active setup and never changes the global switch", () => {
  const video = {...useSetup({},coreSetups.find(row => row.id === "video")),sidebar:{},toolWorkflows:["rea","rea-animation","bloodshot"]}
  const config = {reaAnimation:{analysis:"timing"},sessionAgentMix:{one:video}}
  const original = structuredClone(config)
  const cards = readWorkflows([join(toolRoot,"workflows")],video.toolWorkflows)
  const videoCard=cards.find(card=>card.slug==="rea-animation")
  assert.ok(videoCard && workflowPrompt(cards).includes(videoCard.summary))
  assert.ok(videoCard.summary.length<=64)
  assert.ok(cards.find(card=>card.slug==="bloodshot"))
  const on = videoInspection(config,"one",()=>true)
  assert.deepEqual(on,{analysis:"timing",enabled:true,automatic:true,guideFps:24})
  assert.match(reaAnimationInstructions(on),/rea_animation_inspect.*timing/)
  assert.match(reaAnimationInstructions(on),/^# REA-Media/)
  assert.match(reaAnimationInstructions(on,false),/\/rea-media/)
  assert.match(videoCard.title,/REA-Media/)
  const missing = videoInspection(config,"one",()=>false)
  assert.equal(missing.enabled,false)
  assert.match(reaAnimationInstructions(missing),/could not detect/)
  assert.equal(reaAnimationInstalled({pythonPath:"relative"}),false)
  const never = () => assert.fail("unrelated profiles must not probe")
  for(const override of [{preferencesPaused:true},{creative:{enabled:false}},{creative:{video:false}},
      {creative:{enabled:true,renderer:"Blender",output:"still"}},{handwritten:"custom"},
      {setupId:"mine"},{setupId:undefined},{toolWorkflows:video.toolWorkflows.filter(c=>c!=="rea-animation")}]) {
    const other = {agentMix:{...video,...override}}
    assert.equal(videoInspection(other,"two",never).enabled,undefined)
  }
  assert.equal(videoInspection(config,"two",never).enabled,undefined)
  assert.deepEqual(config,original)
  for(const enabled of [false,true]) {
    const explicit = {...config,reaAnimation:{enabled}}
    assert.equal(videoInspection(explicit,"one",never).enabled,enabled)
    assert.equal(videoInspection(explicit,"two",never).enabled,enabled)
  }
})

test("project shot times onto a shared clock, excluding duplicate changes and the next shot", () => {
  assert.equal(shotGuide({start:0.333,end:0.667,beats:[0.334,0.5,0.504,0.66]},24),"frames 8–15 · check 12")
  assert.equal(shotGuide({start:0.667,end:1},24),"frames 16–23")
  assert.match(shotGuide({start:0.5,end:0.501},30),/review manually/)
})

async function setup(t) {
  const cwd = await mkdtemp(join(tmpdir(),"rea video "))
  const initial = process.env.CLANKER_BOX_DIR
  process.env.CLANKER_BOX_DIR = cwd
  t.after(async () => {
    if (initial === undefined) delete process.env.CLANKER_BOX_DIR
    else process.env.CLANKER_BOX_DIR = initial
    await rm(cwd,{recursive:true,force:true})
  })
  return {cwd, workspaceOnly:true}
}

test("video and file switches independently repeat relevant instructions only once per prompt", () => {
  const config = {reaAnimation:{enabled:true,analysis:"timing"},rea:{enabled:true}}
  const video = reaAnimationInstructions(config.reaAnimation)
  const parts = [{id:"rea",text:"files"},{id:"rea-animation",text:video},{id:"other",text:"other"}]
  assert.equal(reaAnimationInstructions({enabled:false}),undefined)
  assert.match(video,/rea_animation_inspect.*timing/)
  assert.match(reaAnimationInstructions(config.reaAnimation,false),/unavailable/)
  assert.deepEqual(inspectionReminders(config,parts),["files",video])
  assert.deepEqual(inspectionReminders(config,parts,"changed\n"+video),["files"])
  assert.deepEqual(inspectionReminders({reaAnimation:config.reaAnimation},parts),[video])
  assert.deepEqual(inspectionReminders({rea:config.rea},parts),["files"])
  assert.deepEqual(inspectionReminders(config,undefined),[])
})

test("video adapter rejects unsupported commands, links, playlists and workspace escapes before decoding", async t => {
  const options = await setup(t)
  const file = join(options.cwd,"bad.mp4")
  await writeFile(file,"#EXTM3U\n#EXTINF:4\nhttps://example.invalid/stream")
  assert.deepEqual(reaAnimationCapabilities().map(m=>m.id),["breakdown","timing","probe"])
  assert.equal((await reaAnimationStatus({pythonPath:"relative"})).available,false)
  await assert.rejects(runReaAnimation("remake-run",file,options),/Unknown/)
  for (const input of ["https://example.invalid/ref.mp4","//server/file.mp4","bad\nname.mp4"])
    await assert.rejects(runReaAnimation("timing",input,options),/local video/)
  await assert.rejects(runReaAnimation("probe","../other.mp4",options),/workspace/)
  await assert.rejects(runReaAnimation("probe","song.mp3",options),/MP4/)
  await assert.rejects(runReaAnimation("breakdown",file,options),/container/)
  assert.deepEqual(await readdir(join(options.cwd,"work/rea-animation")),[])
  if (process.platform !== "win32") {
    await symlink(file,join(options.cwd,"link.mp4"))
    await assert.rejects(runReaAnimation("probe","link.mp4",options),/linked/)
  }
  await assert.rejects(runReaAnimation("probe",file,{...options,signal:AbortSignal.abort()}),{name:"AbortError"})
})

test("isolated video execution uses a single snapshot, discards diagnostics and cancels cleanly", {skip:process.platform==="win32"},async t => {
  const options = await setup(t)
  const pythonPath = join(options.cwd,"mock python")
  const file = join(options.cwd,"--video.mp4")
  await writeFile(file, Buffer.from("000000186674797069736f6d00000000","hex"))
  await writeFile(pythonPath, "#!"+process.execPath+"\n"+`
    const assert = require("node:assert/strict")
    const fs = require("node:fs")
    assert.equal(process.env.HOME,process.cwd())
    assert.equal(process.env.NODE_OPTIONS,undefined)
    const [isolated,quiet,script,mode,input] = process.argv.slice(2)
    assert.equal(isolated,"-I")
    assert.equal(quiet,"-B")
    assert.ok(script.endsWith("inspect_video.py"))
    if (mode==="status") console.log(JSON.stringify({version:"0.1.0"}))
    else if (mode==="timing") setInterval(()=>{},1000)
    else {
      assert.equal(input,"input.mp4")
      assert.deepEqual(fs.readdirSync("."),[input])
      fs.mkdirSync("report")
      fs.writeFileSync("report/VIDEO.md","fixture")
      console.error("raw diagnostics")
      console.log(JSON.stringify({version:"0.1.0",width:320,height:180,fps:24,seconds:4,codec:"h264",
        audio:false,privateTag:"untrusted text",shots:2,timeline:[{index:1,start:0,end:2,transition_in:"start"}]}))
    }
  `, {mode:0o700})
  options.pythonPath = pythonPath
  assert.ok((await reaAnimationStatus(options)).available)
  const result = await runReaAnimation("breakdown","--video.mp4",options)
  assert.match(result.output,/2 detected shots/)
  assert.doesNotMatch(result.output,/diagnostics|untrusted/)
  assert.equal(result.truncated,true)
  assert.deepEqual(await readdir(result.reportDir),["VIDEO.md"])
  assert.equal((await stat(file)).size,16)
  await assert.rejects(runReaAnimation("timing",file,{...options,timeoutMs:250}),/timed out/)
})

test("real rea-video probes, times and writes a validated local breakdown", {skip:(process.env.CLANKER_REA_ANIMATION_TEST ?? process.env.ACODE_REA_ANIMATION_TEST)!=="1"},async t => {
  const options = await setup(t)
  const file = join(options.cwd,"real clip.mp4")
  execFileSync("ffmpeg",["-nostdin","-v","error","-f","lavfi","-i","testsrc2=s=320x180:r=24:d=1.5",
    "-f","lavfi","-i","testsrc=s=320x180:r=24:d=1.5","-filter_complex","[0:v][1:v]concat=n=2:v=1:a=0,format=yuv420p","-c:v","libx264",file])
  const status = await reaAnimationStatus(options)
  assert.ok(status.available,status.error)
  assert.match((await runReaAnimation("probe",file,options)).output,/320 × 180 · 24 fps · 3 s/)
  const config = {sessionAgentMix:{test:video}}
  const inspection = videoInspection(config,"test")
  assert.equal(inspection.enabled,true)
  const reminder = reaAnimationInstructions(inspection)
  const parts = [{id:"rea-animation",text:reminder}]
  assert.deepEqual(inspectionReminders(config,parts,undefined,"test"),[reminder])
  assert.deepEqual(inspectionReminders(config,parts,undefined,"other"),[])
  const timing = await runReaAnimation("timing",file,{...options,guideFps:inspection.guideFps})
  assert.match(timing.output,/frames 0–35/)
  assert.match(timing.output,/frames 36–71/)
  assert.match(timing.output,/2 detected shots/)
  assert.match(timing.output,/#2  1\.5–3 s/)
  const {reportDir,output} = await runReaAnimation("breakdown",file,options)
  assert.match(output,/2 detected shots/)
  assert.doesNotMatch(output,/VideoCreator/)
  for (const name of ["report.html","VIDEO.md","storyboard.jpg","video/timeline.md"])
    assert.ok((await stat(join(reportDir,name))).size)
  execFileSync(status.pythonPath,["-I","-m","rea_video","videomd",reportDir,"--check"],{cwd:options.cwd,env:{PATH:process.env.PATH,HOME:options.cwd}})
})
