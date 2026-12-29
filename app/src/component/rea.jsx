import { setupOption } from "../context/setup-tools"
import { boxDir, ownSettings } from "../context/box"
import { openToolSetup } from "./tool-setup"
// Manual inspections stay local. Agent inspections require the enabled switch.
import { createSignal, onMount } from "solid-js"
import path from "node:path"
import { realpath } from "node:fs/promises"
import { reaCapabilities, reaStatus, runRea } from "../../tools/rea/index.js"
import { config, configRevision, saveConfig } from "../context/config"
import { presetOption, presetReaSettings } from "../context/setupchoices.js"
import { patchHistoryCommand, patchHistoryControl } from "../context/patch-history"
import { accessFor } from "../context/access.js"
import { downloadFallback, downloadGuidance, reaAnalysis, reaInstructions, projectActions, projectActionState, reportChoices, reportOptions } from "../context/rea-policy.js"
import { active, tabs } from "../context/tabs"
import { dialog, DialogPrompt, DialogSelect } from "../ui/dialog"
import { toast } from "../ui/toast"

const activeId = () => active()?.store.sessionID
export const reaOn = (id = activeId()) => (configRevision(), presetReaSettings(config,id)?.enabled === true)
const actions = () => reaCapabilities()
const current = () => actions().find(row => row.id === config.rea?.analysis) ?? actions()[0]
const timeout = () => [15,30,60,120].includes(config.rea?.seconds) ? config.rea.seconds : 30
const settings = () => ({ ...reportOptions(config.rea), cliPath:config.rea?.cliPath, nodePath:config.rea?.nodePath, timeoutMs:timeout()*1000 })
const inspecting = new Map()
let revision = 0

function save(change,id = activeId()) {
  revision++
  const {enabled,...runtime} = change
  const mix = (id ? config.sessionAgentMix?.[id] : undefined) ?? config.agentMix
  if (typeof enabled==="boolean" && presetOption(config,id,"rea")!==undefined && mix) {
    const updated = {...mix,setupDirty:true,presetRuntime:{...mix.presetRuntime,rea:enabled}}
    if (id) config.sessionAgentMix = {...config.sessionAgentMix,[id]:updated}
    else config.agentMix = updated
  } else if (typeof enabled==="boolean") runtime.enabled = enabled
  if (Object.keys(runtime).length) config.rea = { ...config.rea, ...runtime }
  saveConfig()
  const changedReport = reportChoices.some(row => Object.hasOwn(change,row.key))
  for (const [controller,session] of inspecting) if (changedReport || !reaOn(session)) controller.abort()
  for (const tab of tabs()) tab.refreshProfile()
}

export const reaControl = () => ({
  id:"rea", icon:reaOn() ? "◉" : "○", on:reaOn(), label:"REA",
  extra:reaOn() ? " · " + current().id : " · off",
  click:"rea.toggle", right:"rea.settings", action:"Toggle · Right settings", hint:"File reports, project checks, Patch history and Download fallback",
})

export async function toggleRea(id = activeId()) {
  if (reaOn(id)) return save({ enabled:false },id)
  const generation = ++revision
  const info = await reaStatus(settings())
  if (generation !== revision || activeId()!==id) return
  if (!info.available) {
    toast.show({variant:"warning",message:"REA unavailable. Check the CLI and Node paths in /rea."})
    return openRea()
  }
  save({ enabled:true, needsCheck:false },id)
  toast.show({variant:"success",message:"REA required for supported workspace files · /rea for settings"})
}

async function inspectFile(id, file, cwd, signal, manual = false, session = activeId()) {
  if (!reaOn(session)) throw new Error("REA is off. Enable it from /rea.")
  if (!cwd) throw new Error("Open a workspace before using /rea.")
  const controller = new AbortController()
  inspecting.set(controller,session)
  try {
    // All adapters and the local dialog use the same format detection.
    // The local dialog alone permits a file chosen outside the workspace.
    const analysis = !id || id === "artifact" ? reaAnalysis(file, id ?? current().id) : id
    const target = manual ? await realpath(path.resolve(cwd,file)) : file
    const result = await runRea(analysis, target, { ...settings(), cwd, workspace:manual ? undefined : cwd,
      cache:true, signal:signal ? AbortSignal.any([controller.signal, signal]) : controller.signal })
    if (!reaOn(session) || controller.signal.aborted) throw new Error("REA is off. Enable it from /rea.")
    return result
  } finally { inspecting.delete(controller) }
}

