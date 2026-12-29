import test from "node:test"
import assert from "node:assert/strict"
import {build} from "esbuild"
import {fileURLToPath} from "node:url"

// Simulate two tabs and an in-memory dialog host. Use the actual setting
// commands, row definitions, state transitions and saved JSON.
async function ui(){
  const mocks = {
    config:"export const config={sessionAgentMix:{one:{setupId:'video',creative:{enabled:true}},two:{}}}; export const configRevision=()=>0; export function saveConfig(){}",
    tabs:"export const sessions=['one','two'].map(sessionID=>({store:{sessionID},refreshProfile(){this.changes=(this.changes||0)+1}}));let which=0;export const tabs=()=>sessions,active=()=>sessions[which],focus=n=>which=n",
    dialog:"export const stack=[],dialog={push:f=>stack.push(f()),pop:()=>stack.pop()}, DialogSelect=props=>props",
    "anti-slop":"export const antiControl=()=>({id:'antislop'})",
    "rea-animation-policy.js":"export const videoInspection=()=>({})",
    "botstatus.js":"export const botControl=()=>({})",
    "mcp-routing.js":"export const mcpSummary=()=>({})",
    weekly:"export const breakEnd=()=>0",
    access:"export const accessEngineName=()=>''",
    catalog:"export const catalog={}",
    preferences:"export const preferenceControl=()=>({}), studioControl=preferenceControl,memoryControl=preferenceControl",
    queueconfig:"export const currentFollowupMode=()=>'',queueOrganized=()=>false,queueTogether=()=>false",
    providers:"export const providerKind=()=>''",
    session:"export const scheduleOf=()=>[],applicableSchedule=()=>true,describeEntry=()=>'',fableFallback=()=>({}),fableUpgrade=fableFallback,orchestrator=fableFallback,subagentRouting=fableFallback,untilText=()=>'',whenText=()=>''",
  }
  const {outputFiles}=await build({
    bundle:true,format:"esm",platform:"node",write:false,jsxFactory:"render",
    banner:{js:"const render = (component, props) => component(props)"},
    stdin:{resolveDir:fileURLToPath(new URL("../src",import.meta.url)),contents:`
      import {config} from "./context/config"
      import {active,focus,tabs} from "./context/tabs"
      import {stack} from "./ui/dialog"
      import {briefCommands} from "./component/brief.jsx"
      import {controlRows} from "./context/controls"
      import {creatorState} from "../tools/studio/creative.mjs"
      const mix=()=>config.sessionAgentMix[active().store.sessionID]
      const state=()=>creatorState(mix())
      const commands=briefCommands(state,patch=>{mix().creative={...state(),...patch}})
      const rows=()=>controlRows(active().store)
      export {commands,rows,stack,state,config,focus,tabs}
    `},
    plugins:[{name:"test-host",setup(b){
      b.onResolve({filter:/.*/},arg=>{
        const name=arg.path.split("/").pop()
        if(Object.hasOwn(mocks,name))return {path:name,namespace:"test-host"}
      })
      b.onLoad({filter:/.*/,namespace:"test-host"},arg=>({contents:mocks[arg.path]}))
    }}],
  })
  return import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"))
}

test("sidebar toggles and right-click choices work in the focused tab and survive reload",async()=>{
  const {commands,rows,stack,state,config,focus,tabs}=await ui()
  const row=id=>rows().find(x=>x.id===id)
  const click=(id,button="click")=>commands.find(c=>c.name===row(id)[button]).run()
  const choose=(id,value)=>{
    click(id,"right")
    const menu=stack.at(-1)
    menu.onSelect(menu.options.find(x=>x.value===value))
    assert.equal(stack.length,0)
  }
  assert.equal(rows()[rows().findIndex(r=>r.id==="rea-animation")+1].id,"brief")
  assert.equal(row("brief").on,false)
  click("brief");assert.match(row("brief").extra,/balanced/)
  for(const id of ["brief","image-match","video-match","negative-prompts"])assert.equal(row(id).on,true)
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
  click("brief");assert.match(row("brief").extra,/ask/)
  click("brief","right")
  const old=stack.at(-1)
  focus(1)
  old.onSelect(old.options.find(o=>o.value==="essential"))
  assert.equal(row("brief").on,false)
  assert.equal(row("image-match"),undefined)
  focus(0);assert.match(row("brief").extra,/ask/)
})
