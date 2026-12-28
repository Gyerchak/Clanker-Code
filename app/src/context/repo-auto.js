// Scheduling stays local. Persist only the fingerprint, never plans or remote URLs.
import {createHash} from "node:crypto"
import {aheadOfRemote, planLocalRepos, RepoWait, planRepos, prepareRelease, repoBusy, runRepos, versionAtHead} from "./repo-actions.js"

export function autoScope({folder,repos}) {
  const targets=repos.map(r=>[r.dir,r.checkout,r.branch,r.local,r.remote,r.url,r.fetchUrl,r.source,r.build,r.scripts,r.exporter,r.mirrorOf])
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
  const names=repos.flatMap(r=>r.commitFiles ?? r.files)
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
export function repoAutoTask({folder,remote,scope,trigger,action,minutes,generateMessage,initialPlan,
  shouldRun=()=>true,progress=()=>{},onSuccess=()=>{},onWait=()=>{}},signal) {
  const local=action==="commit"
  if(!folder || (!local && !remote) || !scope || !["change","timer","version"].includes(trigger) ||
    !["commit","push","release"].includes(action) || (trigger==="timer" && (!Number.isInteger(minutes) || minutes<1 || minutes>1440)))
    throw Error("Review the Auto destination, action and schedule.")
  const interval=trigger==="timer"?minutes*60000:0
  const states=new Map()
  const review=()=>{throw Error("Repositories, branches, build scripts or destinations changed. Review Auto again.")}
  const scan=()=>local ? planLocalRepos(folder) : planRepos(folder,false,remote)
  async function initialize(now) {
    const plan=initialPlan ?? await scan()
    if(plan.folder!==folder || !plan.repos.length || autoScope(plan)!==scope || !!plan.local!==local)review()
    for(const repo of plan.repos) {
      if(repo.mirrorOf)continue
      const baseline={...repo}
      if(trigger==="version")baseline.atHead=await versionAtHead(repo.dir)
      states.set(repo.dir,{baseline,due:now+interval,scope:autoScope({folder,repos:[repo]})})
      if(repo.waiting)onWait(repo.waiting)
    }
  }
  async function processGroup(plan,repo,state,now) {
    const old=state.baseline
    if(repo.waiting) {
      state.previous=undefined
      return onWait(repo.waiting)
    }
    const group=plan.repos.filter(r=>r.dir===repo.dir || r.mirrorOf===repo.dir)
    let tag
    if(trigger==="version") {
      repo.atHead=await versionAtHead(repo.dir)
      if(repo.versioned && newer(repo.current,old.current))tag="v"+repo.current
      else if(newer(repo.atHead,old.atHead))tag=repo.atHead
    }
    if(local && trigger==="change")
      repo.commitFiles=repo.files.filter(name=>old.stamps.get(name)!==repo.stamps.get(name))
    const triggered=trigger==="version" ? !!tag : trigger==="timer" || old.stamp!==repo.stamp || old.head!==repo.head
    if(!triggered || (!(repo.commitFiles ?? repo.files).length && (local || (!tag && !await aheadOfRemote(repo))))) {
      state.previous=undefined
      state.baseline=repo
      state.due=now+interval
      return
    }
    const key=JSON.stringify(group.map(r=>[r.dir,r.stamp,r.head,r.current,r.atHead]))
    if(state.previous!==key) {
      state.previous=key
      return onWait("Waiting for a second stable Git check.")
    }
    const release=action==="release"
    if(release)for(const item of group) {
      await prepareRelease(item,tag)
      if(item.mirrorOf && repo.tag!==item.tag)throw Error("Review the public export version before releasing.")
    }
    if(signal.aborted || !shouldRun() || repoBusy())return onWait("Waiting for Git or the workspace to be idle.")
    try {
      const summary=await runRepos({...plan,repos:group,release},async()=>{
        const message=await commitMessage(group,action,generateMessage,signal)
        signal.throwIfAborted()
        if(!shouldRun())throw new RepoWait("Waiting for the workspace to be idle.")
        return message
      },progress,{signal,local})
      // Never adopt edits from an unreviewed snapshot taken after publishing.
      // Keep untouched initial files pending until their own content changes.
      const stamps=new Map(repo.stamps)
      for(const name of repo.commitFiles ?? repo.files)stamps.delete(name)
      state.baseline={stamp:null,head:repo.head,stamps,current:repo.current,atHead:repo.tag ?? repo.atHead}
      state.due=now+interval
      if(!signal.aborted)onSuccess(summary)
    } catch(error) {
      if(!(error instanceof RepoWait))throw error
      onWait(error.message)
    } finally {
      state.previous=undefined
    }
  }
  return async now=>{
    if(signal.aborted)return
    if(!states.size)return initialize(now)
    if(!shouldRun() || repoBusy())return onWait("Waiting for Git or the workspace to be idle.")
    if(![...states.values()].some(state=>now>=state.due))return
    const plan=await scan()
    if(local) {
      // Only reviewed paths may resume. Never add newly discovered checkouts.
      plan.repos=plan.repos.filter(repo=>states.has(repo.dir))
      const seen=new Set(plan.repos.map(r=>r.dir))
      for(const [dir,state] of states)if(!seen.has(dir)) {
        state.previous=undefined
        onWait("Waiting for a reviewed checkout to be ready.")
      }
      for(const repo of plan.repos) {
        const state=states.get(repo.dir)
        if(autoScope({folder,repos:[repo]})!==state.scope)review()
      }
    } else if(autoScope(plan)!==scope)review()
    for(const repo of plan.repos) {
      if(signal.aborted)return
      const state=states.get(repo.dir)
      if(state && now>=state.due)await processGroup(plan,repo,state,now)
    }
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
