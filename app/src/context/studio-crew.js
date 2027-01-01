// Read-only game projection. Do not copy prompts, raw arguments or tool output
// onto the game pipe. A stable key keeps a worker selected when the order changes.
import { createHash } from "node:crypto"
import { isWorker, isSubagentTool, taskEntries } from "./tasklist.js"

const label = (value, n=96) => String(value ?? "").replace(/[\p{Cc}\p{Cf}]/gu," ").trim().slice(0,n)
const time = value => Number.isFinite(value) ? value : Date.parse(value) || 0
export const studioWorkerKey = key => createHash("sha256").update(String(key)).digest("hex").slice(0,16)

const byActivity=(a,b)=>Number(b.running)-Number(a.running) || b.time-a.time || b.order-a.order

// Keep all launches even if their tools have scrolled out of the recent
// activity panel. Claude's saved records use tool_use rather than UI parts.
export function studioWorkers(store, indexed=[], live=true, archived=[]) {
  if(archived.length) {
    const history=studioWorkers({engine:store.engine,messages:archived},[],false)
    const current=studioWorkers(store,indexed,live)
    const workers=new Map(history.map(w=>[w.key,w]))
    for(const worker of current)workers.set(worker.key,worker)
    return [...workers.values()].sort(byActivity)
  }
  const messages=[]
  for (const msg of store.messages ?? []) {
    if (msg.type!=="assistant") continue
    const parts=msg.parts ?? msg.message?.content
    if (!Array.isArray(parts)) continue
    const workers=[]
    for (const p of parts) {
      if (!p?.id || !isSubagentTool(p.name)) continue
      if (p.type==="tool") workers.push({worker:p})
      else if (p.type==="tool_use") workers.push({worker:{
        id:p.id, name:p.name, input:p.input, start:time(msg.timestamp), status:"recorded",
      }})
    }
    if (workers.length) messages.push({type:"assistant",parts:workers,chainEngine:msg.chainEngine})
  }
  const sources = taskEntries(store,indexed,{messages,workersOnly:true}).filter(isWorker)
  const crew = sources.map(row => {
    const running=!!(live && row.running)
    const role=label(row.role,40)
    const name=label(row.name || row.task && store.tasks?.[row.task]?.name || !row.indexed && role || row.title?.split(" — ")[0] || role || "Worker",40)
    return {
      key:studioWorkerKey(row.key), name, role, model:label(row.model || row.harness,64).replace(/^(?:clanker|acode)(?=\/|$)/,"Clanker-Code"),
      title:label(row.title,144), detail:label(row.detail || row.activity,240),
      status:row.failed ? "Failed" : running ? (store.pause ? "Paused" : "Running") : row.end ? "Done" : "Recorded",
      running, time:time(row.end || row.start), order:row.order,
    }
  })
  return crew.sort(byActivity)
}

export function studioSeats(lead, status, crew, maxAtOnce) {
  const running=crew.filter(item=>item.running).length
  const cap=Number.isInteger(maxAtOnce) && maxAtOnce>0 ? maxAtOnce : running || 3
  const limit=running ? Math.min(running,cap) : cap
  const shown=crew.slice(0,limit)
  return {lead,limit,workers:running,agents:[lead,...shown.map(w=>w.name)],
    states:[status,...shown.map(w=>w.status)],agentKeys:["0",...shown.map(w=>w.key)]}
}
