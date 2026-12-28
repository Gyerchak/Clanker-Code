// Each project has one Factory hall across its chats and work runs. Only inventory
// entries carry file access. Titles and chat hints can select an entry.
import { createHash } from "node:crypto"
import { projectFolders } from "./studio-projects.js"

const normalized=text=>String(text??"").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim()
const hash=text=>createHash("sha256").update(text).digest("hex").slice(0,16)
const active=room=>room.status==="Running"?3:room.status==="Paused"?2:room.status==="Saved"?0:1
const newest=(a,b)=>active(b)-active(a) || b.time-a.time
const unassigned="Work captures"

export function factoryCatalog(inventory, rooms, workspace, known=new Map()) {
  const folders=projectFolders(inventory)
  const byName=new Map(folders.map(name=>[normalized(name),name]))
  const runs=new Map(inventory.map(row=>[normalized(row.label),row]))
  const runNames=[...runs.keys()].filter(name=>name.length>4).sort((a,b)=>b.length-a.length)
  const names=[...byName.keys()].sort((a,b)=>b.length-a.length)
  const halls=new Map(), linked=new Map()
  function hall(name) {
    if(!halls.has(name))halls.set(name,{id:"factory:"+hash(name),name,sessions:[],runs:[]})
    return halls.get(name)
  }
  for(const name of folders)hall(name)
  for(const room of rooms) {
    const cached=known.get(room.id)
    const info=cached?.time===room.time && cached.title===room.title ? cached : undefined
    const title=normalized(room.title)
    const named=byName.get(normalized(room.project)) ?? byName.get(title) ??
      byName.get(names.find(name=>name.length>3 && (" "+title+" ").includes(" "+name+" ")))
    const match=runs.get(title) ?? runs.get(normalized(room.project)) ??
      (!folders.length && runs.get(runNames.find(name=>(" "+title+" ").includes(" "+name+" "))))
    const project=info?.project ?? named ?? match?.project ?? (folders.length?undefined:match?.label)
    // Without a recognized project keep sessions together in the workspace.
    // Avoid turning arbitrary prompt text into room labels.
    const group=hall(project || (folders.length?"Workspace":workspace))
    room.factoryId=group.id
    if(project)room.project=project
    group.sessions.push(room)
    for(const run of info?.paths??[]) {
      const prior=linked.get(run)
      if(prior===undefined || prior===group)linked.set(run,group)
      else linked.set(run,null)
    }
  }
  for(const run of inventory) {
    const group=run.project ? hall(run.project) : linked.get(run.name) ?? halls.get(run.label) ??
      hall(folders.length ? unassigned : runs.get(normalized(run.label)).label)
    group.runs.push(run)
  }
  const projects=[], index=new Map()
  for(const group of halls.values()) {
    const primary=group.sessions.sort(newest)[0]
    const status=primary?.status || "Saved"
    const lead=primary?.agents?.[0] || "Orchestrator"
    const row={id:group.id,project:group.name,title:group.name,status,agents:[lead],states:[status],agentKeys:["0"],
      workers:group.sessions.reduce((n,r)=>n+(r.workers??0),0),sessionCount:group.sessions.length,
      time:Math.max(primary?.time??0,group.runs[0]?.mtime??0)}
    index.set(group.id,group)
    projects.push(row)
  }
  projects.sort((a,b)=>{
    const rank=row=> (row.status==="Running"?4:0)+(index.get(row.id).runs.length?8:0)+(row.sessionCount?2:0)
    return rank(b)-rank(a) || b.time-a.time || a.title.localeCompare(b.title)
  })
  return {projects,index}
}

// Multiple chats in the same project can have the same provider tool IDs.
export function projectCrew(chats) {
  return chats.flatMap(({id,crew})=>crew.map(worker=>({...worker,
    key:hash(id+"\0"+worker.key),
  }))).sort((a,b)=>b.time-a.time || b.order-a.order)
}
