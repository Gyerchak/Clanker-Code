// This scheduler has no provider or package-manager imports. Only a separate,
// explicitly armed chat can receive an update request from the UI.
export const updateModes = ["manual","task","auto"]
export const autoInterval = 6 * 60 * 60 * 1000
export const updateMode = value => updateModes.includes(value) ? value : "manual"

export function eligibleUpdates(rows) {
  return rows.filter(r=>r.status==="available" && r.installed && r.latest && !r.latest.includes("-") &&
    /^[\w@./+-]{1,120}$/.test(r.id) && [r.installed,r.latest].every(v=>/^[\dv][\w.+-]{0,62}$/.test(v)))
}
export const updateKey = row => [row.id,row.installed,row.latest].join("@")

export function maintenancePrompt(rows,source) {
  const available=eligibleUpdates(rows)
  if (!available.length) return ""
  return [
    "Review and apply these compatible integration updates for Clanker-Code.",
    ...available.map(row=>"- "+row.id+" · "+row.installed+" → "+row.latest),
    "Check the current installation, original package manager, official release notes, OS and architecture before making changes. Only update named, installed components from verified official sources. Preserve all accounts, settings, sessions and user projects.",
    source ? "Adapt integrations only in the current Clanker-Code source checkout. Respect existing pins and local changes. Test affected harnesses and tools in isolation and rebuild. Never publish without an explicit request."
      : "This chat is outside a Clanker-Code source checkout. Do not edit the current project or replace a running installation. For source changes, report the exact compatibility change needed.",
    "Respect access settings. Do not run downloaded scripts or inspections as executables. Ask before elevation, system changes, installs over 500 MB, downloads over 5 GB, paid actions, sign-in or license gates. Skip already current versions and report unsupported or blocked updates separately.",
  ].join("\n")
}

export function readyForMaintenance(session) {
  const s=session?.store, draft=session?.draft
  return !!(s?.sessionID && !session.disposed && s.ready && !s.booting && s.status==="idle" &&
    !s.pause && !s.permissionBlocked && !s.authRequired && !s.fatal && !s.child && !s.revert &&
    !draft?.text && !draft?.pendingAttachments && !draft?.pastes?.size && !draft?.attachments?.size &&
    !session.waitingItems?.().length)
}

export function updateScheduler({ readMode, inspect, report, failed, now=Date.now }) {
  const completed=new WeakMap()
  let running, queued, refreshed=0, stopped=false, generation=0
  function cancel(){
    generation++
    queued=undefined
    refreshed=0
    running?.controller.abort()
    running=undefined
  }
  async function check(session,reason="manual"){
    if(stopped || !session || session.disposed)return
    if(running) {
      // Concurrent completion events share one scan. If the origin changed,
      // run a trailing check in the new chat's own access scope.
      if(reason!=="auto" || session!==running.session)queued={session,reason}
      return running.promise
    }
    const turn=++generation
    const controller=new AbortController()
    const promise=Promise.resolve().then(()=>inspect(session,controller.signal,reason)).then(rows=>{
      if(turn!==generation || stopped || session.disposed)return
      refreshed=now()
      report(rows,session,reason)
      return rows
    }).catch(error=>{
      if(turn===generation && !stopped && !controller.signal.aborted)failed(error)
    }).finally(()=>{
      if(turn!==generation)return
      running=undefined
      const next=queued
      queued=undefined
      if(next)void check(next.session,next.reason)
    })
    running={session,controller,promise}
    return promise
  }
  function event({type,session,id}){
    if(type!=="prompt.completed" || !id || !session || session.disposed || stopped)return
    if(completed.get(session)===id)return
    completed.set(session,id)
    if(readMode()==="task")return check(session,"task")
    if(readMode()==="auto" && (!refreshed || now()-refreshed>=autoInterval))return check(session,"auto")
  }
  function tick(session){
    if(!stopped && readMode()==="auto" && (!refreshed || now()-refreshed>=autoInterval))return check(session,"auto")
  }
  return {check,event,tick,cancel,dispose(){stopped=true;cancel()}}
}
