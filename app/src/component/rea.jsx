import { setupOption } from "../context/setup-tools"
import { boxDir, ownSettings } from "../context/box"
import { openToolSetup } from "./tool-setup"
// The agent receives REA's own stdio MCP server. The switch controls whether
// that server is offered to the active harness.
import { createSignal, onMount } from "solid-js"
import path from "node:path"
import { reaStatus } from "../../tools/rea/index.js"
import { config, configRevision, saveConfig } from "../context/config"
import { presetOption, presetReaSettings } from "../context/setupchoices.js"
import { patchHistoryCommand, patchHistoryControl } from "../context/patch-history"
import { accessFor } from "../context/access.js"
import { downloadFallback, downloadGuidance, reaInstructions, projectActions, projectActionState } from "../context/rea-policy.js"
import { active, tabs } from "../context/tabs"
import { dialog, DialogPrompt, DialogSelect } from "../ui/dialog"
import { toast } from "../ui/toast"

const activeId = () => active()?.store.sessionID
export const reaOn = (id = activeId()) => (configRevision(), presetReaSettings(config,id)?.enabled === true)
const settings = () => ({ cliPath: config.rea?.cliPath, nodePath: config.rea?.nodePath })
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
  const reconnect = ["enabled","cliPath","nodePath"].some(key=>Object.hasOwn(change,key))
  for (const tab of tabs()) {
    tab.refreshProfile?.()
    if (reconnect) void tab.reloadMcp?.()
  }
}

