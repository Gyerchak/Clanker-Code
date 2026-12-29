import { createMemo } from "solid-js"
import { dialog, DialogPrompt, DialogSelect } from "../ui/dialog"
import { theme } from "../context/theme"
import { toast } from "../ui/toast"
import { active } from "../context/tabs"
import { isRemoteLinkInput } from "../context/filelinks.js"
import { saveKey } from "../context/providers"
import { findCopilot } from "../context/copilot.js"
import { mediaKey } from "../context/generation.js"
import { creatorState } from "../../tools/studio/creative.mjs"
import { listLocalCheckpoints } from "../../tools/studio/generation-local.mjs"
import { generationChoices, generationPlan, serverName, validModel, hasSeed } from "../../tools/studio/generation.mjs"
import { allowedSources, changeSource, sourceOrder, sourceTitles } from "../../tools/studio/generation-policy.mjs"

const labels = {size:"Size",quality:"Quality",seed:"Seed",imageSize:"Resolution",aspectRatio:"Aspect ratio",
  duration:"Duration (s)",resolution:"Resolution",frames:"Frames",steps:"Steps",cfg:"Guidance (CFG)",promptExtend:"Expand prompt"}
const display = x => typeof x === "boolean" ? x ? "On" : "Off" : String(x)
const mediums = {image:"Picture generation",video:"Video generation"}
const notice = message => toast.show({variant:"info", message, duration:5000})

