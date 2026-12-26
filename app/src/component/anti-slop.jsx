import { createSignal } from "solid-js"
import { TextAttributes } from "@opentui/core"
import { useRenderer, useTerminalDimensions } from "@opentui/solid"
import { active, tabs } from "../context/tabs"
import { toast } from "../ui/toast"
import { copyText } from "../context/clipboard"
import { dialog, DialogSelect, DialogText, mirrorPreview } from "../ui/dialog"
import { theme } from "../context/theme"
import { antiPolicy, latestReply, saveAntiPolicy } from "../context/anti-slop"
import { filters } from "../../tools/anti-slop/index.mjs"
import { allFilters, inspect, levels, presets, presetTitle, reviewText, summary } from "../../tools/anti-slop/preferences.mjs"
import { compactLog } from "../../tools/quality/compact.mjs"

function save(tab,change) {
  if(active()!==tab || tab.disposed)return
  const previous=tabs().map(item=>[item,antiPolicy(item.store)])
  saveAntiPolicy(tab,change)
  for(const [item,before] of previous) {
    const next=antiPolicy(item.store)
    if(JSON.stringify(before)===JSON.stringify(next))continue
    const exposes=o=>o.on && o.agent && !!o.enabled.length
    if(exposes(before)!==exposes(next) || before.guidance || next.guidance)
      item.refreshProfile({sharedFile:exposes(before)!==exposes(next)})
  }
}
export function toggleAnti() {
  const tab=active(), state=antiPolicy(tab.store)
  if(!state.on&&!state.enabled.length) return openAnti()
  save(tab,{on:!state.on})
}
function notify(text) {
  toast.show({variant:"info",message:text})
}
function TextView(props) {
  const renderer=useRenderer(), dimensions=useTerminalDimensions()
  const copy=()=>{
    if(copyText(renderer,props.text))notify("Copied")
    else toast.error("Clipboard unavailable. Select the text to copy.")
  }
  mirrorPreview(props.title,props.text,"Local preview · original unchanged")
  return <box gap={1} paddingLeft={3} paddingRight={3} paddingBottom={1}>
    <box flexDirection="row" gap={2}>
      <text fg={theme.primary} attributes={TextAttributes.BOLD} flexGrow={1}>{props.title}</text>
      <text fg={theme.secondary} onMouseUp={copy}>Copy</text>
      <text fg={theme.textMuted} onMouseUp={()=>dialog.pop()}>esc</text>
    </box>
    <scrollbox focused height={Math.max(4,Math.min(36,Math.floor(dimensions().height*.7)-3))}>
      <text fg={theme.text} wrapMode="word">{props.text}</text>
    </scrollbox>
    <text fg={theme.textMuted}>Local preview · original unchanged</text>
  </box>
}
const preview=(title,text)=>dialog.push(()=><TextView title={title} text={text}/>,undefined,"xlarge")