export function reaTools(session, {tool,z}) {
  // Keep the tool registered so toggling it never restarts a live thread.
  // The bridge and inspectFile both check the live switch before reading.
  return [tool("rea_inspect","Only when REA is enabled, inspect relevant authorized workspace files. Omit analysis for automatic source detection. Use javascript for JS/JSX/TypeScript, api for OpenAPI JSON or GraphQL, artifact for supported packages, binaries, PNG/JPEG/PPM, WAVE and SPIR-V.",
    { file:z.string().min(1), analysis:z.enum(actions().map(item=>item.id)).optional() },
    async ({file,analysis}, extra) => {
      try {
        const result = await inspectFile(analysis, file, session.store.cwd, extra?.signal, false, session.store.sessionID)
        return {content:[{type:"text",text:result.output}]}
      } catch (error) {
        return {isError:true,content:[{type:"text",text:error.message}]}
      }
    })]
}

export function openRea() {
  const cwd = active().store.cwd
  const id = activeId()
  dialog.replace(() => <ReaSettings cwd={cwd} sessionId={id} />, undefined, "large")
}

function ProjectChecks(props) {
  function rows() {
    configRevision()
    return projectActionState(config.rea, accessFor(props.tab.store), props.tab.store)
  }
  function options() {
    const checks = rows()
    const all = checks.every(row => row.selected)
    return [
      { title:all ? "Clear selections" : "Select all", value:"all",
        description:"Preferences only. Existing permissions and approvals still apply." },
      ...checks.map(row => ({
        title:row.title, value:row.key, footer:!row.selected ? "off" : row.allowed && reaOn(props.id) && props.available !== false ? "✓ selected" : "✓ paused",
        description:row.blocked || (!reaOn(props.id) ? "Inactive while REA is off" : props.available === false ? "Check the REA runtime" : "Only for separately authorized project work"),
      })),
      { title:"Inspection stays read-only", value:"scope", description:"Never launch the file under inspection. No command runs from this menu." },
    ]
  }
  return <DialogSelect profilePicker title="REA · Project checks" filter={false} options={options()} onSelect={item => {
    if (props.id !== activeId() || props.tab !== active() || item.value === "scope") return
    const values = projectActions(config.rea)
    if (item.value === "all") {
      const next = !Object.values(values).every(Boolean)
      for (const key of Object.keys(values)) values[key] = next
    } else if (Object.hasOwn(values,item.value)) values[item.value] = !values[item.value]
    else return
    save({projectActions:values},props.id)
  }}/>
}

function ReportSettings(props) {
  const options = () => {
    configRevision()
    const values = reportOptions(config.rea)
    return reportChoices.map(({key,title,description}) => ({
      title, value:key, description,
      footer:typeof values[key] === "boolean" ? (values[key] ? "on" : "off") : String(values[key]),
    }))
  }
  return <DialogSelect profilePicker title="REA · Report options" filter={false} options={options()} onSelect={item => {
    if (props.id !== activeId()) return
    const row = reportChoices.find(r => r.key === item.value)
    if (!row) return
    const current = reportOptions(config.rea)[row.key]
    if (typeof current === "boolean") return save({[row.key]:!current},props.id)
    dialog.push(() => <DialogSelect title={row.title} current={String(current)} filter={false}
      options={row.values.map(value=>({value:String(value),title:String(value)}))}
      onSelect={opt=>{
        const choice = row.values.find(value=>String(value)===opt.value)
        if (props.id === activeId() && choice !== undefined) save({[row.key]:choice},props.id)
        dialog.pop()
      }}/>)
  }}/>
}

