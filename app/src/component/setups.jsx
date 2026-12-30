import { randomUUID } from "node:crypto"
import { config, configRevision, saveConfig, updateProfileSettings } from "../context/config"
import { dialog, DialogConfirm, DialogPrompt, DialogSelect, DialogText } from "../ui/dialog"
import { toast } from "../ui/toast"
import { theme } from "../context/theme"
import { availableSetups, builtInSetup, builtInSetupRow, cleanMix, captureMix, enabledRows, estimateText, useSetup, breakdown, isOnboardingSetup } from "../context/setupchoices.js"
import { isRemoteLinkInput } from "../context/filelinks.js"

const lifetime = [
  ["manual","Until I reload · Alt+R"],["tab","Until I leave this tab"],["restart","Until Clanker-Code restarts"]
]
const live = {id:"live", name:"Live",folder:"Current",mix:{}}
const auto = {id:"fullauto",name:"FULLAUTO",folder:"Current",mix:{}}
const automatic = id => id==="fullauto"
const edit = (title,value,done) => dialog.push(()=><DialogText title={title} value={value}
  onConfirm={text=>{dialog.pop(); done(text)}}/>,undefined,"xlarge")
const ask = (title,value,done) => dialog.push(()=><DialogPrompt title={title} value={value}
  onConfirm={text=>{if(!text.trim())return;dialog.pop();done(text.trim())}}/>)
