import test from "node:test"
import assert from "node:assert/strict"
import path from "node:path"
import { tmpdir } from "node:os"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { registerHooks } from "node:module"
import { DatabaseSync } from "node:sqlite"

test("saved worker discovery includes nested archived Codex launches within the same workspace",async t=>{
  const folder=await mkdtemp(path.join(tmpdir(),"factory-history-"))
  t.after(()=>rm(folder,{recursive:true,force:true}))
  const db=new DatabaseSync(path.join(folder,"state_5.sqlite"))
  try {
    db.exec("BEGIN")
    db.exec("CREATE TABLE threads(id TEXT PRIMARY KEY, cwd TEXT, title TEXT, archived INTEGER, attached_thread_parent_id TEXT, created_at INTEGER)")
    const insert=db.prepare("INSERT INTO threads VALUES(?,?,?,?,?,?)")
    insert.run("old",folder,"Old",1,null,1)
    insert.run("current",folder,"Current",0,null,2)
    for(let i=0;i<320;i++)insert.run(String(i),folder,"Worker",1,i===319?"318":"old",i+3)
    insert.run("other",folder+"-outside","Other",1,"old",900)
    db.exec("COMMIT")
  } finally {db.close()}

  const mock={
    "./config":"export const config={},saveConfig=()=>{}",
    "./harnesshome":"export const harnessHome=()=>"+JSON.stringify(folder),
    "./log":"export const log=()=>{}",
    "./platform":"export const findBinary=()=>{}",
    "./acpclients":"export const acpClient=()=>{}",
    "./conversations":"export const acpConversationIndex=()=>[],restoreVoiceLinks=()=>{}",
    "./boxidentity.js":"export const boxHistoryDirs=cwd=>[cwd],boxHistoryScope=()=>{}",
    "./compaction.js":"export const compactionNotice=()=>{}",
    "./paths.js":"export const stateDir="+JSON.stringify(folder),
  }
  const hooks=registerHooks({resolve(specifier,context,next) {
    if(context.parentURL?.endsWith("/harnesssessions.js") && Object.hasOwn(mock,specifier))
      return {shortCircuit:true,url:"data:text/javascript,"+encodeURIComponent(mock[specifier])}
    return next(specifier,context)
  }})
  t.after(()=>hooks.deregister())
  const {recordedWorkers,listHarnessSessions}=await import("../src/context/harnesssessions.js")
  const workers=recordedWorkers("old",folder)
  assert.equal(workers.length,320)
  assert.ok(workers.some(w=>w.id==="319" && w.parent==="318"))
  assert.deepEqual(recordedWorkers("old",folder+"-outside"),[])
  assert.deepEqual(listHarnessSessions(folder).map(s=>s.sessionId),["current"])
  const factoryWorkers=new Map(),codexWorkers=new Set()
  const factory=listHarnessSessions(folder,undefined,{factoryWorkers,codexWorkers})
  assert.deepEqual(factory.map(s=>s.sessionId).sort(),["current","old"])
  assert.equal(factory.find(s=>s.sessionId==="old").factoryOnly,true)
  assert.deepEqual(factoryWorkers.get("old"),workers)
  assert.equal(codexWorkers.has("319"),true)
})

test("Claude branch changes retain launch records while the PC receives only the current branch",async t=>{
  const folder=await mkdtemp(path.join(tmpdir(),"factory-claude-"))
  t.after(()=>rm(folder,{recursive:true,force:true}))
  const original=process.env.CLAUDE_CONFIG_DIR
  process.env.CLAUDE_CONFIG_DIR=folder
  t.after(()=>{if(original===undefined)delete process.env.CLAUDE_CONFIG_DIR;else process.env.CLAUDE_CONFIG_DIR=original})
  const dir=path.join(folder,"projects",folder.replace(/[^a-zA-Z0-9]/g,"-"))
  const id="00000000-0000-0000-0000-000000000001"
  const assistant=(uuid,parentUuid)=>({uuid,parentUuid,type:"assistant",message:{content:[
    {type:"tool_use",id:uuid,name:"Agent",input:{subagent_type:uuid,description:"Check",prompt:"PRIVATE"}},
  ]}})
  await mkdir(dir,{recursive:true})
  const messages=[{type:"user",uuid:"root",message:{content:"Start"}},assistant("old","root"),
    {...assistant("side","root"),isSidechain:true},assistant("current","root")]
  await writeFile(path.join(dir,id+".jsonl"),messages.map(row=>JSON.stringify(row)).join("\n"))
  const hooks=registerHooks({resolve(specifier,context,next) {
    if(context.parentURL?.endsWith("/claudesdk.js")) {
      if(specifier==="./platform")return next("./platform.js",context)
      if(specifier==="./sdk-loader.js")return {shortCircuit:true,url:"data:text/javascript,export const userClaudeSdk=()=>{}"}
    }
    return next(specifier,context)
  }})
  t.after(()=>hooks.deregister())
  const {getSessionMessages}=await import("../src/context/claudesdk.js")
  const {studioWorkers}=await import("../src/context/studio-crew.js")
  const workerHistory=[]
  const visible=await getSessionMessages(id,{dir:folder,localOnly:true,workerHistory})
  assert.deepEqual(visible.map(m=>m.uuid),["root","current"])
  const crew=studioWorkers({messages:visible},[],false,workerHistory)
  assert.deepEqual(crew.map(w=>w.name).sort(),["current","old"])
  assert.ok(!JSON.stringify(crew).includes("PRIVATE"))
})
