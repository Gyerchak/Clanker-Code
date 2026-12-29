import { CLANKER_ENGINE } from "../context/identity.js"
import { config, configRevision, saveConfig } from "../context/config"
import { availableSetups } from "../context/setupchoices.js"
import { configuredWorkerRoles, plannedWorkerTree, updateWorkerOption, updateWorkerParent, workerChoice, workerOptions, workerProfilesEnabled, updateWorkerPolicy } from "../context/workerprofiles.js"
import { dialog, DialogPrompt, DialogSelect } from "../ui/dialog"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect } from "solid-js"
import { useLayer } from "../context/keymap"
import { theme } from "../context/theme"
import { isRemoteLinkInput } from "../context/filelinks.js"

function choices() {
  const setups = availableSetups(config)
  const preset = row => ({ title:row.name, value:"setup:" + row.id, category:row.folder })
  return [
    { title:"Off", value:"off", description:"No setup instructions; advanced preferences still apply" },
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

export function openWorkerProfiles({ roles, engine, models = [], modes = [], levels, refresh, privateAllowed }, role) {
  const known = () => [...roles, "general-purpose", "Explore", "Plan"]
  const parentOf = target => plannedWorkerTree(config, known()).find(row => row.role === target)?.parent
  const setParent = (target, parent) => {
    config.workerProfiles = updateWorkerParent(config.workerProfiles, target, parent)
    saveConfig()
  }
  const editAdvanced = target => dialog.push(() => advanced(target), undefined, "large")
  function tree() {
    configRevision()
    const rows = plannedWorkerTree(config, known())
    return <DialogSelect title="Planned worker tree" flatten options={[
      { title:"◆ Main session", value:"defaults", description:"Root and default worker settings" },
      ...rows.map(({ role, branch }) => {
        const options = workerOptions(config, role, engine)
        const name = options.name && options.name !== role ? options.name + " (" + role + ")" : role
        const summary = [options.model || "Adapter model", options.max ? "Max " + options.max : "No cap", options.seat ? "Idle seat" : ""].filter(Boolean).join(" · ")
        return { title:"  " + branch + " " + name, value:"role:" + role, description:summary }
      }),
      { title:"Add role…", value:"add", description:"Create a planned role at the root" },
    ]} onSelect={item => {
      if (item.value === "defaults") return editAdvanced()
      if (item.value !== "add") return editAdvanced(item.value.slice(5))
      dialog.push(() => <DialogPrompt title="New planned role" placeholder="Exact subagent role" onConfirm={value => {
        const name = value.trim().replace(/[\p{Cc}\p{Cf}]/gu, "").slice(0, 128)
        if (!name) return
        if (!rows.some(row => row.role === name)) setParent(name, "")
        dialog.pop()
        editAdvanced(name)
      }}/>)
    }} footer={<text wrapMode="none" truncate>Planned hierarchy only · actual worker parents come from the harness</text>}/>
  }
  function chooseParent(target) {
    const policy = config.workerProfiles ?? {}
    const current = parentOf(target)
    const options = plannedWorkerTree(config, known()).filter(row => updateWorkerParent(policy, target, row.role) !== policy)
    dialog.push(() => <DialogSelect title={"Planned parent · " + target} flatten current={current ? "role:" + current : "root"} options={[
      { title:"◆ Main session", value:"root" },
      ...options.map(row => ({ title:"  " + row.branch + " " + row.role, value:"role:" + row.role })),
    ]} onSelect={item => {
      setParent(target, item.value === "root" ? "" : item.value.slice(5))
      dialog.pop()
    }} footer={<text wrapMode="none" truncate>Only valid parents are offered. The harness still controls actual spawning.</text>}/>, undefined, "large")
  }
  const save = (target, value) => {
    const before = workerProfilesEnabled(config)
    config.workerProfiles = updateWorkerPolicy(config.workerProfiles, target, value)
    saveConfig()
    if (before !== workerProfilesEnabled(config)) refresh()
    dialog.pop()
  }
  const change = (target, field, value) => {
    const before = workerProfilesEnabled(config)
    config.workerProfiles = updateWorkerOption(config.workerProfiles, target, field, value, engine)
    saveConfig()
    if (before !== workerProfilesEnabled(config)) refresh()
  }
  const defaultOption = target => ({ title: target ? "Use default" : "Adapter choice", value: ":inherit" })
  const pickOption = (title, target, field, current, options) => {
    dialog.push(() => <DialogSelect title={title} current={current || ":inherit"} options={[
      defaultOption(target), ...(target ? [{ title:"Let adapter choose", value:":clear" }] : []), ...options,
    ]} onSelect={o => {
      change(target, field, o.value === ":inherit" ? undefined : o.value === ":clear" ? "" : o.value)
      dialog.pop()
    }} />)
  }
  const promptOption = (title, target, field, current) => dialog.push(() => <DialogPrompt title={title}
    value={current == null ? "" : String(current)} placeholder={field === "max" ? "0 = unlimited · blank = inherit" : "Blank = inherit"}
    onConfirm={value => {
      if (field === "max" && value.trim() && !/^\d{1,4}$/.test(value.trim())) return
      change(target, field, value.trim() || undefined)
      dialog.pop()
    }}/>)
  function advanced(target) {
    configRevision()
    const options = workerOptions(config, target, engine)
    const edit = id => {
      if (id === "name") return promptOption("Worker display name", target, "name", options.name)
      if (id === "max") return promptOption("Concurrent workers for this role", target, "max", options.max || "")
      if (id === "model") return pickOption("Worker model", target, "model", options.model,
        [{ title:"Same model as main", value:"same" }, ...models])
      if (id === "effort") return pickOption("Worker reasoning level", target, "effort", options.effort,
        (levels?.(options.model) ?? []).map(value => ({ title:value, value })))
      if (id === "mode") return pickOption("Worker mode", target, "mode", options.mode,
        modes.filter(mode => mode.id !== "fullauto").map(mode => ({ title:mode.name, value:mode.id })))
      if (id === "seat") return change(target, "seat", !options.seat)
      if (id === "setup") return pick(target)
      if (id === "tree") return dialog.push(tree, undefined, "large")
      if (id === "parent") return chooseParent(target)
      if (id === "instructions" && !isRemoteLinkInput() && privateAllowed?.()) {
        return dialog.push(() => <WorkerInstructionsEditor allowed={privateAllowed} text={options.instructions}
          save={value => { change(target, "instructions", value.trim() || undefined); dialog.pop() }}/>)
      }
      if (id === "reset" && target) for (const field of ["name", "model", "effort", "max", "seat", "mode", "instructions"])
        change(target, field, undefined)
    }
    return <DialogSelect title={target ? "Advanced workers · " + target : "Advanced workers · defaults"}
      options={[
        { title:"Planned worker tree…", value:"tree", description:"Browse, create and arrange roles" },
        ...(target ? [{ title:"Planned parent", value:"parent", footer:parentOf(target) || "Main session",
          description:"Where the role belongs in your plan" }] : []),
        { title:"Display name", value:"name", footer:options.name || "Adapter name", description:"Name shown on future worker cards" },
        { title:"Model", value:"model", footer:options.model || "Adapter choice", description:engine ? "Requested when the adapter supports model selection" : "Fixed for eligible new Claude workers" },
        { title:"Reasoning effort", value:"effort", footer:options.effort || "Adapter choice" },
        { title:"Concurrent limit", value:"max", footer:options.max ? String(options.max) : "Unlimited", description:engine ? "Guidance to the native adapter" : "Refuse a launch while this role is full" },
        { title:"Keep an idle seat visible", value:"seat", footer:options.seat ? "On" : "Off", description:"A map card for an available role, without starting a worker" },
        { title:"Mode", value:"mode", footer:modes.find(mode => mode.id === options.mode)?.name || "Adapter choice", description:"Working instructions within the host's permissions" },
        { title:"Setup and working profile", value:"setup", footer:profileSummary(target) },
        { title:"Extra instructions", value:"instructions", disabled:!privateAllowed?.(), footer:options.instructions ? "Configured" : "None", description:"Sent to eligible workers. Edit in the local terminal with Remote off." },
        ...(target ? [{ title:"Reset advanced fields for this role", value:"reset", description:"Use defaults; keep the setup choice" }] : []),
      ]}
      onSelect={o => edit(o.value)}
      footer={<text wrapMode="none" truncate>{engine === CLANKER_ENGINE ? "Clanker-Code has no native delegation" :
        engine ? "Native launch choices and limits depend on the adapter" : "Claude launch choices apply within configured model permissions"}</text>}/>
  }
  function byRole() {
    const overrides = config.workerProfiles?.roles ?? {}
    const types = [...new Set([...Object.keys(overrides), ...configuredWorkerRoles(config), ...roles, "general-purpose", "Explore", "Plan"])]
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
        { title:"Advanced worker settings…", value:"advanced", category:"Advanced", description:"Names, model, effort, mode, concurrent limits and idle seats" },
        ...(!target ? [
          { title:"Set by role…", value:"edit", category:"Advanced", description:"Choose exceptions for specific agents", footer:count ? count + " saved" : "" },
          ...(count ? [{ title:"Only selected roles", value:"roles", category:"Advanced", description:"Other workers get no extra instructions" }] : []),
        ] : []),
      ]}
      onSelect={o => o.value === "edit" ? dialog.push(byRole, undefined, "large") :
        o.value === "more" ? otherSetups() : o.value === "advanced" ? dialog.push(() => advanced(target), undefined, "large") : save(target, o.value)}
      footer={<text wrapMode="none" truncate>{config.subagents === false ? "Delegation is disabled" :
        engine === CLANKER_ENGINE ? "Clanker-Code has no native delegation" :
        engine ? "Native workers need access to the worker_profile tool" : "Applies to new workers · shared instruction files still apply"}</text>}/>
  }
  function pick(target) {
    dialog.push(() => picker(target), undefined, "large")
  }
  pick(role)
}

// Unlike the generic text prompt, this editor never mirrors its contents to paired clients.
function WorkerInstructionsEditor(props) {
  const size = useTerminalDimensions()
  const owner = dialog.top
  let input
  const save = () => { if (!isRemoteLinkInput() && props.allowed()) props.save(input?.plainText ?? "") }
  createEffect(() => { if (!props.allowed() && dialog.top === owner) dialog.pop() })
  useLayer({ priority:101, commands:()=>[], handler:event => {
    if (isRemoteLinkInput()) return true
    if (event.ctrl && (event.name === "s" || event.name === "return")) { save(); return true }
    return false
  } })
  return <box paddingLeft={3} paddingRight={3} paddingBottom={1} gap={1}>
    <text fg={theme.text}>Extra instructions for new workers</text>
    <textarea initialValue={props.text} placeholder="Write the worker's instructions…" wrapMode="word"
      height={Math.max(3, Math.min(20, size().height - 10))}
      ref={r => { input = r; setTimeout(() => !r.isDestroyed && r.focus(), 0) }} />
    <text fg={theme.primary} onMouseUp={save}>Ctrl+S Save · Esc cancel</text>
  </box>
}
