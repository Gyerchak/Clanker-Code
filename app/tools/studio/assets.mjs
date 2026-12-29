import { clankerEnv } from "../env.mjs"
import {constants,copyFileSync,lstatSync,mkdirSync,readdirSync,chmodSync,existsSync} from "node:fs"
import {join,resolve,basename,extname,dirname} from "node:path"
import {homedir} from "node:os"

export const families=["own-characters","own-places","own-pictures","own-photos","own-music","own-sound","own-videos"]
export const videos=[".mp4",".m4v",".mov",".webm",".mkv",".avi"]
export const images=[".png",".jpg",".jpeg",".webp",".bmp",".tif",".tiff"]
export const audio=[".wav",".flac",".mp3",".ogg",".opus",".m4a",".aac"]
const supported=[...videos,...images,...audio,".blend",".glb",".gltf",".obj",".fbx",".bvh",".mid",".midi",".exr",".svg",".kra",".psd",".json",".txt",".md"]
const valid=/^[\p{L}\p{N}][\p{L}\p{N}_-]*$/u
const own=s=>/^own-/i.test(s)?s:"own-"+s
const key=s=>own(s).normalize("NFC").toLowerCase()
const ext=f=>extname(f).toLowerCase()

export function library(env=process.env) {
  const boxDir = clankerEnv("BOX_DIR", env)
  return boxDir ? resolve(boxDir,"assets") :
    resolve(env.XDG_DATA_HOME||join(homedir(),".local/share"),"clanker-code/assets")
}
function directory(path,create=false){
  if(create)mkdirSync(path,{recursive:true,mode:0o700})
  const stat=lstatSync(path,{throwIfNoEntry:false})
  if(stat&&!stat.isDirectory())throw Error("Expected private directory, no links · "+path)
  return Boolean(stat)
}
export function catalog(root=library()){
  const rows=[]
  if(!directory(root))return rows
  for(const family of families){
    const base=join(root,family)
    if(!directory(base))continue
    for(const entry of readdirSync(base,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
      const path=join(base,entry.name)
      const name=entry.isDirectory()?entry.name:basename(path,extname(path))
      if(!valid.test(name))continue
      const files=entry.isDirectory()?readdirSync(path,{withFileTypes:true})
        .filter(f=>f.isFile()&&!f.name.startsWith(".")).map(f=>join(path,f.name)).sort():entry.isFile()?[path]:[]
      const usable=files.filter(f=>supported.includes(ext(f)))
      if(usable.length)rows.push({family,name:own(name),files:usable})
    }
  }
  return rows
}
export function lookup(name,rows=catalog()){
  const matches=rows.filter(row=>key(row.name)===key(name))
  if(matches.length!==1)throw Error((matches.length?"Ambiguous":"Unknown")+" private asset "+name+" · use assets list or a file path")
  return matches[0]
}
export function mentioned(text){
  const names=text?.normalize("NFC").match(/(?<![\p{L}\p{N}_-])own-[\p{L}\p{N}][\p{L}\p{N}_-]*/giu)||[]
  if(!names.length)return []
  const rows=catalog()
  return [...new Set(names.map(key))].map(n=>lookup(n,rows))
}
export const isAssetName=arg=>/^own-/i.test(arg)&&valid.test(arg)
export function input(arg,formats){
  if(!arg)throw Error("Supply a local file or own-NAME")
  const files=isAssetName(arg)?lookup(arg).files:[resolve(arg)]
  const choices=files.filter(f=>formats.includes(ext(f))&&lstatSync(f).isFile())
  if(choices.length!==1)throw Error("Choose one regular file of type "+formats.join(", ")+" for "+arg)
  return choices[0]
}
export function assets([action,family,name,...sources],root=library()){
  if(action==="init"){
    directory(root,true)
    for(const f of families)directory(join(root,f),true)
    return root
  }
  if(action==="list")return catalog(root)
  if(action==="find"&&family)return lookup(family,catalog(root))
  const usage="assets init | list | find own-NAME | add FAMILY NAME FILE …\n"+families.join(" ")
  if(!action||action==="--help")return usage
  if(action!=="add")throw Error(usage)
  if(!families.includes(family)||!name||!valid.test(name.replace(/^own-/i,""))||!sources.length)
    throw Error("Use assets add FAMILY NAME FILE … with letters, digits, hyphens or underscores")
  const folder=join(root,family,own(name))
  const existing=catalog(root).filter(r=>key(r.name)===key(name))
  if(existing.some(row=>dirname(row.files[0])!==folder))
    throw Error("Name already in use · choose another asset name")
  const files=sources.map(f=>input(resolve(f),supported))
  const targets=files.map(f=>join(folder,basename(f)))
  if(new Set(targets).size!==targets.length||targets.some(existsSync)||files.some(f=>basename(f).startsWith(".")))
    throw Error("Use fresh, visible filenames")
  assets(["init"],root)
  directory(folder,true)
  files.forEach((f,i)=>{
    copyFileSync(f,targets[i],constants.COPYFILE_EXCL)
    chmodSync(targets[i],0o600)
  })
  return lookup(name,catalog(root))
}
