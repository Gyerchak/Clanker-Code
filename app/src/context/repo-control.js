import { clankerEnv } from "./environment.js"
import { createSignal } from "solid-js"
import path from "node:path"
import { config, configRevision, saveConfig } from "./config"
import { dataDir } from "./paths.js"
import { listRepoRemotes, NoRepositories, planLocalRepos, repoRoot } from "./repo-actions.js"
import { autoScope, startRepoAuto } from "./repo-auto.js"
import { boxApproval, boxWorkspace } from "./repo-box.js"
import { copilotModel, draftCommit } from "./repo-writer.js"

// Only local commits may be shared across box windows. Push and Release
// always require an explicit review in the window that will run them.
const defaults={action:"push",trigger:"change",minutes:15,idle:false,writer:true,model:copilotModel,effort:"default"}
const [current,setCurrent]=createSignal({})
const scans=new Map()
const box=clankerEnv("BOX_DIR") && path.resolve(clankerEnv("BOX_DIR"))
const approval=box && boxApproval(dataDir,box,clankerEnv("BOX_ID"))
export const repoWorkspace=cwd=>boxWorkspace(cwd,box)
export const isBoxWorkspace=cwd=>!!box && repoWorkspace(cwd)===box

export function repoSettings(cwd) {
  configRevision()
  const key=repoWorkspace(cwd)
  return {...defaults,...config.repoWorkspaces?.[key],...current()[key]?.run?.settings}
}
export function repoControl(cwd) {
  const ui=current()[repoWorkspace(cwd)]??{}
  const saved=repoSettings(cwd)
  const target=ui.targets?.find(row=>row.name===saved.remote) ?? (!saved.remote && ui.targets?.[0])
  return {label:target?.label || saved.label || "Git",
    remote:target?.name || saved.remote, on:!!ui.run, busy:!!ui.busy, status:ui.status, error:ui.error}
}
const setState=(cwd,patch)=>setCurrent(map=>({...map,[cwd]:{...map[cwd],...patch}}))

export function discoverRepos(cwd) {
  cwd=repoWorkspace(cwd)
  if(!scans.has(cwd))scans.set(cwd,repoRoot(cwd).then(async folder=>{
    const targets=await listRepoRemotes(folder)
    setState(cwd,{targets})
    return {folder,targets}
  }).finally(()=>scans.delete(cwd)))
  return scans.get(cwd)
}
function detach(cwd) {
  const prior=current()[cwd]
  prior?.run?.stop?.()
  setState(cwd,{run:undefined,busy:false,error:false,status:prior?.busy?"Stopping after the current Git step":"Auto off"})
}
function missingRepos(cwd,revision) {
  if(revision)approval.disable(revision)
  setState(cwd,{run:undefined,busy:false,error:false,status:"Auto off · No reviewed repositories. Review Auto again when available."})
}
export function stopRepoAuto(cwd) {
  cwd=repoWorkspace(cwd)
  const revision=current()[cwd]?.run?.revision
  if(revision)approval.disable(revision)
  detach(cwd)
}
export function configureRepo(cwd,change) {
  cwd=repoWorkspace(cwd)
  const saved=repoSettings(cwd)
  if(current()[cwd]?.run)stopRepoAuto(cwd)
  config.repoWorkspaces={...config.repoWorkspaces,[cwd]:{...saved,...change}}
  saveConfig()
}

