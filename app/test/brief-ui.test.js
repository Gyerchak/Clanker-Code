import test from "node:test"
import assert from "node:assert/strict"
import {build} from "esbuild"
import {fileURLToPath} from "node:url"

// Simulate two tabs and an in-memory dialog host. Use the actual setting
// commands, row definitions, state transitions and saved JSON.
async function ui(){
  const mocks = {
    config:"export const config={sessionAgentMix:{one:{setupId:'video',creative:{enabled:true}},two:{}}}; export const configRevision=()=>0; export function saveConfig(){}",
    tabs:"export const sessions=['one','two'].map(sessionID=>({store:{sessionID,mcp:[]},modelLabel:()=>'Local test model',refreshProfile(){this.changes=(this.changes||0)+1}}));let which=0;export const tabs=()=>sessions,active=()=>sessions[which],focus=n=>which=n",
    dialog:"export const stack=[],dialog={push:f=>stack.push(f()),pop:()=>stack.pop(),replace:f=>stack.splice(0,stack.length,f())}, DialogSelect=props=>props,DialogPrompt=DialogSelect,DialogText=DialogSelect",
    prompt:"export function setPromptText(){throw Error('Unexpected draft edit')}",
    "rea-prompt.js":"export function requestReaPrompt(){throw Error('Unexpected REA prompt request')}",
    "solid-js":"export const Show=props=>props.when?props.children:null,createMemo=f=>f,createSignal=v=>[()=>v,n=>{v=n}],onMount=()=>{},createEffect=()=>{}",
    "control-row":"export const PlanRow=props=>props",
    "rea-animation":"export const reaAnimationControl=()=>({label:'REA-Media'})",
    "access.js":"export const accessFor=()=>({})",
    "setup-tools":"export const setupOption=()=>[]",
    "tool-setup":"export const openToolSetup=()=>{}",
    "production":"export const productionChoice=()=>{}",
    "index.js":"export const reaCapabilities=()=>[{id:'artifact'}],reaStatus=()=>({}),runRea=()=>{},runReaProject=()=>{}",
    "box":"export const boxDir=false,ownSettings=()=>false",
    "keymap":"export const calls=[],runCommand=name=>calls.push(name)",
    "toast":"export const toast={show(){}}",
    "generation.js":"export const mediaKey=()=>false",
    "copilot.js":"export const findCopilot=()=>false",
    "generation-local.mjs":"export const listLocalCheckpoints=()=>[]",
    "generation.mjs":`const sources={local:{settings:{}},gpt:{},gemini:{settings:{}}}
      export const generationChoices={image:{...sources,copilot:{}},video:sources},
        serverName=s=>s,hasSeed=()=>false,validModel=()=>true,generationPlan=()=>({model:'demo',settings:{}})`,
    "theme":"export const theme={}",
    "anti-slop":"export const antiControl=()=>({id:'antislop'})",
    "rea-animation-policy.js":"export const videoInspection=()=>({})",
    "botstatus.js":"export const botControl=()=>({})",
    "mcp-routing.js":"export const mcpSummary=()=>({})",
    weekly:"export const breakEnd=()=>0",
    access:"export const accessEngineName=()=>''",
    catalog:"export const catalog={}",
    preferences:"export const preferenceControl=()=>({}), studioControl=preferenceControl,memoryControl=preferenceControl",
    queueconfig:"export const currentFollowupMode=()=>'',queueOrganized=()=>false,queueTogether=()=>false",
    providers:"export const saveKey=()=>{}, providerKind=()=>''",
    session:"export const scheduleOf=()=>[],applicableSchedule=()=>true,describeEntry=()=>'',fableFallback=()=>({}),fableUpgrade=fableFallback,orchestrator=fableFallback,subagentRouting=fableFallback,untilText=()=>'',whenText=()=>''",
  }
  const {outputFiles}=await build({
    bundle:true,format:"esm",platform:"node",write:false,jsxFactory:"render",jsxFragment:"fragment",
    // The catalog locates shipped skills relative to the bundle, not this in-memory data URL.
    define:{"import.meta.url":JSON.stringify(new URL("../dist/index.js",import.meta.url).href)},
    banner:{js:"const fragment=Symbol(),render=(c,props,...children)=>c===fragment?children:typeof c==='string'?{...props,children}:c({...props,children})"},
    stdin:{resolveDir:fileURLToPath(new URL("../src",import.meta.url)),contents:`
      import {config} from "./context/config"
      import {active,focus,tabs} from "./context/tabs"
      import {stack} from "./ui/dialog"
      import {sourceCommands} from "./component/generation.jsx"
      import {briefCommands} from "./component/brief.jsx"
      import {CreatorDialog,CreativeRows} from "./component/creative.jsx"
      import {openRea} from "./component/rea.jsx"
      import {calls} from "./context/keymap"
      import {controlRows} from "./context/controls"
      import {patchHistoryCommand,patchHistoryInstructions} from "./context/patch-history"
      import {creatorState} from "../tools/studio/creative.mjs"
      const mix=()=>config.sessionAgentMix[active().store.sessionID]
      const state=()=>creatorState(mix())
      const edit=patch=>{mix().creative={...state(),...patch}}
      const commands=[patchHistoryCommand,...briefCommands(state,edit),...sourceCommands(mix,edit,()=>{})]
      const rows=()=>controlRows(active().store)
      const openCreative=(video=false)=>CreatorDialog({tab:active(),video,mix,change:values=>mix().creative=values})
      const terminal=()=>CreativeRows({mix:mix()}).flat().filter(Boolean)
      export {commands,rows,stack,state,config,focus,tabs,patchHistoryInstructions,openCreative,openRea,calls,terminal}
    `},
    plugins:[{name:"test-host",setup(b){
      b.onResolve({filter:/.*/},arg=>{
        const name=arg.path.split("/").pop()
        if(arg.path.startsWith(".") && name==="index.js" && arg.path!=="../../tools/rea/index.js")return
        if(Object.hasOwn(mocks,name))return {path:name,namespace:"test-host"}
      })
      b.onLoad({filter:/.*/,namespace:"test-host"},arg=>({contents:mocks[arg.path]}))
    }}],
  })
  return import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64")+"#"+crypto.randomUUID())
}

