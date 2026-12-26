import { setupOption } from "../context/setup-tools"
import { openToolSetup } from "./tool-setup"
// Manual inspections stay local. Agent inspections require the enabled switch.
import { createSignal, onMount } from "solid-js"
import path from "node:path"
import { realpath } from "node:fs/promises"
import { reaCapabilities, reaStatus, runRea } from "../../tools/rea/index.js"
import { config, configRevision, saveConfig } from "../context/config"
import { reaAnalysis, reaInstructions } from "../context/rea-policy.js"
import { active, tabs } from "../context/tabs"
import { dialog, DialogPrompt, DialogSelect } from "../ui/dialog"
import { toast } from "../ui/toast"

export const reaOn = () => (configRevision(), config.rea?.enabled === true)
const actions = () => reaCapabilities()
const current = () => actions().find(row => row.id === config.rea?.analysis) ?? actions()[0]
const timeout = () => [15,30,60,120].includes(config.rea?.seconds) ? config.rea.seconds : 30
const settings = () => ({ cliPath:config.rea?.cliPath, nodePath:config.rea?.nodePath, timeoutMs:timeout()*1000 })
const inspecting = new Set()
let revision = 0

function save(change) {
  const wasOn = reaOn()
  revision++
  config.rea = { ...config.rea, ...change }
  saveConfig()
  if (!reaOn()) for (const controller of inspecting) controller.abort()
  if (wasOn || reaOn()) for (const tab of tabs()) tab.refreshProfile()
}

export const reaControl = () => ({
  id:"rea", icon:reaOn() ? "◉" : "○", on:reaOn(), label:"REA",
  extra:reaOn() ? " · " + current().id : " · off",
  click:"rea.toggle", right:"rea.settings", action:"Toggle · Right settings",
})

export async function toggleRea() {
  if (reaOn()) return save({ enabled:false })
  const generation = ++revision
  const info = await reaStatus(settings())
  if (generation !== revision) return
  if (!info.available) {
    toast.show({variant:"warning",message:"REA unavailable. Check the CLI and Node paths in /rea."})
    return openRea()
  }
  save({ enabled:true })
  toast.show({variant:"success",message:"REA required for supported workspace files · /rea for settings"})
}

async function inspectFile(id, file, cwd, signal, manual = false) {
  if (!reaOn()) throw new Error("REA is off. Enable it from /rea.")
  const generation = revision
  const target = await realpath(path.resolve(cwd, file))
  if (!manual) {
    const relative = path.relative(await realpath(cwd), target)
    if (path.isAbsolute(relative) || relative === ".." || relative.startsWith(".." + path.sep))
      throw new Error("Choose a file inside this workspace or open /rea manually.")
  }
  if (!reaOn() || generation !== revision) throw new Error("REA settings changed. Restart the inspection.")
  const controller = new AbortController()
  inspecting.add(controller)
  try {
    return await runRea(id, target, { ...settings(), cwd, signal:signal ? AbortSignal.any([controller.signal, signal]) : controller.signal })
  } finally { inspecting.delete(controller) }
}

export function reaTools(session, {tool,z}) {
  // Keep the tool registered so toggling it never restarts a live thread.
  // The bridge and inspectFile both check the live switch before reading.
  return [tool("rea_inspect","Only when REA is enabled, inspect relevant authorized workspace files. Use javascript for JS, api for OpenAPI JSON or GraphQL, artifact for supported packages and media.",
    { file:z.string().min(1), analysis:z.enum(actions().map(item=>item.id)).optional() },
    async ({file,analysis}, extra) => {
      try {
        const result = await inspectFile(analysis ?? reaAnalysis(file, current().id), file, session.store.cwd, extra?.signal)
        return {content:[{type:"text",text:result.output}]}
      } catch (error) {
        return {isError:true,content:[{type:"text",text:error.message}]}
      }
    })]
}

export function openRea() {
  const cwd = active().store.cwd
  dialog.replace(() => <ReaSettings cwd={cwd} />, undefined, "large")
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
        save({ [key]:value.trim() || undefined, enabled:false })
        dialog.pop()
      }} />)
  }
  const items = () => {
    configRevision()
    return [
      { title:"REA", value:"enabled", footer:reaOn()?"on":"off", description:"Always inspect relevant authorized workspace files · reports visible to the agent" },
      { title:"Inspect a file…", value:"run", description:busy() ? "Reading…" : "Review the report locally without sending a prompt" },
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
  return <DialogSelect title="REA · Reverse Engineer Anything" options={items()} filter={false} onSelect={async item => {
    if (item.value==="enabled") return toggleRea()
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
    if (!reaOn()) return toast.error("Turn on REA first")
    const id = current().id
    dialog.push(()=> <DialogPrompt title={"REA · "+id} placeholder="Local file path" onConfirm={async value=>{
      if (!value.trim() || busy()) return
      setBusy(true)
      try {
        const result = await inspectFile(id,value.trim(),props.cwd,undefined,true)
        dialog.pop()
        showReport("REA · "+path.basename(value),result.output + (result.truncated?"\n[Report truncated]":""))
      } catch (error) { toast.error(error) }
      finally { setBusy(false) }
    }} />)
  }} />
}

let showReport
export function registerRea(api, registerToolPart, registerPromptPart, preview) {
  showReport = preview
  api.lifecycle.onDispose(registerToolPart("rea",reaTools))
  api.lifecycle.onDispose(registerPromptPart("rea", context => reaInstructions(config.rea, context?.reaAvailable)))
}
