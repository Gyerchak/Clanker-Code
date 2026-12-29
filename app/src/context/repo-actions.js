// Deliberate, local-only project actions. A plan never contacts a remote.
// Execution takes only the reviewed plan, never a command from a message.
import { clankerEnv } from "./environment.js"
import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { lstat, readFile, readdir, realpath, mkdtemp, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import os from "node:os"
import { fileURLToPath } from "node:url"
import { createHash } from "node:crypto"
import { hasGitCheckout } from "./files.js"

const execute = promisify(execFile)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const info = file => lstat(file).catch(error => {
  if (error.code !== "ENOENT") throw error
})
const scrub = text => String(text).replace(/(https?:\/\/)[^\s/]+@/gi,"$1").replace(/[\x00-\x1f]/g," ").trim().slice(0,320)
async function run(cwd, file, args, extra={}) {
  const env = {...process.env, GIT_TERMINAL_PROMPT:"0", GIT_LITERAL_PATHSPECS:"1", GIT_OPTIONAL_LOCKS:"0", ...extra}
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
  if (clankerEnv("BOX_DIR") && here===await realpath(clankerEnv("BOX_DIR"))) return path.join(here,"Projekt")
  if (here===home) {
    const source=hasGitCheckout(root) && await optionalGit(root,"rev-parse","--show-toplevel")
    if (!source || source===home) throw Error("Open a project folder with Git repositories.")
    return source
  }
  const repo=hasGitCheckout(here) && await optionalGit(here,"rev-parse","--show-toplevel")
  return repo && repo!==home ? repo : here
}

async function repositories(folder) {
  const home=await realpath(os.homedir())
  const base=await realpath(folder).catch(error=>{
    if(error.code!=="ENOENT" && error.code!=="ENOTDIR")throw error
  })
  if(!base)return []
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
  const raw=await git(dir,"--no-optional-locks","status","--porcelain=v1","--no-renames","-z","--untracked-files=all")
  const rows=raw.split("\0").filter(Boolean)
  const files=rows.map(row=>row.slice(3))
  const stamps=new Map()
  const staged=rows.filter(row=>row[0]!==" " && row[0]!=="?").map(row=>row.slice(3))
  for(const name of [...files].sort()) {
    if(privateFile.test(name)||/[\0-\x1f]/.test(name)) throw Error("Private or unsupported path in "+path.basename(dir)+". Review it in Git first.")
    const file=path.join(dir,name)
    const s=await info(file)
    if(s && (!s.isFile() || s.nlink!==1))throw Error("Review linked files or submodules in Git first.")
    stamps.set(name,s?[s.dev,s.ino,s.size,s.mtimeMs,s.ctimeMs].join(":"):"deleted")
  }
  if(rows.some(row=>/^(?:U.|.U|AA|DD)/.test(row.slice(0,2))))throw Error("Resolve Git conflicts first.")
  const worktree=JSON.stringify([...stamps])
  return {files,stamps,staged,worktree,stamp:createHash("sha256").update(raw).update(worktree).digest("hex")}
}
const validRemote = name => /^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/.test(name)
const preferredRemote = async (dir,branch) =>
  await optionalGit(dir,"config","--get","branch."+branch+".remote") || "origin"

function hostLabel(url) {
  let host
  try {
    host=url.includes("://") ? new URL(url).hostname : url.match(/^(?:[^@/]+@)?([\w.-]+):/i)?.[1]
  } catch { return "Git" }
  if(!host || host.length===1)return "Git"
  return ({__proto__:null,"github.com":"GitHub","gitlab.com":"GitLab","bitbucket.org":"Bitbucket","codeberg.org":"Codeberg"})[host.toLowerCase()] ?? host
}

export async function listRepoRemotes(folder) {
  const choices=new Map()
  for(const dir of await repositories(folder)) {
    const branch=await optionalGit(dir,"symbolic-ref","--short","HEAD")
    if(!branch)continue
    const preferred=await preferredRemote(dir,branch)
    for(const name of (await git(dir,"remote")).split("\n").filter(validRemote)) {
      const url=await optionalGit(dir,"remote","get-url","--push","--all",name)
      const label=url && !url.includes("\n") ? hostLabel(url) : ""
      const current=choices.get(name)
      if(!current)choices.set(name,{name,label,preferred:name===preferred})
      else if(!label)current.label=""
      else if(current.label && current.label!==label)current.label="Git"
    }
  }
  return [...choices.values()].filter(item=>item.label)
    .sort((a,b)=>Number(b.preferred)-Number(a.preferred))
    .map(({name,label})=>({name,label}))
}

export async function versionAtHead(dir) {
  return (await git(dir,"tag","--points-at","HEAD","--sort=-version:refname"))
    .split("\n").find(tag=>/^v\d+\.\d+\.\d+$/.test(tag))
}

export async function aheadOfRemote({dir,remote,branch,head}) {
  const ref="refs/remotes/"+remote+"/"+branch
  const base=await optionalGit(dir,"rev-parse","--verify",ref)
  return !!base && base!==head && await optionalGit(dir,"merge-base",base,head)===base
}

export async function prepareRelease(repo,observed) {
  const {dir,current}=repo
  const version=/^(\d+)\.(\d+)\.(\d+)$/.exec(current||"0.0.0")
  if(!observed && !version)throw Error("Choose a numeric release version for "+path.basename(dir))
  const tag=observed || "v"+version[1]+"."+version[2]+"."+(Number(version[3])+1)
  if(!/^v\d+\.\d+\.\d+$/.test(tag))throw Error("Choose a numeric release tag.")
  const existing=!!await git(dir,"tag","--list",tag)
  if(existing && (!observed || repo.files.length || repo.mirrorOf || await versionAtHead(dir)!==tag))
    throw Error(tag+" already exists locally. Review the tag and working tree.")
  if(observed && !repo.mirrorOf && repo.versioned && tag!=="v"+current)
    throw Error("The release tag must match the package version.")
  Object.assign(repo,{tag,existing,observed})
}

async function repoPlan(dir,release,selected,local=false) {
  const branch=await optionalGit(dir,"symbolic-ref","--short","HEAD")
  if (!branch)throw Error("Select a branch in "+path.basename(dir))
  let remote,url,fetchUrl
  if(!local) {
    remote=selected || await preferredRemote(dir,branch)
    if(!validRemote(remote))throw Error("Choose a named Git remote.")
    url=await git(dir,"remote","get-url","--push","--all",remote)
    if(!url || url.includes("\n"))throw Error("Choose a single push destination per repository.")
    fetchUrl=await git(dir,"remote","get-url",remote)
  }
  const head=await git(dir,"rev-parse","HEAD")
  const pkg=await info(path.join(dir,"package.json")) ? "" : await info(path.join(dir,"app/package.json")) ? "app" : null
  const source=path.join(dir,pkg??"")
  const manifest=pkg===null?null:JSON.parse(await readFile(path.join(source,"package.json"),"utf8"))
  const build=local ? [] : manifest?.scripts?.build ? ["npm","run","build"] :
    await info(path.join(source,"Makefile")) ? ["make"] : []
  const current=manifest?.version ?? (await optionalGit(dir,"tag","--list","v*","--sort=-version:refname")).split("\n")[0].replace(/^v/,"")
  const gitPath=await git(dir,"rev-parse","--absolute-git-dir")
  const gitDir=await info(gitPath)
  const checkout=[gitPath,gitDir.dev,gitDir.ino]
  const scripts=local ? undefined : createHash("sha256").update(JSON.stringify(manifest?.scripts??{})).digest("hex")
  const repo={dir,local,branch,remote,selected,head,url,fetchUrl,build,source,checkout,scripts,current,versioned:!!manifest?.version,
    exporter:!local && manifest?.name==="clanker-code" && !!manifest.scripts?.["public:export"] && !pkg,
    ...await tree(dir)}
  if(local) {
    if(repo.staged.length)repo.waiting="Waiting for staged work in "+path.basename(dir)
    const markers=["index.lock","MERGE_HEAD","CHERRY_PICK_HEAD","REVERT_HEAD","rebase-merge","rebase-apply","sequencer","BISECT_LOG"]
    if((await Promise.all(markers.map(name=>info(path.join(gitPath,name))))).some(Boolean))
      repo.waiting="Waiting for Git in "+path.basename(dir)
  }
  if(release)await prepareRelease(repo)
  return repo
}

// A local commit never needs a remote, a build or a paired public checkout.
export async function planLocalRepos(folder,reviewed) {
  const repos=[],skipped=[]
  for(const dir of await repositories(folder)) {
    if(reviewed && !reviewed.has(dir))continue
    try {
      repos.push(await repoPlan(dir,false,undefined,true))
    } catch {
      // Detached, unborn, conflicted or temporarily incomplete checkouts are
      // excluded from review. A running watcher can only resume approved ones.
      skipped.push(dir)
    }
  }
  return {folder,repos,skipped,release:false,local:true}
}

export class NoRepositories extends Error {
  constructor(){super("No Git repositories found in this project.")}
}

export async function planRepos(folder, release=false, remote="") {
  if(remote && !validRemote(remote))throw Error("Choose a named Git remote.")
  const targets=await repositories(folder)
  if(!targets.length)throw new NoRepositories()
  const repos=[],skipped=[]
  for(const dir of targets) {
    if(repos.some(r=>r.dir===dir))continue
    if(remote && !(await git(dir,"remote")).split("\n").includes(remote)) {
      skipped.push(dir)
      continue
    }
    const repo=await repoPlan(dir,release,remote)
    repos.push(repo)
    if(!repo.exporter)continue
    const output=dir+"-public"
    if(!(await info(path.join(output,".git"))))throw Error("The separate public checkout is missing.")
    const mirror=await repoPlan(output,release,remote)
    if(mirror.files.length || mirror.url===repo.url || mirror.tag!==repo.tag)
      throw Error("Public export must be clean, use its own remote and match the source version.")
    repos.push({...mirror,mirrorOf:dir})
  }
  if(!repos.length)throw Error("No repository has the selected remote. Choose a Git destination.")
  return {folder,release,repos,skipped}
}

const identity = p => [p.dir,p.head,p.branch,p.url,p.fetchUrl,p.remote,p.stamp,p.tag,p.existing,p.build,p.scripts,p.checkout,p.exporter,p.source,p.current]
// Only raised before staging, changing versions, building or publishing.
export class RepoWait extends Error {}

async function checked(repo,release,defer=false) {
  let again
  try {
    again=await repoPlan(repo.dir,false,repo.selected,repo.local)
  } catch(error) {
    // Match local discovery: a temporarily invalid checkout stays excluded.
    if(defer && repo.local)throw new RepoWait("Waiting for "+path.basename(repo.dir)+" to be ready.",{cause:error})
    throw error
  }
  if(again.waiting)throw new RepoWait(again.waiting)
  if(defer && (again.stamp!==repo.stamp || again.head!==repo.head))
    throw new RepoWait(path.basename(repo.dir)+" changed. Waiting for stable files.")
  if(release) {
    again.mirrorOf=repo.mirrorOf
    await prepareRelease(again,repo.observed)
  }
  if (JSON.stringify(identity(again))!==JSON.stringify(identity(repo)))
    throw Error(path.basename(repo.dir)+" changed. Review the current files before continuing.")
}
async function update(repo,automatic) {
  const {dir,remote,branch,tag}=repo
  if(tag && await git(dir,"ls-remote","--tags",remote,"refs/tags/"+tag))throw Error(tag+" already exists on "+remote)
  const head=await git(dir,"ls-remote","--heads",remote,"refs/heads/"+branch)
  if(!head)return
  if(head.startsWith(repo.head+"\t")) {
    if(automatic && !repo.files.length && !repo.mirrorOf && !repo.observed && tag)
      throw Error("No outgoing change. Review the remote tracking branch before releasing.")
    return
  }
  await git(dir,"fetch","--quiet",remote,"refs/heads/"+branch)
  const behind=Number(await git(dir,"rev-list","--count","HEAD..FETCH_HEAD"))
  if(!behind)return
  if(automatic || repo.files.length || repo.mirrorOf)throw Error("Incoming changes in "+path.basename(dir)+". Update that checkout and review again.")
  await git(dir,"merge","--ff-only","FETCH_HEAD")
  const updated=await repoPlan(dir,!!tag,repo.selected)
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
  if (versioned && !repo.observed) await run(source,"npm",["version",tag.slice(1),"--no-git-tag-version","--ignore-scripts"])
  for(const relative of ["CHANGELOG.md",...(repo.exporter?["public/CHANGELOG.md"]:[])]) {
    const file=path.join(dir,relative)
    const stat=await info(file)
    if (stat && (!stat.isFile() || stat.nlink!==1))throw Error("Review the linked changelog first.")
    const raw=stat?await readFile(file,"utf8"):"# Changelog\n\n"
    if(repo.observed && raw.split("\n").some(line=>line.match(/^## v?(\d+\.\d+\.\d+)\b/)?.[1]===tag.slice(1)))continue
    const where=raw.search(/^## /m)
    const at=where<0?raw.length:where
    await writeFile(file,raw.slice(0,at).trimEnd()+"\n\n## "+tag+" — "+new Date().toISOString().slice(0,10)+"\n\n- "+message+"\n"+(at<raw.length?"\n"+raw.slice(at):""))
  }
}

async function commit(repo, dir, message, env) {
  if(await git(dir,"diff","--cached","--name-only"))
    await run(dir,"git",["commit","-m",message],env)
  if(repo.tag && !repo.existing)await run(dir,"git",["tag","-a",repo.tag,"-m",message],env)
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
export async function runRepos(plan, message, progress=()=>{}, {signal,local=false}={}) {
  if(plan.local && !local)throw Error("Local Git review cannot publish.")
  if(local && (plan.release || plan.repos.some(repo=>repo.tag || repo.mirrorOf)))throw Error("Review local commits separately.")
  if(busy)throw new RepoWait("A repository action is already running.")
  busy=true
  const locks=[]
  try {
    // All windows sharing a checkout must serialize builds and Git mutations.
    for(const repo of plan.repos) {
      const lock=path.join(repo.checkout[0],"clanker-action.lock")
      try {
        await writeFile(lock,String(process.pid),{flag:"wx",mode:0o600})
      } catch(error) {
        if(error.code==="EEXIST")throw new RepoWait("Another action holds "+lock+". Check the owning process before removing a stale lock.")
        throw error
      }
      locks.push(lock)
    }
    const waitForIndex=async repo=>{
      if(await info(path.join(repo.checkout[0],"index.lock")))
        throw new RepoWait("Waiting for Git in "+path.basename(repo.dir))
    }
    for(const repo of plan.repos)await waitForIndex(repo)
    if(typeof message==="function")message=await message()
    if(!message?.trim() || message.length>240 || /[\r\n]/.test(message))throw Error("Use one short commit message.")
    for(const repo of plan.repos) {
      signal?.throwIfAborted()
      progress("Checking "+path.basename(repo.dir))
      await checked(repo,plan.release,!!signal)
      if(!local)await update(repo,!!signal)
    }
    const outgoing=[]
    for(const repo of plan.repos) {
      signal?.throwIfAborted()
      const title=(repo.tag?repo.tag+" · ":"")+message.trim()
      if(repo.mirrorOf) {
        progress("Checking public export")
        await publicExport(repo,title)
        outgoing.push([repo,await git(repo.dir,"rev-parse","HEAD")])
        continue
      }
      const defer=!!signal && !outgoing.length
      if(defer)await waitForIndex(repo)
      await checked(repo,plan.release,defer)
      signal?.throwIfAborted()
      let approved=repo
      if(repo.tag && !repo.existing) {
        await noteVersion(repo,message.trim())
        approved=await tree(repo.dir)
      }
      if(!local && repo.build.length) {
        progress("Building "+path.basename(repo.dir))
        await run(repo.source,repo.build[0],repo.build.slice(1))
      }
      if(await git(repo.dir,"rev-parse","HEAD")!==repo.head || await git(repo.dir,"symbolic-ref","--short","HEAD")!==repo.branch)throw Error("The project branch changed during the build.")
      if((await tree(repo.dir)).stamp!==approved.stamp) {
        if(defer && !repo.tag && (local || !repo.build.length))throw new RepoWait("Waiting for stable files.")
        throw Error("Build changed source files. Review the changes before publishing.")
      }
      signal?.throwIfAborted()
      const paths=local ? repo.commitFiles ?? approved.files : approved.files
      await stage(repo.dir,paths)
      const staged=await tree(repo.dir)
      if(staged.worktree!==approved.worktree || (local && staged.staged.some(name=>!paths.includes(name))))
        throw Error("Files changed during staging. Review the Git index.")
      signal?.throwIfAborted()
      await commit(repo,repo.dir,title)
      outgoing.push([repo,await git(repo.dir,"rev-parse","HEAD")])
    }
    if(local)return outgoing.length+(outgoing.length===1?" repository committed":" repositories committed")
    for(const [repo,head] of outgoing){
      const current=await repoPlan(repo.dir,false,repo.selected)
      if(current.files.length || current.head!==head || current.branch!==repo.branch || current.remote!==repo.remote || current.url!==repo.url)
        throw Error("Working files or destination changed before push. Check "+path.basename(repo.dir))
      if(repo.tag && await git(repo.dir,"rev-parse","refs/tags/"+repo.tag+"^{}")!==head)throw Error("Release tag changed before push.")
      signal?.throwIfAborted()
      progress("Pushing "+path.basename(repo.dir))
      const refs=[head+":refs/heads/"+repo.branch]
      if(repo.tag)refs.push("refs/tags/"+repo.tag)
      await git(repo.dir,"push","--atomic","--no-follow-tags",repo.remote,...refs)
      signal?.throwIfAborted()
      if(repo.tag && !repo.exporter) await publishTag(repo,message)
    }
    return plan.repos.length+(plan.repos.length===1?" repository pushed":" repositories pushed")+(plan.release?" · release tags published":"")
  }finally{
    try { await Promise.all(locks.map(file=>rm(file,{force:true}))) }
    finally { busy=false }
  }
}
