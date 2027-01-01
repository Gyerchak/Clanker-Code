import { closeSync, openSync, readSync, realpathSync } from "node:fs"
import { homedir } from "node:os"
import { basename, dirname, isAbsolute, join } from "node:path"
import { clankerEnv } from "../../tools/env.mjs"
import { file, json, names, probes, read } from "../../tools/setup/probes.mjs"
import { acpClients } from "./acpclients.js"

// Only these public identifiers can enter a request. In particular, never
// enumerate dependencies from a local manifest to construct registry URLs.
const packages = [
  ["@modelcontextprotocol/sdk"], ["@opentui/core"], ["@opentui/solid"],
  ["solid-js"], ["diff"], ["zod"], ["esbuild"], ["@babel/parser"], ["@types/node"],
  ["@discordjs/voice","tools/bots"], ["discord.js","tools/bots"], ["opusscript","tools/bots"],
  ["mineflayer","tools/bots/minecraft"],
]
const cli = [
  ["claude","Claude Code CLI","@anthropic-ai/claude-code","claude-code"],
  ["codex","Codex CLI","@openai/codex"], ["codex-acp","Codex ACP","@agentclientprotocol/codex-acp"],
  ["opencode","OpenCode","opencode-ai"], ["dsh","DeepSeek Harness","@deepseek-ai/dsh"],
  ["copilot","GitHub Copilot CLI","@github/copilot"],
]
// GitHub release feeds where available, otherwise point to the official
// download page. Never compare a distribution revision with upstream SemVer.
const tools = [
  ["git","Git","https://git-scm.com/downloads"],
  ["python3","Python","https://www.python.org/downloads/","python"],
  ["rg","ripgrep","BurntSushi/ripgrep","ripgrep"], ["uv","uv","astral-sh/uv"],
  ["jq","jq","jqlang/jq"], ["cmake","CMake","Kitware/CMake"],
  ["g++","GCC","https://gcc.gnu.org/releases.html","gcc"],
  ["clang++","Clang","https://releases.llvm.org/","clang"],
  ["glslc","Shaderc","https://github.com/google/shaderc","shaderc"],
  ["spirv-val","SPIR-V Tools","https://github.com/KhronosGroup/SPIRV-Tools","spirv-tools"],
  ["openssl","OpenSSL","https://openssl-library.org/source/"],
  ["ffmpeg","FFmpeg","https://ffmpeg.org/download.html"],
  ["ffprobe","FFprobe","https://ffmpeg.org/download.html","ffmpeg"],
  ["blender","Blender","https://www.blender.org/download/"],
  ["magick","ImageMagick","https://imagemagick.org/script/download.php","imagemagick"],
  ["ollama","Ollama","ollama/ollama"], ["blood","Blood","anomalyco/blood"],
  ["bloodshot","Bloodshot","anomalyco/bloodshot"],
  ["espeak-ng","eSpeak NG","espeak-ng/espeak-ng"],
  ["rubberband","Rubber Band","https://breakfastquay.com/rubberband/"],
  ["dotnet",".NET","https://dotnet.microsoft.com/download","dotnet-host"],
  ["wine","Wine","https://www.winehq.org/"],
  ["soffice","LibreOffice","https://www.libreoffice.org/download/","libreoffice-fresh"],
  ["pdfinfo","Poppler","https://poppler.freedesktop.org/","poppler"],
  ["tesseract","Tesseract","tesseract-ocr/tesseract"],
  ["gdalinfo","GDAL","OSGeo/gdal","gdal"], ["qgis","QGIS","https://qgis.org/download/"],
  ["tmux","tmux","https://github.com/tmux/tmux/releases"],
  ["zellij","Zellij","zellij-org/zellij"], ["qrencode","qrencode","https://fukuchi.org/works/qrencode/","qrencode"],
]

const version = value => typeof value === "string" && value.length <= 64 &&
  /^v?\d{1,8}(?:\.\d{1,8}){1,3}(?:-[a-zA-Z0-9]+(?:[.-][a-zA-Z0-9]+)*)?(?:\+[a-zA-Z0-9.-]+)?$/.test(value)
  ? value.replace(/^v/,"") : ""
