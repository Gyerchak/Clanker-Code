import { clankerEnv } from "./environment.js"
import { createSignal } from "solid-js"
import { followSpeech } from "./speechmotion.js"
import { screenSources } from "./studio-image.js"
import { renderStudioMedia } from "./studio-media.js"
import { studioPlayback } from "./studio-playback.js"
import { execFileSync, spawn } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { existsSync } from "node:fs"
import { studioAction, studioBuddy, studioDetails, studioIndex } from "./studio-protocol.js"

let instance, avatar
const [talkWindow, setTalkWindow] = createSignal(false)
export { talkWindow }

function anchor() {
  const id=process.env.ALACRITTY_WINDOW_ID || process.env.WINDOWID
  if(!process.env.DISPLAY || !/^(?:0x[a-f0-9]{1,10}|[0-9]{1,12})$/i.test(id??""))return
  try {
    const raw=execFileSync("/usr/bin/xdotool",["getwindowgeometry","--shell",id],{timeout:500,encoding:"utf8",stdio:["ignore","pipe","ignore"]})
    const d=Object.fromEntries([...raw.matchAll(/^(X|Y|WIDTH|HEIGHT)=(-?\d+)$/gm)].map(([,k,v])=>[k,Number(v)]))
    const coords=[d.X,d.Y,d.WIDTH,d.HEIGHT]
    if(coords.every(v=>Number.isInteger(v)&&Math.abs(v)<65536) && d.WIDTH>0&&d.HEIGHT>0)return coords.join(",")
  } catch {}
}
export function gameAvailable() {
  return process.platform==="linux" && !!(process.env.DISPLAY||process.env.WAYLAND_DISPLAY)
}

function gameEnvironment() {
  const env = {}
  for(const key of ["HOME","USER","PATH","LANG","LC_ALL","LC_CTYPE","XDG_RUNTIME_DIR","XDG_SESSION_TYPE",
    "XDG_DATA_DIRS","XDG_CACHE_HOME","XDG_CONFIG_HOME","XDG_DATA_HOME","DISPLAY","XAUTHORITY","WAYLAND_DISPLAY",
    "DBUS_SESSION_BUS_ADDRESS","SDL_VIDEODRIVER","XDG_CURRENT_DESKTOP","__NV_PRIME_RENDER_OFFLOAD","DRI_PRIME"]) {
    if(process.env[key])env[key]=process.env[key]
  }
  const terminal=anchor()
  if(terminal)env.CLANKER_ANCHOR=terminal
  if(env.DISPLAY && !env.SDL_VIDEODRIVER)env.SDL_VIDEODRIVER="x11"
  return env
}

export async function playSavedStudio(factory=false) {
  if(!await launchStudio(factory)) throw Error("Session studio needs a Linux graphics display. Use /game-compact in a terminal.")
  await instance?.ended
}

export function studioRunning() { return !!instance }

export function closeStudio() {
  instance?.close()
  closeTalk()
}

export function closeTalk() {
  avatar?.close()
}
export function launchTalk(hooks) {
  return launchWindow(hooks)
}

