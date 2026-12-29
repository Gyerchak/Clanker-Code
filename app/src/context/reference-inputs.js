import {basename,isAbsolute,resolve} from "node:path"
import {homedir} from "node:os"
import {isAssetName} from "../../tools/studio/assets.mjs"

// A per-transfer key for the local reference cache only. Symbols do not travel
// in JSON, transcripts or tool calls. This never grants access or upload status.
export const transferKey=Symbol("reference cache")

// Only recheck the same explicitly approved attachments still in this chat.
// Plain paths, pending messages and manual reference rows use normal confirmation.
export function repeatSelection(rows,messages) {
  if(!rows.length)return
  const keys=[]
  for(const row of rows){
    const a=row.item
    if(!a || row.isDraft || !["image","video","audio"].includes(a.kind))return
    const receipt=a.path?a[transferKey]:a.kind==="image"?a.originalId:undefined
    if(!receipt)return
    const message=messages.find(m=>m.type==="user" && m.id!=null &&
      !m.unsent && !m.queued && !m.followup && !m.scheduledAt && m.attachments?.includes(a))
    if(!message)return
    keys.push([message.id,row.id,row.label,a.kind,receipt])
  }
  return JSON.stringify(keys)
}

// Listing candidates never opens a file or writes clipboard data.
export function chatReferences(messages,draft) {
  const found=new Map()
  const pending=[...(draft?.attachments??[])].filter(([token])=>draft.text?.includes(token)).map(([,item])=>item)
  for(let m=messages.length;m>=0;m--){
    const isDraft=m===messages.length
    const message=isDraft?{type:"user",attachments:pending}:messages[m]
    if(message.type!=="user")continue
    for(const [index,item] of (message.attachments??[]).entries()){
      if(item.kind==="dir")continue
      const file=item.path && isAbsolute(item.path)?item.path:undefined
      if(!file && !(item.kind==="image" && !item.path && (item.originalId||item.data)))continue
      const id=file?"file:"+file:"image:"+(item.originalId??JSON.stringify([message.id??m,index]))
      if(!found.has(id))found.set(id,{id,label:file?basename(file):item.name||"Clipboard image",item,file,isDraft})
    }
  }
  return [...found.values()]
}

export function referenceInput(text,cwd,missing=false) {
  const name=text.trim()
  if(!name || /[\0\r\n]/.test(name) || name.startsWith("--"))throw Error("Enter a file path, own-NAME or a short label.")
  if(missing)return {id:"need:"+name,label:name,missing:true}
  if(isAssetName(name))return {id:"own:"+name,label:name,file:name}
  if(/^[\\/]{2}/.test(name) || (/^[a-z][a-z0-9+.-]*:/i.test(name) && !(process.platform==="win32" && /^[A-Za-z]:[\\/]/.test(name))))throw Error("Choose a local file or own-NAME.")
  const file=resolve(cwd,name.startsWith("~/")?resolve(homedir(),name.slice(2)):name)
  return {id:"file:"+file,label:basename(file),file}
}

export function referenceArgs(rows,out,original) {
  if(!rows.length)throw Error("Select an input or list a missing reference.")
  const args=["assets","prepare","--out",out]
  for(const row of rows){
    if(row.missing){args.push("--needs",row.label);continue}
    const file=row.file || original(row.item)
    if(!file)throw Error("Original unavailable · "+row.label)
    const label=row.label.replace(/[\x00-\x1f]/g," ").replace(/^--/,"").trim()||"Reference"
    args.push("--subject",label,file)
  }
  return args
}
