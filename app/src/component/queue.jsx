import { sidebarChoice, saveSidebarChoice } from "../context/setupchoices.js"
import { createMemo } from "solid-js"
import { queueTime, queueDate } from "../context/promptqueue.js"
import { config, configRevision, saveConfig } from "../context/config"
import { active } from "../context/tabs"
import { dialog, DialogSelect, DialogConfirm, DialogPrompt, DialogText } from "../ui/dialog"
import { toast } from "../ui/toast"
import { theme } from "../context/theme"

const warn = message => toast.show({variant:"warning",message})
const stale = () => warn("The prompt has changed or already left the queue.")
const short = msg => msg.text.replace(/\s+/g," ").trim().slice(0,59) || "Attached files"
const status = msg => msg.scheduledAt ? queueDate(msg.scheduledAt) : msg.followup === "hold" ? "Held" : msg.queued ? "Waiting" : "Unsent"
const here = (tab,thread) => active() === tab && thread === tab.store.sessionID && !tab.store.child
export function movePrompt(tab,id,delta) {
  const rows=tab.waitingItems()
  const i=rows.findIndex(x=>x.id===id)
  const target=i>=0 && rows[i+delta]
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

export function promptActions(tab, id) {
  const msg=tab.waitingItems().find(item=>item.id===id)
  if(!msg)return stale()
  const before=msg.text,thread=tab.store.sessionID
  const change=(action,arg)=>here(tab,thread) && tab.changeWaiting(id,action,arg,before)
  dialog.push(()=><DialogSelect title={"Waiting prompt · "+short(msg)}
    options={[
      {title:"Edit prompt",value:"edit",description:"keeps position and attachments"},
      {title:"Move up",value:"up"},{title:"Move down",value:"down"},
      {title:"Schedule…",value:"time",description:"local time or date and time"},
      ...(msg.followup==="scheduled"||msg.followup==="hold"?[{title:"Queue when ready",value:"release"}]:[]),
      {title:"Remove prompt…",value:"remove"},
    ]}
    onSelect={option=>{
      if(!here(tab,thread))return stale()
      switch(option.value){
        case "edit":
          if (!tab.lockWaiting(id)) return stale()
          return dialog.push(()=><DialogText title="Edit waiting prompt" value={before} onConfirm={value=>{
          if(!value.trim()) return warn("Use Remove to discard the prompt.")
          if(!change("edit",value))return warn("Prompt sent, changed or command type changed. Your edit remains here.")
          dialog.pop();dialog.pop()
        }}/>,()=>tab.unlockWaiting(id))
        case "time":return scheduleWaiting(tab,id)
        case "remove":return dialog.push(()=><DialogConfirm title="Remove this waiting prompt?" message={short(msg)}
          onConfirm={()=>{if(!change("remove"))stale();dialog.pop();dialog.pop()}}/>)
        case "release": if(!change("release"))return warn("Resume or reconnect the session first.");break
        default:if(!movePrompt(tab,id,option.value==="up"?-1:1))return warn("Already at the edge of the queue.")
      }
      dialog.pop()
    }}
    onRightClick={()=>scheduleWaiting(tab,id)} />,undefined,"large")
}

export function batchLabel(engine) {
  configRevision()
  const policy = sidebarChoice(config, active().store.sessionID, "queueBatch")
  return policy==="all" || (policy!=="one" && engine && engine!=="codex" && engine!=="claude") ? "All at once" : "One by one"
}
export function batchDialog() {
  const id = active().store.sessionID
  dialog.push(()=><DialogSelect title="Queue delivery" current={sidebarChoice(config,id,"queueBatch")}
    options={[{title:"Harness default",value:"default",description:"Codex and Claude one by one"},
      {title:"One by one",value:"one",description:"one response for each prompt"},
      {title:"All at once",value:"all",description:"combine adjacent prompts, keep commands separate"}]}
    onSelect={({value})=>{saveSidebarChoice(config,id,"queueBatch",value);saveConfig();dialog.pop()}}/>)
}
export function PromptQueue() {
  const tab=active(), thread=tab.store.sessionID
  const items=createMemo(()=>tab.waitingItems().map((msg,i)=>({
    value:msg.id,title:short(msg),footer:status(msg),gutter:<text fg={theme.primary}>≡ {i+1}</text>
  })))
  return <DialogSelect title={"Prompt queue · "+items().length+" · "+batchLabel(tab.store.engine)}
    options={items()} flatten emptyText="Nothing waiting · Ctrl+N to schedule a prompt"
    onReorder={(id,target)=>here(tab,thread)&&tab.changeWaiting(id,"move",target)}
    onSelect={o=>promptActions(tab,o.value)} onRightClick={o=>scheduleWaiting(tab,o.value)}
    actions={[
      {keybind:"ctrl+n",label:"schedule",requiresSelection:false,run:()=>scheduleWaiting(tab)},
      {keybind:"ctrl+b",label:"delivery",requiresSelection:false,run:batchDialog},
      {keybind:"ctrl+up",label:"up",run:o=>movePrompt(tab,o.value,-1)},
      {keybind:"ctrl+down",label:"down",run:o=>movePrompt(tab,o.value,1)},
    ]}
    footer={<text fg={theme.textMuted}>Drag · Enter edit/remove · right-click time</text>}/>
}
