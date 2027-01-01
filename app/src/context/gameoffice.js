import { CLANKER_ENGINE, canonicalEngine } from "./identity.js"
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
import { projectFolders, studioInventory } from "./studio-projects.js"
import { identifyProject, timelineRows, studioTimeline } from "./studio-timeline.js"
import { factoryCatalog, projectCrew } from "./studio-factory.js"
import { speakerState, speakerSlots } from "./companion.js"

// The studio owns a read-only index. Browsing does not refresh chat tabs,
// append context to a prompt, or connect to a harness.
const clean = (s,n=96) => String(s ?? "").replace(/[\u0000-\u001f\u007f-\u009f]+/g," ").trim().slice(0,n)
const stamp = t => Number.isFinite(t) ? t : Date.parse(t) || 0
const agentName = engine => ({[CLANKER_ENGINE]:"Clanker",codex:"Codex",opencode:"OpenCode",claude:"Claude",dsh:"DeepSeek"})[canonicalEngine(engine)] || clean(engine||"Claude",28)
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
let roomHalls=new Map()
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
let directory, refreshed=0, loading
let codexWorkers=new Set(), factoryWorkers=new Map()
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
    if (!id || rows.has(id) || item.factoryOnly) continue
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
      const workers=new Set(), history=new Map()
      const items=[...claude,...listHarnessSessions(app.cwd,undefined,{codexWorkers:workers,factoryWorkers:history})].sort((a,b)=>b.lastModified-a.lastModified)
      codexWorkers=workers
      factoryWorkers=history
      selected=undefined
      directory=new Map(items.map(item=>[item.sessionId,{...item,...names.get(item.sessionId),lastModified:item.lastModified}]))
      refreshed=Date.now()
    })().finally(()=>{loading=undefined})
    await loading
  }
  const catalog=localRooms()
  const available=await getInventory()
  const generation=[...projectFolders(available),...available.map(r=>r.id+"="+r.name)].join("\0")
  const rooms=[...catalog.sessions]
  const present=new Set(rooms.map(room=>room.id))
  // Archived parents contribute workers only. Do not list these threads
  // as Studio rooms or display their conversation on the project PC.
  for(const item of directory.values()) {
    if(!item.factoryOnly || present.has(item.sessionId))continue
    present.add(item.sessionId)
    rooms.push({id:item.sessionId,agents:[agentName(item.engine)],title:nameOf(item),time:item.lastModified,status:"Saved"})
  }
  for(const id of assignments.keys()) if(!present.has(id))assignments.delete(id)
  for(const room of rooms) {
    const prior=assignments.get(room.id)
    const s=findTab(room.id)?.store
    if(!s && prior && prior.time===room.time && prior.title===room.title && prior.generation===generation)continue
    const info=directory.get(room.id)
    const messages=generation && !info?.factoryOnly ? (s?.messages.length ? s.messages : await replay(room.id,info)) : []
    const links=identifyProject(messages,room.title,s?.cwd,available)
    assignments.set(room.id,{...links,generation,time:room.time,title:room.title})
    if(!s && messages.length)await new Promise(resolve=>setImmediate(resolve))
  }
  const grouped=factoryCatalog(available,rooms,catalog.folder,assignments)
  halls=grouped.index
  roomHalls=new Map(catalog.sessions.map(room=>[room.id,halls.get(room.factoryId)]))
  return {...catalog,projects:grouped.projects}
}

// Use only workspace-local records. Native histories predate portable
// conversations and may be the only source of project references.
async function replay(id,info) {
  const local=readConversation(id,app.cwd)
  if(local?.length || !info)return local ?? []
  if(!info.engine || info.engine==="claude")
    return getSessionMessages(id,{dir:app.cwd,localOnly:true}).catch(()=>[])
  return nativeHistory(info.engine,id,app.cwd) ?? []
}

