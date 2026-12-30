import { existsSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { createMemo, createSignal, onMount } from "solid-js"
import { useRenderer } from "@opentui/solid"
import { accessFor } from "../context/access"
import { config, configRevision, saveConfig } from "../context/config"
import { dataDir } from "../context/paths"
import { copyText } from "../context/clipboard"
import { isRemoteLinkInput } from "../context/filelinks.js"
import { active } from "../context/tabs"
import { onSessionEvent } from "../context/session"
import { refreshTools } from "../context/setup-tools"
import { checkVersions } from "../context/dev-versions.js"
import { eligibleUpdates, maintenancePrompt, readyForMaintenance, updateKey, updateMode, updateScheduler } from "../context/dev-update.js"
import { dialog, DialogSelect } from "../ui/dialog"
import { toast } from "../ui/toast"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const [view,setView] = createSignal({rows:[]})
const [binding,bind] = createSignal()
const releases = new Map()
const mode = () => (configRevision(),updateMode(config.devUpdate?.mode))
const titles = {current:"Current",available:"Update",pinned:"Pinned",manual:"Manual",unknown:"Unknown",offline:"Local only",missing:"Missing",ahead:"Ahead"}
let scheduler
function sameSource(tab) {
  return existsSync(path.join(root,"src","app.jsx")) && path.resolve(tab.store.cwd || ".") === root
}
function allowed(tab) {
  const access=accessFor(tab.store)
  return access.web && access.downloads && access.installTools && access.runTests
}
function notify(message,variant="info") {
  toast.show({title:"Developer updates",variant,message,duration:5500})
}
function dispatch(target,rows,automatic) {
  if(isRemoteLinkInput() || active()!==target || !readyForMaintenance(target))return false
  if(automatic && (!allowed(target) || !canAdjust(target)))return false
  const prompt=maintenancePrompt(rows,sameSource(target))
  if(!prompt)return false
  target.send(prompt, {manual:!automatic})
  return true
}
function canAdjust(tab) {
  const item=binding()
  return mode()==="auto" && item?.tab===tab && item.id===tab.store.sessionID && item.model===tab.store.model
}
function applyPending(tab) {
  if (!tab || !canAdjust(tab) || !allowed(tab) || active()!==tab || !readyForMaintenance(tab))return
  const sent=binding().sent
  const pending=eligibleUpdates(view().rows).filter(row=>!sent.has(updateKey(row)))
  if(!pending.length)return
  // Claim the batch before sending to avoid recursively scheduling itself.
  for(const item of pending)sent.add(updateKey(item))
  if(!dispatch(tab,pending,true))for(const item of pending)sent.delete(updateKey(item))
}
export function attachDevUpdate() {
  const checks=updateScheduler({
    readMode:mode,
    async inspect(tab,signal,reason) {
      if(reason==="manual")releases.clear()
      const network=!!accessFor(tab.store).web
      setView(v=>({...v,busy:true,error:undefined}))
      const rows=await checkVersions({root,dataDir,signal,network,cache:releases,
        reaCli:config.rea?.cliPath,mediaPython:config.reaAnimation?.pythonPath})
      return {rows,network,at:Date.now()}
    },
    report(result,tab,reason) {
      const was=new Set(eligibleUpdates(view().rows).map(updateKey))
      setView(result)
      const fresh=eligibleUpdates(result.rows).filter(r=>!was.has(updateKey(r)))
      if(reason!=="manual" && fresh.length)
        notify(fresh.length+" new updates · /devupdate to review")
      if(reason==="auto" && canAdjust(tab))applyPending(tab)
    },
    failed(error) {
      setView({rows:[],error:"Version check failed. Check local tools and try again."})
      notify(view().error,"warning")
    }
  })
  scheduler=checks
  const stop=onSessionEvent(e=>{
    if(e.type==="closed" && e.session===binding()?.tab)bind(undefined)
    if(e.type==="prompt.completed")void checks.event(e)
    if(e.type==="idle" && !e.error && canAdjust(e.session)) {
      void refreshTools(true)
      queueMicrotask(()=>applyPending(e.session))
    }
  })
  const tick=()=>{if(mode()==="auto")void checks.tick(active())}
  const timer=setInterval(tick,60000)
  timer.unref?.()
  tick()
  return ()=>{clearInterval(timer);stop();checks.dispose();bind(undefined);releases.clear();scheduler=undefined}
}

function localConfirm(title,description,accept) {
  dialog.push(()=><DialogSelect localOnly title={title} filter={false} options={[
    {title:"Cancel",value:"no"},
    {title:"Confirm · uses model tokens",value:"yes",description},
  ]} onSelect={row=>{
    dialog.pop()
    if(row.value==="yes" && !isRemoteLinkInput())accept()
  }}/>,undefined,"large")
}
function chooseMode(next) {
  scheduler?.cancel()
  setView(v=>({...v,busy:false}))
  bind(undefined)
  config.devUpdate={mode:next}
  saveConfig()
  if(next==="auto")void scheduler?.tick(active())
}
function DevUpdate() {
  const renderer=useRenderer()
  onMount(()=>{if(!view().at && !view().busy)void scheduler?.check(active())})
  const options=createMemo(()=>{
    const state=view(), current=mode(), rows=state.rows, available=eligibleUpdates(rows)
    const mark=name=>name===current?"●":"○"
    const status=state.busy?"Checking…":state.error || (state.at?new Date(state.at).toLocaleTimeString()+
      (state.network?" · official sources":" · offline, web access off"):"Check installed integrations")
    const result=[
      {title:"Check now",value:"check",description:status,footer:available.length+" updates"},
      {title:"Manual",value:"manual",description:"Only when you open this command or refresh",footer:mark("manual")},
      {title:"After every completed prompt",value:"task",description:"Recheck installed versions after each successful task · reuse release metadata for one hour",footer:mark("task")},
      {title:"Auto",value:"auto",description:"Check all integrations when opened and every six hours",footer:mark("auto")},
    ]
    if(current==="auto")result.push({title:"Auto-adjust all integrations",value:"adjust",
      description:binding()?"Stop automatic update prompts in the linked chat":"Opt in for this tab and model until restart · includes newly detected tools",footer:binding()?"on":"off"})
    result.push({title:"Review update prompt",value:"review",description:available.length?"Preview, copy or send in this chat · sending uses tokens":"No compatible updates found",footer:String(available.length)},
      {title:"Set up missing tools",value:"setup",description:"Choose what to install with /setup-tools"})
    for(const entry of rows)result.push({title:entry.title,value:"version/"+entry.id,category:entry.group,
      description:[entry.installed||"—",entry.latest&&"→ "+entry.latest,entry.detail].filter(Boolean).join("  "),footer:titles[entry.status]})
    return result
  })
  function select({value}) {
    const tab=active()
    if(!tab||isRemoteLinkInput())return
    if(value==="check")return void scheduler?.check(tab)
    if(["manual","task","auto"].includes(value))return chooseMode(value)
    if(value==="setup")return void import("./tool-setup").then(({openToolSetup})=>openToolSetup())
    if(value==="adjust") {
      if(binding())return bind(undefined)
      if(!allowed(tab))return notify("Enable web, downloads, installs and tests in /access before opting in.","warning")
      const {model,sessionID:id}=tab.store
      if(!id)return notify("Open this command in a connected chat.","warning")
      return localConfirm("Auto-adjust in this chat?",
        "The active model will receive an update prompt for new compatible versions when this tab is focused and idle. This can install software and use tokens. No silent updates to pinned components.",()=>{
          if(tab!==active()||tab.store.sessionID!==id||tab.store.model!==model||mode()!=="auto"||!allowed(tab))return
          bind({tab,id,model,sent:new Set()})
          dialog.clear()
          void scheduler?.check(tab,"auto")
        })
    }
    const rows=view().rows
    if(value==="review"){
      const prompt=maintenancePrompt(rows,sameSource(tab))
      if(!prompt || view().busy)return notify("Wait for a check with compatible updates.")
      dialog.push(()=><DialogSelect localOnly title="Review updates" filter={false}
        options={[{title:"Copy prompt",value:"copy"},{title:"Send to this chat · uses tokens",value:"send"},
          ...prompt.split("\n").map((line,i)=>({title:line,value:"line"+i,category:"Update prompt",description:line}))]}
        onSelect={item=>{
          if(item.value==="copy")return notify(copyText(renderer,prompt)?"Copied update prompt.":"Clipboard unavailable.")
          if(item.value==="send")localConfirm("Send the reviewed prompt?","Updates use this chat’s model and permissions.",()=>{
            if(view().rows!==rows || view().busy || !dispatch(tab,rows,false))return notify("Return to the same idle chat and review the current updates.","warning")
            dialog.clear()
          })
        }}/>,undefined,"xlarge")
      return
    }
    const entry=rows.find(item=>"version/"+item.id===value)
    if(entry)dialog.push(()=><DialogSelect localOnly title={entry.title} filter={false} options={[
      {title:titles[entry.status],value:"status",description:entry.detail||entry.group},
      {title:"Installed",value:"installed",description:entry.installed||"Version unavailable"},
      {title:"Upstream",value:"latest",description:entry.latest||"Check official source"},
      {title:"Copy official source",value:"copy",description:entry.url},
    ]} onSelect={item=>{if(item.value==="copy" && entry.url)notify(copyText(renderer,entry.url)?"Source copied.":"Clipboard unavailable.")}}/>,undefined,"large")
  }
  return <DialogSelect localOnly title="Developer updates · /devupdate" options={options()} onSelect={select} />
}
export function openDevUpdate() {
  if(!isRemoteLinkInput())dialog.replace(()=><DevUpdate/>,undefined,"large")
}
