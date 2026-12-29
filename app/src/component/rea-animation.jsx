import path from "node:path"
import { useRenderer } from "@opentui/solid"
import { createSignal, onMount } from "solid-js"
import { copyText } from "../context/clipboard"
import { reaAnimationCapabilities, reaAnimationStatus, runReaAnimation } from "../../tools/rea-animation/index.js"
import { localFeatures, mediaFields, mediaGroups, mediaOptions, parseMediaValue, savedMediaOptions } from "../../tools/rea-animation/options.js"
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
const settings = () => ({ ...savedMediaOptions(config.reaAnimation), pythonPath:config.reaAnimation?.pythonPath, timeoutMs:timeout()*1000 })
let revision = 0
let inspections = new AbortController()

function save(change) {
  revision++
  config.reaAnimation = { ...config.reaAnimation, ...change }
  saveConfig()
  if ((Object.hasOwn(change,"enabled") && !change.enabled) || localFeatures.some(key => change[key] === false)) {
    inspections.abort()
    inspections = new AbortController()
  }
  for (const tab of tabs()) tab.refreshProfile()
}

export const reaAnimationControl = () => ({
  id:"rea-animation", icon:enabled() ? "◉" : "○", on:enabled(), label:"REA-Media",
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
  if (!inspection.enabled) throw new Error("REA-Media is off. Enable it from /rea-media.")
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
    if(revision!==generation || tab.store.sessionID!==sessionId || !live.enabled || live.guideFps!==initial.guideFps || current().id!==mode)throw Error("REA-Media settings changed during the render. Inspect the finished clip from /rea-media.")
    return inspect(mode,file,tab,signal)
  }}
}