// Cache the selected hall only, so a gallery refresh does not reread every
// transcript and spawn tree. Live records are always projected afresh.
let selected
function selection(id) {
  if(selected?.id!==id)selected={id,saved:new Map()}
  return selected.saved
}
async function records(id,s,info,cache,history,factory=false) {
  const known=cache.get(id)
  if (!s && known && known.modified===info.lastModified) return known.record
  const live=!!s?.messages.length
  const engine=s?.engine ?? info?.engine
  const local=history && info ? readConversation(id,app.cwd) : undefined
  const workerHistory=factory ? [] : undefined
  const claude=history && info && (!engine || engine==="claude")
    ? await getSessionMessages(id,{dir:app.cwd,localOnly:true,workerHistory}).catch(()=>[]) : []
  const messages=live ? s.messages : local?.length ? local : claude.length ? claude :
    info ? nativeHistory(engine,id,app.cwd) ?? [] : []
  const rows=timelineRows(messages,line)
  const store=live ? s : {messages,engine,sessionID:id}
  const children=history && engine==="codex" ? [...(info ? factoryWorkers.get(id) ?? [] : recordedWorkers(id,app.cwd))] : []
  if(live) children.push(...indexedChildren(s))
  // Archived launches may be missing in a restored tab. Prefer live details
  // for repeated tool IDs and keep historic launches out of the active set.
  const archived=claude===messages ? workerHistory ?? [] : (workerHistory ?? []).concat(claude)
  const prior=live && local?.length ? archived.concat(local) : archived
  const crew=studioWorkers(store,children,live,prior)
  const tasks=taskRows(live ? s : {...store,messages:messages.slice(-500).filter(m=>m.type!=="assistant"||Array.isArray(m.parts))},live)
  const record={rows,tasks,crew,project:projectOf(s?.title??info?.customTitle??info?.summary,messages,s?.cwd)}
  if (!s) cache.set(id,{modified:info.lastModified,record})
  return record
}

function findTab(id) {
  return tabs().find(t=>!t.disposed && !childTab(t.store) && keyOf(t)===id)
}

async function exhibition(group,chats,includeScreens,signal) {
  signal?.throwIfAborted()
  const matches=group?.runs ?? []
  const files=(await Promise.all(matches.slice(0,6).map(row=>projectFiles(row,16)))).flat()
  const screens=[]
  if(includeScreens) {
    for(const batch of [matches,group?.directory?[group.directory]:[]]) {
      if(!batch.length) continue
      for(const source of await screenCandidates(batch,batch[0].root,signal))screens.push(source)
    }
    screens.sort((a,b)=>b.mtime-a.mtime || a.entry.name.localeCompare(b.entry.name))
  }
  const timeline=studioTimeline(chats,screens)
  for(const [i,source] of screens.entries())source.messageId=timeline.screens[i].messageId
  return { [screenSources]:screens,...timeline,companion:companion(),
    work:[...matches.slice(0,24).map(({name,mtime})=>({name:name+"/",mtime})),...files] }
}

async function inspectProject(group, includeScreens, signal) {
  const members=[], cache=selection(group.id)
  let primary
  for (const room of group.sessions) {
    signal?.throwIfAborted()
    const {id}=room
    const s=findTab(id)?.store
    const info=directory?.get(id)
    if(!s && !info)continue
    if(!s && info.factoryOnly) {
      const crew=studioWorkers({engine:info.engine,sessionID:id,messages:[]},factoryWorkers.get(id),false)
      members.push({id,crew,rows:[]})
      continue
    }
    const record=await records(id,s,info,cache,true,true)
    if(!primary) primary={record,room,engine:s?.engine ?? info?.engine}
    members.push({id,crew:record.crew,rows:record.rows})
    if(members.length%8===0)await new Promise(resolve=>setImmediate(resolve))
  }
  const crew=projectCrew(members)
  const status=primary?.room.status || "Saved"
  const summary=studioSeats(primary?.room.agents[0] || "Orchestrator",status,crew,orchestrator(primary?.engine).maxAtOnce)
  const assigned=group.type==="project"
  return {project:group.name,crew,...summary,tasks:assigned ? primary?.record.tasks??[] : [],
    ...await exhibition(group,assigned?members:[],includeScreens,signal)}
}

export async function inspectRoom(id, withHistory=true, includeScreens=false, signal) {
  if(withHistory && halls.has(id))return inspectProject(halls.get(id),includeScreens,signal)
  const tab=findTab(id)
  const info=withHistory && directory?.get(id)
  if ((!tab && (!info || info.factoryOnly)) || (!withHistory && tab!==active())) return
  const s=tab?.store
  const {rows,tasks,crew,project}=await records(id,s,info,selection(id),withHistory)
  signal?.throwIfAborted()
  const group=withHistory && roomHalls.get(id)
  const actual=group?.type==="project" ? group.name : undefined
  const status=!s?"Saved":s.pause?"Paused":s.status==="running"?"Running":"Idle"
  const summary=seats(s?.engine ?? info?.engine,status,crew)
  if (!s) {
    savedSeats.set(id,{modified:info.lastModified,summary:{...summary,project:actual || project}})
    if (savedSeats.size>500) savedSeats.delete(savedSeats.keys().next().value)
  }
  const occupied=new Set(summary.agentKeys)
  const visibleTasks=tasks.filter(task=>!task.worker || occupied.has(studioWorkerKey(task.key)))
  return {tasks:visibleTasks,project:actual || project,crew,...summary,
    ...await exhibition(group,[{id,rows}],includeScreens,signal)}
}
