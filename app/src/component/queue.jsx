import { useRenderer } from "@opentui/solid"
import { copyText } from "../context/clipboard"
import { textWithPaths } from "../context/attachments"
import { queuePolicy, queueOrganized, queueTogether, setQueuePolicy } from "../context/queueconfig"
import { createMemo, createSignal } from "solid-js"
import { queueTime, queueDate } from "../context/promptqueue.js"
import { active } from "../context/tabs"
import { dialog, DialogSelect, DialogConfirm, DialogPrompt, DialogText } from "../ui/dialog"
import { toast } from "../ui/toast"
import { theme } from "../context/theme"

const warn = message => toast.show({variant:"warning",message})
const stale = () => warn("The prompt has changed or already left the queue.")
const short = msg => msg.text.replace(/\s+/g," ").trim().slice(0,59) || "Attached files"
const status = (msg, tab) => msg.followup === "paused" ? "Prompt paused" : tab.store.pause ? "Paused · waiting for Resume" : msg.solo ? "Next · separate turn" :
  msg.scheduledAt ? queueDate(msg.scheduledAt) : msg.followup === "hold" ? "Held" : msg.queued ? "Waiting" : "Unsent"
const here = (tab,thread) => active() === tab && thread === tab.store.sessionID && !tab.store.child
const [mergeSelection, setMergeSelection] = createSignal()
const revisions = rows => rows.map(row => ({id:row.id, revision:row.queueRevision ?? 0}))
function selectedRows(tab) {
  const selected = mergeSelection()
  return selected?.key === tab.key && selected?.thread === tab.store.sessionID ? selected.rows : []
}
export const selectedPrompt = (tab, id) => selectedRows(tab).some(row=>row.id === id)

export function selectForMerge(tab, id) {
  if (active() !== tab || tab.store.child) return
  const found = tab.waitingItems().find(row=>row.id === id)
  if (!found || found.followup === "paused") return
  const current = selectedRows(tab)
  const rows = selectedPrompt(tab,id) ? current.filter(row=>row.id !== id) : [...current, ...revisions([found])]
  setMergeSelection({key:tab.key, thread:tab.store.sessionID, rows})
}

function mergePrompts(tab, all) {
  const rows = all ? revisions(tab.waitingItems().filter(row=>row.followup!=="paused")) : selectedRows(tab)
  if (rows.length < 2) return warn("Choose at least two waiting prompts.")
  if (!tab.mergeWaiting(rows, all)) {
    if (!all) setMergeSelection(undefined)
    return warn("Queue changed or prompts use different delivery rules or cross a command. Choose matching prompts.")
  }
  setMergeSelection(undefined)
  toast.show({variant:"success",message:"Merged " + rows.length + " waiting prompts"})
}

export function movePrompt(tab,id,delta) {
  const rows=tab.waitingItems()
  const i=rows.findIndex(x=>x.id===id)
  const target=i>=0 && rows[delta==="first" ? 0 : delta==="last" ? rows.length-1 : i+delta]
  return !!target && tab.changeWaiting(id,"move",target.id)
}

export function scheduleWaiting(tab, id) {
  const thread=tab.store.sessionID
  const ask = text => dialog.push(() => <DialogPrompt title="Send at local time · HH:MM or YYYY-MM-DD HH:MM"
    placeholder="18:30" onConfirm={value=>{
      if(!here(tab,thread))return stale()
      const at=queueTime(value)
      if(!at)return warn("Choose a valid future date and time.")
      if(!(id ? tab.changeWaiting(id,"schedule",at) : tab.schedulePrompt(text,at)))
        return warn("Prompt unavailable. Timed attachments need a local file.")
      dialog.clear()
      toast.show({variant:"success",message:"Scheduled for "+queueDate(at)+" · keep this tab open"})
    }}/>,undefined,"large")
  if(id)return ask()
  dialog.push(()=><DialogText title="Schedule a new prompt" onConfirm={text=>{
    if(!text.trim())return warn("Enter a prompt.")
    ask(text)
  }}/>,undefined,"xlarge")
}

