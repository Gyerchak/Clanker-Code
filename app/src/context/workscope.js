// Files are always resolved below *one* installation's work directory.
// Paths displayed by the game and proposed by a model are never accepted as input.
import path from "node:path"
import { constants } from "node:fs"
import { lstat, open, opendir, realpath } from "node:fs/promises"
import { execFile } from "node:child_process"
import { promisify } from "node:util"

const run = promisify(execFile)
const control = /[\x00-\x1f\x7f]/
const reserved = /^(?:node_modules|\.git|\.hg|\.svn|\.ssh|secrets?|credentials?|\.env|\.clanker-trash|\.keep|personal|singers|assets|projekt|memory|sessions|cfg|auth\.json)$/i
const protectedName = /(?:^\.|(?:^|[-_.])(?:key|secret|token|password|credential|private|auth)(?:[-_.]|$)|\.(?:pem|key|pfx|crt|kdbx|env|sqlite|db|save|bak|blend\d*)$)/i
const transient = /(?:\.(?:tmp|partial|temp|log|o|obj\.tmp|pyc|pyo|cache|class|dSYM|tsbuildinfo|crdownload)|~)$/i
const generated = /^(?:__pycache__|CMakeFiles|tmp|temp|cache|scratch|intermediate|proxies|render-cache)$/i
const day = 86400000
const stat = file => lstat(file).catch(() => undefined)
const usable = name => !!name && !control.test(name) && !reserved.test(name) && !name.startsWith(".")
const identity = s => [s.dev, s.ino, s.mtimeMs, s.ctimeMs, s.size].join(":")
export function workRoot(dataDir, boxDir) {
  return path.join(path.resolve(boxDir || dataDir), "work")
}
export function workHint(project, messages, cwd = "") {
  const name = project.name
  if (cwd === project.path || cwd.startsWith(project.path + path.sep)) return true
  const slug = name.replace(/^\d{8}-\d{4}-/, "")
  return messages.some(value => typeof value === "string" && (value.includes("work/"+name) ||
    value.includes("work\\"+name) || (slug.length > 3 && value.toLowerCase().includes(slug.toLowerCase()))))
}
const privateMedia = /(?:^|[-_. ])(?:personal|private|photos?|photographs?|pictures?|portraits?|selfies?|camera|dcim|zdjęcia|zdjecia|prywatne|credentials?|secrets?|tokens?|passwords?|auth)(?:[-_. ]|$)/i
const studioName = name => usable(name) && !protectedName.test(name) && !privateMedia.test(name)
export async function listWork(root,{studio=false}={}) {
  const info = await stat(root)
  if (!info) return []
  if (!info.isDirectory() || info.isSymbolicLink()) throw Error("The work folder must be a local directory.")
  const dir = await realpath(root)
  const rows = []
  const allowed = studio ? studioName : usable
  if (studio && dir!==path.resolve(root)) return []
  for await (const item of await opendir(dir)) {
    if (!item.isDirectory() || !allowed(item.name)) continue
    const file = path.join(dir,item.name)
    const s = await stat(file)
    if (s?.isDirectory() && s.dev === info.dev) rows.push({name:item.name,path:file,mtime:s.mtimeMs})
  }
  return rows.sort((a,b)=>b.mtime-a.mtime)
}

// A room gets names and byte counts only for a few direct children of
// the matched project. Listing a large asset tree must not stall rendering.
export async function projectFiles(project, limit=16) {
  const rows=[]
  if (await realpath(project.path).catch(()=>null)!==project.path) return rows
  const dir=await opendir(project.path).catch(()=>undefined)
  if (!dir) return rows
  let visited=0
  try {
    for await (const item of dir) {
      if (++visited>180 || rows.length>=limit) break
      if (!item.isFile() || !usable(item.name) || protectedName.test(item.name)) continue
      const info=await stat(path.join(project.path,item.name))
      if (info?.isFile() && info.nlink===1)
        rows.push({name:project.name+"/"+item.name,size:info.size,mtime:info.mtimeMs})
    }
  } catch { return [] }
  return rows.sort((a,b)=>b.mtime-a.mtime)
}

// Keep ordinary images scoped to test/showcase captures. Only inspect metadata
// here. Each decoder applies its own resource limits when a file is selected.
const kinds=new Map()
for(const [kind,extensions] of Object.entries({
  image:"jpg jpeg png bmp webp avif tif tiff", gif:"gif apng",
  video:"mp4 m4v mov mkv webm avi", audio:"wav oga ogg opus mp3 m4a aac flac",
  pdf:"pdf", model:"glb gltf obj stl ply fbx blend",
})) for(const ext of extensions.split(" ")) kinds.set("."+ext,kind)
const capture = /(?:^|[-_./ ])(?:media|images?|gallery|checks?|verify|verification|qa|tests?|testing|test-results|screens?(?:shots?)?|snapshots?|showcases?|previews?|captures?|proofs?|playwright|demos?|renders?|shots?|artifacts?|regression|comparison|before|after)(?:[-_./ 0-9]|$)/i
const skipOutput = /^(?:auth|build|target|vendor|dependencies|obj|dist|bin|src|source|raw|venv|__pycache__|CMakeFiles)$/i
export async function projectScreens(root, projects, signal) {
  const base = await realpath(root).catch(()=>null)
  if (!base || (await stat(root))?.isSymbolicLink() !== false) return []
  const device = (await stat(base))?.dev
  if (base!==path.resolve(root)) return []
  const pending = new Set()
  for (const project of projects) {
    if (studioName(project.name) && path.dirname(project.path)===base &&
        path.basename(project.path)===project.name) pending.add(project.path)
  }
  const files = []
  for (const dir of pending) {
    pending.delete(dir)
    signal?.throwIfAborted()
    const parent = await stat(dir)
    if (!parent?.isDirectory() || parent.dev!==device || await realpath(dir).catch(()=>null)!==dir) continue
    const entries = await opendir(dir).catch(()=>null)
    if (!entries) continue
    try {
      for await (const entry of entries) {
        signal?.throwIfAborted()
        // The cleanup policy protects .blend and backups. Only actual scenes
        // are candidates here, and all private-name checks still apply.
        const scene=entry.isFile() && /[.]blend$/i.test(entry.name)
        if (!studioName(scene ? entry.name.slice(0,-6) : entry.name)) continue
        const file=path.join(dir,entry.name)
        if (entry.isDirectory()) {
          if (!generated.test(entry.name) && !skipOutput.test(entry.name)) pending.add(file)
          continue
        }
        const kind=kinds.get(path.extname(entry.name).toLowerCase())
        if (!entry.isFile() || !kind) continue
        const name = path.relative(base,file).split(path.sep).join("/")
        if (kind==="image" && !capture.test(name)) continue
        const info = await stat(file)
        if (!info?.isFile() || info.dev!==device || info.nlink!==1 || !info.size) continue
        files.push({root:base,name,kind,mtime:info.mtimeMs,size:info.size,stamp:identity(info)})
      }
    } catch { signal?.throwIfAborted() }
  }
  return files.sort((a,b)=>b.mtime-a.mtime || a.name.localeCompare(b.name))
}

