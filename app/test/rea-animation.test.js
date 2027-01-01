import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { execFileSync, spawnSync } from "node:child_process"
import { reaAnimationInfo, reaAnimationInstalled, reaVideoCli, quoteShell } from "../tools/rea-animation/runtime.js"
import { reaVideoSkill, reaVideoSkillDir } from "../tools/rea-animation/skill.js"
import { reaAnimationStatus } from "../tools/rea-animation/index.js"
import { readWorkflows, toolRoot, workflowPrompt } from "../tools/catalog.mjs"
import { coreSetups, useSetup } from "../src/context/setupchoices.js"
import { reaAnimationInstructions, reaVideoInstructions, videoInspection } from "../src/context/rea-animation-policy.js"
import { inspectionReminders } from "../src/context/rea-policy.js"

const video = useSetup({},coreSetups.find(row => row.id === "video"))
const runtimeInfo = {
  available:true, version:"0.1.0", pythonPath:"/opt/rea/bin/python",
  cliPath:"/opt/rea/bin/rea-video", command:"/opt/rea/bin/rea-video",
  fallback:"/opt/rea/bin/python -m rea_video", skillDir:reaVideoSkillDir(),
}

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
  const legacy = {...useSetup({},coreSetups.find(row => row.id === "video")),sidebar:{},toolWorkflows:["rea","rea-animation","bloodshot"]}
  const config = {reaAnimation:{analysis:"timing"},sessionAgentMix:{one:legacy}}
  const original = structuredClone(config)
  const cards = readWorkflows([join(toolRoot,"workflows")],legacy.toolWorkflows)
  const videoCard=cards.find(card=>card.slug==="rea-animation")
  assert.ok(videoCard && workflowPrompt(cards).includes(videoCard.summary))
  assert.ok(videoCard.summary.length<=64)
  assert.match(videoCard.title,/REA-Media/)
  assert.match(videoCard.body,/upstream rea-video CLI/)
  assert.doesNotMatch(videoCard.body,/rea_animation_inspect/)
  assert.ok(cards.find(card=>card.slug==="bloodshot"))
  const on = videoInspection(config,"one",()=>true)
  assert.deepEqual(on,{analysis:"timing",enabled:true,automatic:true,guideFps:24})
  const missing = videoInspection(config,"one",()=>false)
  assert.equal(missing.enabled,false)
  assert.equal(reaAnimationInstalled({pythonPath:"relative"}),false)
  const never = () => assert.fail("unrelated profiles must not probe")
  for(const override of [{preferencesPaused:true},{creative:{enabled:false}},{creative:{video:false}},
      {creative:{enabled:true,renderer:"Blender",output:"still"}},{handwritten:"custom"},
      {setupId:"mine"},{setupId:undefined},{toolWorkflows:legacy.toolWorkflows.filter(c=>c!=="rea-animation")}]) {
    const other = {agentMix:{...legacy,...override}}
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

test("video and file switches independently repeat only the short instruction per prompt", () => {
  const config = {reaAnimation:{enabled:true,analysis:"timing",guideFps:24},rea:{enabled:true}}
  const short = reaAnimationInstructions(config.reaAnimation, true, { info:runtimeInfo, cwd:"/work/project" })
  const full = reaVideoInstructions(config.reaAnimation, true, { info:runtimeInfo, cwd:"/work/project" })
  const parts = [{id:"rea",text:"files"},{id:"rea-animation",text:short},{id:"rea-video",text:full},{id:"other",text:"other"}]
  assert.equal(reaAnimationInstructions({enabled:false}),undefined)
  assert.match(short,/^# REA-Media · upstream rea-video/)
  assert.match(short,/\/opt\/rea\/bin\/rea-video/)
  assert.match(short,/PATH resolves to this script/)
  assert.match(short,/\/opt\/rea\/bin\/python -m rea_video/)
  assert.match(short,/Workspace directory: \/work\/project/)
  assert.match(short,/24 fps/)
  assert.doesNotMatch(short,/rea_animation_inspect/)
  assert.match(full,/^# REA-Media · upstream rea-video skill/)
  assert.match(full,/PATH resolves to this script/)
  assert.match(full,/rea-video survey/)
  assert.match(full,/references\/taxonomy\.md/)
  assert.equal(full.split(reaVideoSkill().method).length,2)
  const moduleOnly = {...runtimeInfo,cliPath:undefined,command:runtimeInfo.fallback}
  const modulePrompt = reaVideoInstructions(config.reaAnimation,true,{info:moduleOnly})
  assert.match(modulePrompt,/Use the installed command above wherever the skill says `rea-video`/)
  assert.doesNotMatch(modulePrompt,/from PATH when available/)
  assert.match(reaAnimationInstructions(config.reaAnimation,false),/unavailable/)
  assert.equal(reaVideoInstructions({enabled:false}),undefined)
  assert.equal(reaVideoInstructions(config.reaAnimation,false),undefined)
  assert.match(reaAnimationInstructions({automatic:true,enabled:false}),/could not detect/)
  assert.match(reaAnimationInstructions({enabled:true},true,{info:{available:false,error:"Missing ffmpeg from PATH."}}),/Missing ffmpeg/)
  assert.deepEqual(inspectionReminders(config,parts),["files",short])
  assert.deepEqual(inspectionReminders(config,parts,"changed\n"+short),["files"])
  assert.deepEqual(inspectionReminders({reaAnimation:config.reaAnimation},parts),[short])
  assert.deepEqual(inspectionReminders({rea:config.rea},parts),["files"])
  assert.deepEqual(inspectionReminders(config,undefined),[])
})

test("bundled upstream skill and references are complete and license-attributed", () => {
  const skill = reaVideoSkill()
  assert.ok(skill)
  const source = join(reaVideoSkillDir(),"SKILL.md")
  const raw = readFileSync(source,"utf8")
  assert.match(raw,/^---\nname: rea-video\n/)
  assert.equal(skill.method,raw.slice(raw.indexOf("\n---\n")+5).trim())
  assert.ok(skill.method.includes("# rea-video"))
  for(const [,file] of skill.method.matchAll(/\]\(((?:references|scripts)\/[^)]+)\)/g))
    assert.ok(existsSync(join(reaVideoSkillDir(),file)),file)
  for(const file of ["references/taxonomy.md","references/review.md","references/output-template.md","LICENSE","NOTICE"])
    assert.ok(existsSync(join(reaVideoSkillDir(),file)),file)
  assert.match(readFileSync(join(reaVideoSkillDir(),"LICENSE"),"utf8"),/Apache License/)
  assert.match(readFileSync(join(reaVideoSkillDir(),"NOTICE"),"utf8"),/JuneYaooo/)
})

test("only usable console scripts take priority over the module fallback", async t => {
  const dir = await mkdtemp(join(tmpdir(),"rea video "))
  t.after(()=>rm(dir,{recursive:true,force:true}))
  const windows = process.platform === "win32"
  const python = join(dir,windows ? "python.exe" : "python")
  const script = join(dir,windows ? "rea-video.exe" : "rea-video")
  assert.equal(reaVideoCli(python),undefined)
  await writeFile(script,"",{mode:0o755})
  assert.equal(reaVideoCli(python),undefined)
  await writeFile(script,"metadata only")
  if (!windows) {
    await chmod(script,0o644)
    assert.equal(reaVideoCli(python),undefined)
    await chmod(script,0o755)
  }
  assert.equal(reaVideoCli(python),script)
})

test("runtime status is static and rejects relative interpreters", async t => {
  if (process.platform !== "win32") {
    assert.equal(quoteShell("/opt/rea/bin/rea-video"),"/opt/rea/bin/rea-video")
    assert.match(quoteShell("/tmp/with space/rea-video"),/^'\/tmp\/with space\/rea-video'$/)
  }
  const info = await reaAnimationStatus({pythonPath:"relative/python"})
  assert.equal(info.available,false)
  assert.equal(info.version,null)
  assert.match(info.error,/absolute/)
  assert.equal(reaAnimationInfo({pythonPath:"relative/python"}).available,false)
  const cwd = await mkdtemp(join(tmpdir(),"rea-media-status-"))
  t.after(()=>rm(cwd,{recursive:true,force:true}))
  const result = spawnSync(process.execPath,[join(toolRoot,"studio.mjs"),"rea-media","status"],{
    cwd,encoding:"utf8",env:{...process.env,CLANKER_REA_ANIMATION_PYTHON:"relative/python"},
  })
  assert.equal(result.status,0,result.stderr)
  assert.equal(JSON.parse(result.stdout).available,false)
})

test("real rea-video CLI runs directly from the detected runtime", {skip:(process.env.CLANKER_REA_ANIMATION_TEST ?? process.env.ACODE_REA_ANIMATION_TEST)!=="1"},async t => {
  const cwd = await mkdtemp(join(tmpdir(),"rea video "))
  t.after(()=>rm(cwd,{recursive:true,force:true}))
  const file = join(cwd,"real clip.mp4")
  execFileSync("ffmpeg",["-nostdin","-v","error","-f","lavfi","-i","testsrc2=s=320x180:r=24:d=0.5",
    "-c:v","libx264",file])
  const info = await reaAnimationStatus()
  assert.ok(info.available,info.error)
  assert.match(info.command,/rea-video|rea_video/)
  const args = info.cliPath ? ["probe",file] : ["-m","rea_video","probe",file]
  const result = spawnSync(info.cliPath || info.pythonPath,args,{cwd,encoding:"utf8"})
  assert.equal(result.status,0,result.stderr)
  const probe = JSON.parse(result.stdout)
  assert.equal(probe.width,320)
  assert.equal(probe.height,180)
})
