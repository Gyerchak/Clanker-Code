import {createHash} from "node:crypto"
import {basename,dirname,extname,isAbsolute,join,relative,resolve,sep} from "node:path"
import {closeSync,constants,fstatSync,lstatSync,mkdirSync,openSync,readSync,realpathSync,renameSync,rmSync,writeFileSync} from "node:fs"
import {audio,images,isAssetName,library,lookup,videos} from "./assets.mjs"
import {inspectPicture,writePicture} from "./reference.mjs"

const usage=`assets prepare --out NEW_FOLDER [--reuse PREVIOUS/manifest.json [--reuse-only]] [--subject LABEL] FILE|own-NAME … [--needs LABEL] …
Repeat --subject for separate groups. Use --needs alone with --out for a missing list.
Choose trusted local files only, up to 128 inputs including expanded names and needs,
1 GiB total. Private snapshots and picture studies stay outside the asset library.
Reuse the folder with plan --from NEW_FOLDER/manifest.json. Keep manifest.sha256 beside it.`
const supported=new Set([...images,...videos,...audio,".gif",".avif",".pdf",".txt",".md",".json",".csv",
  ".blend",".glb",".gltf",".obj",".fbx",".bvh",".mid",".midi",".exr",".svg",".kra",".psd"])
const maxBytes=1024**3, maxItems=128
const pictures=new Set([...images,...videos,".gif",".avif"])
const digest=data=>createHash("sha256").update(data).digest("hex")
const privateFile={mode:0o600,flag:"wx"}
const manifestData=subjects=>JSON.stringify({version:1,subjects},null,2)+"\n"

function local(arg) {
  const drive=process.platform==="win32" && /^[A-Za-z]:[\\/]/.test(arg)
  if(!arg || (!drive && /^(?:[a-z][a-z0-9+.-]*:|[\\/]{2})/i.test(arg)) || /[\0\r\n]/.test(arg))
    throw Error("Use a trusted local path, no URLs or network shares")
  return resolve(arg)
}
function noLinks(path) {
  if(realpathSync(path)!==path)throw Error("Linked paths are not supported · "+path)
}
function regular(path,limit,visit) {
  noLinks(path)
  if(!lstatSync(path).isFile())throw Error("Expected a regular file · "+path)
  const fd=openSync(path,constants.O_RDONLY | (constants.O_NOFOLLOW||0) | (constants.O_NONBLOCK||0))
  try {
    const stat=fstatSync(fd)
    if(!stat.isFile() || stat.nlink!==1)throw Error("Use a regular file without links · "+path)
    if(stat.size>limit)throw Error("Size limit exceeded · "+limit+" bytes remaining · "+path)
    return visit(fd,stat.size)
  } finally { closeSync(fd) }
}
// Hash exactly the bytes being copied. A growing file cannot bypass the size budget.
function snapshot(file,limit,target) {
  return regular(file,limit,(fd,bytes)=>{
    if(!bytes)throw Error("Empty reference · "+file)
    const hash=createHash("sha256"), buffer=Buffer.allocUnsafe(Math.min(bytes,1024**2))
    const out=target ? openSync(target,"wx",0o600) : undefined
    try {
      for(let left=bytes;left>0;){
        const n=readSync(fd,buffer,0,Math.min(left,buffer.length))
        if(!n)throw Error("Reference changed while reading")
        hash.update(buffer.subarray(0,n))
        if(target)writeFileSync(out,buffer.subarray(0,n))
        left-=n
      }
      if(fstatSync(fd).size!==bytes)throw Error("Reference changed while reading")
      return {sha256:hash.digest("hex"),bytes}
    } finally { if(target)closeSync(out) }
  })
}
function small(file,limit) {
  return regular(file,limit,(fd,size)=>{
    const data=Buffer.alloc(size)
    if(readSync(fd,data,0,size)!==size)throw Error("Incomplete file · "+file)
    return data
  })
}

// Never send a text playlist renamed as a picture or movie through automatic probing.
function pictureHeader(file) {
  return regular(file,maxBytes,fd=>{
    const b=Buffer.alloc(16)
    if(readSync(fd,b,0,b.length)<12)return false
    const head=b.toString("hex")
    return /^(89504e470d0a1a0a|ffd8ff|474946383[79]61|424d|49492a00|4d4d002a|1a45dfa3)/.test(head) ||
      (b.toString("latin1",0,4)==="RIFF" && ["WEBP","AVI "].includes(b.toString("latin1",8,12))) ||
      (b.readUInt32BE(0)>=8 && b.toString("latin1",4,8)==="ftyp")
  })
}

