import path from "node:path"
import { useRenderer } from "@opentui/solid"
import { createSignal, onMount } from "solid-js"
import { copyText } from "../context/clipboard"
import { reaAnimationCapabilities, reaAnimationStatus, runReaAnimation } from "../../tools/rea-animation/index.js"
import { config, configRevision, saveConfig } from "../context/config"
import { reaAnimationInstructions, videoInspection } from "../context/rea-animation-policy.js"
import { setupOption } from "../context/setup-tools"
import { active, tabs } from "../context/tabs"
import { dialog, DialogPrompt, DialogSelect } from "../ui/dialog"
import { toast } from "../ui/toast"
import { openToolSetup } from "./tool-setup"

const actions = reaAnimationCapabilities()
const reports = new WeakMap()
const limits = [60, 120, 180, 300, 600]
const policy = (tab = active()) => (configRevision(), videoInspection(config, tab?.store.sessionID))
const enabled = tab => policy(tab).enabled === true
const current = () => actions.find(a => a.id === config.reaAnimation?.analysis) ?? actions[0]
const timeout = () => limits.includes(config.reaAnimation?.seconds) ? config.reaAnimation.seconds : 180
const settings = () => ({ pythonPath:config.reaAnimation?.pythonPath, timeoutMs:timeout()*1000 })
let revision = 0
let inspections = new AbortController()

function save(change) {
  revision++
  config.reaAnimation = { ...config.reaAnimation, ...change }
  saveConfig()
  if (Object.hasOwn(change,"enabled") && !change.enabled) {
    inspections.abort()
    inspections = new AbortController()
  }
  for (const tab of tabs()) tab.refreshProfile()
}

export const reaAnimationControl = () => ({
  id:"rea-animation", icon:enabled() ? "◉" : "○", on:enabled(), label:"REA-Animation",
  extra:policy().automatic ? " · VideoCreator " + (enabled() ? current().id : "unavailable") : enabled() ? " · " + current().id : " · off",
  click:"rea-animation.toggle", right:"rea-animation.settings", action:"Toggle · Right settings",
})

export function toggleReaAnimation() {
  if (enabled()) return save({ enabled:false })
  return activate(true)
}

async function activate(value) {
  const generation = ++revision
  const info = await reaAnimationStatus(settings())
  if (generation !== revision) return
  if (info.available) return save({ enabled:value })
  toast.show({variant:"warning",message:info.error || "Check the Python runtime or use /setup-tools."})
  openReaAnimation()
}

async function inspect(analysis, file, tab, signal, workspaceOnly = true) {
  const inspection = policy(tab)
  if (!inspection.enabled) throw new Error("REA-Animation is off. Enable it from /rea-animation.")
  const cancellation = signal ? AbortSignal.any([inspections.signal, signal]) : inspections.signal
  const sessionId = tab.store.sessionID
  const result = await runReaAnimation(analysis, file, { ...settings(), guideFps:inspection.guideFps, cwd:tab.store.cwd, workspaceOnly, signal:cancellation })
  cancellation.throwIfAborted()
  if (result.reportDir && !tab.disposed && tab.store.sessionID === sessionId)
    lastReport(tab)[1]({sessionId, path:path.join(result.reportDir,"report.html")})
  return (result.reportDir ? "Report folder · " + result.reportDir + "\n\n" : "") +
    result.output + (result.truncated ? "\n[Report truncated]" : "")
}

// A paired study uses the mode shown at confirmation. A changed switch or
// runtime invalidates that consent even if it is turned back on mid-render.
export function pairedInspection(tab) {
  const initial = policy(tab)
  if(!initial.enabled)return
  const sessionId = tab.store.sessionID
  const generation=revision, mode=current().id
  return {mode,run(file,signal){
    const live = policy(tab)
    if(revision!==generation || tab.store.sessionID!==sessionId || !live.enabled || live.guideFps!==initial.guideFps || current().id!==mode)throw Error("REA-Animation settings changed during the render. Inspect the finished clip from /rea-animation.")
    return inspect(mode,file,tab,signal)
  }}
}

// Register once per session. Both the bridge and inspect check the live switch.
export function reaAnimationTools(session, {tool,z}) {
  return [tool("rea_animation_inspect","Inspect an authorized workspace video with REA-Animation. Omit analysis to use the selected mode.",
    { file:z.string().min(1), analysis:z.enum(actions.map(a=>a.id)).optional() },
    async ({file,analysis}, extra) => {
      try {
        const text = await inspect(analysis ?? current().id, file, session, extra?.signal)
        return {content:[{type:"text",text}]}
      } catch (error) {
        return {isError:true,content:[{type:"text",text:error.message}]}
      }
    })]
}

export function openReaAnimation() {
  const tab = active()
  dialog.replace(() => <AnimationSettings tab={tab} />, undefined, "large")
}

function lastReport(tab) {
  if (!reports.has(tab)) reports.set(tab,createSignal())
  return reports.get(tab)
}