export function sourceCommands(getMix,editCreator,scope) {
  function open(kind,advanced) {
    if (isRemoteLinkInput()) return
    scope()
    const owner=active(), id=owner.store.sessionID
    const state=()=>creatorState(getMix())
    const matches=()=>!owner.disposed && active()===owner && owner.store.sessionID===id && !isRemoteLinkInput()
    const title=mediums[kind]
    const allowed=()=>allowedSources(state(),kind)
    const hasMcp=source=>owner.store.mcp.some(row=>row.name===serverName(source) && row.access==="enabled")
    const save=(source,patch)=>{
      if (!matches() || (patch!==undefined && !allowed().includes(source))) return notice("Reopen the source picker in the current tab.")
      editCreator(changeSource(state(),kind,source,patch))
    }
    const routeLabel=source=>{
      const spec=generationChoices[kind][source]
      const route=state().generation?.[kind]?.advanced?.[source]?.route
      if (spec.mcpOnly || route==="mcp" || (route!=="direct" && hasMcp(source))) {
        if (hasMcp(source)) return serverName(source)+" · MCP"
        return "Needs "+serverName(source)+" MCP"
      }
      if (source==="local") return "ComfyUI · local server"
      if (source==="copilot") return findCopilot() ? "Copilot CLI · eligible plan" : "Copilot CLI needed"
      return mediaKey(source) ? "API key saved · paid" : "API key needed · paid"
    }
    const choose=(title,choices,current,set)=>dialog.push(()=><DialogSelect localOnly profilePicker title={title}
      current={String(current)} options={choices.map(choice=>({title:display(choice),value:String(choice),choice}))}
      onSelect={row=>{dialog.pop();set(row.choice)}}/>)
    const ask=(title,done,secret=false)=>dialog.push(()=><DialogPrompt localOnly title={title} secret={secret}
      placeholder={secret?"Stored in local auth.json":"Enter a value"}
      onConfirm={value=>{if(matches() && done(value.trim())!==false)dialog.pop()}}/>)
    function configure(source) {
      if (!matches() || !allowed().includes(source)) return notice("Check this source first.")
      const spec=generationChoices[kind][source]
      const stored=()=>state().generation?.[kind]?.advanced?.[source] ?? {}
      const plan=()=>generationPlan(state(),kind,source,hasMcp(source))
      const set=(key,value)=>save(source,{settings:{...stored().settings,[key]:value}})
      const rows=()=>{
        if(!allowed().includes(source))return []
        let model,settings
        try { ({model,settings}=plan()) }
        catch {return [{title:"Reset invalid source options",value:"reset"}]}
        return [
          {title:"Connection",value:"route",footer:spec.mcpOnly?"MCP only":stored().route ?? "auto",description:routeLabel(source)},
          {title:"Model",value:"model",footer:model,description:source==="copilot"?"Image model managed by Copilot":undefined},
          ...(source==="local" && kind==="image" ? [{title:"Checkpoint",value:"checkpoint",footer:settings.checkpoint ?? "Auto if one installed"}] : []),
          ...Object.keys(spec.settings).map(key=>({title:labels[key]||key,value:key,footer:display(settings[key])})),
          ...(hasSeed(source) ? [{title:"Seed",value:"seed",description:"Blank uses a fresh seed",footer:String(settings.seed??"Random")}] : []),
          ...(!spec.mcpOnly && !["local","copilot"].includes(source) ? [{title:"Connect API key…",value:"key",description:source==="qwen"?"Alibaba Model Studio · Singapore":"Save for media only"}] : []),
          {title:"Reset source options",value:"reset",description:"Keep this source checked and preserve credentials"},
        ]
      }
      dialog.push(()=><DialogSelect localOnly profilePicker title={title+" · "+sourceTitles[source]} options={rows()}
        onSelect={async row=>{
          if (!matches() || !allowed().includes(source)) return
          const key=row.value
          if(key==="reset")return save(source,null)
          if(key==="route"){
            if(spec.mcpOnly)return notice("Connect and share "+serverName(source)+" in /mcps.")
            return choose("Connection · "+serverName(source),["auto","direct","mcp"],stored().route??"auto",route=>save(source,{route}))
          }
          if(key==="model"){
            if(spec.mcpOnly)return ask("MCP model ID",name=>{
              if (!validModel(name)) {notice("Enter a model ID using letters, numbers, dot, dash, slash or underscore.");return false}
              save(source,{model:name})
            })
            return choose("Model",spec.models,plan().model,model=>save(source,{model}))
          }
          if(key==="checkpoint"){
            const parent=dialog.top
            try {
              const list=await listLocalCheckpoints()
              if (matches() && parent===dialog.top && allowed().includes(source))
                choose("Local checkpoint",["Automatic",...list],plan().settings.checkpoint??"Automatic",name=>set(key,name==="Automatic"?undefined:name))
            } catch(error) {notice(error.message)}
            return
          }
          if(key==="key")return ask(sourceTitles[source]+" · media API key",value=>{
            if(!value || !allowed().includes(source))return false
            saveKey("media-"+source,value)
            notice("Media API key saved locally.")
          },true)
          if(key==="seed")return ask("Seed · 0 to 2147483647",value=>{
            if(value && (!/^\d+$/.test(value) || Number(value)>2147483647)){ notice("Use an integer between 0 and 2147483647.");return false }
            set(key,value?Number(value):undefined)
          })
          if (spec.settings[key]) choose(labels[key]||key,spec.settings[key],plan().settings[key],choice=>set(key,choice))
        }}
        footer={<text fg={theme.textMuted}>{spec.mcpOnly ? "Requires a compatible "+serverName(source)+" server. No browser fallback." :
          source==="gemini" && kind==="video" ? "Omni uses stored Google interactions for video delivery. Charges may apply." :
          "Auto prefers an enabled media MCP server, then the direct connection. No automatic retries on another service."}</text>}/>)
    }
    const advancedList=()=>dialog.push(()=><DialogSelect localOnly title={title+" · Advanced"}
      emptyText="Select a source first" options={allowed().map(source=>({title:sourceTitles[source],value:source,description:routeLabel(source)}))}
      onSelect={row=>configure(row.value)}/>)
    const panel=()=>{
      const rows=createMemo(()=>[
        ...sourceOrder[kind].map(source=>{
          const on=allowed().includes(source)
          return {title:sourceTitles[source],value:source,description:on?routeLabel(source):"Off",
            gutter:<text fg={on?theme.success:theme.textMuted}>{on?"[x]":"[ ]"}</text>}
        }),
        {title:"Advanced…",value:":advanced",description:"Models and settings for enabled sources",footer:String(allowed().length)},
      ])
      return <DialogSelect localOnly profilePicker title={title+" · Allowed sources"} options={rows()}
        onSelect={row=>row.value===":advanced"?advancedList():save(row.value)}
        onRightClick={row=>row.value===":advanced"?advancedList():configure(row.value)}
        footer={<text fg={theme.textMuted}>{!allowed().length?"No generation allowed for this medium." :
          "Enter toggles · Right-click for model and options · Only checked sources can run."}</text>}/>
    }
    dialog.push(panel,undefined,"large")
    if (advanced) advancedList()
  }
  return ["image","video"].flatMap(kind=>[
    {name:kind+"-sources",title:mediums[kind]+" sources",category:"Agent",slashName:kind+"-sources",
      slashAliases:kind==="image"?["picture-sources"]:[],run:()=>open(kind,false)},
    {name:kind+"-sources.advanced",title:mediums[kind]+" advanced",category:"Agent",run:()=>open(kind,true)},
  ])
}