export const reaControl = () => ({
  id:"rea", icon:reaOn() ? "◉" : "○", on:reaOn(), label:"REA",
  extra:reaOn() ? " · MCP" : " · off",
  click:"rea.toggle", right:"rea.settings", action:"Toggle · Right settings", hint:"Upstream REA MCP tools, project checks, Patch history and Download fallback",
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
  toast.show({variant:"success",message:"REA MCP tools enabled · /rea for settings"})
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

function CatalogSettings(props) {
  const { tools, commands, prompts, entries, promptList } = props.catalog
  return <DialogSelect title="REA · Upstream tool catalog" localOnly
    options={[
      ...entries.map(entry=>({
        title:entry.name, value:entry.name, category:entry.family, footer:"MCP tool",
      })),
      ...(promptList ?? []).map(prompt=>({
        title:prompt.title, value:"prompt:"+prompt.name, category:"Prompts", description:prompt.description, footer:"MCP prompt",
      })),
    ]}
    onSelect={() => {}}
    footer={<text wrapMode="word" flexShrink={1}>{tools+" tools · "+commands+" commands · "+prompts+" prompts · served by the upstream REA MCP server"}</text>} />
}

function PromptSettings(props) {
  const prompts = props.catalog.promptList ?? []
  return <DialogSelect title="REA · Guided workflows" localOnly filter={false}
    options={prompts.map(prompt=>({
      title:prompt.title, value:prompt.name, description:prompt.description, footer:"MCP prompt",
    }))}
    onSelect={() => {}} />
}

function ReaSettings(props) {
  const [info, setInfo] = createSignal()
  const check = () => reaStatus(settings()).then(setInfo)
  onMount(() => void check())
  const tab = active()
  function choosePath(key, title) {
    dialog.push(() => <DialogPrompt title={title} value={config.rea?.[key] ?? ""} placeholder="Absolute path · blank to detect automatically" localOnly
      onConfirm={value => {
        if (tab!==active() || props.sessionId!==activeId()) return
        if (value.trim() && !path.isAbsolute(value.trim())) return toast.error("Choose an absolute path")
        const next = value.trim() || undefined
        if (next !== config.rea?.[key]) save({ [key]:next, enabled:false, needsCheck:true },props.sessionId)
        dialog.pop()
      }} />)
  }
  const items = () => {
    configRevision()
    const checks = projectActionState(config.rea, accessFor(tab.store), tab.store)
    const selected = checks.filter(row=>row.selected).length
    const catalog = info()?.catalog
    return [
      { title:"REA", value:"enabled", footer:reaOn(props.sessionId)?"on":"off", description:config.rea?.needsCheck ? "Runtime changed · enable to verify it for all profiles" :
        presetOption(config,props.sessionId,"rea")!==undefined ? "Preset override for this profile · upstream REA MCP tools" :
        boxDir && ownSettings() ? "Box settings · upstream REA MCP tools" : "Shared setting · upstream REA MCP tools" },
      { title:"Patch history", value:"patch-history", footer:patchHistoryControl({sessionID:props.sessionId}).on?"on":"off",
        description:"Check previous fixes when a bug returns. Works even with file inspection off." },
      { title:"Download fallback", value:"downloadFallback", footer:downloadFallback(config.rea)?"on":"off",
        description:"For requested downloads, check official cross-posts before answering. Requires web and download access." },
      { title:"Project checks…", value:"checks", footer:selected+" / "+checks.length,
        description:"Optional guidance for source, builds, CI, app, simulations, tests and installer checks" },
      ...(catalog?.promptList?.length ? [{ title:"Guided workflows…", value:"prompts", footer:catalog.promptList.length+" prompts",
        description:"Upstream REA MCP prompt templates" }] : []),
      ...setupOption("rea"),
      { title:"Check installation", value:"check", category:"Runtime",
        description:info()?.error || info()?.cliPath || "Detecting REA…", footer:info()?.version },
      { title:"Installed tool catalog…", value:"catalog", category:"Runtime",
        description:catalog ? catalog.tools+" tools · "+catalog.commands+" commands · "+catalog.prompts+" prompts" : "Catalog unavailable" },
      { title:"REA CLI", value:"cliPath", category:"Runtime", description:config.rea?.cliPath || "Auto-detect rea.mjs" },
      { title:"Node runtime", value:"nodePath", category:"Runtime", description:config.rea?.nodePath || info()?.nodePath || "Auto-detect" },
      { title:"Setup and supported files", value:"help", category:"Runtime", description:"Upstream REA MCP server over stdio" },
    ]
  }
  return <DialogSelect profilePicker title="REA · Reverse Engineer Anything" options={items()} filter={false} onSelect={async item => {
    if (props.sessionId!==activeId() || tab!==active()) return
    if (item.value==="checks") return dialog.push(()=><ProjectChecks tab={tab} id={props.sessionId} available={info()?.available}/>,undefined,"large")
    if (item.value==="prompts") {
      const catalog = info()?.catalog
      if (!catalog?.promptList?.length) return toast.error("Check the REA installation to load its workflow prompts")
      return dialog.push(() => <PromptSettings catalog={catalog} />, undefined, "large")
    }
    if (item.value==="patch-history")return patchHistoryCommand.run()
    if (item.value==="enabled") return toggleRea(props.sessionId)
    if (item.value==="downloadFallback") return save({downloadFallback:!downloadFallback(config.rea)},props.sessionId)
    if (item.value===":setup-tools") return openToolSetup("rea")
    if (item.value==="check") return check()
    if (item.value==="catalog") {
      const catalog = info()?.catalog
      if (!catalog) return toast.error("Check the REA installation to load its tool catalog")
      return dialog.push(() => <CatalogSettings catalog={catalog} />,undefined,"large")
    }
    if (item.value==="cliPath" || item.value==="nodePath") return choosePath(item.value,item.title)
    if (item.value==="help") return dialog.push(() => <DialogSelect title="REA · setup" filter={false}
      options={[
        {title:"REA MCP server",value:"mcp",description:"REA runs its own stdio MCP server with upstream tools, prompts, Evidence and sessions."},
        {title:"Tool access",value:"access",description:"On offers the rea MCP server to the active harness. Off removes it after the harness reconnects."},
        {title:"Environment",value:"env",description:"The server inherits this process's environment and working directory, like standalone rea-agents. Session PATH also exposes the installed rea and rea-agents commands."},
        {title:"Install in your local tools folder",value:"install",description:"See docs/rea.md for npm commands and Node versions."},
      ]}
      onSelect={()=>dialog.pop()} />)
  }} />
}

export function registerRea(api, _registerToolPart, registerPromptPart, _preview) {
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