function compare(left,right) {
  const parts = v => v.split("+")[0].split(/-(.*)/)
  const [a,ap] = parts(left), [b,bp] = parts(right)
  const x = a.split("."), y = b.split(".")
  for (let i=0;i<4;i++) {
    const diff = Number(x[i] || 0)-Number(y[i] || 0)
    if (diff) return diff
  }
  if (!ap || !bp) return Number(!ap)-Number(!bp)
  const p=ap.split("."), q=bp.split(".")
  for (let i=0;i<Math.min(p.length,q.length);i++) {
    if (p[i]===q[i]) continue
    const l=/^\d+$/.test(p[i]), r=/^\d+$/.test(q[i])
    if (l && r) return Number(p[i])-Number(q[i])
    if (l!==r) return l ? -1 : 1
    return p[i]<q[i] ? -1 : 1
  }
  return p.length-q.length
}
function incompatible(range,latest) {
  if (!range || !latest) return false
  if (!range.startsWith("^")) return range!==latest
  const base=range.slice(1)
  const count=base.startsWith("0.0.") ? 3 : base.startsWith("0.") ? 2 : 1
  return base.split(".").slice(0,count).join(".")!==latest.split(".").slice(0,count).join(".")
}

const npm = name => ({url:"https://www.npmjs.com/package/"+name,
  endpoint:"https://registry.npmjs.org/"+name.replace("/","%2f")+"/latest",
  select:data=>data.name===name && data.version})
const github = repo => ({url:"https://github.com/"+repo+"/releases",
  endpoint:"https://api.github.com/repos/"+repo+"/releases/latest",
  select:data=>repo==="jqlang/jq" ? data.tag_name?.replace(/^jq-/,"") : data.tag_name})
