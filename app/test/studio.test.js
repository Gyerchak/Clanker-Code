import test from "node:test"
import assert from "node:assert/strict"
import {readFileSync,writeFileSync,mkdtempSync,rmSync,mkdirSync,readdirSync} from "node:fs"
import {join} from "node:path"
import {tmpdir} from "node:os"
import {readWorkflows, workflowRoots, readiness, workflowPrompt, toolRoot} from "../tools/catalog.mjs"
import {resolveDirection, selection, styles, plan} from "../tools/studio/direction.mjs"
import {mediumNotes} from "../tools/studio/medium.mjs"
import {sketch,vocal} from "../tools/studio/arrange.mjs"
import {midi} from "../tools/audio/score.js"
import {filmProfile,saveFilmProfile} from "../src/context/filmprofile.js"
import {preferenceMode,preferenceModes} from "../tools/preference-modes.mjs"
import {preferenceSection} from "../src/context/profiletext.js"

const bundled=join(toolRoot,"workflows")
const cards=readWorkflows([bundled])
const catalog=styles(join(toolRoot,"test-fixture"))
function scratch(t){
 const dir=mkdtempSync(join(tmpdir(),"studio-"))
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 return dir
}

test("all bundled cards are usable, each technical preference has a route",()=>{
 assert.equal(cards.length,readdirSync(bundled).filter(n=>n.endsWith(".md")).length)
 const slugs=new Set(cards.map(row=>row.slug))
 for(const slug of ["direct","animation","look","likeness","voice-bank","narration","singing","score","sfx","mix","replace","fl-studio","documents","research","build-test","web-review","performance","data","models"]) assert.ok(slugs.has(slug),slug)
 for(const card of cards){
   assert.ok(card.body.length>400 && card.summary.length<=64,card.slug)
   assert.match(card.example,/^node studio\.mjs /)
 }
 for(const name of ["language-order",...readdirSync(join(toolRoot,"../agents/8-preferences")).filter(n=>n.endsWith(".md")).map(n=>n.slice(0,-3).replace(/^\d+-/,""))]){
   assert.ok(cards.some(row=>row.technical.includes(name)),name)
 }
})

test("box and personal recipes are local, bounded and cannot replace a bundled ID",t=>{
 const dir=scratch(t), box=join(dir,"box"), main=join(dir,"config")
 const roots=workflowRoots(join(dir,"own"),{CLANKER_BOX_DIR:box,CLANKER_MAIN_CONFIG:join(main,"config.json")})
 assert.equal(roots.length,4)
 const local=roots.at(-1)
 mkdirSync(local,{recursive:true})
 const source=readFileSync(join(bundled,"score.md"),"utf8").replace("Compose music","Private fixture")
 for(const name of ["score","mine"])writeFileSync(join(local,name+".md"),source)
 writeFileSync(join(local,"broken.md"),"Just a note")
 writeFileSync(join(local,"oversized.md"),source.repeat(70))
 const errors=[]
 const rows=readWorkflows(roots,undefined,(file,why)=>errors.push(why))
 assert.equal(rows.length,cards.length+1)
 assert.equal(errors.length,3)
 assert.deepEqual(readWorkflows(roots,[]),[])
 assert.equal(readWorkflows(roots,["score"])[0].title,cards.find(c=>c.slug==="score").title)
 const prompt=workflowPrompt(readWorkflows(roots,["mine"]))
 assert.match(prompt,/Private fixture/)
 assert.doesNotMatch(prompt,/score\.md|480 ticks/)
 assert.deepEqual(readiness({tools:["nonexistent-clanker-tool-xyz"],optional:[]}).missing,["nonexistent-clanker-tool-xyz"])
})

test("every style reaches picture, sound, voice and a playable original arrangement",()=>{
 assert.ok(catalog.length>=390)
 const scores=new Set()
 for(const s of catalog){
   const cues=mediumNotes(s)
   for(const k of ["visual","sound","voice","trap"])assert.ok(cues[k].length>12,s.slug)
   assert.notDeepEqual(cues,mediumNotes(null),s.slug)
   const result=sketch(s,{bars:4,seed:23})
   assert.equal(result.direction.style,s.slug)
   const bytes=midi(result)
   assert.equal(bytes.readUInt16BE(10),7)
   scores.add(bytes.toString("base64"))
   const lead=vocal(result,{singer:"Test",lyrics:"a"}).tracks[0].notes
   for(let i=1;i<lead.length;i++)assert.ok(lead[i-1].tick+lead[i-1].length<=lead[i].tick)
 }
 assert.ok(scores.size>catalog.length*.90)
})

