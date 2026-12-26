import { existsSync, lstatSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { toolRoot } from "../../tools/catalog.mjs"
import { disclaimer, exhibits, heading, reportText, roast, sections, sharedChat } from "./incidentlog.js"

export const localRecordCommand = text => typeof text === "string" && /^\/grok(?:\s|$)/i.test(text.trim())
export const recordNotice = () => ({ type:"notice", variant:"local-record", text:reportText() })

// The optional screenshot is specific to the machine. Never send it to a
// provider, attach it to the transcript, or expose it to a paired device.
export function localChat(dir) {
  try {
    const folder=join(dir,"local-record")
    const file=join(folder,"chat.png"), title=join(folder,"title.txt")
    if (!lstatSync(folder).isDirectory() || !lstatSync(file).isFile() || !lstatSync(title).isFile() ||
      lstatSync(title).size>1024 || lstatSync(file).size>24*1024*1024) return
    const name=readFileSync(title,"utf8").replace(/[\x00-\x1f\x7f]/g," ").trim().slice(0,200)
    if (name) return {title:name, path:file}
  } catch {}
}

export function records() {
  return exhibits.map(({file,caption})=>({file,caption,path:join(toolRoot,"../docs/record",file)}))
    .filter(row=>existsSync(row.path))
}
let publicImages
export function remoteNotice(message) {
  const {id,text,variant}=message
  if (variant!=="local-record") return {type:"notice",id,text,variant}
  // Only these two bundled, address-free excerpts may cross this boundary.
  publicImages ??= records().flatMap(row=>{
    try {
      const png=readFileSync(row.path)
      return [{caption:row.caption,png:png.toString("base64"),width:png.readUInt32BE(16),height:png.readUInt32BE(20)}]
    } catch { return [] }
  })
  return {type:"notice",id,variant,text:heading,record:{ disclaimer, sections, sharedChat, roast },excerpts:publicImages}
}
