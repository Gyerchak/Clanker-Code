import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync, mkdtempSync, writeFileSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {spawnSync} from "node:child_process"
import {freshProfileDefaults} from "../src/context/presetdefaults.js"
import {availableSetups, builtInSetup, captureMix, followBriefFor, saveSidebarChoice, sidebarChoice, useSetup} from "../src/context/setupchoices.js"
import {briefInstructions, briefSettings, matchCriteria, promptInstructions} from "../tools/studio/brief.mjs"
import {creatorState, defaults, togglePromptOption, creativeBrief} from "../tools/studio/creative.mjs"
import {directionPreview,filmProfile} from "../src/context/filmprofile.js"
import {plan,selectedQuality} from "../tools/studio/direction.mjs"
import {reviewPrompts, promptPlan} from "../tools/studio/prompt-review.mjs"
import {readWorkflows,toolRoot} from "../tools/catalog.mjs"
import {checkEvidence} from "../tools/studio/review.mjs"

const root=()=>mkdtempSync(join(tmpdir(),"clanker-brief-"))
const load=file=>JSON.parse(readFileSync(file,"utf8"))
const cards=readWorkflows([join(toolRoot,"workflows")])
const mode={id:"possible",text:"When applicable"}
test("Follow my request defaults cover an existing box, fresh config and minimal and video setups",()=>{
  for(const s of [{},freshProfileDefaults(),load(new URL("../box-template/box/settings.json",import.meta.url))]){
    for (const id of ["clean","preset-clean","video"]){
      const ctx={...s,agentMix:useSetup({},builtInSetup(id))}
      assert.deepEqual(sidebarChoice(ctx,null,"followBrief"),{enabled:false,level:"balanced"})
    }
  }
  for(const name of ["follow-brief","visual-prompt-review","reuse-local-media"]){
    const row=cards.find(x=>x.slug===name)
    assert.ok(row.file.endsWith("SKILL.md"))
  }
  assert.ok(availableSetups({}).some(row=>row.id==="video"))
  assert.equal(briefInstructions({enabled:false}),undefined)
  assert.equal(briefInstructions(),undefined)
  assert.match(briefInstructions({enabled:true}),/identity, age, gender/)
  assert.doesNotMatch(briefInstructions({enabled:true,level:"essential"}),/defining details/)
  assert.match(briefInstructions({enabled:true,level:"ask"}),/before resolving/)
  assert.match(briefInstructions({enabled:true,level:"ask"},false),/Questions are disabled/)
  assert.deepEqual(briefSettings({level:"untrusted text",enabled:42}),{enabled:false,level:"balanced"})
})

test("An opt-out follows Live across tabs and a setup can override it locally",()=>{
  const cfg={agentMix:{},sessionAgentMix:{a:useSetup({},builtInSetup("video")),b:{}},askQuestions:false}
  saveSidebarChoice(cfg,"b","followBrief",{enabled:false,level:"ask"})
  assert.deepEqual(followBriefFor(cfg,"a"),{enabled:false,level:"ask"})
  assert.equal(followBriefFor(cfg,"a",{sidebar:{followBrief:{level:"strict"}}}).enabled,false)
  saveSidebarChoice(cfg,"a","followBrief",{enabled:true,level:"essential"})
  assert.equal(followBriefFor(cfg,"b").enabled,false)
  assert.equal(followBriefFor(cfg,"a").level,"essential")
  assert.equal(cfg.sessionAgentMix.a.setupDirty,true)
  const copy=captureMix(cfg,cfg.sessionAgentMix.a)
  assert.deepEqual(copy.sidebar.followBrief,{enabled:true,level:"essential"})
  assert.equal(copy.sidebar.askQuestions,undefined)
  copy.sidebar.followBrief.enabled=false
  assert.equal(followBriefFor(cfg,"a").enabled,true)
  assert.equal(followBriefFor({...cfg,agentMixFile:"agents"},"a").enabled,false)
  assert.equal(cfg.askQuestions,false)
})