export async function openScreen(root, entry) {
  const file=path.resolve(root,entry.name)
  if (!file.startsWith(path.resolve(root)+path.sep) || await realpath(file).catch(()=>null)!==file) return
  const handle=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK).catch(()=>null)
  if (!handle) return
  const info=await handle.stat().catch(()=>null)
  if (info?.isFile() && info.nlink===1 && identity(info)===entry.stamp &&
      await realpath(file).catch(()=>null)===file) return {handle,size:info.size}
  await handle.close()
}

// Bound both enumeration and output. Never follow links, mount boundaries,
// source repositories, private files or hard links. Recheck before trashing.
export async function scanWork(root, project, {days=30, maxFiles=20000, maxChoices=400, signal, now=Date.now()}={}) {
  const projects = (await listWork(root)).filter(row=>project===undefined || row.name===project)
  if (project!==undefined && !projects.length) throw Error("That work folder moved or is no longer available.")
  const base = await realpath(root)
  const device = (await lstat(base)).dev
  const before = now - Math.max(1, days) * day
  let visited=0, skipped=0, partial=false
  const choices=[]
  const pending=projects.reverse().map(row=>({file:row.path,generated:false,depth:0}))
  while (pending.length && !partial) {
    signal?.throwIfAborted()
    const {file,generated:cache,depth} = pending.pop()
    const parent=await stat(file)
    if (!parent?.isDirectory() || parent.dev!==device || depth>24 || await realpath(file).catch(()=>null)!==file ||
        await stat(path.join(file, ".git")) || await stat(path.join(file, ".keep"))) { skipped++;continue }
    const dir=await opendir(file).catch(()=>undefined)
    if (!dir) {skipped++;continue}
    try {
      for await (const entry of dir) {
        signal?.throwIfAborted()
        if (++visited>maxFiles || choices.length>=maxChoices) { partial=true;break }
        if (!usable(entry.name)) continue
        const child=path.join(file,entry.name)
        if (entry.isDirectory()) {
          pending.push({file:child,generated:cache||generated.test(entry.name),depth:depth+1})
          continue
        }
        if (!entry.isFile() || protectedName.test(entry.name)) continue
        const reason=transient.test(entry.name) ? "temporary file" : cache && /\.(?:png|webp|jpg|jpeg|wav|mp4|mov|webm|exr|ppm|raw|bin|dat|jsonl)$/i.test(entry.name) ? "generated intermediate" : ""
        if (!reason) continue
        const s=await stat(child)
        if (!s?.isFile() || s.dev!==device || s.nlink!==1 || s.mtimeMs>before) continue
        choices.push({relative:path.relative(base,child),reason,mtime:s.mtimeMs,size:s.size,stamp:identity(s)})
      }
    } catch (e) { if (signal?.aborted) throw e; skipped++ }
  }
  choices.sort((a,b)=>b.size-a.size||a.relative.localeCompare(b.relative))
  return {base,project,choices,visited,skipped,partial,before}
}

export async function trashWork(root, plan, selected, trash = file => run("gio",["trash","--",file],{timeout:15000})) {
  if ((await stat(root))?.isDirectory()!==true || await realpath(root)!==plan.base) throw Error("The work folder changed. Scan again.")
  let removed=0, size=0
  const errors=[]
  for (const index of new Set(selected)) {
    const item = Number.isSafeInteger(index) && plan.choices[index]
    if (!item) continue
    const file = path.join(plan.base,item.relative)
    const parts = path.relative(plan.base,file).split(path.sep)
    try {
      if (parts.length<2 || !parts.every(usable) || (plan.project && parts[0]!==plan.project) ||
          protectedName.test(parts.at(-1)) || await realpath(file)!==file) throw Error("path changed")
      let dir = plan.base
      for (const part of parts.slice(0,-1)) {
        dir=path.join(dir,part)
        if (await stat(path.join(dir,".git")) || await stat(path.join(dir,".keep"))) throw Error("protected folder")
      }
      const s=await lstat(file)
      if (!s.isFile() || s.nlink!==1 || s.mtimeMs>plan.before || identity(s)!==item.stamp) throw Error("file changed")
      await trash(file)
      removed++;size+=item.size
    } catch(error) { errors.push(item.relative+" · "+error.message) }
  }
  return {removed,size,errors}
}