function choosePython() {
  dialog.push(() => <DialogPrompt title="Python runtime" value={config.reaAnimation?.pythonPath ?? ""}
    placeholder="Absolute path · blank to detect automatically" onConfirm={value=>{
      const pythonPath = value.trim()
      if (pythonPath && !path.isAbsolute(pythonPath)) return toast.error("Choose an absolute path")
      save({ pythonPath:pythonPath || undefined, enabled:false })
      dialog.pop()
    }} />)
}

function inspectLocal(tab) {
  if (!enabled(tab)) return toast.error("Turn on REA-Animation first")
  const id = current().id
  const controller = new AbortController()
  const [busy, setBusy] = createSignal(false)
  dialog.push(() => <DialogPrompt title={busy() ? "Inspecting video · Esc to cancel" : "REA-Animation · "+id}
    placeholder="Local video path" onConfirm={async value=>{
      const file = value.trim()
      if (!file || busy()) return
      setBusy(true)
      try {
        const text = await inspect(id, file, tab, controller.signal, false)
        if (controller.signal.aborted) return
        dialog.pop()
        showReport("REA-Animation · "+path.basename(file), text)
      } catch (error) {
        if (!controller.signal.aborted) toast.error(error)
      } finally { setBusy(false) }
    }} />, () => controller.abort())
}

function AnimationSettings(props) {
  const renderer = useRenderer()
  const [last] = lastReport(props.tab)
  const report = () => last()?.sessionId === props.tab.store.sessionID ? last()?.path : undefined
  const [info, setInfo] = createSignal()
  const check = () => reaAnimationStatus(settings()).then(setInfo)
  onMount(() => void check())
  const items = () => {
    configRevision()
    return [
      { title:"REA-Animation", value:"enabled", footer:policy(props.tab).automatic ? (enabled(props.tab)?"VideoCreator":"unavailable") : enabled(props.tab)?"on":"off", description:"Toggle for all sessions" },
      { title:"Use setup default", value:"automatic", footer:config.reaAnimation?.enabled === undefined?"active":"", description:"Only VideoCreator with the local runtime and video inspection workflow" },
      { title:"Inspect a video…", value:"run", description:"Preview a local report without sending a prompt" },
      ...(report() ? [{title:"Copy last report path",value:"copy",description:path.basename(path.dirname(report()))+"/report.html"}] : []),
      { title:"Analysis", value:"analysis", footer:current().id, description:current().description },
      { title:"Time limit", value:"timeout", footer:timeout()+"s", description:"Maximum time per inspection" },
      ...setupOption("rea-animation"),
      { title:"Check installation", value:"check", category:"Runtime",
        description:info()?.error || info()?.pythonPath || "Detecting rea-video…", footer:info()?.version },
      { title:"Python runtime", value:"pythonPath", category:"Runtime", description:config.reaAnimation?.pythonPath || info()?.pythonPath || "Auto-detect" },
      { title:"Setup and analysis modes", value:"help", category:"Runtime", description:"Optional local Python tool · rea-video · /setup-tools" },
    ]
  }
  const modes = actions.map(a=>({value:a.id,title:a.id,description:a.description}))
  return <DialogSelect title="REA-Animation · rea-video" options={items()} filter={false} onSelect={item=>{
    if (item.value==="enabled") return toggleReaAnimation()
    if (item.value==="automatic") return activate(undefined)
    if (item.value==="run") return inspectLocal(props.tab)
    if (item.value==="copy" && report()) {
      if (!copyText(renderer,report())) return toast.error("Clipboard unavailable. Copy the path from the report preview.")
      return toast.show({variant:"success",message:"Report path copied"})
    }
    if (item.value===":setup-tools") return openToolSetup("rea-animation")
    if (item.value==="check") return check()
    if (item.value==="pythonPath") return choosePython()
    if (item.value==="timeout") return save({seconds:limits[(limits.indexOf(timeout())+1)%limits.length]})
    if (item.value==="analysis") return dialog.push(() => <DialogSelect title="REA-Animation analysis" current={current().id}
      options={modes} onSelect={option=>{save({analysis:option.value});dialog.pop()}} />)
    if (item.value==="help") dialog.push(() => <DialogSelect title="REA-Animation · setup" filter={false}
      options={[...modes,
        {title:"Local installation",value:"install",description:"Use /setup-tools or choose a Python runtime with rea-video installed."},
        {title:"Tool access",value:"access",description:"Turning off cancels inspections. Changing Python turns REA-Animation off."}]}
      onSelect={()=>dialog.pop()} />)
  }} />
}

let showReport
export function registerReaAnimation(api, registerToolPart, registerPromptPart, preview) {
  showReport = preview
  api.lifecycle.onDispose(registerToolPart("rea-animation",reaAnimationTools))
  api.lifecycle.onDispose(registerPromptPart("rea-animation", context => reaAnimationInstructions(videoInspection(config, context?.sessionId ?? context?.session?.store.sessionID), context?.reaAnimationAvailable)))
}