function start(cwd,plan,settings,idle,notify,revision) {
  const run={settings,revision}
  function update(patch) {
    const prior=current()[cwd]
    if(prior?.run!==run || Object.keys(patch).every(k=>prior[k]===patch[k]))return
    setState(cwd,patch)
    if(revision && !("run" in patch) && patch.status)approval.update(revision,patch.status)
  }
  const status=text=>update({status:text,busy:true})
  const wait=text=>update({status:text,busy:false})
  let fallback=false
  setState(cwd,{run,error:false,busy:false,status:"Watching for "+(settings.trigger==="timer"?"scheduled checks":settings.trigger==="version"?"new versions":"changes")})
  run.stop=startRepoAuto({
    ...settings,folder:plan.folder,scope:autoScope(plan),initialPlan:plan,
    shouldRun:()=> (!revision || approval.read()?.revision===revision) && (!settings.idle || idle()),
    progress:status,onWait:wait,
    generateMessage:settings.writer ? async(payload,signal)=>{
      status("Drafting a commit subject…")
      try {
        return await draftCommit(payload,settings,signal)
      } catch(error) {
        signal.throwIfAborted()
        fallback=true
        notify("warning",settings.model===copilotModel
          ?"GitHub Copilot unavailable. Check the CLI and login. Using a local subject."
          :"Commit writer unavailable. Using a local subject.")
        throw error
      }
    }:undefined,
    onSuccess:message=>{
      wait(message+(fallback?" · local subject":""))
      fallback=false
      notify("success",message)
    },
    onError:error=>{
      if(error instanceof NoRepositories)return missingRepos(cwd,revision)
      if(revision)approval.disable(revision)
      update({run:undefined,busy:false,error:true,status:error.message})
      notify("error","Git Auto stopped · "+error.message)
    },
  })
}
const fingerprint=(plan,repo)=>autoScope({folder:plan.folder,repos:[repo]})

export function armRepoAuto(cwd,plan,settings,idle,notify) {
  cwd=repoWorkspace(cwd)
  if(!plan.repos.length)throw Error("No eligible Git repositories. Check out a branch and try again.")
  stopRepoAuto(cwd)
  let revision
  if(isBoxWorkspace(cwd) && settings.action==="commit") {
    if(!plan.local || plan.folder!==path.join(box,"Projekt"))throw Error("Review local box projects first.")
    revision=approval.enable(settings,plan.repos.map(r=>fingerprint(plan,r)))
  }
  start(cwd,plan,settings,idle,notify,revision)
}

let timer
export function watchBoxAuto(idle,notify) {
  if(!approval || timer)return
  let reading=false
  const sync=async()=>{
    if(reading)return
    reading=true
    try {
      const row=approval.read()
      const run=current()[box]?.run
      if(!row) {
        if(run?.revision)detach(box)
        return
      }
      if(run?.revision===row.revision && (run.stop || run.retryAt>Date.now()))return
      const {revision,owner,targets,status,...settings}=row
      if(run?.revision!==revision)detach(box)
      if(!approval.claim(row)) {
        if(run?.revision!==revision || current()[box]?.status!==status)
          setState(box,{run:{revision,settings},status,error:false,busy:false})
        return
      }
      const plan=await planLocalRepos(path.join(box,"Projekt"))
      if(!timer || approval.read()?.revision!==revision)return
      const approved=new Set(targets)
      plan.repos=plan.repos.filter(r=>approved.has(fingerprint(plan,r)))
      if(!plan.repos.length) {
        if(!plan.skipped.length)return missingRepos(box,revision)
        // A detached or conflicted checkout can recover. Keep checking for
        // changed approvals promptly without re-planning on every sync.
        const status="Waiting for a reviewed checkout"
        approval.update(revision,status)
        setState(box,{run:{revision,settings,retryAt:Date.now()+60000},status,busy:false})
        return
      }
      start(box,plan,settings,idle,notify,revision)
    } catch(error) {
      if(!current()[box]?.error)notify("error","Git Auto unavailable · "+error.message)
      setState(box,{error:true,status:error.message})
    } finally {reading=false}
  }
  timer=setInterval(sync,1500)
  timer.unref()
  void sync()
}
export function closeRepoControls() {
  clearInterval(timer)
  timer=undefined
  for(const [cwd,value] of Object.entries(current()))if(value.run) {
    detach(cwd)
    if(value.run.revision)approval.release(value.run.revision)
  }
  approval?.close()
}