export function sendPromptNow(tab, id, revision, currentOnly = false) {
  const result = active() === tab && tab.sendWaiting(id, revision, currentOnly)
  if (!result) {
    const delivery = active() === tab ? tab.waitingDelivery(id) : undefined
    warn((currentOnly ? delivery?.reason : delivery?.blocked) ?? "The prompt changed or already left the queue.")
    return false
  }
  if (selectedPrompt(tab,id)) setMergeSelection({key:tab.key,thread:tab.store.sessionID,rows:selectedRows(tab).filter(row=>row.id!==id)})
  if (result === "next") toast.show({variant:"info", message:"Sending separately after the current turn"})
  return true
}

export function promptActions(tab, id, direct) {
  const msg=tab.waitingItems().find(item=>item.id===id)
  if(!msg)return stale()
  const paused = msg.followup === "paused"
  const before=msg.text,thread=tab.store.sessionID,revision=msg.queueRevision
  const change=(action,arg)=>here(tab,thread) &&
    tab.waitingItems().some(row=>row.id === id && row.queueRevision === revision) &&
    tab.changeWaiting(id,action,arg,before)
  const finish = () => {
    dialog.pop()
    if (!direct) dialog.pop()
  }
  function edit() {
    if (!tab.lockWaiting(id)) return stale()
    dialog.push(() => <DialogText title="Edit waiting prompt" value={before} onConfirm={value => {
      if (!value.trim()) return warn("Use Remove to discard the prompt.")
      if (!change("edit",value)) return warn("Prompt sent, changed or command type changed. Your edit remains here.")
      finish()
    }}/>, () => tab.unlockWaiting(id), "large")
  }
  function remove() {
    dialog.push(() => <DialogConfirm title="Remove this waiting prompt?" message={short(msg)}
      onConfirm={() => { if (!change("remove")) stale(); finish() }}/>)
  }
  if (direct === "pause" || direct === "resume")
    return change(direct) || warn("Prompt changed. Finish editing or resume the session first.")
  if (direct === "edit") return edit()
  if (direct === "remove") return remove()
  if (direct === "removeNow") return change("remove") || stale()
  dialog.push(()=>{
    const renderer = useRenderer()
    return <DialogSelect title={"Waiting prompt · "+short(msg)}
    options={[
      {title:"Edit prompt",value:"edit",description:"keeps position and attachments"},
      {title:"Copy prompt",value:"copy",description:"includes attachment paths"},
      {title:paused ? "Resume prompt" : "Pause prompt",value:paused ? "resume" : "pause",
        description:paused ? "Return to the queue" : "Keep pinned until you resume it"},
      ...(paused ? [] : msg.solo ? [{title:"Retry current turn",value:"retry",
        description:tab.waitingDelivery(id)?.reason ?? "Insert without changing its queue position if refused"}] :
        [{title:"Send now",value:"send",description:"steer if available, otherwise next turn"}]),
      ...(paused ? [] : [{title:selectedPrompt(tab,id) ? "Unselect for merge" : "Select for merge",value:"selectMerge"}]),
      ...(selectedRows(tab).length>=2 ? [{title:"Merge selected",value:"mergeSelected"}] : []),
      ...(tab.waitingItems().filter(row=>row.followup!=="paused").length>=2 ? [{title:"Merge all",value:"mergeAll"}] : []),
      {title:"Move up",value:"up"},{title:"Move down",value:"down"},
      {title:"Move first",value:"first"},{title:"Move last",value:"last"},
      ...(paused ? [] : [{title:"Schedule…",value:"time",description:"local time or date and time"}]),
      ...(msg.followup==="scheduled"||msg.followup==="hold"?[{title:"Queue when ready",value:"release"}]:[]),
      {title:"Remove prompt…",value:"remove"},
    ]}
    onSelect={option=>{
      if(!here(tab,thread))return stale()
      switch(option.value){
        case "pause": case "resume":
          if(!change(option.value))return warn("Prompt changed. Finish editing or resume the session first.")
          break
        case "send": if(!sendPromptNow(tab,id,revision))return;break
        case "retry": if(!sendPromptNow(tab,id,revision,true))return;break
        case "selectMerge": selectForMerge(tab,id);break
        case "mergeSelected": case "mergeAll": mergePrompts(tab,option.value==="mergeAll");break
        case "copy":
          if (!copyText(renderer, textWithPaths(msg.text, msg.attachments))) return warn("Cannot access the clipboard.")
          toast.show({variant:"success",message:"Prompt copied"})
          break
        case "edit": return edit()
        case "remove": return remove()
        case "time": return scheduleWaiting(tab,id)
        case "release": if(!change("release"))return warn("Resume or reconnect the session first.");break
        default:if(!movePrompt(tab,id,option.value==="up"?-1:option.value==="down"?1:option.value))return warn("Already at the edge of the queue.")
      }
      dialog.pop()
    }}
    onCtrlClick={option=>{if(option.value==="remove"){if(change("remove"))dialog.pop();else stale()}}}
    onRightClick={()=>!paused && scheduleWaiting(tab,id)} />
  },undefined,"large")
}

