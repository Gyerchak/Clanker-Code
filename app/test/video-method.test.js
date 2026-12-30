import test from "node:test"
import assert from "node:assert/strict"
import {join} from "node:path"
import {tmpdir} from "node:os"
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs"
import {spawnSync} from "node:child_process"
import {coreSetups,sidebarChoice,useSetup} from "../src/context/setupchoices.js"
import {filmProfile} from "../src/context/filmprofile.js"
import {productionMix,qualityOptions} from "../tools/studio/creative.mjs"
import {checkEvidence,inspect} from "../tools/studio/review.mjs"
import {renderArgs,renderCommand} from "../tools/studio/render.mjs"
import {pairOptions,rehearse} from "../tools/studio/rehearse.mjs"
import {readShotClock,overviewMarks} from "../tools/studio/shot-clock.mjs"
import {reviewTake} from "../tools/studio/take-review.mjs"
import {readWorkflows,toolRoot} from "../tools/catalog.mjs"
import {plan} from "../tools/studio/direction.mjs"

const row=coreSetups.find(c=>c.id==="video")
const cards=readWorkflows([join(toolRoot,"workflows")])
const json=path=>JSON.parse(readFileSync(path,"utf8"))
function temp(t){
  const dir=mkdtempSync(join(tmpdir(),"video-study-"))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}

test("VideoCreator isolates the active mix, uses bundled styles and preserves the user's switches",()=>{
  const existing={creativeStyle:["private-style"],workflow:["video-creator"],toolSkills:["singing"],creative:{enabled:true,video:true,audio:"preserve source"}}
  const picked=useSetup(existing,row)
  const mix=productionMix(picked)
  assert.deepEqual(mix.creativeStyle,["avatar-korra","avatar-aang","avatar-seven-havens"])
  assert.equal(mix.preferenceIntensity,"best")
  const profile=filmProfile(mix,[],{id:"possible",text:"Apply relevant guidance"})
  assert.deepEqual(profile.missing,mix.creativeStyle)
  const q=profile.quality
  assert.deepEqual([q.renderer,q.output,q.fps,q.renderSamples,q.samples,q.review,q.audio,q.finish],["C++ / Vulkan","animation",24,8,12,"strict","silent","best supported"])
  for(const key of [...mix.toolSkills,...mix.toolWorkflows])assert.ok(cards.some(c=>c.slug===key),key)
  assert.deepEqual(mix.toolSkills,["cpp-animation","detail","direct","fl-studio","look","narration","rea","replace","sfx","singing","voice-bank","anti-slop","assets"])
  assert.deepEqual(profile.generation.image.allowed,["local","copilot","gpt","gemini","qwen"])
  assert.deepEqual(profile.generation.video.allowed,["local","gpt","gemini","qwen"])
  assert.equal(mix.toolWorkflows.includes("singing"),true)
  const settings={sessionAgentMix:{one:picked},rea:{enabled:true},reaAnimation:{enabled:false}}
  assert.equal(sidebarChoice(settings,"one","testingPreferences").video,undefined)
  assert.equal(sidebarChoice(settings,"one","antiSlop").level,"strict")
  assert.equal(sidebarChoice(settings,"one","reaAnimation").enabled,false)
  assert.equal(sidebarChoice(settings,"one","rea").enabled,true)
  assert.equal(sidebarChoice(settings,"two","testingPreferences").video,undefined)
  assert.deepEqual(useSetup(mix,{id:"live"}),existing)
  assert.deepEqual(productionMix({}),{})
})

test("C++ project duration survives a non-preset clock without needing a selected style",t=>{
  const dir=temp(t)
  const out=join(dir,"fresh")
  const options={brief:"The hinge opens",profile:[],quality:{...row.mix.creative,cppView:"high",cppTempo:0.75,renderSamples:16},
    frames:77,fps:30,entries:cards.filter(c=>c.slug==="cpp-animation"),out}
  plan(options)
  const project=json(join(out,"project.json"))
  const proof=json(join(out,"evidence.json"))
  const meta={width:1920,height:1080,duration:77/30,fps:30,audio:false}
  const badCount=n=>checkEvidence(out,project,proof,{...meta,frames:n}).some(m=>m.includes("Frame count differs"))
  assert.equal(badCount(76),true)
  assert.equal(badCount(77),false)
  const file=join(out,"shots.json")
  assert.equal(json(file).sound,false)
  assert.equal(readShotClock(file,77,30)[0].end,77)
  const args=["--project",out,"--out","next","--demo"]
  const full=renderArgs(args)
  const value=(cmd,key)=>cmd[cmd.indexOf("--"+key)+1]
  assert.deepEqual(["fps","frames","camera","tempo","samples"].map(k=>value(full,k)),["30","77","high","0.75","16"])
  const paired=renderArgs([...args,"--paired","--draft"])
  assert.deepEqual(paired.slice(0,2),["rehearse","--demo"])
  assert.equal(value(paired,"frames"),"77")
  assert.equal(value(paired,"size"),"480x270")
  assert.equal(value(renderArgs([...args,"--draft"]),"frames"),"30")
  const depth=renderArgs([...args,"--pass","depth"])
  assert.equal(value(depth,"pass"),"depth")
  assert.equal(value(depth,"frames"),"77")
  assert.throws(()=>renderArgs([...args,"--pass","guide","--paired"]),/one/)
  assert.throws(()=>plan({...options,frames:0}),/frames/)
  assert.throws(()=>plan({...options,frames:1}),/frames/)
  assert.throws(()=>plan({...options,fps:2.5}),/fps/)
  assert.equal(qualityOptions({cppView:"--input",cppTempo:2000}).cppView,"orbit")
  assert.throws(()=>renderCommand({renderer:"Blender"},{out:"x",demo:true,pass:"ids"}),/Vulkan/)
})

