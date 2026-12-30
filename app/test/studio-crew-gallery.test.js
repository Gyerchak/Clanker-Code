import test from "node:test"
import assert from "node:assert/strict"
import path from "node:path"
import { tmpdir } from "node:os"
import { mkdir, mkdtemp, rm, symlink, writeFile, utimes, link } from "node:fs/promises"
import { studioInventory, matchProjects } from "../src/context/studio-projects.js"
import { factoryCatalog } from "../src/context/studio-factory.js"
import { openScreen, projectScreens } from "../src/context/workscope.js"

async function fixture(t) {
  const box=await mkdtemp(path.join(tmpdir(),"factory-"))
  t.after(()=>rm(box,{recursive:true,force:true}))
  const root=path.join(box,"work")
  async function add(name) {
    const file=path.join(root,name)
    await mkdir(path.dirname(file),{recursive:true})
    await writeFile(file,"synthetic sample data")
    return file
  }
  return {box,root,add,inventory:()=>studioInventory(box,box)}
}

test("all captures survive the old gallery, depth and run limits in newest-first order",async t=>{
  const {root,add,inventory}=await fixture(t)
  for(let i=0;i<140;i++) await add("A/checks/"+i+".png")
  for(let i=0;i<27;i++) await add(i+"/checks/file.jpg")
  const newest=await add("A/a/b/c/d/e/f/g/verify/new.png")
  await utimes(newest,2100000000,2100000000)
  const files=await projectScreens(root,await inventory())
  assert.equal(files.length,168)
  assert.equal(files[0].name,"A/a/b/c/d/e/f/g/verify/new.png")
  const opened=await openScreen(root,files[0])
  assert.ok(opened)
  await opened.handle.close()
  await writeFile(newest,"changed")
  assert.equal(await openScreen(root,files[0]),undefined)
})

test("gallery accepts local visual formats and rejects links, private files and text",async t=>{
  const {root,add,inventory}=await fixture(t)
  for(const name of ["media/image.avif","demo.gif","take.MP4","music.ogg","scene.blend","file.pdf",
    "checks/readme.txt","checks/tool.js","checks/private.mp4","private/clip.mp4","cache/a.mkv","auth/credentials.mov"]) await add("A/"+name)
  if(process.platform!=="win32") {
    const outside=await add("../outside.mp4")
    await link(outside,path.join(root,"A","copy.mp4"))
    await symlink(outside,path.join(root,"A","link.mp4"))
    await symlink(path.dirname(root),path.join(root,"A","escape"))
  }
  const files=await projectScreens(root,await inventory())
  assert.deepEqual(files.map(f=>f.kind).sort(),["audio","gif","image","model","pdf","video"])
})

test("overlapping project names and conflicting chats cannot borrow another PC's gallery",async t=>{
  const {box,add,inventory}=await fixture(t)
  for(const project of ["Orbit","Orbit Moon"]) {
    await mkdir(path.join(box,"Projekt",project),{recursive:true})
    await add("20261212-"+project.replace(" ","-")+"-verify/checks/shot.png")
  }
  const rows=await inventory()
  assert.deepEqual(matchProjects(rows,["Continue Orbit Moon"]).map(r=>r.name),["20261212-Orbit-Moon-verify"])
  assert.deepEqual(matchProjects(rows,["work/20261212-Orbit-verify-wrong/checks/shot.png"]),[])
  assert.deepEqual(matchProjects(rows,["/outside/work/20261212-Orbit-verify/checks/shot.png"]),[])
  assert.deepEqual(matchProjects(rows,["work/20261212-Orbit-verify/../20261212-Orbit-Moon-verify"]),[])
  assert.deepEqual(matchProjects(rows,["Projekt/Orbit/","Projekt/Orbit Moon/"]),[])
  const room={id:"1",title:"Orbit Moon",time:5}
  const known=new Map([["1",{time:5,title:room.title,project:"Orbit Moon",paths:["20261212-Orbit-verify"]}]])
  const {index}=factoryCatalog(rows,[room],"Box",known)
  assert.deepEqual(index.get(room.factoryId).runs.map(r=>r.name),["20261212-Orbit-Moon-verify"])
})