test("Independent media switches remember degrees through JSON reload and do not replace old choices",()=>{
  for(const mix of [{},{creative:{}},builtInSetup("video").mix]){
    const q=creatorState(mix)
    assert.equal(q.imageMatch,"strict");assert.equal(q.videoMatch,"strict")
    assert.equal(q.negativePrompts,"always")
  }
  let saved={creative:{enabled:true,video:true,imageMatch:"essential",videoMatch:"close",fps:30}}
  const change=(key,val)=>{
    const state=creatorState(saved)
    saved=JSON.parse(JSON.stringify({creative:{...state,...togglePromptOption(state,key,val)}}))
  }
  change("videoMatch");change("imageMatch");change("negativePrompts")
  assert.equal(promptInstructions(creatorState(saved)),undefined)
  change("imageMatch");assert.equal(creatorState(saved).imageMatch,"essential")
  assert.equal(creatorState(saved).videoMatch,"off")
  change("videoMatch");assert.equal(creatorState(saved).videoMatch,"close")
  assert.equal(creatorState(saved).negativePrompts,"off")
  assert.equal(creatorState(saved).fps,30)
  assert.throws(()=>change("imageMatch","unexpected"))
  const text=creativeBrief(saved.creative)
  assert.match(text,/Image match · essential/);assert.match(text,/Video match · close/)
  assert.doesNotMatch(text,/Always prepare and use/)
  assert.match(creativeBrief({output:"still",videoMatch:"off"}),/Image match · strict/)
  assert.doesNotMatch(creativeBrief({output:"still",videoMatch:"off"}),/Video match/)
  assert.doesNotMatch(creativeBrief({output:"model"}),/Visual prompt review/)
})

test("Exported direction, preview, plan and evidence use the selected image and video degrees",()=>{
  const dir=root(),file=join(dir,"direction.json")
  const mix={creative:{enabled:true,negativePrompts:"always",imageMatch:"close",videoMatch:"essential",personal:"private"}}
  const profile=filmProfile(mix,[],mode)
  assert.ok(!JSON.stringify(profile).includes("private"))
  assert.match(directionPreview(profile),/Video match · essential/)
  writeFileSync(file,JSON.stringify(profile))
  const out=join(dir,"take")
  plan({brief:"Ceramic cup sliding across a desk",out,profile:[],quality:selectedQuality(file),prompted:"both",entries:cards.filter(r=>r.slug==="animation")})
  const project=load(join(out,"project.json")),data=load(join(out,"evidence.json"))
  assert.deepEqual(Object.keys(project.promptReview.image.checks),["brief","reference"])
  assert.deepEqual(Object.keys(project.promptReview.video.checks),["brief"])
  assert.ok(project.promptReview.video.negative.includes("flicker"))
  assert.ok(!project.promptReview.image.negative.includes("flicker"))
  assert.ok(checkEvidence(out,project,data).includes("Add video prompt evidence"))
  const paused=filmProfile({...mix,preferencesPaused:true},[],mode)
  writeFileSync(file,JSON.stringify(paused))
  assert.deepEqual(promptPlan(selectedQuality(file)),{})
  assert.equal(promptInstructions(selectedQuality(file)),undefined)
})