export function batchDialog() {
  const tab = active()
  dialog.push(() => <DialogSelect title="Send queued together?" current={queuePolicy(tab.store)}
    options={[
      { title:"Yes", value:"all", description:"All at once · one combined message" },
      { title:"Organized", value:"organized", description:"One message with numbered requests, in order" },
      { title:"No", value:"one", description:"One by one · a turn for each prompt" },
      { title:"Harness default", value:"default", description:"Codex and Claude send one by one" },
    ]}
    onSelect={({value}) => { setQueuePolicy(tab.store, value); dialog.pop() }} />)
}
export function PromptQueue() {
  const tab=active(), thread=tab.store.sessionID
  const items=createMemo(()=>tab.waitingItems().map((msg,i)=>({
    value:msg.id,revision:msg.queueRevision,solo:msg.solo,paused:msg.followup==="paused",side:!msg.solo && msg.followup!=="paused",title:short(msg),footer:status(msg,tab),gutter:<text fg={theme.primary}>{selectedPrompt(tab,msg.id) ? "✓" : "≡"} {i+1}</text>
  })))
  return <DialogSelect title={"Prompt queue · "+items().length+" · "+(queueOrganized(tab.store) ? "Organized" : queueTogether(tab.store) ? "All at once" : "One by one")}
    options={items()} flatten emptyText="Nothing waiting · Ctrl+N to schedule a prompt"
    side={{ label:"Send now", run:o=>here(tab,thread)&&sendPromptNow(tab,o.value,o.revision) }}
    onCtrlClick={o=>here(tab,thread)&&selectForMerge(tab,o.value)}
    onReorder={(id,target)=>here(tab,thread)&&tab.changeWaiting(id,"move",target)}
    onSelect={o=>promptActions(tab,o.value)} onRightClick={o=>!o.paused && scheduleWaiting(tab,o.value)}
    actions={[
      {keybind:"ctrl+n",label:"schedule",requiresSelection:false,run:()=>scheduleWaiting(tab)},
      {keybind:"ctrl+b",label:"delivery",requiresSelection:false,run:batchDialog},
      {keybind:"alt+p",label:"Pause / Resume",run:o=>here(tab,thread) &&
        tab.waitingItems().some(row=>row.id===o.value && row.queueRevision===o.revision) &&
        promptActions(tab,o.value,o.paused ? "resume" : "pause")},
      {keybind:"alt+m",label:"Merge selected",requiresSelection:false,run:()=>here(tab,thread)&&mergePrompts(tab,false)},
      {keybind:"alt+a",label:"Merge all",requiresSelection:false,run:()=>here(tab,thread)&&mergePrompts(tab,true)},
      {keybind:"alt+r",label:"Retry current turn",run:o=>here(tab,thread) &&
        (o.solo ? sendPromptNow(tab,o.value,o.revision,true) : warn("Choose a prompt waiting for a separate turn."))},
      {keybind:"ctrl+up",label:"up",run:o=>movePrompt(tab,o.value,-1)},
      {keybind:"ctrl+down",label:"down",run:o=>movePrompt(tab,o.value,1)},
    ]}
    footer={<text fg={theme.textMuted}>Ctrl+click to select</text>}/>
}
