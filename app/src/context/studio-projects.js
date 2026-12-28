// Local Studio inventory. Only installation metadata selects a work root.
// Session text, including paths in tool records, can rank existing rows only.
import { createHash } from "node:crypto"
import { lstat, realpath } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { listBoxes } from "./boxidentity.js"
import { listWork, workRoot } from "./workscope.js"

const folders = new WeakMap()
const normalize = value => String(value).normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim()
const slug = name => name.replace(/^\d{8}[-_ ]+(?:\d{4}(?:\d{2})?[-_ ]+)?/,"") || name
const contains = (text,name) => !!name && (" "+text+" ").includes(" "+name+" ")
const inside = (dir,cwd) => cwd===dir || cwd?.startsWith(dir+path.sep)
const stat = file => lstat(file).catch(()=>undefined)

async function localBox(cwd) {
  let boxes = []
  try { boxes = listBoxes() } catch {}
  const current = boxes.find(box=>inside(box.dir,cwd))
  if (current) return current.dir
  const desktop = path.join(os.homedir(),"Desktop","Clanker-Box")
  if (boxes.some(box=>box.dir===desktop)) return desktop
  if (boxes.length===1) return boxes[0].dir
  // Older launchers can predate box registration. Don't follow a replacement
  // link or mistake an ordinary Desktop folder for a box.
  const launcher = path.join(desktop,"box","scripts","clanker-box.sh")
  if (await realpath(launcher).catch(()=>null)===launcher && (await stat(launcher))?.isFile()) return desktop
}

export function projectFolders(inventory) {
  return folders.get(inventory) ?? []
}

function projectFor(label,projects) {
  const text = normalize(label)
  const exact = projects.find(p=>p.key===text)
  if (exact) return exact.name
  const matches = projects.filter(p=>contains(text,p.key))
  if (matches.length===1) return matches[0].name
  // Some build folders use just the first word of a longer project name.
  // Never pick between two projects with the same prefix.
  const first = text.split(" ")[0]
  if (matches.length || first.length<5 || /^(?:project|projekt|studio|build|release|local|game|preview|tests|clanker)$/.test(first)) return
  const aliases = projects.filter(p=>p.key.startsWith(first+" "))
  if (aliases.length===1) return aliases[0].name
}

export async function studioInventory(dataDir,boxDir,cwd) {
  let root = workRoot(dataDir,boxDir)
  let rows = await listWork(root,{studio:true})
  if (!boxDir && !rows.length) {
    boxDir = await localBox(cwd)
    if (boxDir) {
      root = workRoot(dataDir,boxDir)
      rows = await listWork(root,{studio:true})
    }
  }
  const projects = boxDir ? await listWork(path.resolve(boxDir,"Projekt"),{studio:true}).catch(()=>[]) : []
  const names = projects.map(({name})=>({name,key:normalize(name)}))
  const inventory = rows.map(row=>{
    const project = projectFor(slug(row.name),names)
    const label = project || slug(row.name)
    const canonical = path.dirname(row.path)
    const id = "work:"+createHash("sha256").update(canonical+"\0"+(project ?? (normalize(label) || label))).digest("hex").slice(0,16)
    return {...row,root:canonical,id,label,project}
  })
  folders.set(inventory,names.map(p=>p.name))
  return inventory
}

export function matchProjects(inventory,hints=[],cwd) {
  const values = hints.filter(v=>typeof v==="string").slice(-500).map(v=>v.slice(0,4096))
  const paths = values.map(v=>v.replaceAll("\\","/").toLowerCase()).join("\n")
  const text = values.map(normalize).join(" \n ").trim()
  const scored = []
  for (const row of inventory) {
    const name = row.name.toLowerCase()
    const offset = paths.lastIndexOf("work/"+name)
    const direct = offset>=0 && !/[\p{L}\p{N}_-]/u.test(paths[offset-1] ?? "") && !/[\p{L}\p{N}_.-]/u.test(paths[offset+5+name.length] ?? "")
    const alias = normalize(slug(row.name))
    const label = normalize(row.label)
    const score = inside(row.path,cwd) ? 5 : direct ? 4 :
      contains(text,normalize(row.name)) && row.name!==slug(row.name) ? 3 :
      alias.length>3 && contains(text,alias) ? 2 :
      label.length>3 && contains(text,label) ? 1 : 0
    if (score) scored.push({row,score,offset})
  }
  return scored.sort((a,b)=>b.score-a.score || b.offset-a.offset || b.row.mtime-a.row.mtime).map(hit=>hit.row)
}