function review(text,title,filename="") {
  if(!text?.trim())return notify("No text to check yet")
  const settings=antiPolicy(active().store)
  if(!settings.enabled.length)return notify("Enable at least one filter first")
  const result=inspect(text,settings,filename,80)
  const lines=text.split(/\r?\n/)
  const diff=result.changes.map(c=>"Line "+c.line+" · "+c.id+"\n− "+c.before+"\n+ "+(c.after||"(remove)")).join("\n\n")
  const names=new Map(filters.map(f=>[f.id,f.title]))
  const options=[
    {title:"Review report",value:"report",description:summary(result),footer:settings.level},
    ...(result.changes.length?[
      {title:"Preview edits",value:"diff",description:"See each proposed replacement in order",footer:String(result.changes.length)},
      {title:"Optimized copy",value:"copy",description:"Preview or copy the revised text",footer:result.after+" flags left"},
    ]:[]),
    {title:"Original",value:"original",description:"Inspect the unmodified text"},
    ...result.findings.map((item,index)=>({title:"L"+item.line+" · "+item.message,value:String(index),
      category:names.get(item.filter),description:item.fix,keywords:item.id}))
  ]
  function show(option) {
    if(option.value==="report")return preview("Review report",reviewText(result))
    if(option.value==="diff")return preview("Proposed edits",diff)
    if(option.value==="copy")return preview("Optimized copy",result.text)
    if(option.value==="original")return preview("Original",text)
    const issue=result.findings[Number(option.value)]
    const start=Math.max(0,issue.line-2)
    const context=lines.slice(start,issue.line+1).map((value,index)=>String(start+index+1).padStart(4)+"  "+value).join("\n")
    preview(names.get(issue.filter)+" · "+issue.id,context+"\n\n"+issue.message+"\n\n"+issue.fix+"\n\nLine "+issue.line+" · column "+issue.column)
  }
  dialog.push(()=><DialogSelect title={"Anti-slop · "+title} options={options} onSelect={show}
    footer={<text fg={theme.textMuted}>{result.truncated?"Limited scan · see report":"Review flags in context · nothing is rewritten automatically"}</text>}/>,undefined,"xlarge")
}
export function reviewLast() {
  const answer=latestReply(active().store.messages)
  if(!answer)return notify("No completed reply in this session")
  review(answer.text,"latest reply","reply.md")
}
function inspectDraft(tab) {
  let text=tab.draft.text
  for(const [token,content] of tab.draft.pastes)text=text.replace(token,()=>content)
  review(text,"draft")
}
function paste(mode) {
  const log=mode==="log"
  dialog.push(()=><DialogText confirmLabel={log?"Condense":"Review"} title={log?"Condense diagnostics · Ctrl+S":"Review text or source · Ctrl+S"} placeholder={log?"Paste a build or test log":"Paste prose, code or CSS"}
    onConfirm={text=>{
      if(!text.trim())return
      dialog.pop()
      if(log) {
        const output=compactLog(text)
        const title="Log · "+output.omittedLines+" lines omitted"+(output.omittedDiagnostics?" · includes diagnostics":"")
        preview(title,output.text)
      } else review(text,"pasted text")
    }}/>,undefined,"xlarge")
}
function AntiSettings(props) {
  const tab=props.tab, state=()=>antiPolicy(tab.store)
  const [detail,setDetail]=createSignal(false)
  const toggle=key=>{
    const patch={[key]:!state()[key]}
    if(key==="on" && !state().enabled.length)patch.enabled=allFilters
    save(tab,patch)
  }
  const action=(key,title,description)=>({title,value:key,description,footer:state()[key]?"On":"Off"})
  const options=()=>[
    action("on","Anti-slop","Use the selected filters for future work"),
    {title:"Filter preset",value:"preset",description:"Choose a starting mix",footer:presetTitle(state().enabled)},
    {title:"Strictness",value:"level",description:"How many judgment calls to flag",footer:state().level},
    {title:"Review latest reply",value:"reply",category:"Check now",description:"Inspect results and preview edits locally"},
    {title:"Review draft",value:"draft",reviewDraft:true,category:"Check now",description:"Include expanded pastes, leave the input untouched"},
    {title:"Review pasted text…",value:"paste",category:"Check now",description:"Writing, code, markup or CSS"},
    {title:"Condense a log…",value:"log",category:"Check now",description:"Keep diagnostics and remove repeated progress"},
    ...filters.map(f=>({value:f.id,title:f.title,category:"Filters",description:f.description,
      footer:state().enabled.includes(f.id)?"On":"Off"})),
    {title:"Advanced",value:"details",category:"Options",description:"Automatic checks, guidance and the agent tool",footer:detail()?"−":"+"},
    ...(detail()?[
      action("auto","Check completed replies","Local analysis only · no extra model turn"),
      action("guidance","Agent guidance","Selected instructions use context when enabled"),
      action("agent","Let the agent call the checker","Optional anti_slop tool · refreshes active engines"),
    ].map(row=>({...row,category:"Options"})):[]),
    {title:"How it works",value:"help",category:"Options",description:"Limits, shortcuts and Studio commands"},
  ]
  function pick(key,items,selected,title){
    dialog.push(()=><DialogSelect title={title} filter={false} current={selected}
      options={items.map(row=>({value:row.id,title:row.title,description:row.description||row.enabled.join(" · ")}))}
      onSelect={o=>{
        const choice=items.find(r=>r.id===o.value)
        save(tab,{[key]:key==="enabled"?choice.enabled:choice.id})
        dialog.pop()
      }}/>,undefined,"large")
  }
  function select({value,text}) {
    if(active()!==tab)return notify("Open the settings again in the selected tab")
    if(value==="details")return setDetail(!detail())
    if(["on","auto","agent","guidance"].includes(value))return toggle(value)
    if(value==="reply")return reviewLast()
    if(value==="draft")return typeof text==="string"?review(text,"draft"):inspectDraft(tab)
    if(value==="paste"||value==="log")return paste(value)
    if(value==="preset")return pick("enabled",presets,presets.find(r=>r.title===presetTitle(state().enabled))?.id,"Filter preset")
    if(value==="level")return pick("level",levels,state().level,"Strictness")
    if(value==="help")return preview("Anti-slop · local review",[
      "Click Anti-slop to enable or disable. Right-click for filters. Ctrl+click checks the latest reply.",
      "Check now works even with automatic checks off. Flags are suggestions. Verify claims and inspect rendered work yourself.",
      "No automatic changes to your writing, files or transcript. Copy an optimized preview only after review.",
      "From the app folder", "node tools/studio.mjs anti-slop check FILE", "node tools/studio.mjs anti-slop preview FILE", "node tools/studio.mjs compact-log FILE",
    ].join("\n\n"))
    if(allFilters.includes(value)){
      const keys=state().enabled
      const enabled=keys.includes(value)?keys.filter(id=>id!==value):[...keys,value]
      save(tab,{enabled,...(!enabled.length?{on:false}:{})})
    }
  }
  return <DialogSelect title="Anti-slop · optimization" filter={false} options={options()} memoryKey="anti-slop"
    onSelect={select} onRightClick={select}
    footer={<text fg={theme.textMuted}>{state().enabled.length} of {filters.length} filters · {state().on&&state().guidance?"guidance uses context":"local review"} · manual checks make no model calls</text>}/>
}
export function openAnti() {
  dialog.replace(()=><AntiSettings tab={active()}/>,undefined,"xlarge")
}
