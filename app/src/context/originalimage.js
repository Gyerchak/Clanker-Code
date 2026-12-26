import { createHash } from "node:crypto"
import { constants, lstatSync, mkdirSync, writeFileSync } from "node:fs"
import { open } from "node:fs/promises"
import path from "node:path"
import { cacheDir } from "./paths.js"

const formats = new Map([
  [".png","image/png"], [".jpeg","image/jpeg"], [".jpg","image/jpeg"], [".gif","image/gif"],
  [".webp","image/webp"], [".avif","image/avif"], [".bmp","image/bmp"],
])
const folder = path.join(cacheDir,"image-originals")
const suffix = mime => [...formats].find(([,type])=>type===mime)?.[0]
const imageType = item => item?.kind==="image" && (item.path
  ? formats.get(path.extname(item.path).toLowerCase())
  : (item.data || item.originalId) && suffix(item.mime) && item.mime)

// Identical clipboard pastes use one private file. Only a digest enters the transcript.
export function cacheOriginal(item) {
  if (item.kind!=="image" || item.path || !item.data || !suffix(item.mime)) return
  const id = createHash("sha256").update(item.data).digest("hex")
  const file = path.join(folder,id+suffix(item.mime))
  try {
    mkdirSync(folder,{recursive:true,mode:0o700})
    if (!lstatSync(folder).isDirectory()) return
    if (!lstatSync(file,{throwIfNoEntry:false}))
      writeFileSync(file,Buffer.from(item.data,"base64"),{flag:"wx",mode:0o600})
    if (lstatSync(file).isFile()) return id
  } catch {}
}

export function originalPath(item) {
  if (item.kind!=="image" || item.path || !suffix(item.mime)) return
  const id = item.originalId ?? cacheOriginal(item)
  if (!/^[a-f0-9]{64}$/.test(id)) return
  const file = path.join(folder,id+suffix(item.mime))
  try {
    if (lstatSync(folder).isDirectory() && lstatSync(file).isFile()) return file
  } catch {}
}

export function imageAvailable(item,enabled) {
  return !!(enabled && imageType(item))
}

// Browsers provide a message key and index only. Resolve the file anew inside that tab.
export async function openChatImage(messages,params,enabled) {
  const id=params.get("image"), index=params.get("index")
  if (!enabled || !id || !/^\d{1,6}$/.test(index) || params.has("path")) return
  const matches=messages.filter(m=>m.type==="user" && m.id!=null && String(m.id)===id)
  if (matches.length!==1) return
  const item=matches[0].attachments?.[Number(index)]
  const type=imageType(item)
  if (!type) return
  const file=item.path || originalPath(item)
  if (!file || !path.isAbsolute(file)) return
  let handle
  try {
    if (!lstatSync(file).isFile()) return
    handle=await open(file,constants.O_RDONLY | (constants.O_NOFOLLOW || 0) | (constants.O_NONBLOCK || 0))
    const stat=await handle.stat()
    const size=stat.isFile()?stat.size:0
    if (size>0) return {handle,type,size}
  } catch {}
  await handle?.close()
}
