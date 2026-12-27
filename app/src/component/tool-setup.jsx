import { TextAttributes } from "@opentui/core"
import { useRenderer, useTerminalDimensions } from "@opentui/solid"
import { batch, createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js"
import { setupPrompt, selectionFor, resolveSelection, changeSelection, scopeRows } from "../../tools/setup/plan.mjs"
import { hardwareSummary } from "../../tools/setup/gpu.mjs"
import { accessFor } from "../context/access"
import { active, newSession } from "../context/tabs"
import { configRevision } from "../context/config"
import { harnessModel } from "../context/providers"
import { copyText } from "../context/clipboard"
import { refreshTools, scanError, setupMissing, watchSetup } from "../context/setup-tools"
import { theme } from "../context/theme"
import { useLayer } from "../context/keymap"
import { dialog, dialogWidth, mirrorPanel, truncate } from "../ui/dialog"
import { toast } from "../ui/toast"

const labels={ voice:"Local voice", creator:"Creative tools", audio:"Audio", bots:"Companions", rea:"REA", "rea-animation":"REA-Animation", local:"Local inference", development:"Development", desktop:"Desktop", documents:"Documents", gpu:"Graphics" }
const kinds=["install","setup"]

export function openToolSetup(feature, newChat) {
  const tab=active()
  dialog.replace(()=> <ToolSetup tab={tab} feature={feature} newChat={newChat}/>,undefined,"xlarge")
}

export function SetupHint() {
  onMount(()=>void refreshTools())
  const dimensions=useTerminalDimensions()
  return <Show when={setupMissing()}>
    <box paddingLeft={1} paddingRight={1} flexShrink={0} marginTop={1} onMouseUp={e=>{if(e.button===0)openToolSetup()}}>
      <text wrapMode="word" fg={theme.textMuted}>
        <span style={{fg:theme.primary}}><b>/setup-tools</b></span>
        {dimensions().width < 86 ? "  Choose missing tools to set up" : "  Choose missing tools and preview a setup prompt"}
      </text>
    </box>
  </Show>
}

function ToolSetup(props) {
  const renderer=useRenderer(), screen=useTerminalDimensions()
  const wide=()=>screen().width>=80
  const compact=()=>!wide() || screen().height<26
  const height=()=>Math.max(2,Math.min(25,Math.floor(screen().height*.78)-(compact()?9:11)))
  const width=()=>Math.min(dialogWidth("xlarge"),screen().width-2)-6
  const [snapshot,setSnapshot]=createSignal()
  const [requested,setRequested]=createSignal(new Set())
  const [pending,setPending]=createSignal(true)
  const [preview,setPreview]=createSignal(false)
  const [feature,setFeature]=createSignal(props.feature)
  const [column,setColumn]=createSignal(0)
  const [indices,setIndices]=createSignal([0,0])
  const [notice,setNotice]=createSignal("")
  let closed=false
  const owner=props.tab, initialId=owner.store.sessionID
  const sameTab=()=>!closed && !owner.disposed && active()===owner && (!initialId || owner.store.sessionID===initialId)
  const title=()=>feature()?"Set up tools · "+labels[feature()]:"Set up local tools"
  const rows=createMemo(()=>scopeRows(snapshot()?.rows ?? [],feature()))
  const chosen=createMemo(()=>resolveSelection(rows(),requested()))
  const columns=createMemo(()=>kinds.map(kind=>{
    const groups=new Map()
    for(const row of rows()) if(row.kind===kind){
      if(!groups.has(row.group))groups.set(row.group,[])
      groups.get(row.group).push(row)
    }
    return [...groups.values()].flat()
  }))
  const here=()=>columns()[column()][indices()[column()]]
  const access=()=>{
    configRevision()
    const model=props.newChat?.model
    return accessFor(model ? {model,engine:harnessModel(model)?.harness?.id} : owner.store)
  }
  const prompt=createMemo(()=>snapshot()?setupPrompt({hardware:snapshot().hardware,rows:rows()},requested(),access()):"")
  const remaining=()=>chosen().selected.size
  const hardware=()=>snapshot()?hardwareSummary(snapshot().hardware,true):""
  const targetReady=()=>props.newChat?!!props.newChat.model:
    owner.store.ready && !owner.store.booting && owner.store.status==="idle" && !owner.store.pause && !owner.store.revert &&
    !owner.store.permissionBlocked && !owner.store.authRequired && !owner.store.fatal && !owner.store.child && !owner.waitingItems().length
  const warning=()=>{
    if(notice())return notice()
    if(!targetReady())return "Copy the prompt, or run it in an idle, connected chat with an empty queue."
    const permissions=access()
    if(!permissions.installTools || !permissions.downloads)return "See /access for installs and downloads. Blocked steps become manual instructions."
    return "Optional AI setup uses tokens. Review the prompt and permissions before sending."
  }
  const canRun=()=>!!remaining() && !pending() && !!targetReady() && sameTab() && !scanError()

  function reset(view,keep=false) {
    const list=scopeRows(view?.rows??[],feature())
    const intent=keep ? new Set(list.filter(item=>requested().has(item.id)).map(item=>item.id)) : selectionFor(list)
    batch(()=>{
      setSnapshot(view)
      setRequested(intent)
      setPreview(false)
      setIndices([0,0])
      setColumn(list.some(r=>r.kind==="install")?0:1)
    })
  }
  async function check(keep=false) {
    setPending(true)
    setNotice("")
    const next=await refreshTools(true)
    if(closed)return
    reset(next,keep)
    setPending(false)
  }
  onMount(()=>void check())
  onCleanup(()=>{closed=true})
  const choose=mode=>{
    if(pending())return false
    setRequested(selectionFor(rows(),mode))
    setPreview(false)
    setNotice("")
  }
  const select=id=>{
    if(pending() || !rows().some(r=>r.id===id))return false
    setRequested(changeSelection(rows(),requested(),id))
    setPreview(false)
    setNotice("")
  }
  function focus(side,index) {
    if(!columns()[side]?.length)return
    setColumn(side)
    setIndices(prev=>prev.map((n,i)=>i===side?Math.max(0,Math.min(index,columns()[side].length-1)):n))
  }
  function toggleFeature() {
    if(pending())return
    const next=feature()?undefined:props.feature
    setFeature(next)
    reset(snapshot(),true)
  }
  function copy() {
    if(!prompt()||pending())return
    const ok=copyText(renderer,prompt())
    toast.show({variant:ok?"success":"warning",message:ok?"Setup prompt copied":"Clipboard unavailable. Select the preview text."})
  }

  async function run(expected) {
    if(!canRun() || !expected || expected!==prompt())return false
    setPending(true)
    try{
      // Rescan at the action boundary. Another device or a completed
      // installation can invalidate a review while this dialog is open.
      const current=await refreshTools(true)
      if(!sameTab() || !targetReady() || !current)return false
      const fresh=setupPrompt({hardware:current.hardware,rows:scopeRows(current.rows,feature())},requested(),access())
      if(fresh!==expected || expected!==prompt()){
        reset(current,true)
        setNotice("The selection or tool status changed. Review the updated prompt.")
        return false
      }
      let destination=owner
      if(props.newChat) {
        destination=await newSession()
        if(closed || destination.disposed || destination!==active())return false
        const {model,agent}=props.newChat
        if(model && model!==destination.store.model && await destination.setModel(model)===false) {
          setNotice("Could not select that model. Open a ready chat and try again.")
          return false
        }
        if(agent)destination.setAgent(agent)
      }
      if(closed || destination.disposed || destination!==active())return false
      if(!destination.store.ready || destination.store.status!=="idle" || destination.store.permissionBlocked ||
          destination.store.pause || destination.store.fatal || destination.store.authRequired || destination.waitingItems().length){
        setNotice("The selected model is not ready. Copy the prompt or retry after connecting.")
        return false
      }
      watchSetup(destination)
      destination.send(expected,{manual:true})
      dialog.clear()
      return true
    } catch (error) {
      if(!closed) setNotice("Setup prompt was not sent. "+String(error.message||error))
      return false
    } finally { if(!closed)setPending(false) }
  }
  function action({keybind,expectedPrompt}) {
    if(pending())return false
    if(keybind==="run")return run(expectedPrompt)
    if(keybind==="refresh"){ void check(true);return true }
    if(["recommended","none","all"].includes(keybind))return choose(keybind)
    if(keybind==="scope" && props.feature)return toggleFeature()
    return false
  }
  mirrorPanel(()=>({
    kind:"toolsetup",title:title(),hardware:hardware(),loading:pending(),error:scanError(),
    rows:columns().flat().map(({id,group,title,kind,reason,verify,risk,recommended})=>({
      id,group,title,kind,reason,verify,risk,recommended,selected:chosen().selected.has(id),required:chosen().required.has(id)
    })),
    prompt:prompt(),selectionCount:remaining(),canRun:canRun(),warning:warning(),
  }),{select:({value})=>select(value),action,close:()=>dialog.pop()})

  useLayer({priority:101,commands:()=>[],handler:e=>{
    if(e.ctrl||e.meta||pending())return false
    if(preview()){
      if(e.name==="escape"||e.name==="b")setPreview(false)
      else if(e.name==="c"||e.name==="y")copy()
      else if(e.name==="r")void run(prompt())
      else return false
      return true
    }
    const side=column(), index=indices()[side]
    if(e.name==="tab"||e.name==="left"||e.name==="right") {
      const next=e.name==="tab"?1-side:e.name==="right"?1:0
      focus(next,indices()[next])
    } else if(e.name==="up"||e.name==="down")focus(side,index+(e.name==="up"?-1:1))
    else if(e.name==="pageup"||e.name==="pagedown")focus(side,index+(e.name==="pageup"?-1:1)*height())
    else if(e.name==="home"||e.name==="end")focus(side,e.name==="home"?0:Infinity)
    else if(e.name==="return"||e.name==="space")select(here()?.id)
    else if(e.name==="p"&&prompt())setPreview(true)
    else if(e.name==="a")choose("all")
    else if(e.name==="n")choose("none")
    else if(e.name==="d")choose("recommended")
    else if(e.name==="r")void check(true)
    else if(e.name==="f"&&props.feature)toggleFeature()
    else return false
    return true
  }})

  const button=(label,action,enabled=true,accent=false)=>
    <box flexShrink={0} paddingLeft={1} paddingRight={1} onMouseUp={e=>{if(enabled&&e.button===0)action()}}
      backgroundColor={enabled&&accent?theme.primary:theme.backgroundElement}>
      <text fg={!enabled?theme.textMuted:accent?theme.selectedListItemText:theme.text}>{label}</text>
    </box>
  function Column(props) {
    const side=props.index
    const list=()=>columns()[side]
    const group=()=>list()[indices()[side]]?.group
    const size=()=>height()
    const start=()=>Math.max(0,Math.min(list().length-size(),indices()[side]-Math.floor(size()/2)))
    const visible=createMemo(()=>list().slice(start(),start()+size()))
    const colWidth=()=>Math.floor((width()-(wide()?2:0))/(wide()?2:1))
    const count=()=>list().filter(r=>chosen().selected.has(r.id)).length
    return <box flexGrow={1} flexBasis={0} minWidth={0} height={size()+1}
      onMouseScroll={e=>focus(side,indices()[side]+(e.scroll.direction==="up"?-3:3))}>
      <box flexDirection="row" gap={1} onMouseUp={()=>focus(side,indices()[side])}>
        <text fg={column()===side?theme.primary:theme.text} attributes={TextAttributes.BOLD}>{side===0?"Install":"Set up"} {count()}/{list().length}</text>
        <text fg={theme.textMuted} flexGrow={1} wrapMode="none" truncate>{group()}</text>
      </box>
      <Show when={list().length} fallback={<text fg={theme.textMuted}>Nothing missing</text>}>
        <For each={visible()}>{(row,offset)=>{
          const index=()=>start()+offset()
          const selected=()=>chosen().selected.has(row.id)
          const focused=()=>side===column()&&indices()[side]===index()
          const mark=()=>chosen().required.has(row.id)?" ↳":row.risk?" !":row.recommended?" ★":""
          return <box flexDirection="row" gap={1} paddingLeft={1} paddingRight={1} height={1}
            backgroundColor={focused()?theme.backgroundElement:theme.backgroundPanel}
            onMouseUp={e=>{if(e.button===0){focus(side,index());select(row.id)}}}>
            <text fg={selected()?theme.success:theme.textMuted}>{selected()?"[✓]":"[ ]"}</text>
            <text fg={focused()?theme.primary:theme.text} flexGrow={1} truncate wrapMode="none">
              {truncate(row.title,Math.max(4,colWidth()-10))}{mark()}
            </text>
          </box>
        }}</For>
      </Show>
    </box>
  }
  return <box paddingLeft={2} paddingRight={2} paddingBottom={1} gap={compact()?0:1}>
    <box flexDirection="row" gap={1}>
      <text fg={theme.text} flexGrow={1} truncate wrapMode="none"><b>{title()}</b>  {remaining()} selected</text>
      <text fg={theme.textMuted} onMouseUp={()=>dialog.pop()}>esc</text>
    </box>
    <Show when={snapshot() && !pending() && !scanError()} fallback={
      <text fg={scanError()?theme.warning:theme.textMuted} onMouseUp={()=>void check(true)}>{scanError()||"Checking local tools…"}</text>}>
      <Show when={!preview()} fallback={<>
        <scrollbox focused height={height()+2} scrollbarOptions={{visible:true}}>
          <text fg={theme.text} wrapMode="word">{prompt()}</text>
        </scrollbox>
        <text fg={theme.textMuted} wrapMode="word">{warning()}</text>
        <box flexDirection="row" gap={1}>
          {button("b Back",()=>setPreview(false))}
          {button("c Copy",copy)}
          {button("r Send · uses tokens",()=>void run(prompt()),canRun(),true)}
        </box>
      </>}>
        <Show when={screen().height>=19}><text fg={theme.textMuted} wrapMode="none" truncate>{hardware()}</text></Show>
        <box flexDirection="row" gap={1} flexWrap="wrap">
          {button(screen().width<54?"d Best":"d Recommended",()=>choose("recommended"))}
          {button("a All",()=>choose("all"))}
          {button("n None",()=>choose("none"))}
          {button(screen().width<54?"r Scan":"r Check again",()=>void check(true))}
          <Show when={props.feature}>{button(feature()?"f All tools":"f Feature",toggleFeature)}</Show>
        </box>
        <Show when={rows().length} fallback={<text fg={theme.success}>All checked tools are ready.</text>}>
          <Show when={!wide()}><box flexDirection="row" gap={2}>
            {button("Install",()=>focus(0,indices()[0]),!!columns()[0].length,column()===0)}
            {button("Set up",()=>focus(1,indices()[1]),!!columns()[1].length,column()===1)}
          </box></Show>
          <box flexDirection="row" gap={2}>
            <Show when={wide()||column()===0}><Column index={0}/></Show>
            <Show when={wide()||column()===1}><Column index={1}/></Show>
          </box>
          <text fg={theme.textMuted} wrapMode="none" truncate>
            <span style={{fg:theme.secondary}}>{here()?.group} · </span>{here()?.reason}
          </text>
          <Show when={here()?.risk}><text fg={theme.warning} wrapMode="none" truncate>{here()?.risk}</text></Show>
          <box flexDirection="row" justifyContent="space-between">
            <text fg={theme.textMuted} wrapMode="none" truncate>{wide()?"Tab column · Space select · ★ recommended · ↳ required":screen().width<48?"Tab · Space":"Tab switch · Space select"}</text>
            {button("p Preview prompt",()=>setPreview(true),!!prompt(),true)}
          </box>
        </Show>
      </Show>
    </Show>
  </box>
}