const acpSources = {
  vibe:{url:"https://pypi.org/project/mistral-vibe/",endpoint:"https://pypi.org/pypi/mistral-vibe/json",
    select:data=>data.info?.name==="mistral-vibe" && data.info.version},
  omp:github("can1357/oh-my-pi"), hermes:github("NousResearch/hermes-agent"),
  // Public release manifest used by https://antigravity.google/cli/install.sh.
  antigravity:{url:"https://antigravity.google/docs/cli/",
    endpoint:"https://antigravity-cli-auto-updater-974169037036.us-central1.run.app/manifests/linux_amd64.json",
    select:data=>data.version},
}
const real = path => {try {return realpathSync(path)} catch {return ""}}
function manifest(folder,name) {
  const pkg=json(join(folder,"package.json"))
  return pkg.name===name ? version(pkg.version) : ""
}
function npmCommand(path,name) {
  if (!path) return ""
  let dir=dirname(real(path)||path)
  for(let i=0;i<4;i++){
    if(basename(dir)===basename(name)){
      const found=manifest(dir,name)
      if(found)return found
    }
    dir=dirname(dir)
  }
  // npm's Windows shims live beside node_modules.
  return process.platform==="win32" ? manifest(join(dirname(path),"node_modules",name),name) : ""
}
function distribution(sites,name) {
  for(const site of sites){
    const dist=names(site,4096).find(d=>d.startsWith(name+"-") && d.endsWith(".dist-info"))
    if(!dist)continue
    const metadata=read(join(site,dist,"METADATA"))
    if(metadata.match(/^Name: (\S+)/m)?.[1].toLowerCase().replaceAll("-","_")===name)
      return version(metadata.match(/^Version: (\S+)/m)?.[1])
  }
  return ""
}
// Package file lists can be several MiB long. Commands are normally in
// the first few entries. Require exact ownership even if a name matches.
function owns(list,path) {
  let fd
  try {
    fd=openSync(list,"r")
    const buf=Buffer.alloc(16384)
    const n=readSync(fd,buf)
    return buf.toString("utf8",0,n).includes("\n"+path.slice(1)+"\n")
  } catch {return false} finally {if(fd!==undefined)closeSync(fd)}
}
function osVersions(system) {
  const db="/var/lib/pacman/local"
  const records=system && process.platform==="linux" ? names(db,16384) : []
  return (path,pkg)=>{
    if(!path)return ""
    const resolved=real(path)
    const cellar=resolved.match(/\/Cellar\/[^/]+\/([^/]+)\//)
    if(cellar)return version(cellar[1].split("_")[0])
    if(!path.startsWith("/usr/bin/"))return ""
    for(const record of records){
      if(!record.startsWith(pkg+"-") || !/^\d/.test(record.slice(pkg.length+1)))continue
      const desc=read(join(db,record,"desc"))
      if(!desc.includes("%NAME%\n"+pkg+"\n") || !owns(join(db,record,"files"),path))continue
      const release=desc.match(/%VERSION%\n(?:\d+:)?([^-\n]+)/)?.[1]
      return version(release?.split(/[+]|\.sdk/)[0])
    }
    return ""
  }
}

function inventory({root,dataDir,home,env,system,reaCli,mediaPython}) {
  const {which,interpreter,pythonLibraries,executable}=probes({home,env,system,platform:process.platform})
  const osVersion=osVersions(system)
  const list=[]
  function add(id,title,group,source,installed,present,bin,range,detail=""){
    list.push({id,title,group,...source,installed,present,range,detail,...(bin?{bin}:{})})
  }
  add("clanker","Clanker-Code","Application",github("Gyerchak/Clanker-Code"),manifest(root,"clanker-code"),true)
  add("node","Node.js","Application",{url:"https://nodejs.org/en/download",endpoint:"https://nodejs.org/dist/index.json",
    select:data=>data.find(item=>/^v\d+\.\d+\.\d+$/.test(item.version))?.version},version(process.versions.node),true,"node")

  const sdk="@anthropic-ai/claude-agent-sdk"
  const modules=[join(root,"node_modules"),join(dataDir,"claude-sdk/node_modules")]
  const sdkVersion=modules.map(dir=>manifest(join(dir,sdk),sdk)).find(Boolean)||""
  const app=json(join(root,"package.json"))
  add("claude-sdk","Claude Agent SDK","Harnesses",npm(sdk),sdkVersion,!!sdkVersion,null,app.optionalDependencies?.[sdk])
  for(const [bin,title,pkg,osName=bin] of cli){
    const override=bin==="claude" && env.CLAUDE_CODE_PATH
    const path=override ? (isAbsolute(override) ? executable(override) && override : which(override)) : which(bin)
    const bundled=bin==="claude" && !override && !path && modules.some(dir=>["","-musl"].some(tag=>
      executable(join(dir,sdk+"-"+process.platform+"-"+process.arch+tag,process.platform==="win32"?"claude.exe":"claude"))))
    const native=bin==="claude" && path && basename(dirname(real(path)))==="versions" ? version(basename(real(path))) : ""
    const managed=npmCommand(path,pkg)
    // The standalone OpenCode and npm channels have different release lines.
    const source=bin==="opencode" && path && !managed ? github("anomalyco/opencode") : npm(pkg)
    add(bin,title,"Harnesses",source,managed||native||osVersion(path,osName),!!path||bundled,bin,null,
      bundled?"Bundled CLI · SDK version listed separately":"")
  }
  for(const {id,name,bin} of acpClients){
    const path=which(bin), dist={vibe:"mistral_vibe",hermes:"hermes_agent"}[id]
    const installed=path && dist ? distribution(pythonLibraries(real(path),true),dist) : ""
    add(id,name,"Harnesses",acpSources[id],installed||osVersion(path,bin),!!path,bin)
  }
  const entry=reaCli||clankerEnv("REA_CLI",env)||join(dataDir,"tools/rea/node_modules/rea-agents/scripts/rea.mjs")
  const resolved=file(entry) && real(entry)
  const rea=resolved && basename(resolved)==="rea.mjs" && basename(dirname(resolved))==="scripts"
    ? manifest(dirname(dirname(resolved)),"rea-agents") : ""
  add("rea","REA","Analysis",npm("rea-agents"),rea,!!resolved,null,"7.2.0","Upstream REA MCP server requires 7.2.0")
  const python=mediaPython||clankerEnv("REA_ANIMATION_PYTHON",env)||interpreter(join(dataDir,"tools/rea-animation/.venv"))
  // The unrelated PyPI package has the same normalized name. Require
  // upstream's module layout and compare only against its GitHub releases.
  const media=distribution(pythonLibraries(python,true).filter(site=>file(join(site,"rea_video/videomd.py"))),"rea_video")
  add("rea-media","REA-Media","Analysis",{...github("JuneYaooo/rea-video"),
    url:"https://github.com/JuneYaooo/rea-video/tree/ca688a72c921df6c8f0a9bcf2b6016641b468df3"},
    media,!!media,null,"0.1.0","Upstream CLI and skill target 0.1.0 · source ca688a7")
  const manifests=new Map([["",app]])
  for(const [pkg,folder=""] of packages){
    const base=join(root,folder)
    if(!manifests.has(folder))manifests.set(folder,json(join(base,"package.json")))
    const owner=manifests.get(folder)
    const range=owner.dependencies?.[pkg]||owner.devDependencies?.[pkg]
    if(!range)continue
    const installed=manifest(join(base,"node_modules",pkg),pkg)
    add(pkg,pkg,folder?"Bot dependencies":"Dependencies",npm(pkg),installed,!!installed,null,range)
  }
  for(const pkg of ["npm","playwright"]){
    const path=which(pkg)
    const installed=(pkg==="playwright" && manifest(join(root,"node_modules",pkg),pkg))||npmCommand(path,pkg)||osVersion(path,pkg)
    add(pkg,pkg==="npm"?pkg:"Playwright","Local tools",npm(pkg),installed,!!path||!!installed,pkg)
  }
  for(const [bin,title,src,osName=bin] of tools){
    const override=["blood","bloodshot"].includes(bin) && clankerEnv(bin.toUpperCase(),env)
    const path=(override && executable(override) && override)||which(bin)||(bin==="python3" && which("python"))
    add(bin,title,"Local tools",src.startsWith("https:")?{url:src}:github(src),osVersion(path,osName),!!path,bin)
  }
  const comfy=join(home,"ComfyUI"), checkout=file(join(comfy,"main.py"))
  add("comfyui","ComfyUI","Local tools",github("Comfy-Org/ComfyUI"),
    checkout ? version(read(join(comfy,"pyproject.toml")).match(/^version\s*=\s*"([^"]+)"/m)?.[1]) : "",checkout||!!which("comfy"))
  return list
}

async function latestVersion(row,fetchImpl,signal){
  const response=await fetchImpl(row.endpoint,{signal,credentials:"omit",redirect:"error",headers:{accept:"application/json"}})
  const maxBytes=1024*1024
  if(!response.ok || Number(response.headers.get("content-length"))>maxBytes){
    await response.body?.cancel()
    return ""
  }
  const chunks=[]
  let bytes=0
  for await (const chunk of response.body){
    bytes+=chunk.byteLength
    if(bytes>maxBytes)return ""
    chunks.push(chunk)
  }
  return version(row.select(JSON.parse(Buffer.concat(chunks).toString("utf8"))))
}
function result(row,latest,network){
  const {id,title,group,installed,url,bin,present,endpoint}=row
  const range=typeof row.range==="string" && version(row.range.replace(/^\^/,"")) ? row.range : ""
  let status, detail=row.detail
  if(!present)status="missing"
  else if(!installed){status="unknown";detail ||= "Command found · version unavailable"}
  else if(id==="rea-media")status="pinned"
  else if(!endpoint){
    status="manual"
    detail ||= "Check the official release page"
  }
  else if(!network)status="offline"
  else if(!latest){status="unknown";detail ||= "Release metadata unavailable"}
  else if(incompatible(range,latest)){
    status="pinned"
    detail ||= "Project requires "+range
  }else{
    const diff=compare(latest,installed)
    status=diff===0?"current":diff>0?"available":"ahead"
  }
  return {id,title,group,installed,latest,status,url,detail,...(bin?{bin}:{})}
}

export async function checkVersions({root,dataDir,home=homedir(),env=process.env,system=home===homedir(),
  reaCli,mediaPython,network=true,signal,cache,fetchImpl=globalThis.fetch,timeoutMs=4500}={}){
  signal?.throwIfAborted()
  dataDir ||= join(env.XDG_DATA_HOME || join(home,".local/share"),"clanker-code")
  const rows=inventory({root,dataDir,home,env,system,reaCli,mediaPython})
  if(!network)return rows.map(row=>result(row,"",false))
  const reports=[]
  const deadline=AbortSignal.timeout(15000)
  let next=0
  async function worker(){
    while(next<rows.length){
      signal?.throwIfAborted()
      const i=next++, row=rows[i]
      // Cache release metadata only. Local installations can change between tasks.
      const saved=row.endpoint && cache?.get(row.endpoint)
      const age=Date.now()-saved?.time
      let latest=age>=0 && age<3600000 ? version(saved.latest) : ""
      if(!latest && row.endpoint && !deadline.aborted){
        const limit=AbortSignal.any([deadline,AbortSignal.timeout(timeoutMs),...(signal?[signal]:[])])
        try{latest=await latestVersion(row,fetchImpl,limit)}catch{signal?.throwIfAborted()}
        signal?.throwIfAborted()
        if(latest)cache?.set(row.endpoint,{latest,time:Date.now()})
      }
      reports[i]=result(row,latest,network)
    }
  }
  await Promise.all(Array.from({length:6},worker))
  return reports
}
