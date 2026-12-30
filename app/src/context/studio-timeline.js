import path from "node:path"
import { projectLinks, projectTitle } from "./studio-projects.js"

// Tool inputs are only used as local evidence. Never serialize them into the
// message feed, or use one to open a file.
function* hints(message) {
  if(message.unsent || message.queued || message.repeat || message.isMeta) return
  const body=message.message?.content ?? message.parts ?? message.text
  if(typeof body==="string") yield body
  if(Array.isArray(body)) for(const part of body) {
    if(part?.type==="text" && !part.plan) yield part.text
    if(part?.type!=="tool" && part?.type!=="tool_use") continue
    const input=part.input
    for(const text of [input?.path,input?.file_path,input?.cwd,input?.command,input?.cmd])
      if(typeof text==="string") yield text
  }
}
export function identifyProject(messages,title,cwd,inventory) {
  function* references() {
    yield title
    for(const message of messages) yield* hints(message)
  }
  const links=projectLinks(inventory,references(),cwd)
  if(!links.explicit || !links.ambiguous && links.paths.length && !links.project)
    links.project=projectTitle(inventory,title)
  return links
}

export function timelineRows(messages,line) {
  const rows=[]
  let pending=[]
  for(const message of messages) {
    if(message.type!=="assistant" && message.type!=="user") continue
    if(message.type==="user") pending=[]
    for(const text of hints(message))
      if(typeof text==="string" && /[.][a-z0-9]{2,5}\b/i.test(text)) pending.push(text.replaceAll("\\","/"))
    const row=line(message)
    if(!row) continue
    rows.push({row,refs:pending})
    pending=[]
  }
  return rows
}

function aliases(sources) {
  const byName=new Map()
  for(const source of sources) {
    const {root,name}=source.entry
    const parts=name.split("/")
    const keys=[root.replaceAll("\\","/")+"/"+name,path.basename(root)+"/"+name,name,parts.slice(1).join("/"),parts.at(-1)]
    const tail=parts.at(-1).split(/[\s()\[\]]/).at(-1)
    if(!byName.has(tail)) byName.set(tail,new Map())
    const matches=byName.get(tail)
    for(const key of new Set(keys)) {
      matches.set(key,matches.has(key)?null:source)
    }
  }
  for(const [tail,matches] of byName)byName.set(tail,[...matches].sort(([a],[b])=>b.length-a.length))
  return byName
}

// Exact path (or unambiguous relative name) beats a nearby timestamp.
// Ignore foreign path suffixes and lookalike filenames.
function* references(text,byName) {
  for(const m of text.matchAll(/[^\s/"'<>()[\]\x60]{0,255}[.][a-z0-9]{2,5}(?![\p{L}\p{N}_\/-]|\.[\p{L}\p{N}])/giu)) {
    const matches=byName.get(m[0])
    if(!matches) continue
    const end=m.index+m[0].length
    for(const [key,source] of matches) {
      if(!text.endsWith(key,end)) continue
      const offset=end-key.length
      const start=text.endsWith("./",offset) ? offset-2 : offset
      if(start && !/[\s("'=:\x60\[]/.test(text[start-1])) continue
      if(source) yield source
      break
    }
  }
}

function nearest(rows,time) {
  let lo=0, hi=rows.length
  while(lo<hi) {
    const mid=Math.floor((lo+hi)/2)
    if(rows[mid].time<time) lo=mid+1
    else hi=mid
  }
  const a=rows[lo-1], b=rows[lo]
  const best=!a || b && b.time-time<=time-a.time ? b : a
  if(best && Math.abs(best.time-time)<=120000) return best
}

export function studioTimeline(chats,sources) {
  const messages=[], timed=[], byName=aliases(sources)
  const links=new Map()
  for(const {id,rows} of chats) {
    for(const [index,{row,refs}] of rows.entries()) {
      const message={...row,id:id+"#"+index}
      messages.push(message)
      if(row.time>0 && !refs.length)timed.push(message)
      for(const text of refs) for(const source of references(text,byName)) {
        const previous=links.get(source)
        if(!previous || Math.abs(message.time-source.mtime)<Math.abs(previous.time-source.mtime))
          links.set(source,message)
        message.screenKey ??= source.key
      }
    }
  }
  messages.sort((a,b)=>a.time-b.time)
  timed.sort((a,b)=>a.time-b.time)
  const screens=sources.map(source=>{
    const {key,name,mtime,kind}=source
    const message=links.get(source) ?? (mtime>0 ? nearest(timed,mtime) : undefined)
    if(message) message.screenKey ??= key
    return {key,name,mtime,kind,messageId:message?.id}
  })
  return {messages,screens}
}
