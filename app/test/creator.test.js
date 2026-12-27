import test from "node:test"
import assert from "node:assert/strict"
import {join} from "node:path"
import {tmpdir} from "node:os"
import {mkdtempSync,readFileSync,rmSync,symlinkSync,writeFileSync,mkdirSync,existsSync} from "node:fs"
import {spawnSync} from "node:child_process"
import {creatorState, productionMix, qualityOptions, defaults, videoCards} from "../tools/studio/creative.mjs"
import {plan,resolveDirection,selectedQuality} from "../tools/studio/direction.mjs"
import {checkEvidence,inspect} from "../tools/studio/review.mjs"
import {readWorkflows,toolRoot} from "../tools/catalog.mjs"
import {filmProfile,saveFilmProfile,directionPreview} from "../src/context/filmprofile.js"
import {availableSetups,coreSetups,useSetup,extraModes} from "../src/context/setupchoices.js"
import {memoryDirectory,validMemoryName} from "../src/context/memorylibrary.js"
import {sessionCostReport} from "../src/context/sessioncost.js"

function temp(t){
  const dir=mkdtempSync(join(tmpdir(),"creator-"))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}
const load=file=>JSON.parse(readFileSync(file,"utf8"))
const workflows=readWorkflows([join(toolRoot,"workflows")])

test("ordinary workflow stays empty, Creative derives the six methods only when active",()=>{
  assert.equal(creatorState().enabled,false)
  assert.deepEqual(productionMix({}),{})
  assert.deepEqual(coreSetups.find(x=>x.id==="build").mix.workflow,[])
  const raw={workflow:["one"],toolWorkflows:["look"],creative:{enabled:true}}
  const effective=productionMix(raw)
  assert.deepEqual(effective.workflow,["one","video-creator"])
  assert.deepEqual(new Set(effective.toolWorkflows),new Set(videoCards))
  assert.equal(effective.toolWorkflows.length,6)
  assert.deepEqual(raw,{workflow:["one"],toolWorkflows:["look"],creative:{enabled:true}})
  for(const patch of [{enabled:false},{enabled:true,video:false}]){
    const result=productionMix({...raw,creative:patch})
    assert.deepEqual(result.workflow,["one"])
    assert.deepEqual(result.toolWorkflows,["look"])
  }
  assert.deepEqual(productionMix({...raw,preferencesPaused:true}).workflow,["one"])
  assert.equal(creatorState({workflow:["video-creator"]}).enabled,true)
  assert.deepEqual(qualityOptions({audio:"preset",fps:0}),defaults)
  assert.equal(defaults.audio,"silent")
})

test("working copies and auto-learning cannot mutate base presets or use linked memory paths",t=>{
  const dir=temp(t)
  const base=coreSetups.find(x=>x.id==="video")
  assert.throws(()=>{base.mix.creative.fps=10},TypeError)
  assert.throws(()=>{extraModes[0].prompt=""},TypeError)
  const copy=useSetup({},base)
  copy.creative.fps=60
  assert.equal(base.mix.creative.fps,24)
  assert.equal(availableSetups({agentSetups:[{id:"video",name:"Override",mix:{}}]}).filter(r=>r.id==="video").length,1)
  for(const name of ["../base","config.json","BASE SETTINGS.md","settings","AGENTS.md","CLAUDE.md","x\ny"])assert.equal(validMemoryName(name),false,name)
  assert.equal(validMemoryName("watercolor-edge-study"),true)
  const notes=join(dir,"memory","project","shared")
  memoryDirectory(dir,notes)
  assert.ok(existsSync(notes))
  assert.throws(()=>memoryDirectory(dir,join(dir,"..","elsewhere")),/within/)
  mkdirSync(join(dir,"settings"))
  symlinkSync(join(dir,"settings"),join(dir,"memory","redirect"),process.platform==="win32"?"junction":"dir")
  assert.throws(()=>memoryDirectory(dir,join(dir,"memory","redirect","shared")),/links/)
  assert.equal(existsSync(join(dir,"settings","shared")),false)
})

