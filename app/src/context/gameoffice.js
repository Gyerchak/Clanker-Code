import path from "node:path"
import { app, active, tabs, refreshSessions } from "./tabs"
import { taskEntries, isWorker, recentWork } from "./tasklist"
import { indexedChildren } from "./codexusage"
import { getSessionMessages } from "./claudesdk"
import { readConversation } from "./conversations"
import { nativeHistory } from "./harnesssessions"
import { dataDir } from "./paths"
import { listWork, projectFiles, workHint, workRoot } from "./workscope.js"
import { speakerState } from "./companion.js"

// Use the ordinary session picker as the authority for which histories are
// part of this workspace. Opening a room never resumes a harness or a tab.
const clean = (s,n=96) => String(s ?? "").replace(/[\u0000-\u001f\u007f-\u009f]+/g," ").trim().slice(0,n)
const stamp = t => Number.isFinite(t) ? t : Date.parse(t) || 0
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
  const text = clean(raw.replace(/^\[(?:Clanker-Code|Agent Code) (?:instructions|memory)\][\s\S]*?\[End of (?:Clanker-Code|Agent Code) (?:instructions|memory)\]\s*/g,""),1600)
  if (text) return {role,id:message.id || message.uuid,text,time:stamp(message.time || message.end || message.start || message.timestamp)}
}
function taskRows(store, live) {
  const scope={messages:store.messages.slice(-500),tasks:store.tasks,children:store.children,engine:store.engine,sessionID:store.sessionID}
  const entries = taskEntries(scope,live ? indexedChildren(store) : [])
  return recentWork(entries,300).slice(0,300).map(row=>({key:row.key,owner:row.owner,parent:row.parent,worker:isWorker(row),running:!!(live && row.running),
    title:clean(row.title),kind:isWorker(row)?"subagent":row.kind,
    status:row.failed?"Failed":row.running && live?"Running":"Recorded",time:stamp(row.start),detail:clean(row.activity || row.detail,240)}))
}
export function localRooms(withHistory=true) {
  const rows=new Map()
  for (const t of tabs()) {
    const s=t.store
    if (t.disposed || s.child || (!withHistory && t!==active())) continue
    const id=keyOf(t)
    rows.set(id,{id,title:clean(s.title) || "New session",status:s.pause?"Paused":s.status==="running"?"Running":"Idle",
      time:stamp(s.messages.at(-1)?.time || s.messages.at(-1)?.end), tasks:Object.entries(s.tasks ?? {}).slice(0,20).map(([key,row])=>({
        key,title:clean(row.description || row.type || "Working"),kind:row.worker?"subagent":"task",status:"Running"}))})
  }
  if (withHistory) for (const item of app.sessions) {
    if (!item.sessionId || rows.has(item.sessionId)) continue
    rows.set(item.sessionId,{id:item.sessionId,title:nameOf(item),time:stamp(item.lastModified),status:"Saved"})
  }
  return {folder:label(),sessions:[...rows.values()],companion:speakerState(tabs().length ? active().store.sessionID : undefined) ?? {name:"Mote",look:"sky",guide:true}}
}
let refreshed=0
export async function officeCatalog(refresh=true) {
  if (refresh && Date.now()-refreshed>20000) {
    await refreshSessions()
    refreshed=Date.now()
  }
  return localRooms()
}
export async function inspectRoom(id, withHistory=true) {
  const tab=tabs().find(t=>!t.disposed && !t.store.child && keyOf(t)===id)
  const info=withHistory && app.sessions.find(item=>item.sessionId===id)
  if ((!tab && !info) || (!withHistory && tab!==active())) return
  const s=tab?.store
  let messages=s?.messages
  if (!messages?.length && info) {
    messages=readConversation(info.sessionId,app.cwd) ?? (info.engine ?
      nativeHistory(info.engine,info.sessionId,app.cwd) : await getSessionMessages(info.sessionId,{dir:app.cwd}).catch(()=>[]))
  }
  const clipped=(messages ?? []).slice(-500)
  const rows=clipped.map(line).filter(Boolean).slice(-180)
  const tasks=taskRows(messages===s?.messages && s ? s :
    {messages:clipped.filter(m=>m.type!=="assistant"||Array.isArray(m.parts)),engine:info?.engine,sessionID:id},!!s)
  const hints=[s?.title,info?.summary,...rows.slice(-32).map(r=>r.text),...tasks.slice(-24).map(t=>t.title)]
  const inventory=withHistory ? await listWork(work()).catch(()=>[]) : []
  const matches=inventory.filter(row=>workHint(row,hints,s?.cwd)).slice(0,18)
  const files=(await Promise.all(matches.slice(0,6).map(row=>projectFiles(row,16)))).flat()
  return {tasks,messages:rows,companion:speakerState(tabs().length ? active().store.sessionID : undefined),
    work:[...matches.map(({name,mtime})=>({name:name+"/",mtime})),...files]}
}
