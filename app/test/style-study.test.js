import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync,mkdtempSync,rmSync,existsSync} from "node:fs"
import {join} from "node:path"
import {tmpdir} from "node:os"
import {toolRoot,readWorkflows} from "../tools/catalog.mjs"
import {styles,selection,plan,resolveDirection} from "../tools/studio/direction.mjs"
import {productionStudy,createStudy,exposureText} from "../tools/studio/study.mjs"
import {directionPreview,filmProfile,saveFilmProfile} from "../src/context/filmprofile.js"

const catalog=styles(join(toolRoot,"test-fixture"))
const example=selection(catalog,"Margonem")
const workflows=readWorkflows([join(toolRoot,"workflows")])

test("every bundled style has its own single exposure, correction and timing cues",()=>{
  const keys=["construction","pose","motion","repair"]
  const unique=Object.fromEntries(keys.map(k=>[k,new Set()]))
  const techniques=new Set(),timing=new Set()
  for (const style of catalog){
    const recipe=productionStudy(style)
    assert.ok(recipe,style.slug)
    for(const key of keys){
      assert.ok(recipe[key].length>=24,style.slug+" "+key)
      assert.ok(!unique[key].has(recipe[key]),style.slug+" repeats "+key)
      unique[key].add(recipe[key])
    }
    const s=createStudy(style)
    assert.ok(s.still.includes(recipe.pose)&&s.still.includes(recipe.construction),style.slug)
    assert.ok(!s.still.includes(s.motion)&&!s.still.includes(s.repair),style.slug)
    assert.equal(s.profileHash,style.sha256)
    assert.deepEqual(Object.keys(s.palette),["ink","shadow","local","light","accent"])
    techniques.add(s.technique)
    timing.add(s.timing)
    for(const frames of [12,13,35,72,1000000]){
      const {beats}=createStudy(style,{frames,fps:30})
      assert.equal(beats.length,5)
      assert.equal(beats[0].frame,0)
      assert.equal(beats.at(-1).frame,frames-1)
      for(let i=1;i<5;i++)assert.ok(beats[i].frame>beats[i-1].frame,style.slug+" "+frames)
    }
  }
  assert.ok(catalog.length>=390 && techniques.size>=9 && timing.size>=8)
})

test("a new scene keeps the brief and leaves the rehearsal story and camera moves out",()=>{
  const subject="A moth balances on the rim of a blue spool"
  const camera="Straight overhead"
  const override="Build an irregular stepped border from tight threads"
  const shot=createStudy(example,{subject,override,camera})
  for(const s of [subject,camera,override])assert.ok(shot.still.includes(s))
  for(const take of [shot,createStudy(example,{subject})])
    assert.doesNotMatch(take.still,/Margonem|lamplighter|shop walls|ferry|awning|Motion|Response/i)
  assert.match(exposureText(shot),/Exposure sheet/)
  assert.match(exposureText(shot),/Reference observation/)
  assert.equal(shot.mode,"shot")
  for(const invalid of [{subject:" "},{override},{camera:" "},{frames:11},{fps:0},{frames:Infinity},{fps:12.5}])
    assert.throws(()=>createStudy(example,invalid))
  for(const body of ["",example.body.replace("**Motion.","**Time."),example.body.replace(/#[0-9A-F]{6}/,"#NNNNNN")])
    assert.equal(productionStudy({...example,body}),undefined)
})

test("plans honor active session profiles, support jobs and explicit shot options",t=>{
  const dir=mkdtempSync(join(tmpdir(),"study-"))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const snapshot=filmProfile({creativeStyle:[example.slug]},[example],{id:"best",text:"When best"})
  assert.match(directionPreview(snapshot),/Suggested rehearsal[\s\S]*Establish 0.*Consequence 71[\s\S]*native grid/)
  const direction=saveFilmProfile(dir,"demo",snapshot)
  const entries=workflows.filter(row=>row.slug==="direct")
  const out=join(dir,"one"), brief="The sea changes its mind"
  const request={brief,out,entries,profile:resolveDirection({direction,apply:true})}
  const read=folder=>JSON.parse(readFileSync(join(folder,"study.json")))
  assert.throws(()=>plan({...request,profile:resolveDirection({direction}),pose:"One boat"}),/active visual/)
  assert.throws(()=>plan({...request,camera:"high"}),/--pose/)
  assert.throws(()=>plan({...request,entries:workflows.filter(row=>row.slug==="score"),fps:20}),/visual/)
  plan(request)
  assert.equal(read(out).mode,"plan")
  assert.equal(read(out).still,undefined)
  assert.equal(read(out).subject,undefined)
  const other=join(dir,"two")
  plan({...request,out:other,profile:[example,selection(catalog,"Terraria")],jobs:["surface contrast"],pose:"A snowdrift",adapt:"Sloped strokes",frames:31,fps:25})
  assert.equal(read(other).beats.at(-1).frame,30)
  assert.match(read(other).still,/A snowdrift\. Sloped strokes/)
  assert.equal(read(other).slug,example.slug)
  assert.throws(()=>plan(request),/exist/i)
  const plain=join(dir,"plain")
  plan({...request,out:plain,profile:[{...example,body:"My own custom direction"}]})
  assert.ok(!existsSync(join(plain,"study.json")))
})
