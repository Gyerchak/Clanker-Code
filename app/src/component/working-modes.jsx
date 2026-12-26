import { randomUUID } from "node:crypto"
import { config, configRevision, saveConfig } from "../context/config"
import { active } from "../context/tabs"
import { agentList, currentModeIds } from "../context/session"
import { dialog, DialogSelect, DialogPrompt, DialogText, DialogConfirm, mirrorPreview } from "../ui/dialog"
import { useTerminalDimensions } from "@opentui/solid"
import { estimateText } from "../context/setupchoices.js"
import { theme } from "../context/theme"
import { toast } from "../ui/toast"

function Preview(props) {
  const size=useTerminalDimensions()
  const text=props.mode.prompt || (props.mode.mode === "plan" ? "Read-only planning." : "Use the normal task instructions.")
  const footer="≈"+estimateText(text)+" tokens"
  mirrorPreview(props.mode.name,text,footer)
  return <box gap={1} paddingLeft={3} paddingRight={3} paddingBottom={1}>
    <text fg={theme.primary}>{props.mode.name} · {props.mode.mode} · {footer}</text>
    <scrollbox maxHeight={Math.max(3, size().height-14)} focused><text fg={theme.text}>{text}</text></scrollbox>
  </box>
}

export function WorkingModes(props) {
  const tab=active()
  const rows=()=>(configRevision(),agentList())
  const selected=()=>(configRevision(),currentModeIds())
  const mine=id=>config.agentModes?.some(row=>row.id===id)
  const find=id=>rows().find(row=>row.id===id)
  const pick=row=>{if(tab===active())tab.setAgent(row.id);dialog.clear()}
  function save(row) {
    config.agentModes=[...(config.agentModes??[]).filter(x=>x.id!==row.id),row]
    if(!selected().includes(row.id))config.activeModes=[...selected(),row.id]
    saveConfig()
    if(tab.currentAgent().id===row.id)tab.setAgent(row.id)
  }
  function include(id) {
    const ids=selected()
    const next=ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]
    if(!next.some(v=>find(v)&&v!=="fullauto"))return toast.show({variant:"info",message:"Keep one working mode active"})
    config.activeModes=next
    saveConfig()
  }
  function write(row,create=false) {
    const named=name=>{
      const id=create?"custom-"+randomUUID():row.id
      dialog.push(()=><DialogText value={row.prompt??""} title={"Instructions · "+name}
        onConfirm={prompt=>{save({id,name,mode:row.mode??"default",prompt});dialog.pop()}}/>)
    }
    if(!create)return named(row.name)
    dialog.push(()=><DialogPrompt title="Mode name" onConfirm={name=>{
      if(!name.trim())return
      dialog.pop()
      named(name.trim())
    }}/>)
  }
  function remove(row){
    if(!mine(row.id))return
    dialog.push(()=><DialogConfirm title={"Remove "+row.name+"?"} message="Your other modes will stay in place." onConfirm={()=>{
      if(tab.currentAgent().id===row.id)tab.setAgent("build")
      config.agentModes=config.agentModes.filter(x=>x.id!==row.id)
      config.activeModes=selected().filter(id=>id!==row.id)
      if(!config.activeModes.some(id=>id!=="fullauto"))delete config.activeModes
      saveConfig()
      dialog.pop()
      dialog.pop()
    }}/>)
  }
  function preview(row) { if(row)dialog.push(()=><Preview mode={row}/>) }
  function options(row) {
    if(!row)return
    dialog.push(()=><DialogSelect title={row.name+" · settings"} options={[
      {title:"Preview full instructions",value:"preview"},
      {title:"Include in Tab cycle",value:"include",footer:selected().includes(row.id)?"on":"off"},
      {title:"Copy as custom mode…",value:"copy"},
      ...(mine(row.id)?[
        {title:"Edit instructions…",value:"edit"},
        {title:"Rename…",value:"rename"},
        {title:"Permissions…",value:"permissions",footer:row.mode},
        {title:"Delete…",value:"delete"}
      ]:[]),
      {title:"Show FULLAUTO",value:"auto",footer:config.autoModesEnabled?"on":"off"},
      {title:"FULLAUTO pool",value:"pool",footer:config.autoModesAll?"all modes":"selected only"},
    ]} onSelect={o=>{
      switch(o.value){
        case "preview":return preview(row)
        case "copy":return write(row,true)
        case "edit":return write(row)
        case "delete":return remove(row)
        case "include":include(row.id);return dialog.pop()
        case "rename":return dialog.push(()=><DialogPrompt title="New name" value={row.name} onConfirm={name=>{
          if(name.trim())save({...row,name:name.trim()});dialog.pop();dialog.pop()
        }}/>)
        case "permissions":return dialog.push(()=><DialogSelect title="Mode permissions" current={row.mode} options={props.permissions}
          onSelect={o=>{save({...row,mode:o.value});dialog.pop();dialog.pop()}}/>)
        default:change(o.value);dialog.pop()
      }
    }}/>)
  }
  function change(key) {
    if(key==="auto"){
      if(config.autoModesEnabled && tab.currentAgent().id==="fullauto")tab.setAgent("build")
      config.autoModesEnabled=!config.autoModesEnabled
    }else config.autoModesAll=!config.autoModesAll
    saveConfig()
  }
  const entries=()=>[
    ...rows().map(row=>({title:row.name,value:row.id,category:mine(row.id)?"Your modes":"Built-in",
      description:(row.prompt?.length > 46 ? row.prompt.slice(0,43).replace(/\s+\S*$/,"")+"…" : row.prompt?.split("\n")[0]) || (row.id==="plan"?"Read-only exploration":row.id==="fullauto"?"Match intent locally":"Work within your permissions"),
      gutter:<text fg={selected().includes(row.id)?theme.success:theme.textMuted}>{selected().includes(row.id)?"[x]":"[ ]"}</text>,
      footer:"≈"+estimateText(row.prompt)+" tok"})),
    {title:"Add a mode…",value:":add",category:"Configure"},
    {title:"Show FULLAUTO",value:":auto",category:"Configure",footer:config.autoModesEnabled?"on":"off"},
    ...(config.autoModesEnabled?[{title:"FULLAUTO pool",value:":pool",category:"Configure",footer:config.autoModesAll?"all modes":"selected only"}]:[]),
    ...tab.store.agents.map(row=>({title:row.name,value:"subagent:"+row.name,category:"Subagents",description:row.description})),
  ]
  return <DialogSelect title="Working modes · Tab" options={entries()} current={tab.currentAgent().id}
    order={(configRevision(), config.activeModes ?? selected())}
    onOrder={ids => { config.activeModes = ids; saveConfig() }}
    onRightClick={o=>options(find(o.value))}
    onSelect={o=>{
      if(o.value===":add")return write({},true)
      if(o.value.startsWith("subagent:")){props.mention(o.value.slice(9));return dialog.clear()}
      if(o.value.startsWith(":"))return change(o.value.slice(1))
      const mode=find(o.value);if(mode)pick(mode)
    }}
    actions={[
      {keybind:"ctrl+p",label:"preview",run:o=>preview(find(o.value))},
      {keybind:"ctrl+s",label:"cycle",run:o=>{if(find(o.value))include(o.value)}},
      {keybind:"ctrl+d",label:"delete",run:o=>{if(mine(o.value))options(find(o.value))}},
    ]}
    footer={<text fg={theme.textMuted}>Right-click options</text>}/>
}