test("session cost separates streams, expands pending text once and ignores removed attachment chips",()=>{
  const text=sessionCostReport({
    store:{context:{tokens:60,max:400}},parts:[{id:"Mode",text:"1234"}],pending:["12345678"],tools:[{name:"read"}],
    draft:{text:"[a][b]",pastes:new Map([["[a]","abcdefgh"]]),attachments:new Map([["[b]",{text:"1234"}],["[c]",{text:"stale"}]])},
    queue:[{text:"1234",attachments:[{text:"5678"}]}],
    usage:{total:{tokens:100,input:80,write:4,cached:6,output:20,total:.44,subTokens:15,partial:true},current:{label:"X",tokens:100,total:.44},others:[]}})
  for(const phrase of ["Session Token Costs .md","60 / 400","All turns · 100","$0.4400","Main 85 · workers 15","including 6 cache reads and 4 cache writes",
    "Pending notes and memory · ≈2","Draft including expanded pastes · ≈3","Text attachments · ≈1","Waiting text · ≈3","partial"])assert.ok(text.includes(phrase),phrase)
})

test("session quality reaches rehearsal, baseline sound stays out, review rejects missing evidence and proxies",t=>{
  const dir=temp(t), out=join(dir,"film")
  const [style]=resolveDirection({style:["avatar-korra"]},dir)
  const mix={creativeStyle:[style.slug],creative:{enabled:true,fps:30,seconds:10}}
  const data=filmProfile(mix,[style],{id:"possible",text:"Apply"})
  const direction=saveFilmProfile(dir,"id",data)
  assert.match(directionPreview(data),/10 seconds at 30 fps/)
  const entries=workflows.filter(e=>e.slug==="direct")
  plan({brief:"A courier braces.",entries,profile:resolveDirection({direction}),quality:selectedQuality(direction),pose:"A courier turns.",out})
  const project=load(join(out,"project.json"))
  assert.equal(load(join(out,"study.json")).frames,300)
  assert.equal(project.sound.mode,"silent")
  assert.doesNotMatch(readFileSync(join(out,"direction.md"),"utf8"),/Sound sketch|BPM|Music and sound/)
  const evidence=load(join(out,"evidence.json"))
  evidence.shots[0].human=true
  evidence.shots[0].construction="Cube body"
  const issues=checkEvidence(out,project,evidence,{width:1920,height:1080,duration:1,fps:25,audio:true}).join("\n")
  for(const message of ["audio stream","contact","anatomy","placeholder body","Frame rate differs","rehearsals","secondLook"])
    assert.ok(issues.includes(message),message)
  assert.equal(inspect("review",[out]).incomplete,true)
})

test("a nonvisual workflow is verified using the output file and an independent check",t=>{
  const dir=temp(t), out=join(dir,"research")
  plan({out,brief:"Compare two local tables",entries:workflows.filter(e=>e.slug==="data"),profile:[]})
  const file=join(out,"evidence.json"), evidence=load(file)
  assert.equal(inspect("review",[out]).incomplete,true)
  Object.assign(evidence.steps[0],{input:"table",expected:"two rows",failureCase:"empty data",observed:"two rows",artifact:"table.csv"})
  evidence.delivery="table.csv"
  evidence.independentCheck="Read with a separate parser"
  writeFileSync(file,JSON.stringify(evidence))
  assert.equal(inspect("review",[out]).incomplete,true)
  writeFileSync(join(out,"table.csv"),"a\nb\n")
  assert.equal(inspect("review",[out]).incomplete,false)
})