// Register once per session. Both the bridge and inspect check the live switch.
export function reaAnimationTools(session, {tool,z}) {
  return [tool("rea_animation_inspect","Inspect a workspace video with the selected REA-Media options. Omit analysis for the current mode. Report skipped local features and verify estimated cuts.",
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
  if (!enabled(tab)) return toast.error("Turn on REA-Media first")
  const id = current().id
  const controller = new AbortController()
  const [busy, setBusy] = createSignal(false)
  dialog.push(() => <DialogPrompt title={busy() ? "Inspecting video · Esc to cancel" : "REA-Media · "+id}
    placeholder="Local video path" onConfirm={async value=>{
      const file = value.trim()
      if (!file || busy()) return
      setBusy(true)
      try {
        const text = await inspect(id, file, tab, controller.signal, false)
        if (controller.signal.aborted) return
        dialog.pop()
        showReport("REA-Media · "+path.basename(file), text)
      } catch (error) {
        if (!controller.signal.aborted) toast.error(error)
      } finally { setBusy(false) }
    }} />, () => controller.abort())
}

function dependency(key, saved, status) {
  if (!["ocr","asr","speakers","stems"].includes(key)) return
  if (status?.available === false) return "Check the Python runtime."
  if (!status?.features) return
  if (!status.features[key]) return "Missing " + ({ocr:"RapidOCR",asr:"sherpa-onnx",speakers:"sherpa-onnx",stems:"ONNX Runtime"})[key] + "."
  const variant = key==="asr" || key==="ocr" ? key+"."+saved[key+"Lang"] : key
  if (!status.models?.[variant]) return "Local model files missing for " + variant + "."
}

function MediaFields(props) {
  const values = () => (configRevision(), savedMediaOptions(config.reaAnimation))
  function update(key,value) {
    if (active() !== props.tab || props.tab.store.sessionID !== props.id) return false
    try {
      const checked = mediaOptions({[key]:value})
      save({[key]:checked[key]})
      return true
    } catch (error) {
      toast.error(error.message)
      return false
    }
  }
  function options() {
    const saved = values()
    const rows = mediaFields.filter(field => field.group === props.group).map(field => {
      const value = saved[field.key]
      const missing = dependency(field.key,saved,props.status)
      let footer = Array.isArray(value) ? (value.length ? value.length+" frames" : "off") : String(value)
      if (typeof value === "boolean") footer = value ? (missing ? "✓ needs setup" : "✓ on") : "off"
      if (field.choices) footer = field.choices.find(([id])=>id===value)?.[1] ?? footer
      return { title:field.title, value:field.key, footer,
        description:missing ? missing+" Available after setup." : field.hint }
    })
    return rows
  }
  function choose(item) {
    const field = mediaFields.find(f=>f.key===item.value)
    if (!field || active() !== props.tab) return
    const value = values()[field.key]
    if (typeof value === "boolean") return update(field.key,!value)
    if (field.choices) return dialog.push(() => <DialogSelect title={field.title} current={value}
      filter={field.choices.length>8} options={field.choices.map(([id,title])=>({value:id,title}))}
      onSelect={row=>{if (update(field.key,row.value)) dialog.pop()}}/>,undefined,"large")
    dialog.push(() => <DialogPrompt title={field.title}
      value={Array.isArray(value) ? value.join(", ") : String(value)} placeholder={field.hint}
      onConfirm={raw=>{
        try {
          if (update(field.key,parseMediaValue(field,raw))) dialog.pop()
        } catch (error) { toast.error(error.message) }
      }}/>)
  }
  return <DialogSelect profilePicker title={"REA-Media · "+props.title} filter={false} options={options()} onSelect={choose}/>
}

function AnimationSettings(props) {
  const id = props.tab.store.sessionID
  const renderer = useRenderer()
  const [last] = lastReport(props.tab)
  const report = () => last()?.sessionId === props.tab.store.sessionID ? last()?.path : undefined
  const [info, setInfo] = createSignal()
  const check = () => reaAnimationStatus(settings()).then(setInfo)
  onMount(() => void check())
  const items = () => {
    configRevision()
    const saved = savedMediaOptions(config.reaAnimation)
    const n = localFeatures.filter(key=>saved[key]).length
    const missing = localFeatures.filter(key=>saved[key] && dependency(key,saved,info())).length
    return [
      { title:"REA-Media", value:"enabled", footer:policy(props.tab).automatic ? (enabled(props.tab)?"VideoCreator":"unavailable") : enabled(props.tab)?"on":"off", description:"Toggle for all sessions" },
      { title:"Use setup default", value:"automatic", footer:config.reaAnimation?.enabled === undefined?"active":"", description:"Only VideoCreator with the local runtime and video inspection workflow" },
      { title:"Inspect a video…", value:"run", description:"Preview a local report without sending a prompt" },
      ...(report() ? [{title:"Copy last report path",value:"copy",description:path.basename(path.dirname(report()))+"/report.html"}] : []),
      { title:"Analysis", value:"analysis", footer:current().id, description:current().description },
      { title:"Time limit", value:"timeout", footer:timeout()+"s", description:"Maximum time per inspection" },
      ...mediaGroups.map(([value,title,hint]) => ({
        title:title+"…", value, category:"Local options",
        footer:value==="shots" ? saved.minShotSeconds+" s" : value==="output" ? saved.lang :
          missing ? missing+" need setup" : "local",
        description:(current().id !== "breakdown" && (current().id === "probe" || value !== "shots")) ? "Applies in Breakdown mode" : hint,
      })),
      { title:n === localFeatures.length ? "Clear local extras" : "Select all local extras", value:"extras",
        category:"Local options", footer:n+" / "+localFeatures.length,
        description:"Keep detection settings and languages. Optional models must already be installed." },
      ...(missing && config.reaAnimation?.enabled === true
        ? [{ title:"Set up missing tools…", value:":setup-tools", footer:"/setup-tools", category:"Tools",
             description:"Review missing packages and model files for selected features" }]
        : setupOption("rea-animation")),
      { title:"Check installation", value:"check", category:"Runtime",
        description:info()?.error || info()?.pythonPath || "Detecting rea-video…", footer:info()?.version },
      { title:"Python runtime", value:"pythonPath", category:"Runtime", description:config.reaAnimation?.pythonPath || info()?.pythonPath || "Auto-detect" },
      { title:"Setup and analysis modes", value:"help", category:"Runtime", description:"Optional local Python tool · rea-video · /setup-tools" },
    ]
  }
  const modes = actions.map(a=>({value:a.id,title:a.id,description:a.description}))
  return <DialogSelect title="REA-Media · rea-video" options={items()} filter={false} onSelect={item=>{
    if (active() !== props.tab || props.tab.store.sessionID !== id) return
    const group = mediaGroups.find(([key])=>key===item.value)
    if (group) return dialog.push(()=><MediaFields tab={props.tab} id={id} group={group[0]} title={group[1]}
      status={info()}/>,undefined,"large")
    if (item.value==="extras") {
      const saved = savedMediaOptions(config.reaAnimation)
      const next = !localFeatures.every(key=>saved[key])
      return save(Object.fromEntries(localFeatures.map(key=>[key,next])))
    }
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
    if (item.value==="analysis") return dialog.push(() => <DialogSelect title="REA-Media analysis" current={current().id}
      options={modes} onSelect={option=>{save({analysis:option.value});dialog.pop()}} />)
    if (item.value==="help") dialog.push(() => <DialogSelect title="REA-Media · setup" filter={false}
      options={[...modes,
        {title:"Local installation",value:"install",description:"Use /setup-tools or choose a Python runtime with rea-video installed."},
        {title:"Local text and sound",value:"models",description:"Setup checks file presence. Missing packages or weights are listed on the Text and audio screen."},
        {title:"Planning profile",value:"engine",description:"Select model constraints for a local plan. No provider calls, uploads or charges."},
        {title:"Tool access",value:"access",description:"Turning off cancels inspections. Changing Python turns REA-Media off."}]}
      onSelect={()=>dialog.pop()} />)
  }} />
}

let showReport
export function registerReaAnimation(api, registerToolPart, registerPromptPart, preview) {
  showReport = preview
  api.lifecycle.onDispose(registerToolPart("rea-animation",reaAnimationTools))
  api.lifecycle.onDispose(registerPromptPart("rea-animation", context => reaAnimationInstructions(videoInspection(config, context?.sessionId ?? context?.session?.store.sessionID), context?.reaAnimationAvailable)))
}