function ReaSettings(props) {
  const [info, setInfo] = createSignal()
  const [busy, setBusy] = createSignal(false)
  const check = () => reaStatus(settings()).then(setInfo)
  onMount(() => void check())
  function choosePath(key, title) {
    dialog.push(() => <DialogPrompt title={title} value={config.rea?.[key] ?? ""} placeholder="Absolute path · blank to detect automatically"
      onConfirm={value => {
        if (value.trim() && !path.isAbsolute(value.trim())) return toast.error("Choose an absolute path")
        const next = value.trim() || undefined
        if (next !== config.rea?.[key]) save({ [key]:next, enabled:false, needsCheck:true },props.sessionId)
        dialog.pop()
      }} />)
  }
  const tab = active()
  const items = () => {
    configRevision()
    const checks = projectActionState(config.rea, accessFor(tab.store), tab.store)
    const selected = checks.filter(row=>row.selected).length
    const available = reaOn(props.sessionId) && info()?.available !== false ? checks.filter(row=>row.allowed).length : 0
    return [
      { title:"REA", value:"enabled", footer:reaOn(props.sessionId)?"on":"off", description:config.rea?.needsCheck ? "Runtime changed · enable to verify it for all profiles" :
        presetOption(config,props.sessionId,"rea")!==undefined ? "Preset override for this profile · reports visible to the agent" :
        boxDir && ownSettings() ? "Box settings · reports visible to the agent" : "Shared setting · reports visible to the agent" },
      { title:"Patch history", value:"patch-history", footer:patchHistoryControl({sessionID:props.sessionId}).on?"on":"off",
        description:"Check previous fixes when a bug returns. Works even with file inspection off." },
      { title:"Download fallback", value:"downloadFallback", footer:downloadFallback(config.rea)?"on":"off",
        description:"For requested downloads, check official cross-posts before answering. Requires web and download access." },
      { title:"Project checks…", value:"checks", footer:selected+" / "+checks.length,
        description:available+" active preferences · source, builds, CI, app, simulations, tests and installer checks" },
      { title:"Report options…", value:"report", footer:reportOptions(config.rea).detail,
        description:"Report detail, JavaScript analysis, node budget and format fallback" },
      { title:"Inspect a file…", value:"run", description:busy() ? "Reading…" : "Local report · Artifact detects source files automatically" },
      { title:"Analysis", value:"analysis", footer:current().id, description:current().description },
      { title:"Time limit", value:"timeout", footer:timeout()+"s", description:"Maximum time per inspection" },
      ...setupOption("rea"),
      { title:"Check installation", value:"check", category:"Runtime",
        description:info()?.error || info()?.cliPath || "Detecting REA…", footer:info()?.version },
      { title:"REA CLI", value:"cliPath", category:"Runtime", description:config.rea?.cliPath || "Auto-detect rea.mjs" },
      { title:"Node runtime", value:"nodePath", category:"Runtime", description:config.rea?.nodePath || info()?.nodePath || "Auto-detect" },
      { title:"Setup and supported files", value:"help", category:"Runtime", description:"Optional rea-agents package · local reports" },
    ]
  }
  return <DialogSelect profilePicker title="REA · Reverse Engineer Anything" options={items()} filter={false} onSelect={async item => {
    if (props.sessionId!==activeId())return
    if (item.value==="checks") return dialog.push(()=><ProjectChecks tab={tab} id={props.sessionId} available={info()?.available}/>,undefined,"large")
    if (item.value==="report") return dialog.push(()=><ReportSettings id={props.sessionId}/>,undefined,"large")
    if (item.value==="patch-history")return patchHistoryCommand.run()
    if (item.value==="enabled") return toggleRea(props.sessionId)
    if (item.value==="downloadFallback") return save({downloadFallback:!downloadFallback(config.rea)},props.sessionId)
    if (item.value===":setup-tools") return openToolSetup("rea")
    if (item.value==="check") return check()
    if (item.value==="cliPath" || item.value==="nodePath") return choosePath(item.value,item.title)
    if (item.value==="timeout") return save({seconds:({15:30,30:60,60:120,120:15})[timeout()]})
    if (item.value==="analysis") return dialog.push(() => <DialogSelect title="REA analysis" current={current().id}
      options={actions().map(a=>({value:a.id,title:a.id,description:a.description}))}
      onSelect={option=>{save({analysis:option.value});dialog.pop()}} />)
    if (item.value==="help") return dialog.push(() => <DialogSelect title="REA · setup" filter={false}
      options={[...actions().map(a=>({title:a.id,value:a.id,description:a.description})),
        {title:"Install in your local tools folder",value:"install",description:"See docs/rea.md for npm commands and Node versions."},
        {title:"Tool access",value:"access",description:"Off blocks queued inspections. Changing a runtime path turns REA off."}]}
      onSelect={()=>dialog.pop()} />)
    if (item.value!=="run" || busy()) return
    if (!reaOn(props.sessionId)) return toast.error("Turn on REA first")
    const id = current().id
    dialog.push(()=> <DialogPrompt title={"REA · "+id} placeholder="Local file path" onConfirm={async value=>{
      if (!value.trim() || busy()) return
      setBusy(true)
      try {
        const result = await inspectFile(id,value.trim(),props.cwd,undefined,true,props.sessionId)
        dialog.pop()
        showReport("REA · "+result.id+" · "+path.basename(value),result.output + (result.truncated?"\n[Report truncated]":"") + (result.cached?"\n[Unchanged file · previous report]":""))
      } catch (error) { toast.error(error) }
      finally { setBusy(false) }
    }} />)
  }} />
}

let showReport
export function registerRea(api, registerToolPart, registerPromptPart, preview) {
  showReport = preview
  api.lifecycle.onDispose(registerToolPart("rea",reaTools))
  // An ordinary profile part, separate from the repeated local inspection reminders.
  api.lifecycle.onDispose(registerPromptPart("rea-download", context => {
    const access = accessFor(context?.session?.store)
    return downloadGuidance(config.rea, access.web && access.downloads)
  }))
  api.lifecycle.onDispose(registerPromptPart("rea", context => {
    const id = context?.sessionId ?? context?.session?.store?.sessionID
    const store = context?.session?.store ?? tabs().find(tab=>tab.store.sessionID===id)?.store
    return reaInstructions(presetReaSettings(config,id),context?.reaAvailable,accessFor(store),store)
  }))
}