test("reference scans the picture, catches a hard cut and makes a sheet without audio",t=>{
  for(const cmd of ["ffmpeg","ffprobe"])if(spawnSync(cmd,["-version"]).status!==0)return t.skip(cmd+" unavailable")
  const dir=temp(t), file=join(dir,"hard cut.mkv"), out=join(dir,"sheet")
  const result=spawnSync("ffmpeg",["-v","error","-nostdin","-f","lavfi","-i","color=black:s=80x112:d=1:r=24","-f","lavfi","-i","color=white:s=80x112:d=1:r=24",
    "-filter_complex","[0:v][1:v]concat=n=2:v=1:a=0","-c:v","ffv1",file])
  assert.equal(result.status,0,String(result.stderr))
  inspect("reference",[file,"--out",out,"--samples","6"])
  const row=load(join(out,"reference.json"))
  assert.equal(row.possibleCuts.length,1)
  assert.ok(Math.abs(row.possibleCuts[0].at-1)<.18)
  assert.equal(row.meta.audio,false)
  assert.equal(readFileSync(join(out,"reference.png")).toString("ascii",1,4),"PNG")
  assert.throws(()=>inspect("reference",[file,"--out",out,"--samples","99"]),/3 to 48/)
  const region=join(dir,"detail")
  inspect("reference",[file,"--out",region,"--start","0.75","--seconds","0.5","--samples","12"])
  const detail=load(join(region,"reference.json"))
  assert.deepEqual(detail.range,{start:.75,end:1.25})
  assert.equal(detail.possibleCuts.length,1)
  assert.ok(Math.abs(detail.possibleCuts[0].at-1)<.05)
  assert.ok(detail.overview.every(row=>row.time>=.75 && row.time<1.25))
  const end=join(dir,"end")
  inspect("reference",[file,"--out",end,"--start","1.5","--seconds","5"])
  const tail=load(join(end,"reference.json"))
  assert.equal(tail.range.end,2)
  assert.ok(tail.stats.luma>.95)
  for(const args of [["--start","2","--seconds","1"],["--start","1"],["--seconds","0"],["--seconds","NaN"]])
    assert.throws(()=>inspect("reference",[file,"--out",join(dir,"bad"),...args]),/positive --seconds/)
})

test("session cost report ends with usage and the recorded models, including partial costs",()=>{
  const base={
    store:{context:{tokens:421005,max:800000}},parts:[{id:"Build",text:"Keep these instructions first."}],
    pending:[],tools:[],draft:{text:"",pastes:new Map(),attachments:new Map()},queue:[],
  }
  const text=sessionCostReport({...base,usage:{
    total:{tokens:12500000000,input:12470000000,cached:12000000000,write:350000000,output:30000000,total:5200.3750,subTokens:8200000000,partial:true},
    current:{label:"OpenAI",tokens:2500000000,total:2100.1250,partial:true},
    others:[{label:"Anthropic",tokens:10000000000,total:3100.2500}],
    models:[{provider:"anthropic",model:"first",tokens:10000000000,total:3100.2500},{provider:"openai",model:"last",tokens:2500000000,total:2100.1250,partial:true}],
  }})
  const lines=text.split("\n\n")
  assert.equal(lines[0],"# Session Token Costs .md")
  const sections=lines.filter(line=>line.startsWith("## ")).map(line=>line.split(" · ")[0])
  assert.deepEqual(sections,["## Local inventory","## Waiting prompts","## Active instructions","## Usage so far"])
  assert.equal(lines[lines.indexOf("## Usage so far")-1],base.parts[0].text)
  assert.ok(lines.includes("Context window · 421,005 / 800,000"))
  assert.ok(lines.includes("All turns · 12,500,000,000 tokens · $5200.3750 estimated API value (partial)"))
  assert.ok(lines.includes("Main 4,300,000,000 · workers 8,200,000,000 · workers included once."))
  assert.ok(lines.indexOf("### Recorded models")>lines.indexOf("- Anthropic · 10,000,000,000 tokens · $3100.2500"))
  assert.equal(lines.at(-1),"- openai / last · 2,500,000,000 tokens · $2100.1250 (partial)")
  const empty=sessionCostReport({...base,parts:[],store:{}})
  assert.ok(empty.endsWith("## Usage so far\n\nContext window · unreported\n\nNo usage records for this session yet."))
  assert.ok(!empty.includes("### Recorded models"))
})
