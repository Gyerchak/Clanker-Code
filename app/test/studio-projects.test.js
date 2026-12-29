import test from "node:test"
import assert from "node:assert/strict"
import path from "node:path"
import { tmpdir } from "node:os"
import { mkdir, mkdtemp, rm, symlink, writeFile, utimes } from "node:fs/promises"
import { matchProjects, projectFolders, studioInventory } from "../src/context/studio-projects.js"
import { factoryCatalog, projectCrew } from "../src/context/studio-factory.js"
import { studioIndex } from "../src/context/studio-protocol.js"
import { screenCandidates, thumbnail } from "../src/context/studio-image.js"
import { findBinary } from "../src/context/platform.js"

// A one-pixel PNG. No user's work tree, registry, or captures are needed.
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=","base64")
async function fixture(t) {
  const temp=await mkdtemp(path.join(tmpdir(),"studio-work-"))
  t.after(()=>rm(temp,{recursive:true,force:true}))
  const box=path.join(temp,"Desktop","Clanker-Box")
  const data=path.join(temp,"data")
  const root=path.join(box,"work")
  async function add(name) {
    const file=path.join(root,name)
    await mkdir(path.dirname(file),{recursive:true})
    await writeFile(file,png)
    return file
  }
  return {temp,data,box,root,add}
}

test("Studio groups dated work under a sibling project, preserving explicit tool paths",async t=>{
  const {box,root,data,add}=await fixture(t)
  await mkdir(path.join(box,"Projekt","Garden Moon"),{recursive:true})
  await add("20251122-1215-Garden-Moon-checks/checks/map.png")
  await add("20251123-1217-Garden-release/verify/title.png")
  await add("20251123-1217-Gardener/checks/other.png")
  const rows=await studioInventory(data,box)
  assert.deepEqual(projectFolders(rows),["Garden Moon"])
  const group=matchProjects(rows,["Continue Garden Moon"])
  assert.equal(group.length,2)
  assert.equal(group[0].id,group[1].id)
  assert.equal(group[0].project,"Garden Moon")
  assert.equal(group[0].root,root)
  const target="20251123-1217-Garden-release"
  assert.equal(matchProjects(rows,["work\\"+target+"\\verify\\title.png"])[0].name,target)
  assert.equal(matchProjects(rows,[],path.join(root,target,"out"))[0].name,target)
  assert.deepEqual(matchProjects(rows,["work/unknown/other.png"]),[])
  assert.equal((await screenCandidates(group,root)).length,2)
})

test("Studio ignores private and unrelated files, refreshes changed images and decodes only on request",async t=>{
  const {data,box,root,add}=await fixture(t)
  for(const name of ["Photos/checks/home.png","Tree/checks/portrait.png","Tree/checks/private album/image.png",
    "Tree/credentials/test.png","Tree/assets/screenshot.png","Tree/cover.png","Tree/checks/token.png"]) await add(name)
  const frame=await add("Tree/checks/wide.png")
  if (process.platform!=="win32") await symlink(frame,path.join(root,"Tree","checks","link.png"))
  const rows=await studioInventory(data,box)
  assert.deepEqual(rows.map(row=>row.name),["Tree"])
  const shots=await screenCandidates(rows,root)
  assert.deepEqual(shots.map(shot=>shot.entry.name),["Tree/checks/wide.png"])
  assert.deepEqual(await screenCandidates(rows,path.join(data,"work")),[])
  if (findBinary("ffmpeg")) assert.equal((await thumbnail(shots[0]))?.length,544*306*4)
  await utimes(frame,123,123)
  assert.equal(await thumbnail(shots[0]),undefined)
  assert.notEqual((await screenCandidates(rows,root))[0].key,shots[0].key)
})

test("unboxed local Studio can discover a legacy Desktop box only for empty default work",async t=>{
  const {temp,data,box,add}=await fixture(t)
  const saved={...process.env}
  for(const key of ["HOME","USERPROFILE","CLANKER_SHARED_STATE","XDG_STATE_HOME"]) {
    process.env[key]=temp
    t.after(()=>{if(saved[key]===undefined) delete process.env[key]; else process.env[key]=saved[key]})
  }
  await add("Sky/proof/map.png")
  assert.deepEqual(await studioInventory(data,undefined,temp),[])
  const scripts=path.join(box,"box","scripts")
  await mkdir(scripts,{recursive:true})
  await writeFile(path.join(scripts,"clanker-box.sh"),"")
  assert.equal((await studioInventory(data,undefined,temp))[0].name,"Sky")
  await mkdir(path.join(data,"work","Local"),{recursive:true})
  assert.deepEqual((await studioInventory(data,undefined,temp)).map(row=>row.name),["Local"])
  assert.deepEqual(await studioInventory(data,path.join(temp,"Other"),temp),[])
})

test("Factory merges session desks and work runs under the real project, with separate handles for other projects",async t=>{
  const {box,data,add}=await fixture(t)
  for(const name of ["Garden Moon","Orbit"])
    await mkdir(path.join(box,"Projekt",name),{recursive:true})
  await add("20261220-Garden-Moon/checks/map.png")
  await add("20261226-1032-Garden-Moon/verify/tile.png")
  await add("20261227-1412-release/checks/finished.png")
  await add("20261227-1422-unrelated/proof2/other.png")
  const inventory=await studioInventory(data,box)
  const rooms=["Garden Moon","New chat","Orbit"].map((title,i)=>({
    id:"s"+i,title,agents:["Codex"],time:10-i,status:i===1?"Running":"Saved",
  }))
  const known=new Map([["s1",{title:"New chat",time:9,project:"Garden Moon",paths:["20261227-1412-release"]}]])
  const {projects,index}=factoryCatalog(inventory,rooms,"Box",known)
  assert.equal(rooms[0].factoryId,rooms[1].factoryId)
  assert.notEqual(rooms[0].factoryId,rooms[2].factoryId)
  assert.deepEqual(projects.map(p=>p.title),["Garden Moon","Work captures","Orbit"])
  const main=index.get(projects[0].id)
  assert.equal(main.sessions.length,2)
  assert.equal(main.runs.length,3)
  assert.equal((await screenCandidates(main.runs)).length,3)
  const crew=projectCrew(main.sessions.map(({id,time})=>({id,crew:[{key:"same-id",time}]})))
  assert.deepEqual(crew.map(w=>w.time),[10,9])
  assert.notEqual(crew[0].key,crew[1].key)
  const pipe=studioIndex()
  const lines=pipe.write({projects,sessions:rooms}).trim().split("\n")
  assert.equal(lines[0].split("\t")[0],"FC")
  assert.deepEqual(lines.filter(line=>line==="FEND"||line==="END"),["FEND","END"])
  assert.ok(lines.indexOf("FEND")<lines.findIndex(line=>line.startsWith("C\t")))
  const room=lines.find(line=>line.startsWith("R\t")).split("\t")
  assert.equal(pipe.session(room[6]),projects[0].id)
  assert.equal(pipe.session(room[1]),rooms[0].id)
  assert.ok(!lines.join("\n").includes(box))
})
