// Deliberate, local-only project actions. A plan never contacts a remote.
// Execution takes only the reviewed plan, never a command from a message.
import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { lstat, readFile, readdir, realpath, mkdtemp, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import os from "node:os"
import { fileURLToPath } from "node:url"
import { createHash } from "node:crypto"

const execute = promisify(execFile)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const info = file => lstat(file).catch(error => {
  if (error.code !== "ENOENT") throw error
})
const scrub = text => String(text).replace(/(https?:\/\/)[^\s/]+@/gi,"$1").replace(/[\x00-\x1f]/g," ").trim().slice(0,320)
async function run(cwd, file, args, extra={}) {
  const env = {...process.env, GIT_TERMINAL_PROMPT:"0", GIT_LITERAL_PATHSPECS:"1", ...extra}
  for (const key of ["GIT_DIR","GIT_WORK_TREE","GIT_INDEX_FILE","GIT_COMMON_DIR"]) delete env[key]
  try {
    const {stdout}=await execute(file,args,{cwd,env,timeout:600000,maxBuffer:16*1024*1024,windowsHide:true})
    return stdout.trimEnd()
  } catch (error) {
    // Don't put arbitrary build output or credential-bearing URLs in dialogs.
    const action=file==="git" ? "git "+args[0] : file
    const hint=file==="git" ? scrub(error.stderr || (args.includes("--check") ? error.stdout : "") || "") : ""
    throw new Error(path.basename(cwd)+" · "+action+" failed ("+(error.code ?? error.signal ?? "unknown")+")"+(hint?" · "+hint:""))
  }
}
const git = (dir,...args) => run(dir,"git",args)
const optionalGit = (dir,...args) => git(dir,...args).catch(()=>"")
const skip = /^(?:node_modules|dist|build|target|vendor|personal|sessions|cfg|memory|work|__pycache__|cache|tmp)$/i
const privateFile = /(^|\/)(?:personal|\.ssh|\.gnupg|\.env(?:\..*)?|auth\.json|credentials(?:\.\w+)?|\.npmrc|\.netrc|id_rsa|id_ed25519|.*\.(?:pfx|p12|key|pem|kdbx))($|\/)/i

export async function repoRoot(cwd) {
  const home=await realpath(os.homedir())
  const here=await realpath(cwd)
  if (process.env.ACODE_BOX_DIR && here===await realpath(process.env.ACODE_BOX_DIR)) return path.join(here,"Projekt")
  if (here===home) {
    const source=await optionalGit(root,"rev-parse","--show-toplevel")
    if (!source || source===home) throw Error("Open a project folder with Git repositories.")
    return source
  }
  const repo=await optionalGit(here,"rev-parse","--show-toplevel")
  return repo && repo!==home ? repo : here
}

async function repositories(folder) {
  const home=await realpath(os.homedir())
  const base=await realpath(folder)
  if (base===home || base===path.parse(base).root) throw Error("Choose a project folder.")
  // Respect Git boundaries. Never stage a nested project as a gitlink.
  const found=[], pending=[base]
  let scanned=0
  while (pending.length) {
    if (++scanned>4096) throw Error("Too many folders. Choose a narrower workspace.")
    const dir=pending.pop()
    if (await info(path.join(dir,".git"))) {
      found.push(dir)
      continue
    }
    for (const entry of await readdir(dir,{withFileTypes:true})) {
      if (!entry.isDirectory() || entry.name.startsWith(".") || skip.test(entry.name)) continue
      pending.push(path.join(dir,entry.name))
    }
  }
  return found.sort()
}

async function tree(dir) {
  const raw=await git(dir,"status","--porcelain=v1","--no-renames","-z","--untracked-files=all")
  const rows=raw.split("\0").filter(Boolean)
  const files=rows.map(row=>row.slice(3))
  const state=createHash("sha256").update(raw)
  for(const name of files) {
    if(privateFile.test(name)||/[\0-\x1f]/.test(name)) throw Error("Private or unsupported path in "+path.basename(dir)+". Review it in Git first.")
    const file=path.join(dir,name)
    const s=await info(file)
    if(!s)continue
    if(!s.isFile() || s.nlink!==1)throw Error("Review linked files or submodules in Git first.")
    state.update([s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join(":"))
  }
  if(rows.some(row=>/^(?:U.|.U|AA|DD)/.test(row.slice(0,2))))throw Error("Resolve Git conflicts first.")
  return {files,stamp:state.digest("hex")}
}
async function repoPlan(dir,release) {
  const branch=await optionalGit(dir,"symbolic-ref","--short","HEAD")
  if (!branch)throw Error("Select a branch in "+path.basename(dir))
  const remote=await optionalGit(dir,"config","--get","branch."+branch+".remote")||"origin"
  if(!/^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(remote))throw Error("Choose a named Git remote.")
  const url=await git(dir,"remote","get-url","--push","--all",remote)
  if(url.includes("\n"))throw Error("Choose a single push destination per repository.")
  const head=await git(dir,"rev-parse","HEAD")
  const pkg=await info(path.join(dir,"package.json")) ? "" : await info(path.join(dir,"app/package.json")) ? "app" : null
  const source=path.join(dir,pkg??"")
  const manifest=pkg===null?null:JSON.parse(await readFile(path.join(source,"package.json"),"utf8"))
  const build=manifest?.scripts?.build ? ["npm","run","build"] :
    await info(path.join(source,"Makefile")) ? ["make"] : []
  const current=manifest?.version ?? (await optionalGit(dir,"tag","--list","v*","--sort=-version:refname")).split("\n")[0].replace(/^v/,"")
  let tag
  if(release) {
    const version=/^(\d+)\.(\d+)\.(\d+)$/.exec(current||"0.0.0")
    if(!version)throw Error("Choose a numeric release version for "+path.basename(dir))
    tag="v"+version[1]+"."+version[2]+"."+(Number(version[3])+1)
    if(await git(dir,"tag","--list",tag))throw Error(tag+" already exists locally.")
  }
  return {dir,branch,remote,head,url,tag,build,source,versioned:!!manifest?.version,
    exporter:manifest?.name==="clanker-code" && !!manifest.scripts?.["public:export"] && !pkg,
    ...await tree(dir)}
}

export async function planRepos(folder, release=false) {
  const targets=await repositories(folder)
  if(!targets.length)throw Error("No Git repositories found in this project.")
  const repos=[]
  for(const dir of targets) {
    if(repos.some(r=>r.dir===dir))continue
    const repo=await repoPlan(dir,release)
    repos.push(repo)
    if(!repo.exporter)continue
    const output=dir+"-public"
    if(!(await info(path.join(output,".git"))))throw Error("The separate public checkout is missing.")
    const mirror=await repoPlan(output,release)
    if(mirror.files.length || mirror.url===repo.url || mirror.tag!==repo.tag)
      throw Error("Public export must be clean, use its own remote and match the source version.")
    repos.push({...mirror,mirrorOf:dir})
  }
  return {folder,release,repos}
}

const identity = p => [p.dir,p.head,p.branch,p.url,p.remote,p.stamp,p.tag,p.build]
async function checked(repo,release) {
  const again=await repoPlan(repo.dir,release)
  if (JSON.stringify(identity(again))!==JSON.stringify(identity(repo)))
    throw Error(path.basename(repo.dir)+" changed. Review the current files before continuing.")
}
async function update(repo) {
  const {dir,remote,branch,tag}=repo
  if(tag && await git(dir,"ls-remote","--tags",remote,"refs/tags/"+tag))throw Error(tag+" already exists on "+remote)
  const head=await git(dir,"ls-remote","--heads",remote,"refs/heads/"+branch)
  if (!head || head.startsWith(repo.head+"\t"))return
  await git(dir,"fetch","--quiet",remote,"refs/heads/"+branch)
  const behind=Number(await git(dir,"rev-list","--count","HEAD..FETCH_HEAD"))
  if(!behind)return
  if(repo.files.length || repo.mirrorOf)throw Error("Incoming changes in "+path.basename(dir)+". Update that checkout and review again.")
  await git(dir,"merge","--ff-only","FETCH_HEAD")
  const updated=await repoPlan(dir,!!tag)
  if(updated.tag!==tag || updated.exporter!==repo.exporter || updated.url!==repo.url || updated.build.join(" ")!==repo.build.join(" "))
    throw Error(path.basename(dir)+" was updated. Review the new release or build settings.")
  Object.assign(repo,updated)
}

async function stage(dir,files) {
  if (!files.length)return
  const pending=new Set((await git(dir,"status","--porcelain=v1","--no-renames","-z","--untracked-files=all")).split("\0").filter(s=>s && s[1]!==" ").map(s=>s.slice(3)))
  const paths=files.filter(name=>pending.has(name))
  for(let i=0;i<paths.length;i+=100)await git(dir,"add","-A","--",...paths.slice(i,i+100))
  await git(dir,"diff","--cached","--check")
  const patch=await git(dir,"diff","--cached","--no-ext-diff","--no-textconv","-U0")
  if(/^\+.*(?:-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----|github_pat_[\w-]{25,}|gh[pousr]_[\w-]{30,}|\bsk-[\w-]{24,}|(?:password|api[_-]?key|secret|access[_-]?token)["']?\s*[:=]\s*["'][^"' ]{14,}["'])/im.test(patch))
    throw Error("Possible secret detected in "+path.basename(dir)+". Review staged files.")
}
async function noteVersion(repo, message) {
  const {dir,source,tag,versioned}=repo
  if (versioned) await run(source,"npm",["version",tag.slice(1),"--no-git-tag-version","--ignore-scripts"])
  for(const relative of ["CHANGELOG.md",...(repo.exporter?["public/CHANGELOG.md"]:[])]) {
    const file=path.join(dir,relative)
    const stat=await info(file)
    if (stat && (!stat.isFile() || stat.nlink!==1))throw Error("Review the linked changelog first.")
    const raw=stat?await readFile(file,"utf8"):"# Changelog\n\n"
    const where=raw.search(/^## /m)
    const at=where<0?raw.length:where
    await writeFile(file,raw.slice(0,at).trimEnd()+"\n\n## "+tag+" — "+new Date().toISOString().slice(0,10)+"\n\n- "+message+"\n"+(at<raw.length?"\n"+raw.slice(at):""))
  }
}

async function commit(repo, dir, message, env) {
  if(await git(dir,"diff","--cached","--name-only"))
    await run(dir,"git",["commit","-m",message],env)
  if(repo.tag)await run(dir,"git",["tag","-a",repo.tag,"-m",message],env)
}

async function publicExport(repo, message) {
  const tmp=await mkdtemp(path.join(os.tmpdir(),"clanker-export-"))
  const out=path.join(tmp,"public")
  let mounted=false
  try {
    await git(repo.dir,"worktree","add","--quiet","--detach","--no-checkout",out,"HEAD")
    mounted=true
    await run(repo.mirrorOf,process.execPath,["scripts/export-public.mjs",out])
    if(!(await info(path.join(out,"app/package.json"))) || await info(path.join(out,"app/personal")))
      throw Error("Public export validation failed.")
    await git(out,"add","-A","--",".")
    await git(out,"diff","--cached","--check")
    const email=await git(repo.dir,"log","-1","--format=%ae")
    if(!/^[^@\s]+@users\.noreply\.github\.com$/.test(email))throw Error("Set a no-reply address for public commits.")
    const env={GIT_AUTHOR_EMAIL:email,GIT_COMMITTER_EMAIL:email}
    await commit({...repo,tag:undefined},out,message,env)
    const revision=await git(out,"rev-parse","HEAD")
    await checked(repo,!!repo.tag)
    await git(repo.dir,"merge","--ff-only",revision)
    if(repo.tag)await run(repo.dir,"git",["tag","-a",repo.tag,"-m",message],env)
  } finally {
    if(mounted)await git(repo.dir,"worktree","remove","--force",out)
    await rm(tmp,{recursive:true,force:true})
  }
}

async function publishTag(repo,message) {
  const match=repo.url.match(/^(?:https:\/\/github\.com\/|git@github\.com:)([\w.-]+\/[\w.-]+?)(?:\.git)?$/i)
  if (!match) return
  const workflows=path.join(repo.dir,".github/workflows")
  for(const name of await readdir(workflows).catch(()=>[])) {
    if(!/\.ya?ml$/i.test(name))continue
    const text=await readFile(path.join(workflows,name),"utf8")
    if (/\btags\s*:/.test(text) && /(?:gh release|publish|release)/i.test(text))return
  }
  await run(repo.dir,"gh",["release","create",repo.tag,"--repo",match[1],"--verify-tag","--title",repo.tag,"--notes",message])
}

let busy=false
export const repoBusy = () => busy
export async function runRepos(plan, message, progress=()=>{}) {
  if(busy)throw Error("A repository action is already running.")
  if(!message?.trim() || message.length>240 || /[\r\n]/.test(message))throw Error("Use one short commit message.")
  busy=true
  try {
    for(const repo of plan.repos) {
      progress("Checking "+path.basename(repo.dir))
      await checked(repo,plan.release)
      await update(repo)
    }
    const outgoing=[]
    for(const repo of plan.repos) {
      const title=(repo.tag?repo.tag+" · ":"")+message.trim()
      if(repo.mirrorOf) {
        progress("Checking public export")
        await publicExport(repo,title)
        outgoing.push([repo,await git(repo.dir,"rev-parse","HEAD")])
        continue
      }
      await checked(repo,plan.release)
      if(repo.tag)await noteVersion(repo,message.trim())
      const approved=await tree(repo.dir)
      progress("Building "+path.basename(repo.dir))
      if(repo.build.length)await run(repo.source,repo.build[0],repo.build.slice(1))
      if((await tree(repo.dir)).stamp!==approved.stamp)throw Error("Build changed source files. Review the changes before publishing.")
      if(await git(repo.dir,"rev-parse","HEAD")!==repo.head || await git(repo.dir,"symbolic-ref","--short","HEAD")!==repo.branch)throw Error("The project branch changed during the build.")
      await stage(repo.dir,approved.files)
      await commit(repo,repo.dir,title)
      outgoing.push([repo,await git(repo.dir,"rev-parse","HEAD")])
    }
    for(const [repo,head] of outgoing){
      const current=await repoPlan(repo.dir,false)
      if(current.files.length || current.head!==head || current.branch!==repo.branch || current.remote!==repo.remote || current.url!==repo.url)
        throw Error("Working files or destination changed before push. Check "+path.basename(repo.dir))
      progress("Pushing "+path.basename(repo.dir))
      const refs=[head+":refs/heads/"+repo.branch]
      if(repo.tag)refs.push("refs/tags/"+repo.tag)
      await git(repo.dir,"push","--atomic",repo.remote,...refs)
      if(repo.tag && !repo.exporter) await publishTag(repo,message)
    }
    return plan.repos.length+(plan.repos.length===1?" repository pushed":" repositories pushed")+(plan.release?" · release tags published":"")
  }finally{busy=false}
}
