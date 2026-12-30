import { lstatSync, readdirSync } from "node:fs"
import path from "node:path"

// Never derive a filesystem path directly from the prompt. Resolve it to
// exactly one real child of Projekt, or leave automatic selection unchanged.
const safe = name => !!name && !name.startsWith(".") && !/[\\/:*\p{Cc}\p{Cf}]/u.test(name)
export function boxProjects(box) {
  const root = path.join(box,"Projekt")
  try {
    if (!lstatSync(root).isDirectory()) return []
    return readdirSync(root,{withFileTypes:true}).filter(entry=>entry.isDirectory() && safe(entry.name))
      .map(entry=>entry.name).sort((a,b)=>a.localeCompare(b))
  } catch { return [] }
}

function normalize(text) {
  return String(text).replace(/(\p{Ll})(\p{Lu})/gu,"$1 $2").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu," ").trim()
}
export function identifyProject(box, names, cwd, query) {
  const relative = path.relative(path.join(box,"Projekt"),cwd || box)
  const part = relative.split(path.sep)[0]
  if (names.includes(part)) return part
  if (!query) return
  const prompt = String(query).slice(0,32000)
  const links = [...prompt.matchAll(/(?:^|[\s"'(=\\/])Projekt[\\/]([^\\/\n"'<>]+)/giu)]
  const explicit = names.filter(name=>links.some(match=>{
    const value = match[1].toLowerCase(), key = name.toLowerCase()
    return value === key || (value.startsWith(key) && /^[\s),.:]/.test(value.slice(key.length)))
  }))
  if (explicit.length) return explicit.length === 1 ? explicit[0] : null
  const words = " " + normalize(prompt) + " "
  const matches = names.map(name=>({name,alias:normalize(name)})).filter(({alias,name})=>
    alias.length >= 4 && (words.includes(" "+alias+" ") || words.includes(" "+name.toLowerCase()+" ")))
  const distinct = matches.filter(a=>!matches.some(b=>a!==b && a.alias!==b.alias &&
    (" "+b.alias+" ").includes(" "+a.alias+" ")))
  if (distinct.length) return distinct.length===1 ? distinct[0].name : null
}

// Shared Box logs stay in place. Prefix project note IDs to avoid collisions
// when both the box and several projects have a note called "progress".
export function memoryFolders(library) {
  const folders = [{ dir:library.dir, prefix:"" }]
  if (library.box && library.project) {
    const project = library.project
    if (!safe(project)) throw Error("Invalid memory project.")
    folders.push({ dir:path.join(library.dir,"projects",project), prefix:"projects/"+project+"/", project })
  }
  return folders
}
