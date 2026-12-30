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
  return projectDirectories(inventory).map(row=>row.name)
}

export function projectDirectories(inventory) {
  return folders.get(inventory) ?? []
}

// Prefer a longer, complete name over a substring. Two independent matches
// or colliding normalized spellings are ambiguous.
function uniqueName(text,names) {
  const matches=names.filter(p=>contains(text,p.key))
  if (!matches.length) return
  const best=matches.reduce((a,b)=>a.key.length>b.key.length?a:b)
  if (matches.every(p=>p===best || p.key!==best.key && contains(best.key,p.key))) return best.name
}

function projectFor(label,projects) {
  const text = normalize(label)
  const exact=projects.find(p=>p.name===label)
  if(exact) return exact.name
  if(projects.some(p=>contains(text,p.key))) return uniqueName(text,projects)
  // Legacy runs sometimes shorten a project to its first word before a
  // conventional output suffix. A shared prefix is never enough on its own.
  const [first,...rest] = text.split(" ")
  if (first.length<5 || /^(?:project|projekt|studio|build|release|local|game|preview|tests|clanker)$/.test(first)
      || rest.some(word=>!/^(?:checks?|verify|release|preview|build|demo|tests?|v?\d+)$/.test(word))) return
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
  folders.set(inventory,projects.map(row=>({...row,root:path.dirname(row.path),project:row.name})))
  return inventory
}

const lookups=new WeakMap()
function lookup(inventory) {
  if (lookups.has(inventory)) return lookups.get(inventory)
  const dirs=projectDirectories(inventory)
  const labels=[...new Set(dirs.length?dirs.map(p=>p.name):inventory.map(r=>r.label))]
  const names=labels.map(name=>({name,key:normalize(name)}))
  const roots=new Map()
  for (const [prefix,rows] of [["work",inventory],["Projekt",dirs]]) {
    const byName=new Map(rows.map(row=>[row.name,row]))
    if(rows.length) roots.set(prefix,{byName,base:rows[0].root.replaceAll("\\","/")})
  }
  const value={names,roots}
  lookups.set(inventory,value)
  return value
}

export function projectTitle(inventory,title) {
  if (!title || /(?:work|projekt)[/\\]/i.test(title)) return
  const {names}=lookup(inventory)
  const exact=names.find(p=>p.name===title)
  const text=normalize(title)
  return exact?.name ?? uniqueName(text,names.filter(p=>p.key.length>3 || text===p.key))
}

// Resolve path tokens against the inventory, never against the filesystem.
// Keep only verified folder identities. A foreign absolute path must not
// degrade into a relative path or a fuzzy project title.
export function projectLinks(inventory,hints=[],cwd) {
  const {roots}=lookup(inventory)
  const selected=new Set(), paths=new Set()
  let explicit=false
  function select(row,work) {
    if(work) paths.add(row.name)
    const project=row.project ?? (!roots.has("Projekt") && row.label)
    if(project) selected.add(project)
  }
  if(cwd) for(const [prefix,{byName,base}] of roots) {
    const relative=path.relative(base,cwd)
    const row=byName.get(relative.split(path.sep)[0])
    if(row && inside(row.path,path.resolve(cwd))) {
      select(row,prefix==="work")
      explicit=true
      break
    }
  }
  for(const hint of hints) {
    if(typeof hint!=="string") continue
    const text=hint.replaceAll("\\","/")
    for(const m of text.matchAll(/(?<![\p{L}\p{N}_.-])(work|Projekt)\/([^/\n\r"'<>|?*]+)/gu)) {
      explicit=true
      const root=roots.get(m[1])
      if(!root) continue
      const tail=text.slice(m.index+m[0].length).split(/[\s"'\x60]/,1)[0]
      if(/\/\.\.(?:\/|$)/.test(tail)) continue
      const before=text.slice(0,m.index)
      const start=before.endsWith(root.base+"/") ? before.slice(0,-root.base.length-1)
        : before.endsWith("./") ? before.slice(0,-2) : before
      if(start && !/[\s("'=:\x60\[]$/.test(start)) continue
      const row=root.byName.get(m[2]) ?? root.byName.get(m[2].trim().replace(/[\x60),;]+$/,""))
      if(row) select(row,m[1]==="work")
    }
  }
  return {project:selected.size===1?[...selected][0]:undefined,paths:[...paths],explicit,ambiguous:selected.size>1}
}

export function matchProjects(inventory,hints=[],cwd) {
  const links=projectLinks(inventory,hints,cwd)
  const project=links.explicit ? links.project : hints.map(h=>projectTitle(inventory,h)).find(Boolean)
  const direct=new Set(links.paths)
  if(links.ambiguous)return []
  return inventory.filter(row=>project ? (row.project??row.label)===project : direct.size===1 && direct.has(row.name))
    .sort((a,b)=>Number(direct.has(b.name))-Number(direct.has(a.name)) || b.mtime-a.mtime)
}
