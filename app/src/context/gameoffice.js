import { CLANKER_ENGINE } from "./identity.js"
import { clankerEnv } from "./environment.js"
import path from "node:path"
import { screenCandidates,screenSources } from "./studio-image.js"
import { app, active, tabs } from "./tabs"
import { orchestrator } from "./session"
import { studioSeats, studioWorkers, studioWorkerKey } from "./studio-crew.js"
import { taskEntries, isWorker, recentWork } from "./tasklist"
import { indexedChildren } from "./codexusage"
import { getSessionMessages, listSessions } from "./claudesdk"
import { readConversation } from "./conversations"
import { nativeHistory, listHarnessSessions, recordedWorkers } from "./harnesssessions"
import { dataDir } from "./paths"
import { projectFiles } from "./workscope.js"
import { matchProjects, projectFolders, studioInventory } from "./studio-projects.js"
import { factoryCatalog, projectCrew } from "./studio-factory.js"
import { speakerState, speakerSlots } from "./companion.js"

// The studio owns a read-only index. Browsing does not refresh chat tabs,
// append context to a prompt, or connect to a harness.
const clean = (s,n=96) => String(s ?? "").replace(/[\u0000-\u001f\u007f-\u009f]+/g," ").trim().slice(0,n)
const stamp = t => Number.isFinite(t) ? t : Date.parse(t) || 0
const agentName = engine => ({[CLANKER_ENGINE]:"Clanker",codex:"Codex",opencode:"OpenCode",claude:"Claude",dsh:"DeepSeek"})[engine] || clean(engine||"Claude",28)
function projectOf(title, messages=[], cwd=app.cwd) {
  for(const value of [title,...messages.slice(-20).reverse().flatMap(row=>[
    row.text,...(row.parts??[]).slice(-10).flatMap(p=>[p.input?.file_path,p.input?.path,p.input?.cwd])])]){
    if(typeof value!=="string")continue
    const found=value.slice(0,1400).match(/(?:^|[\/\\\s])(?:Projekt|projects?|work)[\/\\]([^\/\\\n\x00-\x1f"'<>]{1,60})/i)?.[1]?.trim()
    if(found&&!found.includes(".."))return clean(found.replace(/^\d{8}-\d{4}-/,""),48)
  }
  const folder=path.basename(cwd)
  return folder && cwd!==process.env.HOME && cwd!==clankerEnv("BOX_DIR") ? clean(folder,48) : clean(title || "Workspace",48)
}
const nameOf = item => clean(item.customTitle || item.summary || item.firstPrompt || item.sessionId)
const keyOf = tab => tab.store.sessionID || "tab:"+tab.key
// Retain only verified directory names, never the tool inputs used to find them.
const assignments=new Map()
function identify(messages,title,cwd,available) {
  const hints=[title,cwd]
  for(const msg of messages.slice(-500)) {
    if(msg.type==="user") hints.push(msg.text)
    for(const part of msg.parts??[]) {
      if(part.type!=="tool")continue
      const input=part.input
      for(const field of [input?.path,input?.file_path,input?.cwd,input?.command,input?.cmd])
        if(typeof field==="string" && /(?:work|projekt|projects?)[/\\]/i.test(field))hints.push(field)
    }
  }
  const paths=hints.slice(-160).filter(s=>typeof s==="string").map(s=>s.slice(0,4096).replaceAll("\\","/")).join("\n")
  const folders=projectFolders(available)
  const named=folders.map(name=>({name,at:paths.lastIndexOf("Projekt/"+name+"/")}))
    .filter(row=>row.at>=0).sort((a,b)=>b.at-a.at)[0]?.name
  const referenced=available.filter(row=>paths.includes("work/"+row.name+"/") || row.path===cwd)
  const project=named ?? referenced.find(row=>row.project)?.project ?? (!folders.length && referenced[0]?.label)
  return {project:project || undefined, paths:referenced.filter(r=>!r.project || r.project===project).map(r=>r.name)}
}
const savedCrews=new Map()
let inventory=[], halls=new Map(), inventoryTime=0, scanning
async function getInventory() {
  if (Date.now()-inventoryTime>10000) {
    scanning ??= studioInventory(dataDir,clankerEnv("BOX_DIR"),app.cwd).then(rows=>{
      inventory=rows
      inventoryTime=Date.now()
    }).catch(()=>{inventory=[];inventoryTime=Date.now()}).finally(()=>{scanning=undefined})
    await scanning
  }
  return inventory
}
const label = () => path.basename(clankerEnv("BOX_DIR") || app.cwd) || "Clanker-Code"
const line = message => {
  const role = message.type
  if (message.unsent || message.queued || message.repeat || message.isMeta || (role!=="user" && role!=="assistant")) return
  const body = message.message?.content ?? message.parts ?? message.text
  const raw = typeof body==="string" ? body : Array.isArray(body) ? body.filter(p=>p?.type==="text" && !p.plan).map(p=>p.text).join(" ") : ""
  if (!raw || /^<attachment /.test(raw)) return
  const text = clean(raw.replace(/^\[(?:Clanker-Code|Agent Code) (?:instructions|memory)[^\]]*\][\s\S]*?\[End of (?:Clanker-Code|Agent Code) (?:instructions|memory)\]\s*/g,""),1600)
  if (text) return {role,id:message.id || message.uuid,text,time:stamp(message.time || message.end || message.start || message.timestamp)}
}
function taskRows(store, live) {
  const scope={messages:store.messages.slice(-500),tasks:store.tasks,children:store.children,engine:store.engine,sessionID:store.sessionID}
  const entries = taskEntries(scope,live ? indexedChildren(store) : [])
  return recentWork(entries,300).slice(0,300).map(row=>({key:row.key,owner:row.owner,parent:row.parent,worker:isWorker(row),running:!!(live && row.running),
    name:isWorker(row)?clean(row.name || row.role || row.title?.split(" — ")[0],32):undefined,
    title:clean(row.title),kind:isWorker(row)?"subagent":row.kind,
    status:row.failed?"Failed":row.running && live?"Running":row.end?"Done":"Recorded",time:stamp(row.start),detail:clean(row.activity || row.detail,240)}))
}
const savedSeats=new Map()
const recentSeats=new WeakMap()
let directory, refreshed=0, loading, savedRoom
let codexWorkers=new Set()
const childTab = s => s.child || (s.engine==="codex" && codexWorkers.has(s.sessionID))
const seats=(engine,status,crew)=>studioSeats(agentName(engine),status,crew,orchestrator(engine).maxAtOnce)
const companion=()=>{
  const id=tabs().length ? active().store.sessionID : undefined
  return id && speakerSlots(id) ? speakerState(id) : undefined
}
function activeSeats(s,status) {
  const prior=recentSeats.get(s)
  const now=Date.now()
  if(prior && prior.status===status && prior.at+2500>now) return prior.seats
  const result=seats(s.engine,status,studioWorkers(s,indexedChildren(s)))
  recentSeats.set(s,{at:now,status,seats:result})
  return result
}
export function localRooms(withHistory=true) {
  const rows=new Map()
  for (const t of tabs()) {
    const s=t.store
    if (t.disposed || childTab(s) || (!withHistory && t!==active())) continue
    const id=keyOf(t)
    const status=s.pause?"Paused":s.status==="running"?"Running":"Idle"
    rows.set(id,{id,...activeSeats(s,status),project:projectOf(s.title,s.messages,s.cwd),title:clean(s.title) || "New session",status,
      time:stamp(s.messages.at(-1)?.time || s.messages.at(-1)?.end), tasks:Object.entries(s.tasks ?? {}).slice(0,20).map(([key,row])=>({
        key,title:clean(row.description || row.type || "Working"),kind:row.worker?"subagent":"task",status:"Running"}))})
  }
  if (withHistory) for (const item of directory?.values() ?? []) {
    const id=item.sessionId
    if (!id || rows.has(id)) continue
    const known=savedSeats.get(id)
    rows.set(id,{id,agents:[agentName(item.engine)],project:projectOf(nameOf(item)),title:nameOf(item),time:stamp(item.lastModified),
      status:"Saved", ...(known?.modified===item.lastModified ? known?.summary : undefined)})
  }
  return {folder:label(),sessions:[...rows.values()],companion:companion()}
}
export async function officeCatalog(refresh=true) {
  if (!directory || refresh && Date.now()-refreshed>20000) {
    loading ??= (async()=>{
      const names=new Map(app.sessions.map(item=>[item.sessionId,item]))
      const claude=await listSessions({dir:app.cwd,localOnly:true}).catch(()=>[])
      const workers=new Set()
      const items=[...claude,...listHarnessSessions(app.cwd,undefined,{codexWorkers:workers})].sort((a,b)=>b.lastModified-a.lastModified)
      codexWorkers=workers
      directory=new Map(items.map(item=>[item.sessionId,{...item,...names.get(item.sessionId),lastModified:item.lastModified}]))
      refreshed=Date.now()
    })().finally(()=>{loading=undefined})
    await loading
  }
  const catalog=localRooms()
  const available=await getInventory()
  const generation=available.map(r=>r.id+"="+r.name).join("\0")
  if(available.length || projectFolders(available).length) {
    // Limit discovery to the recent local replay index. Older rooms resolve
    // on inspection. Never request a session load from an adapter.
    for(const room of catalog.sessions.slice(0,64)) {
      const prior=assignments.get(room.id)
      if(prior && prior.time===room.time && prior.title===room.title && prior.generation===generation)continue
      const s=findTab(room.id)?.store
      const messages=s?.messages ?? readConversation(room.id,app.cwd) ?? []
      const links=identify(messages,room.title,s?.cwd??app.cwd,available)
      assignments.set(room.id,{...links,generation,time:room.time,title:room.title})
      if(!s && messages.length)await new Promise(resolve=>setImmediate(resolve))
    }
  }
  const grouped=factoryCatalog(available,catalog.sessions,catalog.folder,assignments)
  halls=grouped.index
  return {...catalog,projects:grouped.projects}
}

// Remember only the most recently viewed saved room. Refreshing its test
// images must not keep parsing a large transcript or opening the index.
async function records(id,s,info) {
  if (!s && savedRoom?.id===id && savedRoom.modified===info.lastModified) return savedRoom.record
  const live=!!s?.messages.length
  const engine=s?.engine ?? info?.engine
  // Claude's portable replay may contain just the answer text. Read the local
  // launch records for the roster while keeping the replay for the project PC.
  const claude=!live && info && (!engine || engine==="claude")
    ? await getSessionMessages(id,{dir:app.cwd,localOnly:true}).catch(()=>[]) : undefined
  const messages=live ? s.messages : !info ? [] : readConversation(id,app.cwd) ?? claude ?? nativeHistory(engine,id,app.cwd) ?? []
  const clipped=messages.slice(-500)
  const rows=clipped.map(line).filter(Boolean).slice(-180)
  const store=live ? s : {messages,engine,sessionID:id}
  const children=live ? indexedChildren(s) : engine==="codex" ? recordedWorkers(id,app.cwd) : []
  const crew=studioWorkers(claude?.length ? {...store,messages:claude} : store,children,live)
  const tasks=taskRows(live ? s : {...store,messages:clipped.filter(m=>m.type!=="assistant"||Array.isArray(m.parts))},live)
  const hints=[s?.title,info?.summary,...rows.slice(-32).map(r=>r.text),...tasks.slice(0,24).map(t=>t.title)]
  // File references from local tool records are matching hints only. They
  // cannot authorize a path or leave the application.
  for (const msg of clipped) for (const part of msg.parts ?? []) {
    if (part.type!=="tool") continue
    for (const v of [part.input?.cwd,part.input?.path,part.input?.file_path,part.input?.command,part.input?.cmd])
      if (typeof v==="string" && /(?:work|projekt|projects?)[/\\]/i.test(v)) hints.push(v.slice(0,4096))
  }
  const record={rows,tasks,crew,hints,project:projectOf(s?.title??info?.customTitle??info?.summary,clipped,s?.cwd)}
  if (!s) savedRoom={id,modified:info.lastModified,record}
  return record
}

function findTab(id) {
  return tabs().find(t=>!t.disposed && !childTab(t.store) && keyOf(t)===id)
}

async function exhibition(matches,includeScreens,signal) {
  signal?.throwIfAborted()
  const files=(await Promise.all(matches.slice(0,6).map(row=>projectFiles(row,16)))).flat()
  const screens=includeScreens ? await screenCandidates(matches,matches[0]?.root,signal) : []
  return { [screenSources]:screens, screens:screens.map(({key,name})=>({key,name})), companion:companion(),
    work:[...matches.slice(0,24).map(({name,mtime})=>({name:name+"/",mtime})),...files] }
}

async function inspectProject(group, includeScreens, signal) {
  const members=[]
  let primary
  for (const room of group.sessions) {
    signal?.throwIfAborted()
    const {id}=room
    const s=findTab(id)?.store
    const info=directory?.get(id)
    if(!s && !info)continue
    const known=!s && savedCrews.get(id)
    if(primary && known && known.modified===info.lastModified) {
      members.push({id,crew:known.crew})
      continue
    }
    const record=await records(id,s,info)
    if(!primary) primary={record,room,engine:s?.engine ?? info?.engine}
    if(!s) {
      savedCrews.set(id,{crew:record.crew,modified:info.lastModified})
      if(savedCrews.size>500)savedCrews.delete(savedCrews.keys().next().value)
    }
    members.push({id,crew:record.crew})
    if(members.length%8===0)await new Promise(resolve=>setImmediate(resolve))
  }
  const crew=projectCrew(members)
  const status=primary?.room.status || "Saved"
  const summary=studioSeats(primary?.room.agents[0] || "Orchestrator",status,crew,orchestrator(primary?.engine).maxAtOnce)
  return {project:group.name,crew,...summary,messages:primary?.record.rows??[],tasks:primary?.record.tasks??[],
    ...await exhibition(group.runs,includeScreens,signal)}
}

export async function inspectRoom(id, withHistory=true, includeScreens=false, signal) {
  if(withHistory && halls.has(id))return inspectProject(halls.get(id),includeScreens,signal)
  const tab=findTab(id)
  const info=withHistory && directory?.get(id)
  if ((!tab && !info) || (!withHistory && tab!==active())) return
  const s=tab?.store
  const {rows,tasks,crew,hints,project}=await records(id,s,info)
  signal?.throwIfAborted()
  const available=withHistory ? await getInventory() : []
  const matches=matchProjects(available,hints,s?.cwd ?? app.cwd)
  const known=projectFolders(available)
  const named=known.find(name=>name===project) ?? known.find(name=>hints.some(text=>
    typeof text==="string" && text.replaceAll("\\","/").includes("Projekt/"+name+"/")))
  const actual=named ?? matches[0]?.project ?? (known.length?undefined:matches[0]?.label)
  if(withHistory && actual) {
    const title=s ? clean(s.title) || "New session" : nameOf(info)
    const time=s ? stamp(s.messages.at(-1)?.time || s.messages.at(-1)?.end) : stamp(info.lastModified)
    const prior=assignments.get(id)
    assignments.set(id,{...prior,project:actual,paths:prior?.paths??[],time,title})
  }
  const status=!s?"Saved":s.pause?"Paused":s.status==="running"?"Running":"Idle"
  const summary=seats(s?.engine ?? info?.engine,status,crew)
  if (!s) {
    savedSeats.set(id,{modified:info.lastModified,summary:{...summary,project:actual || project}})
    if (savedSeats.size>500) savedSeats.delete(savedSeats.keys().next().value)
  }
  const occupied=new Set(summary.agentKeys)
  const visibleTasks=tasks.filter(task=>!task.worker || occupied.has(studioWorkerKey(task.key)))
  return {tasks:visibleTasks,messages:rows,project:actual || project,crew,...summary,
    ...await exhibition(matches.filter(row=>!row.project || row.project===actual),includeScreens,signal)}
}