test("A later successful check supersedes only the matching shot and medium",()=>{
  const project={prompted:"both",promptReview:promptPlan(defaults,"a rider")}
  const observation=(kind,shot)=>({shot,prompt:"one rider",negative:"extra limbs",settings:"seed 7, cfg 2",conditioning:"active",artifact:"proof",
    checks:Object.fromEntries(matchCriteria(kind,"strict").map(([key])=>[key,{pass:true,observed:kind==="video"?"frame 19, boot planted":"one visible rider"}]))})
  const pic=observation("image",1), clip=observation("video",1)
  const log={image:[pic],video:[{...clip,checks:{...clip.checks,continuity:{pass:false,observed:"flicker at F12"}}}]}
  const inspect=()=>reviewPrompts(project,log,()=>{})
  assert.equal(inspect().length,1)
  log.video.push(observation("video",2));assert.equal(inspect().length,1)
  log.video.push(clip);assert.deepEqual(inspect(),[])
  pic.conditioning="ignored";pic.limitation="fixed sampler"
  assert.equal(inspect().length,1)
  pic.conditioning="active";pic.checks.detail.observed=""
  assert.equal(inspect().length,1)
  assert.deepEqual(reviewPrompts({},null,()=>{}),[])
})

test("Studio command refuses a graph with inactive conditioning and preserves original inputs",()=>{
  const src=join(root(),"shot.json"),out=src+".copy"
  const input={encoder:{class_type:"CLIPLoader",inputs:{}},p:{class_type:"CLIPTextEncode",inputs:{clip:["encoder",0],text:"single cup"}},
    z:{class_type:"ConditioningZeroOut",inputs:{conditioning:["p",0]}},
    s:{class_type:"KSampler",inputs:{positive:["p",0],negative:["z",0],cfg:1}}}
  writeFileSync(src,JSON.stringify(input))
  const run=(...extra)=>spawnSync(process.execPath,[join(toolRoot,"studio.mjs"),"prompt-graph",src,"--media","image","--negative","two cups","--out",out,...extra],{encoding:"utf8"})
  assert.match(run().stderr,/Inactive CFG/)
  assert.equal(run("--cfg","1.5").status,0)
  assert.equal(load(out).negative_s.inputs.text,"two cups")
  assert.equal(load(out).s.inputs.cfg,1.5)
  assert.deepEqual(load(src),input)
  assert.notEqual(run("--cfg","2").status,0)
  assert.equal(load(out).s.inputs.cfg,1.5)
})

test("local media guidance follows the creative switch and never grants upload status",()=>{
  for(const output of ["animation","still","model"]){
    const mix={creative:{enabled:true,output}}
    const profile=filmProfile(mix,[],mode)
    assert.equal(profile.quality.reuseLocalMedia,"on")
    assert.match(directionPreview(profile),/reuse-local-media.*Never turn a download into a user upload/)
    mix.creative.reuseLocalMedia="off"
    assert.doesNotMatch(directionPreview(filmProfile(mix,[],mode)),/reuse-local-media/)
    mix.creative.reuseLocalMedia="on"
    assert.doesNotMatch(directionPreview(filmProfile({...mix,preferencesPaused:true},[],mode)),/reuse-local-media/)
  }
})

test("continuation guides only requested work and exports no attachment metadata",()=>{
  for(const output of ["animation","still","model"]){
    const mix={creative:{enabled:true,output,attachment:"private-path",generation:{video:{allowed:[]}}}}
    const profile=filmProfile(mix,[],mode)
    const preview=directionPreview(profile)
    assert.equal(profile.quality.continueAfterUpload,"on")
    assert.equal(preview.match(/Continue after upload/g).length,1)
    assert.match(preview,/creation or revision/)
    assert.match(preview,/An attachment alone.*question.*never starts a render/)
    assert.match(preview,/all required approvals/)
    assert.match(preview,/export to the chosen destination/)
    assert.doesNotMatch(JSON.stringify(profile),/private-path/)
    assert.deepEqual(profile.generation.video.allowed,[])
    for(const patch of [{enabled:false},{continueAfterUpload:"off"},{reuseLocalMedia:"off"}]){
      const quiet=filmProfile({creative:{...mix.creative,...patch}},[],mode)
      assert.doesNotMatch(directionPreview(quiet),/Continue after upload/)
    }
    assert.doesNotMatch(directionPreview(filmProfile({...mix,preferencesPaused:true},[],mode)),/Continue after upload/)
  }
})
