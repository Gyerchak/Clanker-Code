import { createSignal } from "solid-js"
import { config, configRevision, saveConfig } from "./config"
import { listRepoRemotes, repoRoot } from "./repo-actions.js"
import { autoScope, startRepoAuto } from "./repo-auto.js"

// Preferences survive a restart, publishing authority belongs to the window
// that displayed the review. No jobs can be enabled by importing settings.
const defaults={action:"push",trigger:"change",minutes:15,idle:true,writer:true,model:"codex/gpt-6.2-sol",effort:"low"}
const [current,setCurrent]=createSignal({})
const scans=new Map()
export function repoSettings(cwd) {
  configRevision()
  return {...defaults,...config.repoWorkspaces?.[cwd]}
}
export function repoControl(cwd) {
  const ui=current()[cwd]??{}
  const saved=repoSettings(cwd)
  const target=ui.targets?.find(row=>row.name===saved.remote) ?? (!saved.remote && ui.targets?.[0])
  return {label:target?.label || saved.label || (ui.targets?"Git":"GitHub"),
    remote:target?.name || saved.remote, on:!!ui.run, busy:!!ui.busy, status:ui.status, error:ui.error}
}
const setState=(cwd,patch)=>setCurrent(map=>({...map,[cwd]:{...map[cwd],...patch}}))

export function discoverRepos(cwd) {
  if(!scans.has(cwd))scans.set(cwd,repoRoot(cwd).then(async folder=>{
    const targets=await listRepoRemotes(folder)
    setState(cwd,{targets})
    return {folder,targets}
  }).finally(()=>scans.delete(cwd)))
  return scans.get(cwd)
}
export function stopRepoAuto(cwd) {
  const prior=current()[cwd]
  prior?.run?.stop?.()
  setState(cwd,{run:undefined,busy:false,error:false,status:prior?.busy?"Stopping after the current Git step":"Auto off"})
}
export function configureRepo(cwd,change) {
  if(current()[cwd]?.run)stopRepoAuto(cwd)
  config.repoWorkspaces={...config.repoWorkspaces,[cwd]:{...repoSettings(cwd),...change}}
  saveConfig()
}
export function armRepoAuto(cwd,plan,options,idle,notify) {
  stopRepoAuto(cwd)
  const run={}
  const update=patch=>{if(current()[cwd]?.run===run)setState(cwd,patch)}
  const status=text=>update({status:text,busy:true})
  const settings={...options}
  let fallback=false
  setState(cwd,{run,busy:false,status:"Watching for "+(settings.trigger==="timer"?"scheduled checks":settings.trigger==="version"?"new versions":"changes")})
  run.stop=startRepoAuto({
    ...settings,folder:plan.folder,scope:autoScope(plan),
    shouldRun:()=>!settings.idle || idle(),
    progress:status,
    generateMessage:settings.writer ? async(payload,signal)=>{
      status("Drafting a commit subject…")
      try {
        const {draftCommit}=await import("./repo-writer.js")
        return await draftCommit(payload,settings,signal)
      } catch(error) {
        signal.throwIfAborted()
        fallback=true
        notify("warning","Commit writer unavailable. Using a local subject.")
        throw error
      }
    }:undefined,
    onSuccess:message=>{
      update({status:message+(fallback?" · local subject":""),busy:false})
      fallback=false
      notify("success",message)
    },
    onError:error=>{
      update({run:undefined,busy:false,error:true,status:error.message})
      notify("error","Git Auto stopped · "+error.message)
    },
  })
}
export function closeRepoControls() {
  for(const [cwd,value] of Object.entries(current()))if(value.run)stopRepoAuto(cwd)
}
