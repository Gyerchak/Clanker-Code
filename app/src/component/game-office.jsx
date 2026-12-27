import { createEffect, createMemo, createSignal, For, onCleanup, Show, untrack } from "solid-js"
import { useTerminalDimensions } from "@opentui/solid"
import { TextAttributes } from "@opentui/core"
import { officeCatalog, inspectRoom, localRooms } from "../context/gameoffice.js"
import { active } from "../context/tabs"
import { speakerState } from "../context/companion.js"
import { isRemoteLinkInput } from "../context/filelinks.js"
import { theme } from "../context/theme"
import { useLayer } from "../context/keymap"
import { dialog, DialogSelect, dialogWidth } from "../ui/dialog"

const tabs=["Tasks","Messages","Work"]
const activeStatus = s=>s==="Running"||s==="running"
export function GameOffice(props) {
  const size=useTerminalDimensions()
  const width=()=>Math.min(size().width-5,dialogWidth("xlarge")-4)
  const columns=()=>Math.min(4,Math.max(1,Math.floor(width()/23)))
  const capacity=()=>columns()*(size().height>=35?2:1)
  const [rooms,setRooms]=createSignal([])
  const [selected,select]=createSignal(0)
  const [page,setPage]=createSignal(0)
  const [detail,setDetail]=createSignal()
  const [status,setStatus]=createSignal("")
  const [offset,setOffset]=createSignal(0)
  const [refresh,tick]=createSignal(0)
  let catalogSeq=0,detailSeq=0
  const allowed=()=>!!props.local?.() && !isRemoteLinkInput()
  const current=createMemo(()=>rooms()[selected()])
  const buddy=()=>speakerState(active().store.sessionID)
  const go=i=>{ select(Math.max(0,Math.min(rooms().length-1,i)));setOffset(0) }
  const switchPage=i=>{setPage(i);setOffset(0)}
  const shown=createMemo(()=>{
    const start=Math.floor(selected()/capacity())*capacity()
    return rooms().slice(start,start+capacity()).map((room,i)=>({...room,index:start+i}))
  })
  const load=async privateView=>{
    const seq=++catalogSeq
    setStatus("Reading local index…")
    try {
      const result=privateView?await officeCatalog():localRooms(false)
      if (seq!==catalogSeq || privateView!==allowed()) return
      const id=current()?.id
      setRooms(result.sessions)
      go(Math.max(0,result.sessions.findIndex(item=>item.id===id)))
      tick(n=>n+1)
      setStatus(privateView?"Local · no tokens":"Open tabs only")
    } catch { if(seq===catalogSeq)setStatus("Index unavailable · R to retry") }
  }
  createEffect(()=>{
    const priv=allowed()
    setRooms([])
    untrack(()=>void load(priv))
  })
  createEffect(()=>{
    const item=current(), priv=allowed(), seq=++detailSeq
    refresh()
    setDetail()
    if (!item) return
    const id=setTimeout(async()=>{
      try {
        const d=await inspectRoom(item.id,priv)
        if(seq===detailSeq && priv===allowed())setDetail(d??{})
      } catch { if(seq===detailSeq)setDetail({error:true}) }
    },70)
    onCleanup(()=>clearTimeout(id))
  })
  const timer=setInterval(()=>{
    if(rooms().some(room=>room.status!=="Saved")) {
      const live=localRooms(false)
      const id=current()?.id
      const item=live.sessions.find(r=>r.id===id)
      if(item && (activeStatus(item.status)||item.status!==current().status)) {
        const position=selected()
        setRooms(list=>list.map((r,i)=>i===position?item:r))
      }
    }
  },3000)
  onCleanup(()=>{clearInterval(timer);catalogSeq++;detailSeq++})
  const lines=createMemo(()=>{
    const d=detail()
    if(!d)return []
    const entries=page()===0?d.tasks:page()===1?d.messages?.slice().reverse():d.work
    return entries?.map(row=>page()===0?
      [row.status,row.title,row.detail].filter(Boolean).join(" · "):page()===1?
      (row.role==="assistant"?"Agent":"You")+"  "+row.text:row.name)??[]
  })
  const browse=()=>{
    if(!allowed())return
    dialog.push(()=><DialogSelect localOnly title="Find a session" options={rooms().map(room=>({
      value:room.id,title:room.title,footer:room.status}))} onSelect={row=>{
        const target=row.value
        props.saved.gameSelection=target
        dialog.pop()
    }}/>,undefined,"large")
  }
  const owner=props.saved
  createEffect(()=>{
    const id=owner?.gameSelection, index=rooms().findIndex(r=>r.id===id)
    if(index>=0){delete owner.gameSelection;go(index)}
  })
  const scroll=n=>setOffset(o=>Math.max(0,Math.min(lines().length-1,o+n)))
  useLayer({priority:101,commands:()=>[],handler:e=>{
    if(e.ctrl||e.meta)return false
    if(e.name==="left"||e.name==="a")go(selected()-1)
    else if(e.name==="right"||e.name==="d")go(selected()+1)
    else if(e.name==="up"||e.name==="w")go(selected()-columns())
    else if(e.name==="down"||e.name==="s")go(selected()+columns())
    else if(e.name==="tab"||e.name==="return")switchPage((page()+1)%3)
    else if(e.name==="home")go(0)
    else if(e.name==="end")go(rooms().length-1)
    else if(e.name==="pageup")scroll(-1)
    else if(e.name==="pagedown")scroll(1)
    else if(e.name==="r")void load(allowed())
    else if(e.name==="m")props.map()
    else if(e.name==="f")browse()
    else return false
    return true
  }})
  const height=()=>Math.max(2,Math.floor(size().height*.74)-(size().height>=35?17:11))
  return <box paddingLeft={2} paddingRight={2} paddingBottom={1}>
    <box flexDirection="row" gap={2}>
      <text fg={theme.primary} attributes={TextAttributes.BOLD} wrapMode="none" truncate flexGrow={1}>▦  Studio · experimental</text>
      <Show when={allowed()}><text fg={theme.secondary} onMouseUp={browse}>f Find</text></Show>
      <text fg={theme.secondary} onMouseUp={props.map}>m Map</text>
      <text fg={theme.textMuted} onMouseUp={()=>dialog.pop()}>esc</text>
    </box>
    <box flexDirection="row" gap={1}>
      <text fg={theme.textMuted} flexGrow={1} wrapMode="none" truncate>{rooms().length?selected()+1:0}/{rooms().length} rooms · {status()}</text>
      <text fg={theme.primary} onMouseUp={()=>void load(allowed())}>r Refresh</text>
    </box>
    <box flexDirection="row" flexWrap="wrap" marginTop={1}>
      <For each={shown()}>{room=>{
        const focus=()=>room.index===selected()
        return <box width={Math.max(12,Math.floor(width()/columns())-1)} marginRight={1} marginBottom={1}
          paddingLeft={1} paddingRight={1} backgroundColor={focus()?theme.backgroundElement:theme.background}
          onMouseUp={e=>{if(!e.button)go(room.index)}}>
          <text wrapMode="none" truncate fg={focus()?theme.primary:theme.textMuted}>{focus()?"◆ ":"◇ "}{room.title}</text>
          <text fg={activeStatus(room.status)?theme.success:theme.textMuted} wrapMode="none" truncate>
            {activeStatus(room.status)?"▣ ═╤═ ▣":"□ ─┬─ □"}{"   "+room.status}
          </text>
          <text fg={theme.secondary} wrapMode="none" truncate>{focus()?" ◉ ╱╲   ♢ "+(buddy()?.name||"Mote"):"   ░░   ░░"}</text>
        </box>
      }}</For>
    </box>
    <box flexDirection="row" gap={2}>
      <For each={tabs}>{(label,i)=><text fg={page()===i()?theme.primary:theme.textMuted}
        onMouseUp={()=>switchPage(i())}>{label}{page()===i()?" "+lines().length:""}</text>}</For>
    </box>
    <box height={height()} overflow="hidden" onMouseScroll={e=>scroll(e.scroll?.direction==="up"?-1:1)}>
      <Show when={lines().length} fallback={<text fg={theme.textMuted}>
        {!detail()?"Opening room…":detail().error?"Could not read the saved history.":page()===2?"No linked work folders.":"No recorded "+tabs[page()].toLowerCase()+"."}
      </text>}>
        <For each={lines().slice(offset(),offset()+height())}>{line=><text fg={theme.text} wrapMode="word" flexShrink={0}>{line}</text>}</For>
      </Show>
    </box>
    <text fg={theme.textMuted} truncate wrapMode="none">Arrows move · Tab view · PgUp/PgDn scroll · /game in clanker-web for the animated studio</text>
  </box>
}
