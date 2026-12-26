import { config, configRevision, saveConfig } from "../context/config"
import { availableSetups } from "../context/setupchoices.js"
import { workerChoice, workerProfilesEnabled, updateWorkerPolicy } from "../context/workerprofiles.js"
import { dialog, DialogPrompt, DialogSelect } from "../ui/dialog"

function choices() {
  const setups = availableSetups(config)
  const preset = row => ({ title:row.name, value:"setup:" + row.id, category:row.folder })
  return [
    { title:"Off", value:"off", description:"No extra worker instructions" },
    { title:"Same as orchestrator", value:"inherit", description:"Use this session’s current working profile" },
    { title:"Automatic", value:"auto", description:"Match each task to a setup locally" },
    { title:"Live", value:"live", description:"Use your unsaved working profile" },
    ...setups.filter(row => ["build","video"].includes(row.id)).map(preset),
    ...setups.filter(row => !["build","video","clean"].includes(row.id)).map(preset),
  ]
}

export function profileSummary(role) {
  configRevision()
  const choice = workerChoice(config, role)
  return choices().find(row => row.value === choice)?.title ?? (choice === "roles" ? "By role" : "Missing setup")
}

export function openWorkerProfiles({ roles, engine, refresh }, role) {
  const save = (target, value) => {
    const before = workerProfilesEnabled(config)
    config.workerProfiles = updateWorkerPolicy(config.workerProfiles, target, value)
    saveConfig()
    if (before !== workerProfilesEnabled(config)) refresh()
    dialog.pop()
  }
  function byRole() {
    const overrides = config.workerProfiles?.roles ?? {}
    const types = [...new Set([...Object.keys(overrides), ...roles, "general-purpose", "Explore", "Plan"])]
    return <DialogSelect title="Worker roles · future assignments" options={[
      { title:"Add role…", value:"", description:"Exact subagent type or native role" },
      ...types.filter(Boolean).map(type => ({ title:type, value:type,
        footer:Object.hasOwn(overrides, type) ? profileSummary(type) : "Default" })),
    ]} onSelect={o => o.value ? pick(o.value) : dialog.push(() => <DialogPrompt title="Role name" onConfirm={text => {
      if (!text.trim()) return
      dialog.pop()
      pick(text.trim().slice(0,128))
    }}/>)}/>
  }
  function picker(target) {
    const policy = config.workerProfiles ?? {}
    const count = Object.keys(policy.roles ?? {}).length
    const current = target && !Object.hasOwn(policy.roles ?? {}, target) ? "reset" : workerChoice(config, target)
    const options = choices()
    const more = options.filter(row => row.value.startsWith("setup:") && !["setup:build","setup:video"].includes(row.value))
    const basic = options.filter(row => !more.includes(row) || row.value === current)
    const otherSetups = () => dialog.push(() => <DialogSelect title="More worker setups" current={current}
      options={more} onSelect={o => { dialog.pop(); save(target, o.value) }}/>, undefined, "large")
    return <DialogSelect title={target ? "Future workers · " + target : "Subagent profiles · all sessions"}
      current={current}
      options={[
        ...(target ? [{ title:"Use default", value:"reset", footer:profileSummary() }] : []),
        ...basic.map(row => ({ ...row, category:"Working profile" })),
        { title:"More setups…", value:"more", category:"Working profile", description:"Saved profiles and specialist presets" },
        ...(!target ? [
          { title:"Set by role…", value:"edit", category:"Advanced", description:"Choose exceptions for specific agents", footer:count ? count + " saved" : "" },
          ...(count ? [{ title:"Only selected roles", value:"roles", category:"Advanced", description:"Other workers get no extra instructions" }] : []),
        ] : []),
      ]}
      onSelect={o => o.value === "edit" ? dialog.push(byRole, undefined, "large") :
        o.value === "more" ? otherSetups() : save(target, o.value)}
      footer={<text wrapMode="none" truncate>{config.subagents === false ? "Delegation is disabled" :
        engine === "acode" ? "Acode has no native delegation" :
        engine ? "Native workers need access to the worker_profile tool" : "Applies to new workers · shared instruction files still apply"}</text>}/>
  }
  function pick(target) {
    dialog.push(() => picker(target), undefined, "large")
  }
  pick(role)
}