test("Patch history is independent of inspection, follows setup scope and leaves the prompt when off",async()=>{
  const {commands,rows,config,focus,tabs,patchHistoryInstructions:instructions,openRea,stack}=await ui()
  const menu=()=>{openRea();return stack.at(-1)}
  const row=()=>menu().options.find(item=>item.value==="patch-history")
  const toggle=()=>{const dialog=menu();return dialog.onSelect(dialog.options.find(item=>item.value==="patch-history"))}
  const ids=rows().map(r=>r.id)
  assert.deepEqual(ids.slice(ids.indexOf("rea"),ids.indexOf("rea")+3),["rea","rea-animation","brief"])
  assert.equal(row().footer,"off")
  assert.equal(commands.find(c=>c.slashName==="patch-history").name,"patch-history.toggle")
  assert.equal(instructions("one"),undefined)
  config.rea={enabled:true}
  config.reaAnimation={enabled:true}
  toggle()
  assert.equal(row().footer,"on")
  assert.match(instructions("one"),/^# Patch history/)
  assert.equal(instructions("one",{sidebar:{patchHistory:false}}),undefined)
  assert.equal(instructions("one",{}),instructions("one"))
  assert.equal(tabs()[0].changes,1)
  assert.equal(config.sessionAgentMix.one.setupDirty,true)
  config.sessionAgentMix=JSON.parse(JSON.stringify(config.sessionAgentMix))
  assert.equal(row().footer,"on")
  focus(1)
  assert.equal(row().footer,"off")
  assert.equal(instructions("two"),undefined)
  toggle()
  assert.equal(config.patchHistory,true)
  focus(0)
  toggle()
  assert.equal(row().footer,"off")
  assert.equal(instructions("one"),undefined)
  assert.equal(instructions("two"),instructions("one",{sidebar:{patchHistory:true}}))
  assert.equal(config.rea.enabled,true)
  assert.equal(config.reaAnimation.enabled,true)
  focus(1)
  toggle()
  assert.equal(instructions("two"),undefined)
})

test("sidebar toggles and right-click choices work in the focused tab and survive reload",async()=>{
  const {commands,rows,stack,state,config,focus,tabs}=await ui()
  const row=id=>rows().find(x=>x.id===id)
  const click=(id,button="click")=>commands.find(c=>c.name===id+"."+(button==="click"?"toggle":"settings")).run()
  const choose=(id,value)=>{
    click(id,"right")
    const menu=stack.at(-1)
    menu.onSelect(menu.options.find(x=>x.value===value))
    assert.equal(stack.length,0)
  }
  assert.equal(rows()[rows().findIndex(r=>r.id==="rea-animation")+1].id,"brief")
  assert.equal(row("brief").on,false)
  click("brief");assert.match(row("brief").extra,/Key details/)
  assert.equal(row("brief").label,"Follow my request")
  assert.equal(row("brief").on,true)
  assert.equal(row("rea-animation").label,"REA-Media")
  choose("brief","ask")
  click("brief");assert.equal(row("brief").on,false)
  assert.equal(tabs()[0].changes,3)
  choose("image-match","close");choose("video-match","essential")
  click("image-match");click("negative-prompts")
  config.sessionAgentMix=JSON.parse(JSON.stringify(config.sessionAgentMix))
  assert.equal(state().imageMatch,"off")
  click("image-match")
  assert.equal(state().imageMatch,"close")
  assert.equal(state().videoMatch,"essential")
  assert.equal(state().negativePrompts,"off")
  click("brief");assert.match(row("brief").extra,/Ask first/)
  click("brief","right")
  const old=stack.at(-1)
  focus(1)
  old.onSelect(old.options.find(o=>o.value==="essential"))
  assert.equal(row("brief").on,false)
  assert.equal(row("image-match"),undefined)
  focus(0);assert.match(row("brief").extra,/Ask first/)
})

test("Creative mode owns media choices on both sidebars and keeps them scoped to the current session",async()=>{
  const {openCreative,rows,terminal,state,focus,calls}=await ui()
  const removed=["image-sources","video-sources","negative-prompts","image-match","video-match","production","patch-history"]
  assert.ok(rows().every(r=>!removed.includes(r.id)))
  const labels=terminal().map(r=>r.label)
  for(const label of ["Picture generation","Video generation","Negative prompts","Image match","Video match","3D & animation","Patch history"])assert.ok(!labels.includes(label))
  assert.ok(labels.includes("Creative mode") && labels.includes("Follow my request"))
  for(const video of [false,true]){
    const dialog=openCreative(video)
    const find=value=>dialog.options.find(o=>o.value===value)
    for(const id of removed.slice(0,6)){
      const key=["negative-prompts","image-match","video-match"].includes(id)?id+".settings":id
      const item=find(key)
      assert.ok(item?.title && item.description && item.footer, key)
      dialog.onSelect(item)
      assert.equal(calls.at(-1),key==="production"?"creative.production":key)
      if(key.endsWith("-sources")){
        dialog.onRightClick(item)
        assert.equal(calls.at(-1),key+".advanced")
      }
    }
  }
  // Manual reference selection must still be reachable with Creative mode on or off.
  const menu=openCreative()
  const manual=menu.options.find(item=>item.value==="references")
  assert.equal(manual.title,"Prepare references…")
  menu.onSelect(manual)
  assert.equal(calls.at(-1),"creative.references")
  focus(1)
  assert.equal(state().enabled,false)
  assert.ok(openCreative().options.some(o=>o.value==="image-sources"))
  const last=calls.length
  menu.onSelect(manual)
  assert.equal(calls.length,last)
})

test("both generation entry points expose unchecked sources and model settings in one dialog",async()=>{
  for(const kind of ["image","video"])for(const suffix of [".advanced",""]){
    const {commands,stack,state,focus}=await ui()
    const open=()=>commands.find(c=>c.name===kind+"-sources"+suffix).run()
    open()
    assert.equal(stack.length,1)
    const panel=stack.at(-1)
    const gemini=panel.options.find(row=>row.value==="gemini")
    assert.ok(gemini)
    assert.equal(panel.options.some(row=>row.value==="copilot"),kind==="image")
    panel.onSelect(gemini)
    assert.ok(state().generation[kind].allowed.includes("gemini"))
    assert.equal(Object.keys(state().generation).length,1)
    assert.equal(stack.length,1)
    panel.onRightClick(gemini)
    assert.ok(stack.pop().options.some(row=>row.value==="model"))
    panel.onSelect(panel.options.find(row=>row.value==="configure:local"))
    assert.ok(stack.pop().options.some(row=>row.value==="model"))
    panel.onSelect(gemini)
    assert.ok(!state().generation[kind].allowed.includes("gemini"))
    panel.onRightClick(gemini)
    assert.equal(stack.length,1)
    for(const source of [...state().generation[kind].allowed])panel.onSelect({value:source})
    stack.pop()
    open()
    assert.equal(stack.length,1)
    assert.ok(stack[0].options.some(row=>row.value==="gemini"))
    assert.ok(!stack[0].options.some(row=>row.value.startsWith("configure:")))
    focus(1)
    stack[0].onSelect(gemini)
    assert.equal(state().generation,undefined)
  }
})
