import { lstatSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { toolRoot } from "../../tools/catalog.mjs"
import { context, disclaimer, exhibits, heading, reportText, sections } from "./incidentlog.js"

export const localRecordCommand = text => typeof text === "string" && /^\/grok(?:\s|$)/i.test(text.trim())
export const recordNotice = () => ({ type:"notice", variant:"local-record", text:reportText() })

// Only known files under the owner's data directory can supply the private capture.
function regular(file,limit) {
  const stat=lstatSync(file,{throwIfNoEntry:false})
  return stat?.isFile() && stat.nlink===1 && stat.size>0 && stat.size<=limit
}
function picture(path) {
  if(!regular(path,24*1024*1024))return
  const bytes=readFileSync(path)
  if(bytes.length<33 || bytes.toString("hex",0,8)!=="89504e470d0a1a0a" || bytes.toString("ascii",12,16)!=="IHDR")return
  const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20)
  if(!width||!height||width*height>32_000_000)return
  return {path,width,height,bytes}
}
export function localChat(dir) {
  try {
    const folder=join(dir,"local-record")
    if (!lstatSync(folder).isDirectory())return
    const title=join(folder,"title.txt"),source=join(folder,"source.txt")
    if(!regular(title,1024))return
    const name=readFileSync(title,"utf8").replace(/[\p{Cf}\p{Cc}]/gu," ").trim().slice(0,200)
    const url=regular(source,512)?readFileSync(source,"utf8").trim():""
    const image=picture(join(folder,"chat.png"))
    if(name && image)return {...image,title:name,href:/^https:\/\/x\.com\/i\/grok\/c\/[a-f0-9-]{36}$/i.test(url)?url:undefined}
  } catch {}
}

// Never place the capture in a transcript snapshot or broadcast. Only the
// local launcher's authenticated client can explicitly request it.
export function privateExhibit(dir,local,messages,id) {
  if(local!==true || !id || !messages?.some(m=>m.id===id && m.type==="notice" && m.variant==="local-record"))return
  const chat=localChat(dir)
  if(!chat)return
  const {title,href,bytes,width,height}=chat
  return {title,href,width,height,png:bytes.toString("base64"),context}
}

export function records() {
  return exhibits.flatMap(({file,caption})=>{
    try {
      const image=picture(join(toolRoot,"../docs/record",file))
      return image?[{file,caption,...image}]:[]
    } catch {return []}
  })
}
let publicImages
export function remoteNotice(message) {
  const {id,text,variant}=message
  if (variant!=="local-record") return {type:"notice",id,text,variant}
  publicImages ??= records().map(({caption,bytes,width,height})=>({caption,png:bytes.toString("base64"),width,height}))
  return {type:"notice",id,variant,text:heading,record:{ disclaimer, sections },excerpts:publicImages}
}
