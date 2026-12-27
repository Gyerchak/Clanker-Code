import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js"
import { active } from "../context/tabs"
import { onSessionEvent, orchestrator } from "../context/session"
import { companionSpeaksOnRead, announceSpeaker, modifySpeaker, portraits, speakerExcerpt, speakerProfile, speakerSlots, speakerState } from "../context/companion.js"
import { claudeAvailable } from "../context/claudesdk"
import { isRemoteLinkInput } from "../context/filelinks.js"
import { runCommand } from "../context/keymap"
import { theme } from "../context/theme"
import { condense, setVc, singers, speak, speechExcerpt, stopSpeaking, vc, voice } from "../context/voice"
import { dialog, DialogPrompt, DialogSelect } from "../ui/dialog"
import { toast } from "../ui/toast"

let serial=0
const ids = new WeakMap()
const eligible = tab => !tab.store.engine && claudeAvailable()
function change(tab, patch) {
  if (isRemoteLinkInput() || tab!==active()) return
  serial++
  if (patch.enabled===false) stopSpeaking()
  if (patch.enabled && !vc().enabled) setVc({enabled:true})
  modifySpeaker(tab.store.sessionID,patch)
  if ("enabled" in patch) tab.refreshProfile()
}
export function toggleSpeaker() {
  const tab=active()
  change(tab,{enabled:!speakerSlots(tab.store.sessionID)})
}
export function watchSpeaker() {
  const off=onSessionEvent(e=>{
    if (e.type==="idle" && !e.error && e.session===active() && companionSpeaksOnRead(e.session.store.sessionID))
      void readAloud(e.session,false)
  })
  onCleanup(()=>{ serial++;off() })
}
async function readAloud(tab,manual) {
  const sid=tab.store.sessionID
  const p=speakerProfile(sid)
  const turn=tab.store.messages.findLast(row=>row.type==="assistant" && !row.localSpeech && !row.fromChain && row.end!=null)
  if (!turn || !sid || !speakerSlots(sid)) {
    if (manual) toast.show({variant:"info",message:"Enable the speaker and wait for a finished reply."})
    return
  }
  if (!manual && ids.get(tab)===turn.id) return
  const words=turn.parts.filter(part=>part.type==="text"&&!part.plan&&!part.progress).map(part=>part.text).join(" ")
  const short=speakerExcerpt(speechExcerpt(words),p)
  if (!short) return
  const generation=++serial
  ids.set(tab,turn.id)
  let line=short, style
  if (p.ai && eligible(tab)) {
    try {
      const result=await condense(words.slice(0,1800),p.description+" "+(p.instructions??"")+" Language: "+(p.output?.language || vc().language || "en"))
      line=result.say || short
      style=result.style
    } catch {toast.show({variant:"warning",message:"AI summary unavailable. Reading the local excerpt."})}
  }
  if (generation!==serial || tab!==active() || tab.disposed || sid!==tab.store.sessionID || !speakerSlots(sid)) return
  announceSpeaker(sid,line)
  await speak(line,style,{output:p.output,onClip:note=>tab.attachVoiceReply(sid,turn.id,note)})
}

export function SpeakerPanel() {
  const sid=()=>active().store.sessionID
  const who=createMemo(()=>speakerState(sid()))
  const [pose,setPose]=createSignal(0)
  createEffect(()=>{
    if (!who()?.animated || !who()?.speaking || process.env.CLANKER_REDUCED_MOTION==="1") return
    const timer=setInterval(()=>setPose(n=>(n+1)%24),135)
    onCleanup(()=>clearInterval(timer))
  })
  const head=()=>who()?.look==="amber"?" ╭╮   ╭╮ ":who()?.look==="sky"?" ╭──◇──╮ ":" ╭◢───◣╮ "
  const eye=()=>who()?.speaking && pose()===19?"─":"●"
  const lips=()=>!who()?.speaking?"⌣":["○","◡","o","─","◡","◦"][pose()%6]
  return <Show when={who()}>{face=>
    <box flexDirection="row" gap={1} flexShrink={0} backgroundColor={theme.backgroundElement} paddingLeft={1}
      onMouseUp={e=>{ if(e.button===2)openSpeaker(); else if(!e.button) void readAloud(active(),true) }}>
      <box width={9} flexShrink={0}>
        <text fg={face().look==="sky"?theme.secondary:face().look==="violet"?theme.accent:theme.primary} wrapMode="none">
          {head()+"\n │ "+eye()+" "+eye()+" │ \n ╰──"+lips()+"──╯ "}
        </text>
      </box>
      <box flexGrow={1} minWidth={0}>
        <text fg={theme.text} wrapMode="none" truncate><b>{face().name}</b>{" · "+face().trait}</text>
        <text fg={face().speaking?theme.success:theme.textMuted} wrapMode="none" truncate>
          {!vc().enabled?"Voice off":face().speaking?"Speaking":voice.thinking?"Thinking":voice.speaking?"Preparing…":"Read last reply"}
        </text>
        <text fg={theme.textMuted} wrapMode="none" truncate>{speakerSlots(sid())?"1 agent slot":"Standby"}</text>
      </box>
    </box>
  }</Show>
}