const persist = patch => { Object.assign(config,patch); saveConfig() }
export function setupRows() {
  configRevision()
  return [live,...(config.autoSetupsEnabled ? [auto] : []),...availableSetups(config)]
}
export function setupName(mix) {
  configRevision()
  const baseline = builtInSetup(mix?.setupId)
  const name=setupRows().find(r=>r.id===mix?.setupId)?.name ?? (baseline ? builtInSetupRow(config,baseline).name : "Live")
  return (mix?.autoSetup && config.autoSetupsEnabled ? "Auto · " : "")+name+(mix?.setupDirty?" *":"")
}
const selection=()=>config.activeSetups ?? ["live","build","video"]
const current=mix=>mix.autoSetup && config.autoSetupsEnabled?"fullauto":mix.setupId ?? "live"
export function switchSetup(mix,row) {
  if(row.id==="fullauto")return {...mix,autoSetup:true}
  return useSetup(mix,row)
}
export function nextSetup(mix) {
  const rows=enabledRows(setupRows(),selection())
  if (!rows.length) return
  return rows[(rows.findIndex(r=>r.id===current(mix))+1)%rows.length]
}
export function promptReport(text,parts) {
  const items=parts ?? breakdown(text)
  const total=estimateText(text)
  return ["## Estimated context · ≈"+total.toLocaleString()+" tokens",
    "Calculated locally from text length. Provider instructions and conversation history are separate.",
    ...items.map(r=>"- "+r.label+" · ≈"+r.tokens.toLocaleString()),
    "## Full instructions",text||"(empty)"].join("\n\n")
}
export function SetupPicker(props) {
  const mix=props.mix
  const get=id=>setupRows().find(row=>row.id===id)
  const custom=id=>(config.agentSetups??[]).some(row=>row.id===id)
  const saveBuiltIn=(before,change)=>{
    if(isRemoteLinkInput())return false
    try {
      updateProfileSettings("setup",settings=>{
        const baseline = builtInSetup(before.id)
        if(JSON.stringify(builtInSetupRow(settings,baseline))!==JSON.stringify(before))
          throw Error("The setup changed. Reopen it before saving.")
        const record = settings.builtInSetups?.[before.id]
        return {patch:{builtInSetups:{...settings.builtInSetups,[before.id]:{...record,...change}}}}
      })
      return true
    } catch(error) {toast.error(error);return false}
  }
  const replace=(row,before)=>{
    if (builtInSetup(row.id)) return saveBuiltIn(before,{edits:{name:row.name,folder:row.folder,mix:row.mix}})
    persist({agentSetups:[...(config.agentSetups??[]).filter(r=>r.id!==row.id),row]})
    if(mix().setupId===row.id)props.apply(switchSetup(mix(),row))
    return true
  }
  const pick=row=>{
    if(isOnboardingSetup(row.id)&&isRemoteLinkInput())return
    props.apply(switchSetup(mix(),row));dialog.clear()
  }
  const content=row=>row.id==="live"?mix().liveMix??mix():row.id==="fullauto"?mix():row.mix
  const create=(name,body,folder="My setups")=>{
    const row={id:randomUUID(),name,folder,mix:cleanMix(body)}
    replace(row)
    persist({activeSetups:[...selection(),row.id]})
    pick(row)
  }
  const include=id=>{
    const selected=selection()
    const list=selected.includes(id)?selected.filter(x=>x!==id):[...selected,id]
    if(!list.some(key=>key!=="fullauto" && get(key)))return toast.show({variant:"info",message:"Keep at least one shortcut active"})
    persist({activeSetups:list})
  }
  function preview(row) {
    const body = content(row)
    const controls = body.sidebar
    const list = Object.entries(body).flatMap(([key, value]) => Array.isArray(value) && value.length ?
      [key + " · " + value.join(", ")] : [])
    if (controls) {
      list.push("Transcript · " + controls.transcriptDetail + " · thinking " + controls.thinking +
        (controls.thinkingExpanded == null ? "" : controls.thinkingExpanded ? " expanded" : " collapsed"))
      list.push("Auto-learn · " + (controls.memoryLearn ? "on" : "off") + " · delivery " + controls.queueBatch)
      const tests = Object.entries(controls.testingPreferences ?? {}).filter(([,v])=>v!=="auto")
      list.push("Testing · " + (controls.testingEnabled === false ? "Off · " : "") + (tests.map(([k,v])=>k+" "+v).join(", ") || "automatic"))
    }
    const header = list.length ? "## Selections\n\n" + list.join("\n\n") + "\n\n" : ""
    props.preview(row.name, header + promptReport(props.compose(body) ?? ""))
  }
  function configure(row) {
    if(!row)return
    const own=custom(row.id)
    const builtin=!!builtInSetup(row.id) && !isRemoteLinkInput()
    dialog.push(()=><DialogSelect title={row.name+" · setup options"} options={[
      {title:"Preview full AGENTS.md",value:"preview"},
      {title:"Include in Shift+Tab",value:"active",footer:selection().includes(row.id)?"on":"off"},
      {title:"Save a copy…",value:"copy"},
      ...(own||builtin?[
        {title:"Copy current settings to this setup…",value:"capture"},
        {title:"Edit handwritten AGENTS.md…",value:"write",description:"save as exact Markdown"},
        ...(row.mix.handwritten == null ? [{title:"Edit layers in this session",value:"mix",description:"use Copy current when ready to save"}] : []),
        {title:"Rename…",value:"name"},{title:"Change folder…",value:"folder"},
        {title:builtin?"Hide built-in setup":"Remove setup…",value:"delete"}
      ]:[]),
      {title:"Show FULLAUTO",value:"auto",footer:config.autoSetupsEnabled?"on":"off"},
      ...(config.autoSetupsEnabled?[{title:"FULLAUTO pool",value:"pool",footer:config.autoSetupsAll?"all saved":"selected only"}]:[]),
      {title:"Temporary changes",value:"lifetime",footer:lifetime.find(([id])=>id===(config.setupLifetime??"manual"))?.[1]},
      {title:"Reload saved values",value:"reload",footer:"Alt+R"},
    ]} onSelect={o=>{
      const id=o.value
      if(id==="preview")return preview(row)
      if(id==="auto"||id==="pool"){toggleAutomatic(id);return dialog.pop()}
      if(id==="active"){include(row.id);return dialog.pop()}
      if(id==="lifetime")return duration()
      if(id==="reload"){props.reload();return dialog.clear()}
      if(id==="copy")return ask("New setup name",row.name+" copy",name=>create(name,content(row)))
      if(!own&&!builtin)return
      if(builtin&&isRemoteLinkInput())return
      if(id==="delete"&&builtin){
        if(saveBuiltIn(row,{hidden:true}))dialog.pop()
        return
      }
      if(id==="name"||id==="folder")return ask("Setup "+id,row[id],v=>{if(replace({...row,[id]:v},row))dialog.pop()})
      if(id==="mix"){props.apply(switchSetup(mix(),row));return props.openAgents()}
      if(id==="write")return edit("AGENTS.md · "+row.name,props.compose(row.mix)??"",text=>{
        if(replace({...row,mix:{handwritten:text,sidebar:row.mix.sidebar}},row))dialog.pop()
      })
      if(id==="capture"||id==="delete")return dialog.push(()=><DialogConfirm title={id==="delete"?"Remove setup?":"Replace saved setup?"} message={row.name}
        onConfirm={()=>{
          if(id==="capture"){
            if(!replace({...row,mix:captureMix(config,mix())},row))return
          }
          else {
            if(mix().setupId===row.id)props.apply(useSetup(mix(),live))
            const rest=selection().filter(x=>x!==row.id)
            persist({agentSetups:config.agentSetups.filter(r=>r.id!==row.id),activeSetups:rest.some(id=>id!=="fullauto")?rest:["live"]})
          }
          dialog.pop();dialog.pop()
        }}/>)
    }}/>)
  }
  function toggleAutomatic(id) {
    if(id==="pool")return persist({autoSetupsAll:!config.autoSetupsAll})
    if(config.autoSetupsEnabled && mix().autoSetup)props.apply({...mix(),autoSetup:false})
    persist({autoSetupsEnabled:!config.autoSetupsEnabled})
  }
  function duration() {
    dialog.push(()=><DialogSelect title="Keep edits to a saved setup" current={config.setupLifetime??"manual"}
      options={lifetime.map(([value,title])=>({value,title}))}
      onSelect={o=>{persist({setupLifetime:o.value});dialog.pop()}}/>)
  }
  const choices=()=>setupRows().map(r=>({
    title:r.name,value:r.id,category:r.folder,description:r.id==="live"?"your unsaved working profile":automatic(r.id)?"local selection from the next prompt":r.mix.handwritten!=null?"handwritten AGENTS.md":(r.mix.toolWorkflows??[]).join(" · "),
    footer:"≈"+estimateText(props.compose(content(r)))+" tok",
    gutter:<text fg={selection().includes(r.id)?theme.success:theme.textMuted}>{selection().includes(r.id)?"[x]":"[ ]"}</text>,
  }))
  return <DialogSelect title={"Setups · "+setupName(mix())} current={current(mix())}
    order={(configRevision(), selection())} onOrder={activeSetups => persist({activeSetups})}
    options={[...choices(),
      {title:"Save current as…",value:":save",category:"Create",description:"profile, testing, auto-learn, delivery and display"},
      {title:"New handwritten AGENTS.md…",value:":raw",category:"Create"},
      {title:"New empty setup…",value:":empty",category:"Create"},
      {title:"Temporary changes",value:":time",category:"Behavior",footer:lifetime.find(([id])=>id===(config.setupLifetime??"manual"))?.[1]},
      {title:"Show FULLAUTO",value:":auto",category:"Behavior",footer:config.autoSetupsEnabled?"on":"off"},
      ...(config.autoSetupsEnabled?[{title:"FULLAUTO pool",value:":pool",category:"Behavior",footer:config.autoSetupsAll?"all saved":"selected only"}]:[]),
    ]}
    onRightClick={o=>configure(get(o.value))}
    onSelect={o=>{
      const row=get(o.value)
      if(row)return pick(row)
      if(o.value===":time")return duration()
      if(o.value===":auto"||o.value===":pool")return toggleAutomatic(o.value.slice(1))
      ask("New setup name","",name=>{
        if(o.value===":raw")return edit("AGENTS.md · "+name,"",text=>create(name,{handwritten:text}))
        create(name,o.value===":empty"?{}:captureMix(config,mix()))
      })
    }}
    actions={[
      {keybind:"ctrl+s",label:"include",run:o=>{if(get(o.value))include(o.value)}},
      {keybind:"ctrl+p",label:"preview",run:o=>{if(get(o.value))preview(get(o.value))}},
    ]}
    footer={<text fg={theme.textMuted}>Right-click options · Alt+R reload</text>}/>
}