function parse(args) {
  let out,current,reuse
  let reuseOnly=false
  const subjects=[]
  const group=label=>{
    const g={label,inputs:[],missing:[]}
    subjects.push(g)
    return g
  }
  for(let i=0;i<args.length;i++){
    const arg=args[i]
    if(arg==="--reuse-only"){
      if(reuseOnly)throw Error("Choose --reuse-only once")
      reuseOnly=true
    } else if(["--subject","--needs","--out","--reuse"].includes(arg)){
      const value=args[++i]
      if(!value?.trim()||value.startsWith("--")||value.length>4096)throw Error("Missing or invalid value for "+arg)
      if(arg==="--out"){
        if(out)throw Error("Choose one --out folder")
        out=local(value)
      } else if(arg==="--reuse"){
        if(reuse)throw Error("Choose one --reuse manifest")
        reuse=local(value)
      } else if(arg==="--subject")current=group(value)
      else group(value).missing.push(value)
    } else {
      if(arg.startsWith("-"))throw Error("Unknown option · "+arg)
      local(arg)
      const subject=current??group(basename(arg))
      subject.inputs.push(arg)
    }
  }
  if(reuseOnly&&!reuse)throw Error("--reuse-only requires --reuse")
  if(!out||!subjects.length||subjects.some(s=>!s.inputs.length&&!s.missing.length))throw Error(usage)
  noLinks(dirname(out))
  const root=library()
  const rel=relative(lstatSync(root,{throwIfNoEntry:false})?realpathSync(root):root,out)
  if(!isAbsolute(rel)&&rel!==".."&&!rel.startsWith(".."+sep))throw Error("Prepare outside the private asset library")
  return {out,subjects,reuse,reuseOnly}
}

// A reference sheet is part of the reviewed set. Verify its image and both reports.
function studyDigest(folder,base) {
  return digest([".png",".json",".md"].map(ext=>snapshot(join(folder,base+ext),maxBytes).sha256).join(":"))
}

// Rebuild the complete record from this invocation only. Duplicate bytes share
// the first snapshot and study, but each occurrence keeps its own source path.
function reusePrepared(manifest,subjects) {
  if(subjects.length>maxItems || !lstatSync(manifest,{throwIfNoEntry:false}))return
  const expected=[],known=new Map(),studies=[]
  let count=0,total=0
  for(const {label,inputs,missing} of subjects){
    if(missing.length || (count+=inputs.length)>maxItems)return
    const sources=[]
    for(const input of inputs){
      if(isAssetName(input))return
      const source=local(input),ext=extname(source).toLowerCase()
      if(!supported.has(ext))return
      const row=snapshot(source,maxBytes-total)
      total+=row.bytes
      if(!known.has(row.sha256)){
        row.file="sources/"+row.sha256+ext
        if(pictures.has(ext)){
          if(!pictureHeader(source))return
          const base="study-"+(known.size+1)
          row.sheet=base+".png"
          row.studyDigest=studyDigest(dirname(manifest),base)
          studies.push(base)
        }
        known.set(row.sha256,row)
      }
      sources.push({source,...known.get(row.sha256)})
    }
    expected.push({label,missing,sources})
  }
  const info=preparedInfo(manifest,manifestData(expected))
  return {manifest:info.manifest,ready:info.files.length,missing:0,needs:[],sheets:studies.length,warnings:0,reused:true}
}

