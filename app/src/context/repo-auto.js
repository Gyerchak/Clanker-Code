// Scheduling stays local. Persist only the fingerprint, never plans or remote URLs.
import {createHash} from "node:crypto"
import {aheadOfRemote, planRepos, prepareRelease, repoBusy, runRepos, versionAtHead} from "./repo-actions.js"

export function autoScope({folder,repos}) {
  const targets=repos.map(r=>[r.dir,r.checkout,r.branch,r.remote,r.url,r.fetchUrl,r.source,r.build,r.scripts,r.exporter,r.mirrorOf])
  return createHash("sha256").update(JSON.stringify([folder,targets])).digest("hex")
}

function newer(version,old) {
  if(!/^v?\d+\.\d+\.\d+$/.test(version))return false
  if(!old)return true
  if(typeof old!=="string")return false
  const parts=old.replace(/^v/,"").split(".")
  for(const [index,n] of version.replace(/^v/,"").split(".").entries()) {
    if(Number(n)!==Number(parts[index]))return Number(n)>Number(parts[index])
  }
  return false
}

async function commitMessage(repos,action,generateMessage,signal) {
  const names=repos.flatMap(r=>r.files)
  const fallback=action==="release" ? "Publish release" : "Update "+names.length+(names.length===1?" file":" files")
  if(!generateMessage || (!names.length && action!=="release"))return fallback
  try {
    const payload={action,count:names.length,files:names.slice(0,80).map(file=>file.slice(0,200))}
    const result=await generateMessage(payload,signal)
    if(typeof result==="string" && result.trim() && result.length<=200 && !/[\x00-\x1f\x7f]/.test(result))return result.trim()
  } catch {
    signal.throwIfAborted()
  }
  return fallback
}

// Keep the clock separate so polling and publication can be tested without real timers.
export function repoAutoTask({folder,remote,scope,trigger,action,minutes,generateMessage,
  shouldRun=()=>true,progress=()=>{},onSuccess=()=>{}},signal) {
  if(!folder || !remote || !scope || !["change","timer","version"].includes(trigger) ||
    !["commit","push","release"].includes(action) || (trigger==="timer" && (!Number.isInteger(minutes) || minutes<1 || minutes>1440)))
    throw Error("Review the Auto destination, action and schedule.")
  const interval=trigger==="timer"?minutes*60000:0
  let baseline,previous,due=0
  async function snapshot() {
    const plan=await planRepos(folder,false,remote)
    if(autoScope(plan)!==scope)throw Error("Repositories, branches, build scripts or destinations changed. Review Auto again.")
    if(trigger==="version")for(const repo of plan.repos)repo.atHead=await versionAtHead(repo.dir)
    return plan
  }
  return async now=>{
    if(signal.aborted || repoBusy() || now<due || (baseline && !shouldRun()))return
    const plan=await snapshot()
    if(!baseline) {
      baseline=plan.repos
      due=now+interval
      return
    }
    const selected=new Map()
    for(const [index,repo] of plan.repos.entries()) {
      if(repo.mirrorOf)continue
      const old=baseline[index]
      let tag
      if(trigger==="version") {
        if(repo.versioned && newer(repo.current,old.current))tag="v"+repo.current
        else if(newer(repo.atHead,old.atHead))tag=repo.atHead
        else continue
      } else if(trigger==="change" && old.stamp===repo.stamp && old.head===repo.head)continue
      if(!repo.files.length && (action==="commit" || (!tag && !await aheadOfRemote(repo))))continue
      selected.set(repo.dir,tag)
    }
    if(!selected.size) {
      previous=undefined
      baseline=plan.repos
      due=now+interval
      return
    }
    plan.repos=plan.repos.filter(r=>selected.has(r.mirrorOf || r.dir))
    const key=JSON.stringify(plan.repos.map(r=>[r.dir,r.stamp,r.head,r.current,r.atHead]))
    if(previous!==key) {
      previous=key
      return
    }
    if(action==="release") {
      plan.release=true
      for(const repo of plan.repos) {
        await prepareRelease(repo,selected.get(repo.mirrorOf || repo.dir))
        if(repo.mirrorOf && plan.repos.find(r=>r.dir===repo.mirrorOf).tag!==repo.tag)
          throw Error("Review the public export version before releasing.")
      }
    }
    if(signal.aborted || !shouldRun() || repoBusy())return
    const summary=await runRepos(plan,async()=>{
      const message=await commitMessage(plan.repos,action,generateMessage,signal)
      signal.throwIfAborted()
      if(!shouldRun())throw Error("Workspace became busy. Review Auto again.")
      return message
    },progress,{signal,local:action==="commit"})
    previous=undefined
    due=now+interval
    if(signal.aborted)return
    onSuccess(summary)
    baseline=(await snapshot()).repos
  }
}

export function startRepoAuto(options) {
  const controller=new AbortController()
  const {signal}=controller
  let timer
  const stop=()=>{
    controller.abort()
    clearTimeout(timer)
  }
  function fail(error) {
    if(signal.aborted)return
    stop()
    options.onError?.(error)
  }
  try {
    const tick=repoAutoTask(options,signal)
    async function poll() {
      try {
        await tick(Date.now())
        if(!signal.aborted)timer=setTimeout(poll,5000).unref?.()
      } catch(error) { fail(error) }
    }
    void poll()
  } catch(error) { fail(error) }
  return stop
}