export function launchStudio(factory=false) {return launchWindow(undefined,factory)}
async function launchWindow(hooks,factory=false) {
  const portraitOnly=!!hooks
  if(!gameAvailable()) return false
  const existing=portraitOnly?avatar:instance
  if(existing) {
    existing.focus(portraitOnly?"":factory?"FACTORY":"STUDIO")
    return existing.ready
  }
  // Resolve only the source and packaged launcher locations. Never search
  // a project's current directory or use a backend-provided executable.
  const exe=["../bin/clanker-game","../../bin/clanker-game"].map(rel=>fileURLToPath(new URL(rel,import.meta.url))).find(existsSync)
  if(!exe)return false
  const args=["--session-pipe",...(portraitOnly?["--talk"]:factory?["--factory"]:[])]
  if (clankerEnv("REDUCED_MOTION")==="1")args.push("--reduced-motion")
  const child=spawn(exe,args,{cwd:path.dirname(exe),stdio:["pipe","pipe","pipe"],env:gameEnvironment(),windowsHide:true})
  const index=studioIndex()
  const {promise,resolve,reject}=Promise.withResolvers()
  const ended=Promise.withResolvers()
  let started=false,closed=false,working=false,err="",inbox="",previous="",lastActor="",timer,deadline,identity=0,lastTip=0
  let unfollow, inspectJob, room, lastSpoken=0
  const playback=studioPlayback(renderStudioMedia,bytes=>new Promise((resolve,reject)=>{
    if(closed || !child.stdin.writable)return reject(Error("Studio closed"))
    child.stdin.write(bytes,error=>error?reject(error):resolve())
  }))
  const stop=(error,byUser=false)=>{
    if(closed)return
    closed=true
    clearTimeout(deadline)
    clearInterval(timer)
    unfollow?.()
    inspectJob?.abort()
    playback.stop()
    child.stdin.destroy()
    if(child.exitCode===null && !child.killed)child.kill("SIGTERM")
    if(instance===session)instance=undefined
    if(avatar===session) {
      avatar=undefined
      setTalkWindow(false)
      if(started && byUser)hooks.closed?.()
    }
    ended.resolve()
    if(!started)reject(error || new Error(err.trim().split("\n").at(-1)?.slice(0,180) || "Window closed before Vulkan was ready."))
  }
  const write=payload=>{
    if(!closed && child.stdin.writable)child.stdin.write(payload)
  }
  const session={
    ready:promise, ended:ended.promise,
    focus:mode=>{void promise.then(()=>write((mode?mode+"\n":"")+"FOCUS\n")).catch(()=>{})},
    close:()=>stop(),
  }
  if(portraitOnly)avatar=session
  else instance=session
  const modules=Promise.all([import("./gameoffice.js"),import("./companion.js"),import("./tabs"),import("./voice")])
  const controls=async action=>{
    const [{officeCatalog,inspectRoom},{speakerSlots,speakerProfile,speakerState,announceSpeaker},{active,tabs},{voice,speak,vc}]=await modules
    if(closed)return
    const sid=tabs().length ? active().store.sessionID : undefined
    if(portraitOnly){
      if(action.type==="SETTINGS"){hooks.settings?.();return}
      if(action.type==="HUSH"){hooks.hush?.();return}
      if(action.type==="REPLAY"){
        if(Date.now()-lastSpoken>=1500 && !voice.thinking && !voice.speaking) {
          lastSpoken=Date.now()
          hooks.read?.()
        }
        return
      }
      if(!["READY","PULSE","LIVE"].includes(action.type))return
    }
    if(action.type==="STOP")return playback.stop()
    if(action.type==="IMAGE" || action.type==="MEDIA"){
      if(room?.key===action.key && index.session(action.key)===room.id)return playback.play(action,room)
      return
    }
    if(action.type==="INSPECT"){
      const id=index.session(action.key)
      // A slow scan of a large gallery may outlast the refresh interval.
      if(inspectJob?.key===action.key)return
      if(!id || id!==room?.id)playback.stop()
      const serial=++identity
      inspectJob?.abort()
      inspectJob=undefined
      if(!id){room=undefined;return write(studioDetails(action.key))}
      const job=inspectJob=Object.assign(new AbortController(),{key:action.key})
      const data=await inspectRoom(id,true,true,job.signal).catch(error=>{
        if (!job.signal.aborted) throw error
      }).finally(()=>{if(inspectJob===job)inspectJob=undefined})
      if(!closed&&serial===identity&&index.session(action.key)===id){
        const images=data?.[screenSources]??[]
        const details=studioDetails(action.key,data,data?.screens??images)
        playback.retain({key:action.key,images})
        if (room?.details!==details) write(details)
        room={key:action.key,id,data,images,details}
      }
      return
    }
    const actor=speakerProfile(sid)
    const language=actor.output?.language || vc().language
    if(action.type==="ASK"){
      if(action.key!==room?.key || !room?.data || index.session(action.key)!==room.id ||
        !speakerSlots(sid)||voice.speaking||voice.thinking||voice.recording||Date.now()-lastSpoken<1200)return
      const item=action.agent==="0" ? null : room.data.crew.find(w=>w.key===action.agent)
      if (action.agent!=="0" && !item) return
      const text=item ? [item.title,item.detail || item.status,[item.role,item.model].filter(Boolean).join(" · ")][action.index] :
        [room.data.project,room.data.workers+" active workers",room.data.messages.findLast(m=>m.role==="assistant")?.text][action.index]
      if(text){
        lastSpoken=Date.now()
        const short=text.slice(0,260)
        announceSpeaker(sid,short)
        void speak(short,undefined,{output:actor.output})
      }
      return
    }
    if(action.type==="TIP"){
      if(!speakerSlots(sid)||voice.speaking||voice.thinking||voice.recording||Date.now()-lastTip<1800)return
      lastTip=Date.now()
      const text=(language==="pl"?[
        "Poruszaj się klawiszami kierunku. Naciśnij E przy biurku, aby otworzyć sesję.",
        "Zbierz wszystkie złote ogniwa. Klawisz R rozpoczyna nową rundę.",
        "Naciśnij F i wybierz sesję, aby dojść do biurka."
      ]:[
        "Use the arrow keys to walk. Press E at a desk.",
        "Gather the gold cells to finish the round. Press R to start another.",
        "Press F to find a session. Select it to walk there."
      ])[Number(action.key)]
      announceSpeaker(sid,text)
      void speak(text,undefined,{output:actor.output})
      return
    }
    const portrait=studioBuddy(speakerSlots(sid)?speakerState(sid):undefined,language)
    if(portrait!==lastActor){write(portrait);lastActor=portrait}
    if(portraitOnly || action.type==="PULSE"||working||child.stdin.writableNeedDrain)return
    working=true
    try {
      const snapshot=await officeCatalog(action.type!=="LIVE")
      const catalog=index.write(snapshot)
      if(room && index.session(room.key)!==room.id)playback.stop()
      if(catalog!==previous){write(catalog);previous=catalog}
    } finally {working=false}
  }
  const dispatch=request=>void controls(request).catch(()=>{
    if(request.type==="INSPECT"){playback.stop();room=undefined;write(studioDetails(request.key))}
  })
  let ticks=0
  child.stdout.setEncoding("utf8")
  child.stderr.setEncoding("utf8")
  child.stderr.on("data",chunk=>{err=(err+chunk).slice(-1600)})
  child.stdout.on("data",chunk=>{
    inbox+=chunk
    if(inbox.length>4096)return stop(new Error("Invalid game response"))
    let end
    while((end=inbox.indexOf("\n"))!==-1){
      const action=studioAction(inbox.slice(0,end))
      inbox=inbox.slice(end+1)
      if(!action||closed)continue
      if(action.type==="READY"){
        if(started)continue
        started=true;clearTimeout(deadline);resolve(true)
        if(portraitOnly)setTalkWindow(true)
        unfollow=followSpeech(level=>{ if(!child.stdin.writableNeedDrain)write("L\t"+level+"\n") })
        timer=setInterval(()=>dispatch({type:++ticks%12===0?"LIVE":"PULSE"}),250)
        timer.unref()
      }
      if(started)dispatch(action)
    }
  })
  child.once("error",stop)
  child.once("close",code=>stop(undefined,code===0))
  child.stdin.on("error",()=>stop())
  deadline=setTimeout(()=>stop(new Error("The game window did not finish starting.")),45000)
  deadline.unref()
  return promise
}
