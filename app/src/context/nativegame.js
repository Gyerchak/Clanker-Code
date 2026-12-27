import { spawn } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { existsSync } from "node:fs"
import { studioAction, studioBuddy, studioDetails, studioIndex } from "./studio-protocol.js"

let instance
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
  return env
}

export async function playSavedStudio() {
  if(!await launchStudio()) throw Error("Session studio needs a Linux graphics display. Use /game-compact in a terminal.")
  await instance?.ended
}

export function studioRunning() { return !!instance }

export function closeStudio() {
  instance?.close()
}

export async function launchStudio() {
  if(!gameAvailable()) return false
  if(instance) {
    instance.focus()
    return instance.ready
  }
  // Resolve only the source and packaged launcher locations. Never search
  // a project's current directory or use a backend-provided executable.
  const exe=["../bin/clanker-game","../../bin/clanker-game"].map(rel=>fileURLToPath(new URL(rel,import.meta.url))).find(existsSync)
  if(!exe)return false
  const args=["--session-pipe"]
  if (process.env.ACODE_REDUCED_MOTION==="1")args.push("--reduced-motion")
  const child=spawn(exe,args,{cwd:path.dirname(exe),stdio:["pipe","pipe","pipe"],env:gameEnvironment(),windowsHide:true})
  const index=studioIndex()
  const {promise,resolve,reject}=Promise.withResolvers()
  const ended=Promise.withResolvers()
  let started=false,closed=false,working=false,err="",inbox="",previous="",lastActor="",timer,deadline,identity=0,lastTip=0
  const stop=error=>{
    if(closed)return
    closed=true
    clearTimeout(deadline)
    clearInterval(timer)
    child.stdin.destroy()
    if(child.exitCode===null && !child.killed)child.kill("SIGTERM")
    if(instance===session)instance=undefined
    ended.resolve()
    if(!started)reject(error || new Error(err.trim().split("\n").at(-1)?.slice(0,180) || "Window closed before Vulkan was ready."))
  }
  const write=payload=>{
    if(!closed && child.stdin.writable)child.stdin.write(payload)
  }
  const session=instance={
    ready:promise, ended:ended.promise,
    focus:()=>{if(started)write("FOCUS\n")},
    close:()=>stop(),
  }
  const modules=Promise.all([import("./gameoffice.js"),import("./companion.js"),import("./tabs"),import("./voice")])
  const controls=async action=>{
    const [{officeCatalog,inspectRoom},{speakerSlots,speakerProfile,speakerState,announceSpeaker},{active,tabs},{voice,speak,vc}]=await modules
    if(closed)return
    const sid=tabs().length ? active().store.sessionID : undefined
    if(action.type==="INSPECT"){
      const id=index.session(action.key)
      const serial=++identity
      if(!id)return write(studioDetails(action.key))
      const data=await inspectRoom(id)
      if(!closed&&serial===identity&&index.session(action.key)===id)write(studioDetails(action.key,data))
      return
    }
    const actor=speakerProfile(sid)
    const language=actor.output?.language || vc().language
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
    const portrait=studioBuddy(speakerState(sid),language)
    if(portrait!==lastActor){write(portrait);lastActor=portrait}
    if(action.type==="PULSE"||working||child.stdin.writableNeedDrain)return
    working=true
    try {
      const snapshot=await officeCatalog(action.type!=="LIVE")
      const catalog=index.write(snapshot)
      if(catalog!==previous){write(catalog);previous=catalog}
    } finally {working=false}
  }
  const dispatch=request=>void controls(request).catch(()=>{
    if(request.type==="INSPECT")write(studioDetails(request.key))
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
        timer=setInterval(()=>dispatch({type:++ticks%12===0?"LIVE":"PULSE"}),250)
        timer.unref()
      }
      if(started)dispatch(action)
    }
  })
  child.once("error",stop)
  child.once("close",()=>stop())
  child.stdin.on("error",()=>stop())
  deadline=setTimeout(()=>stop(new Error("The game window did not finish starting.")),45000)
  deadline.unref()
  return promise
}