test("studio respects the selection, pause, conditional strength, hashes and explicit order",t=>{
 const dir=scratch(t), choices=["Metin2","Terraria","Margonem"].map(term=>selection(catalog,term))
 const snapshot=filmProfile({creativeStyle:choices.map(x=>x.slug)},choices,{id:"best",text:"When best"})
 const direction=saveFilmProfile(dir,"demo",snapshot)
 assert.deepEqual(resolveDirection({direction}),[])
 assert.deepEqual(resolveDirection({direction,apply:true}).map(s=>s.slug),snapshot.profile.map(s=>s.slug))
 assert.throws(()=>resolveDirection({direction,style:["Metin2"]},dir))
 for(const strength of ["necessary","aware","only","possible"]){
   saveFilmProfile(dir,"demo",{...snapshot,strength})
   assert.equal(resolveDirection({direction}).length,["possible","only"].includes(strength)?3:0)
 }
 saveFilmProfile(dir,"demo",{...snapshot,paused:true})
 assert.deepEqual(resolveDirection({direction,apply:true}),[])
 saveFilmProfile(dir,"demo",{...snapshot,strength:"unrecognized"})
 assert.throws(()=>resolveDirection({direction,apply:true}),/refresh/)
 snapshot.profile[0].body+="changed"
 saveFilmProfile(dir,"demo",snapshot)
 assert.throws(()=>resolveDirection({direction,apply:true}),/digest/)
})

test("the two always levels distinguish fallback from asking and follow the current scope",t=>{
 const dir=scratch(t), style=selection(catalog,"Terraria")
 assert.equal(preferenceMode({}).id,"aware")
 assert.equal(preferenceMode({preferenceIntensity:"unknown"}).id,"aware")
 assert.equal(new Set(preferenceModes.map(m=>m.id)).size,preferenceModes.length)
 for(const [id,title,rule] of [
   ["always","ALWAYS",/closest permitted alternative/],
   ["always-strict","Always no matter what",/ask before skipping/],
 ]){
   const mix={preferenceIntensity:id,creativeStyle:[style.slug]}
   const mode=preferenceMode(mix)
   assert.equal(mode.title,title)
   for(const key of ["preferences","creativeStyle","toolWorkflows"]){
     const layer={key,heading:"Test"}
     const text=preferenceSection(layer,"Example",mix,mode)
     assert.ok(text.startsWith("## Test · "+title))
     assert.match(text,rule)
     assert.match(text,/current request and permissions/)
     assert.equal(preferenceSection(layer,"Example",{...mix,preferencesPaused:true},mode),undefined)
   }
   const snap=filmProfile(mix,[style],mode)
   const direction=saveFilmProfile(dir,id,snap)
   assert.equal(snap.strength,id)
   assert.match(snap.strengthText,rule)
   assert.deepEqual(resolveDirection({direction}),snap.profile)
   saveFilmProfile(dir,id,{...snap,missing:["lost"]})
   assert.throws(()=>resolveDirection({direction}),/refresh/)
   saveFilmProfile(dir,id,filmProfile({...mix,preferencesPaused:true},[style],mode))
   assert.deepEqual(resolveDirection({direction,apply:true}),[])
 }
})

test("a take preserves prior work, rejects missing inputs and gives each support one job",t=>{
 const dir=scratch(t), out=join(dir,"Take1")
 const request={brief:"The bell",out,entries:cards.filter(c=>c.slug==="score"),profile:resolveDirection({style:["Metin2","Terraria"]},dir)}
 assert.throws(()=>plan(request),/job/)
 request.jobs=["Reverb only"]
 assert.throws(()=>plan({...request,references:[join(dir,"missing.wav")]}))
 plan(request)
 assert.match(readFileSync(join(out,"direction.md"),"utf8"),/Reverb only/)
 assert.equal(JSON.parse(readFileSync(join(out,"project.json"))).sound.preset,"silk")
 assert.throws(()=>plan(request),/exist/i)
 const a=sketch(request.profile[0])
 assert.deepEqual(a,sketch(request.profile[0]))
 assert.throws(()=>sketch(request.profile[0],{bars:1000}))
 assert.throws(()=>vocal(a,{singer:"Example",lyrics:"a b"}),/syllables/)
})
