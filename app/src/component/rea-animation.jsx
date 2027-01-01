import path from "node:path"
import { useRenderer } from "@opentui/solid"
import { createSignal, onMount } from "solid-js"
import { copyText } from "../context/clipboard"
import { reaAnimationStatus } from "../../tools/rea-animation/index.js"
import { config, configRevision, saveConfig } from "../context/config"
import { reaAnimationInstructions, reaVideoInstructions, videoInspection } from "../context/rea-animation-policy.js"
import { setupOption } from "../context/setup-tools"
import { active, tabs } from "../context/tabs"
import { dialog, DialogPrompt, DialogSelect } from "../ui/dialog"
import { toast } from "../ui/toast"
import { openToolSetup } from "./tool-setup"

const policy = (tab = active()) => (configRevision(), videoInspection(config, tab?.store.sessionID))
const enabled = tab => policy(tab).enabled === true
const settings = () => ({ pythonPath: config.reaAnimation?.pythonPath })
let revision = 0

function save(change) {
  revision++
  config.reaAnimation = { ...config.reaAnimation, ...change }
  saveConfig()
  for (const tab of tabs()) tab.refreshProfile?.()
}

export const reaAnimationControl = () => ({
  id:"rea-animation", icon:enabled() ? "◉" : "○", on:enabled(), label:"REA-Media",
  extra:policy().automatic ? " · VideoCreator" + (enabled() ? "" : " unavailable") : enabled() ? " · upstream" : " · off",
  click:"rea-animation.toggle", right:"rea-animation.settings", action:"Toggle · Right settings",
  hint:"Upstream rea-video CLI and skill",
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

export function openReaAnimation() {
  dialog.replace(() => <AnimationSettings tab={active()} />, undefined, "large")
}

function choosePython() {
  dialog.push(() => <DialogPrompt title="Python runtime" value={config.reaAnimation?.pythonPath ?? ""}
    placeholder="Absolute path · blank to detect automatically" onConfirm={value=>{
      const pythonPath = value.trim()
      if (pythonPath && !path.isAbsolute(pythonPath)) return toast.error("Choose an absolute path")
      if ((pythonPath || undefined) === (config.reaAnimation?.pythonPath || undefined)) return dialog.pop()
      save({ pythonPath:pythonPath || undefined, enabled:false })
      dialog.pop()
    }} />)
}

function AnimationSettings(props) {
  const id = props.tab.store.sessionID
  const renderer = useRenderer()
  const [info, setInfo] = createSignal()
  const check = () => reaAnimationStatus(settings()).then(setInfo)
  onMount(() => void check())
  const items = () => {
    configRevision()
    const current = info()
    return [
      { title:"REA-Media", value:"enabled", footer:policy(props.tab).automatic ? (enabled(props.tab)?"VideoCreator":"unavailable") : enabled(props.tab)?"on":"off",
        description:"Toggle upstream rea-video CLI and skill guidance for all sessions" },
      { title:"Use setup default", value:"automatic", footer:config.reaAnimation?.enabled === undefined?"active":"", description:"Only VideoCreator with the installed runtime and media workflow" },
      setupOption("rea-animation"),
      { title:"Check installation", value:"check", category:"Runtime",
        description:current?.error || current?.pythonPath || "Detecting rea-video…", footer:current?.version },
      { title:"Python runtime", value:"pythonPath", category:"Runtime", description:config.reaAnimation?.pythonPath || current?.pythonPath || "Auto-detect" },
      { title:"CLI command", value:"command", category:"Runtime", description:current?.command || "Check the installation to resolve the command" },
      { title:"Setup and upstream skill", value:"help", category:"Runtime", description:"Upstream rea-video CLI, bundled skill and runtime" },
    ].flat()
  }
  return <DialogSelect title="REA-Media · rea-video" options={items()} filter={false} onSelect={item=>{
    if (active() !== props.tab || props.tab.store.sessionID !== id) return
    if (item.value==="enabled") return toggleReaAnimation()
    if (item.value==="automatic") return activate(undefined)
    if (item.value===":setup-tools") return openToolSetup("rea-animation")
    if (item.value==="check") return check()
    if (item.value==="pythonPath") return choosePython()
    if (item.value==="command") {
      const command = info()?.command
      if (!command) return toast.error("Check the installation first")
      if (!copyText(renderer,command)) return toast.error("Clipboard unavailable")
      return toast.show({variant:"success",message:"CLI command copied"})
    }
    if (item.value==="help") dialog.push(() => <DialogSelect title="REA-Media · setup" filter={false}
      options={[
        {title:"Upstream CLI and skill",value:"cli",description:"The installed rea-video command is added to the session PATH and runs through the harness shell with the workspace directory and inherited environment."},
        {title:"Runtime",value:"runtime",description:"Python 3.10+ with JuneYaooo/rea-video, FFmpeg and ffprobe. Check /setup-tools or docs/rea-animation.md."},
        {title:"Scope",value:"scope",description:"On adds the upstream skill, CLI command and workspace to agent prompts. Off removes them; VideoCreator can use the installed setup default."},
        {title:"Access and reports",value:"access",description:"Normal shell permissions and approvals apply. Inspect only authorized clips and review generated reports and frames."},
      ]}
      onSelect={()=>dialog.pop()} />)
  }} />
}

export function registerReaAnimation(api, _registerToolPart, registerPromptPart) {
  const part = build => context => {
    const id = context?.sessionId ?? context?.session?.store?.sessionID
    const store = context?.session?.store ?? tabs().find(tab => tab.store.sessionID === id)?.store
    return build(videoInspection(config, id), context?.reaAnimationAvailable, { cwd:store?.cwd })
  }
  api.lifecycle.onDispose(registerPromptPart("rea-animation", part(reaAnimationInstructions)))
  api.lifecycle.onDispose(registerPromptPart("rea-video", part(reaVideoInstructions)))
}