export function openSpeaker() {
  if (isRemoteLinkInput()) return
  const tab=active()
  dialog.replace(()=><SpeakerMenu tab={tab}/>,undefined,"large")
}
function SpeakerMenu(props) {
  const tab=props.tab, sid=()=>tab.store.sessionID
  const p=createMemo(()=>speakerProfile(sid()))
  const [advanced,setAdvanced]=createSignal(false)
  const output=()=>({...vc(),...p().output})
  const patch=changes=>change(tab,changes)
  const setOutput=changes=>patch({output:{...p().output,...changes}})
  const toggle=(key,title,description)=>({value:key,title,description,footer:p()[key]?"On":"Off",category:"Playback"})
  const choose=(title,rows,fn)=>dialog.push(()=><DialogSelect localOnly title={title} options={rows}
    onSelect={row=>{dialog.pop();fn(row)}}/>,undefined,"large")
  const edit=(key,title,max)=>dialog.push(()=><DialogPrompt title={title} value={p()[key]??""}
    onConfirm={value=>{dialog.pop();const text=value.trim().replace(/[\x00-\x1f]/g," ").slice(0,max);if(text||key==="instructions")patch({[key]:text})}}/>)
  const menu=()=>{
    const actor=p(), audio=output(), rule=orchestrator(tab.store.engine)
    const seat=rule.enabled && rule.maxAtOnce ? "1 of "+rule.maxAtOnce+" slots" : "1 agent slot"
    return [
      {title:"Speaker",value:"enabled",description:seat+" · setup "+actor.setup,footer:speakerSlots(sid())?"On":"Off"},
      {title:"Character",value:"character",description:actor.name,footer:actor.trait},
      {title:"Voice",value:"voice",description:audio.engine==="openutau"?audio.utauSinger?.split("/").at(-1):audio.kokoroVoice,footer:audio.engine||"kokoro"},
      {title:"Read last reply",value:"read",description:actor.ai&&eligible(tab)?"Haiku · uses tokens":"Local excerpt · no tokens"},
      {title:"Advanced",value:"more",footer:advanced()?"Hide":"Show"},
      ...(!advanced()?[]:[
        toggle("auto","Read new replies","Focused tab only"),
        toggle("animated","Animate while speaking","Turn off for reduced motion"),
        {title:"Name",value:"name",footer:actor.name,category:"Character"},
        {title:"Personality",value:"trait",footer:actor.trait,category:"Character"},
        {title:"Phrasing",value:"info",description:actor.description,category:"Character"},
        {title:"AI summary · uses tokens",value:"ai",footer:actor.ai&&eligible(tab)?"On":"Off",description:eligible(tab)?"Send up to 1,800 characters to Haiku":"Requires a direct Claude tab",category:"Optional AI"},
        {title:"AI directions",value:"instructions",description:actor.instructions||"Used only for Haiku summaries",category:"Optional AI"},
        ...["speed","volume"].map(id=>({title:id==="speed"?"Speed":"Volume",value:id,footer:(audio[id]??100)+"%",category:"Voice"})),
        {title:"Full voice settings",value:"settings",description:"Banks, styles and dictation",category:"Voice"},
        {title:"Clean recordings",value:"clean",description:"Local storage and monthly schedule",category:"Voice"},
      ])
    ]
  }
  return <DialogSelect localOnly title="Speaker · current setup" options={menu()} onSelect={({value})=>{
    if (active()!==tab || isRemoteLinkInput()) return
    if (value==="enabled") return toggleSpeaker()
    if (value==="more") return setAdvanced(v=>!v)
    if (value==="auto"||value==="animated") return patch({[value]:!p()[value]})
    if (value==="ai") {
      if (!eligible(tab)) return toast.show({variant:"warning",message:"Requires a direct Claude tab. Local excerpts remain available."})
      return patch({ai:!p().ai})
    }
    if (value==="name"||value==="instructions") return edit(value,value==="name"?"Character name":"AI style directions",value==="name"?24:180)
    if (value==="read") return void readAloud(tab,true)
    if (value==="character"||value==="trait")
      return choose(value==="character"?"Character":"Personality",portraits.map(face=>({title:value==="trait"?face.trait:face.name,value:face.look,description:face.description})),row=>{
        const face=portraits.find(f=>f.look===row.value)
        patch(value==="character"?{...face}:{trait:face.trait,description:face.description})
      })
    if (value==="settings"||value==="clean") {
      dialog.clear()
      return queueMicrotask(()=>runCommand(value==="settings"?"voice.menu":"voice.cleanup"))
    }
    if (value==="speed"||value==="volume") return choose(value==="speed"?"Speed":"Volume",
      [75,85,95,100,105,115,125].map(n=>({title:n+"%",value:String(n)})),row=>setOutput({[value]:Number(row.value)}))
    if (value==="voice") return choose("Choose a local voice",[
      {title:"Follow /voice",value:"inherit",description:"Includes the selected Kokoro or RVC voice"},
      {title:"Polish · local",value:"pl",description:"eSpeak NG"},
      {title:"English · local",value:"en",description:"eSpeak NG"},
      ...singers().map(s=>({title:s.name,value:"bank:"+s.dir,category:"OpenUtau",description:"Uses /voice language and style"}))
    ],row=>{
      const {speed,volume}=p().output??{}
      const levels={...(speed && {speed}),...(volume && {volume})}
      patch({output:row.value==="inherit"?levels:row.value.startsWith("bank:")?{...levels,engine:"openutau",utauSinger:row.value.slice(5)}:
        {...levels,engine:"espeak",language:row.value}})
    })
  }}/>
}