export function prepareReferences(args) {
  if(!args.length || (args.length===1 && args[0]==="--help"))return usage
  const {out,subjects,reuse,reuseOnly}=parse(args)
  if(reuse && !lstatSync(out,{throwIfNoEntry:false})){
    try {
      const hit=reusePrepared(reuse,subjects)
      if(hit)return hit
    } catch {
      // An unusable cache is a miss. Fresh preparation enforces all input guards.
    }
  }
  if(reuseOnly)return {reused:false}
  const sources=join(out,"sources"), manifest=join(out,"manifest.json")
  const known=new Map()
  let count=0,total=0,sheets=0,warnings=0,missing=0
  function reserve(){
    if(++count>maxItems)throw Error("Prepare at most 128 inputs including expanded names and needs")
  }
  function save(source,asset) {
    reserve()
    const ext=extname(source).toLowerCase()
    if(!supported.has(ext))throw Error("Unsupported reference format · "+source)
    const pending=join(sources,"pending")
    const row=snapshot(source,maxBytes-total,pending)
    total+=row.bytes
    if(known.has(row.sha256))rmSync(pending)
    else {
      row.file="sources/"+row.sha256+ext
      const path=join(out,row.file)
      renameSync(pending,path)
      if(pictures.has(ext)){
        if(!pictureHeader(path))throw Error("Unrecognized picture or video header · "+source)
        const base="study-"+(known.size+1)
        let picture
        try { picture=inspectPicture(path) }
        catch {
          row.warning="No picture study. Check decoding and FFmpeg availability before use."
          warnings++
        }
        if(picture){
          writePicture(out,base,picture)
          row.sheet=base+".png"
          row.studyDigest=studyDigest(out,base)
          sheets++
        }
      }
      known.set(row.sha256,row)
    }
    return {source,asset,...known.get(row.sha256)}
  }
  mkdirSync(out,{mode:0o700})
  try {
    mkdirSync(sources,{mode:0o700})
    for(const subject of subjects){
      const {inputs}=subject
      delete subject.inputs
      subject.sources=[]
      if(subject.missing.length)reserve()
      for(const input of inputs){
        const name=isAssetName(input)
        let files
        try { files=name?lookup(input).files:[local(input)] }
        catch(error){
          if(!error.message.startsWith("Unknown private asset "))throw error
          files=[]
        }
        if(!files.length){reserve();subject.missing.push(input)}
        for(const file of files){
          if(!lstatSync(file,{throwIfNoEntry:false})){reserve();subject.missing.push(file)}
          else subject.sources.push(save(file,name?input:undefined))
        }
      }
      missing+=subject.missing.length
    }
    const data=manifestData(subjects)
    if(Buffer.byteLength(data)>1024**2)throw Error("Manifest exceeds 1 MiB. Use shorter labels or smaller groups.")
    writeFileSync(manifest,data,privateFile)
    writeFileSync(join(out,"manifest.sha256"),digest(data)+"\n",privateFile)
    const needs=[...new Set(subjects.flatMap(s=>s.missing.map(item=>{
      const name=basename(item)
      return item===s.label || name===s.label ? s.label : s.label+" · "+name
    })))]
    return {manifest,ready:known.size,missing,needs,sheets,warnings}
  } catch(error) {
    rmSync(out,{recursive:true,force:true})
    throw error
  }
}

// The checksum detects edits, not authorship. Never follow provenance, sheet or
// arbitrary path fields. Only open digest-named snapshots under this folder.
export function preparedInfo(file,expectedData) {
  const path=local(file),root=dirname(path)
  if(basename(path)!=="manifest.json")throw Error("Select the prepared manifest.json")
  const data=small(path,1024**2)
  if(small(join(root,"manifest.sha256"),65).toString()!==digest(data)+"\n")throw Error("Prepared manifest changed")
  if(expectedData!==undefined && !data.equals(Buffer.from(expectedData)))throw Error("Prepared selection changed")
  const doc=JSON.parse(data)
  const subjects=doc?.subjects
  if(doc?.version!==1||!Array.isArray(subjects)||subjects.length>maxItems)throw Error("Invalid prepared manifest")
  const paths=new Set()
  let total=0,count=0
  for(const subject of subjects){
    if(!Array.isArray(subject?.sources)||!Array.isArray(subject.missing)||typeof subject.label!=="string")
      throw Error("Invalid subject")
    count+=subject.sources.length+subject.missing.length
    if(count>maxItems)throw Error("Too many references")
    for(const row of subject.sources){
      const ext=typeof row?.file==="string"?extname(row.file):""
      if(!supported.has(ext)||typeof row.sha256!=="string"||!/^[a-f0-9]{64}$/.test(row.sha256)||
        row.file!=="sources/"+row.sha256+ext)throw Error("Invalid prepared reference")
      const path=join(root,row.file)
      const actual=snapshot(path,maxBytes-total)
      if(actual.bytes!==row.bytes||actual.sha256!==row.sha256)throw Error("Prepared reference changed · "+path)
      total+=actual.bytes
      paths.add(path)
    }
  }
  if(!paths.size)throw Error("No prepared references. Supply the missing files before using --from.")
  return {manifest:path,files:[...paths],missing:subjects.reduce((n,s)=>n+s.missing.length,0)}
}

export function readPrepared(file) {
  return preparedInfo(file).files
}