test("shot clock respects cut boundaries and retains all marks for a long plan",t=>{
  const file=join(temp(t),"shots.json")
  const shots=Array.from({length:56},(_,i)=>({start:i*30,hero:i*30+5,check:[i*30+8],beats:[{frame:i*30+9}]}))
  const write=()=>writeFileSync(file,JSON.stringify({shots,frames:1680,fps:24}))
  write()
  const clock=readShotClock(file,1680,24)
  assert.equal(clock.length,56)
  assert.deepEqual(clock[1].marks,[30,35,38,39,59])
  assert.equal(overviewMarks(clock).length,12)
  assert.throws(()=>readShotClock(file,1680,25),/fps/)
  shots[0].hero=30
  write()
  assert.throws(()=>readShotClock(file,1680,24),/outside/)
  shots[1].start=0
  write()
  assert.throws(()=>readShotClock(file,1680,24),/order/)
})

test("Studio accepts only an explicit rehearsal source, validates before building and supports the three help commands",t=>{
  const cwd=temp(t)
  const args=["--out",join(cwd,"take")]
  assert.throws(()=>pairOptions(args),/--demo/)
  assert.throws(()=>pairOptions([...args,"--demo","--trusted-scene",cwd]),/--demo/)
  assert.throws(()=>pairOptions([...args,"--demo","--frames","4","--at","4"]),/marks/)
  assert.equal(existsSync(join(cwd,"take")),false)
  for(const cmd of [["film","guide"],["take-review"],["rehearse"]]){
    const result=spawnSync(process.execPath,[join(toolRoot,"studio.mjs"),...cmd,"--help"],{cwd,encoding:"utf8"})
    assert.equal(result.status,0,result.stderr)
    assert.ok(result.stdout.includes(cmd.join(" ")))
  }
})

test("real matched renders keep one timeline and review every side of a cut",{skip:(process.env.CLANKER_VULKAN_RENDER_TEST ?? process.env.ACODE_VULKAN_RENDER_TEST)!=="1"},async t=>{
  const dir=temp(t),out=join(dir,"demo")
  const result=await rehearse(["--demo","--frames","12","--out",out,"--camera","front","--tempo","0.75","--size","160x90","--at","4"])
  assert.equal(result.report.frames,12)
  const manifest=join(dir,"shots.json")
  writeFileSync(manifest,JSON.stringify({fps:24,frames:12,shots:[{start:0,hero:2},{start:6,check:[8]}]}))
  const {report}=reviewTake([result.report.guide,result.report.final,"--out",join(dir,"checked"),"--shots",manifest])
  assert.deepEqual(report.shots.map(s=>s.checks.map(r=>r.frame)),[[0,2,5],[6,8,11]])
  const guide=json(join(out,"guide/settings.json")),final=json(join(out,"final/settings.json"))
  for(const key of ["frames","fps","first","width","height","camera","tempo"])assert.equal(guide[key],final[key])
  assert.deepEqual([guide.pass,final.pass],["guide","beauty"])
  await assert.rejects(rehearse(["--demo","--out",out]),/fresh/)
})

test("strict delivery checks count actual frames when Matroska omits the header count",t=>{
  const cwd=temp(t)
  const movie=join(cwd,"finish.mkv")
  const encoder=spawnSync("ffmpeg",["-nostdin","-v","error","-f","lavfi","-i","testsrc2=s=160x90:r=24:d=1","-c:v","ffv1",movie])
  if(encoder.error?.code==="ENOENT" || spawnSync("ffprobe",["-version"]).status!==0)return t.skip("FFmpeg unavailable")
  assert.equal(encoder.status,0)
  const out=join(cwd,"plan")
  plan({brief:"Sequence",out,profile:[],frames:25,fps:24,entries:cards.filter(c=>c.slug==="cpp-animation")})
  const result=inspect("review",[out,"--candidate",movie])
  assert.ok(result.summary.includes("Frame count differs from the planned 25 frames"))
})
