// The studio gets display text, never an SDK credential, raw transcript,
// command string to run, or a filename it can use to request a file.
import { createHash } from "node:crypto"

const messageKey = id => id == null ? "" : createHash("sha256").update(String(id)).digest("hex").slice(0,16)
const clean = (s,max=240) => String(s ?? "").replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu," ").slice(0,max)
const time = t => Number.isFinite(t) && t>0 ? new Date(t).toLocaleString(undefined,{month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}) : ""
const row = (...fields) => fields.join("\t")+"\n"

export function studioIndex() {
  let next=1, handles=new Map(), sessionIds=new Map()
  return {
    session: key=>sessionIds.get(key),
    write(snapshot) {
      const byId=new Map(), byNumber=new Map()
      const lines=[]
      // Both catalogs use the same session pipe and stable numeric handles.
      // Assign the project handles first so a Studio room can point to its hall.
      const catalog=(prefix,items)=>{
        lines.push(row(prefix+"C",clean(snapshot.folder,180)))
        for(const item of items) {
          if(!item.id || byId.has(item.id)) continue
          const handle=handles.get(item.id) ?? String(next++)
          byId.set(item.id,handle)
          byNumber.set(handle,item.id)
          const workers=item.workers ?? (item.tasks??[]).filter(t=>t.worker || ["remote","subagent","agent"].includes(t.kind)).length
          const fields=[prefix+"R",handle,clean(item.title,120)||"Untitled session",clean(item.status,32),workers]
          if(item.project || item.factoryId)fields.push(clean(item.project,64))
          if(item.factoryId && byId.has(item.factoryId))fields.push(byId.get(item.factoryId))
          lines.push(row(...fields))
          for(const [i,agent] of (item.agents??[]).entries()) {
            const columns=[prefix+"N",handle,clean(agent,40)]
            if (item.states) columns.push(clean(item.states[i],16),item.agentKeys?.[i] ?? "")
            lines.push(row(...columns))
          }
        }
        lines.push(prefix+"END\n")
      }
      if(snapshot.projects)catalog("F",snapshot.projects)
      catalog("",snapshot.sessions)
      handles=byId;sessionIds=byNumber
      return lines.join("")
    },
  }
}
export function studioDetails(handle,result,screens=[]) {
  const parts=[result?.project ? row("D",handle,clean(result.project,64)) : row("D",handle)]
  for(const item of screens)parts.push(row("S",clean(item.name,180),clean(item.key,16),clean(item.kind,12),messageKey(item.messageId)))
  // Studio gives active workers priority. The Factory floor uses time only.
  const history=[...(result?.crew ?? [])].sort((a,b)=>b.time-a.time || b.order-a.order)
  for (const worker of history) {
    const details=[worker.role,worker.model,time(worker.time)].filter(Boolean).join(" · ")
    parts.push(row("G",worker.key,clean(worker.name,40),clean(worker.status,16),clean(details,152),
      clean(worker.title,144),clean(worker.detail,240)))
  }
  for(const item of (result?.tasks??[]).slice(0,300)) {
    const label=[item.worker?"Worker":item.kind,item.status].filter(Boolean).join(" · ")
    parts.push(row("T",clean(label,54),clean(item.title,128),clean(item.detail,360)))
  }
  for(const m of (result?.messages??[]).toReversed()) {
    parts.push(row("M",[m.role==="user"?"You":"Agent",time(m.time)].filter(Boolean).join(" · "),clean(m.text,110),clean(m.text,1600),messageKey(m.id),clean(m.screenKey,16)))
  }
  for(const f of (result?.work??[]).slice(0,128)) {
    const size=Number.isFinite(f.size)?f.size.toLocaleString()+" B":"Folder"
    parts.push(row("W",[size,time(f.mtime)].filter(Boolean).join(" · "),clean(f.name,180),clean(f.name,320)))
  }
  parts.push("DONE\n")
  return parts.join("")
}
export function studioBuddy(actor,language) {
  const look=["sky","amber","violet"].includes(actor?.look)?actor.look:"sky"
  return row("P",clean(actor?.name || "Mote",24),look,Number(!!actor?.speaking),actor?.animated===false?0:1,
    clean(actor?.line,240),Number(!!actor?.enabled),language==="pl"?"pl":"en")
}
export function studioAction(line) {
  if(["READY","REFRESH","REPLAY","SETTINGS","HUSH","STOP"].includes(line))return {type:line}
  const image=/^IMAGE\t([1-9][0-9]{0,9})\t(0|[1-9][0-9]{0,9})$/.exec(line)
  if(image)return {type:"IMAGE",key:image[1],index:Number(image[2])}
  // An opaque capture key survives reordering. The serial distinguishes
  // replays of the same capture, including late frames from a stopped job.
  const media=/^MEDIA\t([1-9][0-9]{0,9})\t([a-f0-9]{16})\t([1-9][0-9]{0,9})\t([012])\t(0|[1-9][0-9]{0,8})\t(0|[1-9][0-9]{0,2})$/.exec(line)
  if(media && Number(media[6])<360)return {type:"MEDIA",key:media[1],capture:media[2],serial:media[3],
    preview:media[4]==="0",zoom:media[4]==="2",page:Number(media[5]),angle:Number(media[6])}
  const question=/^ASK\t([1-9][0-9]{0,9})\t(0|[a-f0-9]{16})\t([0-2])$/.exec(line)
  if(question)return {type:"ASK",key:question[1],agent:question[2],index:Number(question[3])}
  const match=/^(INSPECT|TIP)\t([0-9]{1,10})$/.exec(line)
  if(!match || (match[1]==="TIP"?!/^[012]$/.test(match[2]):!Number(match[2])))return
  return {type:match[1],key:match[2]}
}