test("Factory resolves old chats and workers beyond the recent index and keeps the selected Studio chat isolated",async t=>{
  const {box,add}=await fixture(t)
  const {registerHooks}=await import("node:module")
  const {screenSources}=await import("../src/context/studio-image.js")
  await add("20261212-Orbit/checks/frame.png")
  await add("../Projekt/Orbit/clip.mp4")
  await add("../Projekt/Garden/other.mp4")
  const mock={
    "./environment.js":'export const clankerEnv=()=>'+JSON.stringify(box),
    "./paths":'export const dataDir='+JSON.stringify(box),
    "./tabs":'export const app={sessions:[],cwd:'+JSON.stringify(box)+'}, tabs=()=>[], active=()=>null',
    "./companion.js":"export const speakerState=()=>{}, speakerSlots=()=>0",
    "./session":"export const orchestrator=()=>({maxAtOnce:2})",
    "./codexusage":"export const indexedChildren=()=>[]",
    "./claudesdk":"export const listSessions=async()=>[], getSessionMessages=async()=>[]",
    "./harnesssessions":`
      export function listHarnessSessions(cwd,ids,{factoryWorkers}) {
        factoryWorkers?.set("archive",[{id:"old",agent_nickname:"Old worker",start:1}])
        return [{engine:"codex",sessionId:"archive",summary:"Garden",factoryOnly:true,lastModified:1},
        ...Array.from({length:72},(_,i)=>({
        engine:"codex",sessionId:String(i),summary:"New chat",lastModified:100-i
        }))]
      }
      export const recordedWorkers=()=>[], nativeHistory=()=>[]
    `,
    "./conversations":`
      export function readConversation(id) {
        const tool={type:"tool",id:"same",name:"Agent",input:{subagent_type:"Worker "+id},end:10}
        const text=id==="71"?"unassigned":id==="70"?"Projekt/Garden/other.mp4":
          id==="69"?"work/20261212-Orbit/checks/frame.png":"Projekt/Orbit/clip.mp4"
        return [{type:"user",text,time:Number(id)+100},
          {type:"assistant",parts:[tool,{type:"text",text:"Chat "+id}],end:200+Number(id)}]
      }
    `,
  }
  const hooks=registerHooks({resolve(specifier,context,next) {
    if(context.parentURL?.endsWith("/gameoffice.js")) {
      if(Object.hasOwn(mock,specifier))
        return {shortCircuit:true,url:"data:text/javascript,"+encodeURIComponent(mock[specifier])}
      if(specifier==="./tasklist")return next("./tasklist.js",context)
    }
    return next(specifier,context)
  }})
  t.after(()=>hooks.deregister())
  const {officeCatalog,inspectRoom}=await import("../src/context/gameoffice.js")
  const {projects,sessions}=await officeCatalog()
  assert.equal(sessions.length,72)
  assert.equal(await inspectRoom("archive",true,true),undefined)
  const garden=await inspectRoom(projects.find(p=>p.title==="Garden").id,true,true)
  assert.ok(garden.crew.some(w=>w.name==="Old worker"))
  assert.equal(garden.messages.length,2)
  const orbit=projects.find(p=>p.title==="Orbit")
  assert.equal(orbit.sessionCount,70)
  const detail=await inspectRoom(orbit.id,true,true)
  assert.equal(detail.crew.length,70)
  assert.equal(new Set(detail.crew.map(w=>w.key)).size,70)
  assert.equal(detail.messages.length,140)
  assert.ok(!JSON.stringify(detail).includes("Garden"))
  assert.equal(detail.screens.length,2)
  const source=detail[screenSources].find(row=>row.entry.name.endsWith("frame.png"))
  assert.equal(detail.messages.find(m=>m.id===source.messageId).screenKey,source.key)
  const studio=await inspectRoom("69",true,true)
  assert.equal(studio.messages.length,2)
  assert.equal(studio.screens.length,2)
  const other=await inspectRoom(projects.find(p=>p.title==="Workspace").id,true,true)
  assert.equal(other.crew.length,1)
  assert.deepEqual(other.messages,[])
  assert.deepEqual(other.screens,[])
})

test("exact paths and tool references outrank timestamps, ambiguous or stale names stay unlinked",async()=>{
  const {studioTimeline,timelineRows}=await import("../src/context/studio-timeline.js")
  const rows=timelineRows([
    {type:"assistant",parts:[{type:"tool",input:{path:"work/A/checks/file.png",command:"PRIVATE"}}]},
    {type:"assistant",text:"Output",time:50},
    {type:"user",text:"file.png",time:60},
    {type:"assistant",text:"/foreign/work/B/checks/file.png",time:65},
    {type:"assistant",text:"Recent",time:900000},
  ],m=>m.text ? {text:m.text,time:m.time} : undefined)
  const source=(name,mtime)=>({entry:{name,root:"/box/work"},key:name,mtime})
  const {messages,screens}=studioTimeline([{id:"s",rows}],[
    source("A/checks/file.png",900000),source("A/preview.mov",899000),source("B/checks/file.png",2000000),
  ])
  assert.equal(screens[0].messageId,messages[0].id)
  assert.equal(screens[1].messageId,messages.at(-1).id)
  assert.equal(screens[2].messageId,undefined)
  assert.ok(!JSON.stringify(messages).includes("PRIVATE"))
})

test("the native protocol round-trips older workers, messages and media beyond legacy limits",async()=>{
  const {studioAction,studioDetails}=await import("../src/context/studio-protocol.js")
  const {studioTimeline}=await import("../src/context/studio-timeline.js")
  const {studioWorkers}=await import("../src/context/studio-crew.js")
  const count=651
  const children=Array.from({length:count},(_,i)=>({id:"agent-"+i,agent_nickname:"Worker "+i,start:i+1}))
  const crew=studioWorkers({engine:"codex",messages:[]},children,false)
  const media=children.map((_,i)=>({entry:{name:"Test/checks/"+i+".png",root:"/box/work"},
    kind:"image",name:"Shot "+i,key:i.toString(16).padStart(16,"0"),mtime:1000000-i}))
  const rows=media.map((source,i)=>({row:{role:"assistant",text:source.name,time:i+1},refs:["work/"+source.entry.name]}))
  const {messages,screens}=studioTimeline([{id:"session",rows}],media)
  const lines=studioDetails("17",{crew,messages},screens).trim().split("\n").map(line=>line.split("\t"))
  const entries=tag=>lines.filter(fields=>fields[0]===tag)
  const shots=entries("S"),workers=entries("G"),chat=entries("M")
  assert.deepEqual([shots.length,workers.length,chat.length],[count,count,count])
  const last=shots.at(-1),first=chat[0]
  assert.equal(last[4],first[4])
  assert.equal(last[2],first[5])
  assert.equal(studioAction("MEDIA\t17\t"+last[2]+"\t1\t1\t0\t0").capture,media.at(-1).key)
  assert.equal(studioAction("ASK\t17\t"+workers.at(-1)[1]+"\t0").agent,crew.at(-1).key)
})
