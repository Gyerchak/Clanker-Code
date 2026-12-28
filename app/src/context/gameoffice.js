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
import { listWork, projectFiles, workHint, workRoot } from "./workscope.js"
import { speakerState, speakerSlots } from "./companion.js"

// The studio owns a read-only index. Browsing does not refresh chat tabs,
// append context to a prompt, or connect to a harness.
const clean = (s,n=96) => String(s ?? "").replace(/[\u0000-\u001f\u007f-\u009f]+/g," ").trim().slice(0,n)
const stamp = t => Number.isFinite(t) ? t : Date.parse(t) || 0
const agentName = engine => ({acode:"Clanker",codex:"Codex",opencode:"OpenCode",claude:"Claude",dsh:"DeepSeek"})[engine] || clean(engine||"Claude",28)
function projectOf(title, messages=[], cwd=app.cwd) {
  for(const value of [title,...messages.slice(-20).reverse().flatMap(row=>[
    row.text,...(row.parts??[]).slice(-10).flatMap(p=>[p.input?.file_path,p.input?.path,p.input?.cwd])])]){
    if(typeof value!=="string")continue
    const found=value.slice(0,1400).match(/(?:^|[\/\\\s])(?:Projekt|projects?|work)[\/\\]([^\/\\\n\x00-\x1f"'<>]{1,60})/i)?.[1]?.trim()
    if(found&&!found.includes(".."))return clean(found.replace(/^\d{8}-\d{4}-/,""),48)
  }
  const folder=path.basename(cwd)
  return folder && cwd!==process.env.HOME && cwd!==process.env.ACODE_BOX_DIR ? clean(folder,48) : clean(title || "Workspace",48)
}
const nameOf = item => clean(item.customTitle || item.summary || item.firstPrompt || item.sessionId)
const keyOf = tab => tab.store.sessionID || "tab:"+tab.key
const work = () => workRoot(dataDir,process.env.ACODE_BOX_DIR)
const label = () => path.basename(process.env.ACODE_BOX_DIR || app.cwd) || "Clanker-Code"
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
  return localRooms()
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
      if (typeof v==="string" && /work[/\\]/i.test(v)) hints.push(v.slice(0,4096))
  }
  const record={rows,tasks,crew,hints,project:projectOf(s?.title??info?.customTitle??info?.summary,clipped,s?.cwd)}
  if (!s) savedRoom={id,modified:info.lastModified,record}
  return record
}

export async function inspectRoom(id, withHistory=true, includeScreens=false, signal) {
  const tab=tabs().find(t=>!t.disposed && !childTab(t.store) && keyOf(t)===id)
  const info=withHistory && directory?.get(id)
  if ((!tab && !info) || (!withHistory && tab!==active())) return
  const s=tab?.store
  const {rows,tasks,crew,hints,project}=await records(id,s,info)
  signal?.throwIfAborted()
  const root=work()
  const inventory=withHistory ? await listWork(root).catch(()=>[]) : []
  const matches=inventory.filter(row=>workHint(row,hints,s?.cwd ?? app.cwd)).slice(0,18)
  const files=(await Promise.all(matches.slice(0,6).map(row=>projectFiles(row,16)))).flat()
  const screens=includeScreens ? await screenCandidates(matches,root,signal) : []
  const status=!s?"Saved":s.pause?"Paused":s.status==="running"?"Running":"Idle"
  const summary=seats(s?.engine ?? info?.engine,status,crew)
  if (!s) {
    savedSeats.set(id,{modified:info.lastModified,summary:{...summary,project:matches[0]?.name?.replace(/^\d{8}-\d{4}-/,"") || project}})
    if (savedSeats.size>500) savedSeats.delete(savedSeats.keys().next().value)
  }
  const occupied=new Set(summary.agentKeys)
  const visibleTasks=tasks.filter(task=>!task.worker || occupied.has(studioWorkerKey(task.key)))
  return {tasks:visibleTasks,messages:rows,project:matches[0]?.name?.replace(/^\d{8}-\d{4}-/,"") || project,crew,...summary,
    [screenSources]:screens,companion:companion(),
    work:[...matches.map(({name,mtime})=>({name:name+"/",mtime})),...files]}
}
