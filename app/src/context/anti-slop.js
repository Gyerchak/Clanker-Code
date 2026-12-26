import { createSignal } from "solid-js"
import { config, configRevision, saveConfig } from "./config"
import { saveSidebarChoice, sidebarChoice } from "./setupchoices.js"
import { analyze } from "../../tools/anti-slop/index.mjs"
import { policy, instructions, inspect, reviewText } from "../../tools/anti-slop/preferences.mjs"

const [revision,update]=createSignal(0)
const recent=new WeakMap()
export function antiPolicy(store) {
  configRevision()
  return policy(sidebarChoice(config,store?.sessionID,"antiSlop"))
}
export function saveAntiPolicy(tab,change) {
  const next=policy({...antiPolicy(tab.store),...change})
  saveSidebarChoice(config,tab.store.sessionID,"antiSlop",next)
  saveConfig()
  return next
}
export function latestReply(messages) {
  const message=messages.findLast(m=>m.type==="assistant" && m.end!=null && !m.error && !m.interrupted &&
    m.parts?.some(part=>part.type==="text" && !part.progress && !part.plan && part.text?.trim()))
  if(!message)return
  return {id:message.id,text:message.parts.filter(part=>part.type==="text" && !part.progress && !part.plan)
    .map(part=>part.text).join("\n\n")}
}
export function reviewReply(event) {
  if(event.type!=="idle" || event.error)return
  const store=event.session.store, settings=antiPolicy(store)
  if(!settings.on || !settings.auto || !settings.enabled.length)return
  const reply=latestReply(store.messages)
  if(!reply)return
  const key=JSON.stringify(settings)
  const prior=recent.get(store)
  if(prior?.id===reply.id && prior.key===key && prior.sessionID===store.sessionID)return
  const result=analyze(reply.text,{...settings,filename:"reply.md",codeBlocks:true,limit:0})
  // Retain counts, not content. Re-open the source if review is requested.
  recent.set(store,{sessionID:store.sessionID,id:reply.id,key,total:result.total,partial:!!(result.partial||result.skippedLines)})
  update(n=>n+1)
}
export function antiControl(store) {
  revision()
  const state=antiPolicy(store)
  const item=recent.get(store)
  const summary=state.on && state.auto && item && item.sessionID===store.sessionID && item.key===JSON.stringify(state) ?
    item.total+" flag"+(item.total===1?"":"s")+(item.partial?"+":"") : undefined
  return {id:"antislop",icon:state.on?"◉":"○",label:"Anti-slop",on:state.on,color:"success",
    extra:state.on?" · "+(summary??state.level):" · off",click:"antislop.toggle",right:"antislop.settings",
    ctrl:"antislop.review",action:"Toggle · Right filters · Ctrl review"}
}
export function antiGuidance(context) {
  return instructions(antiPolicy(context?.session?.store??{sessionID:context?.sessionId}))
}
export function antiTools(tab,{tool,z}) {
  const allowed=()=>{const settings=antiPolicy(tab.store);return settings.on && settings.agent && settings.enabled.length>0}
  if(!allowed())return []
  return [tool("anti_slop","Check provided text or source against the chosen local filters. Filename selects rules only. No file is opened.",
    {text:z.string().min(1).max(100000),filename:z.string().max(260).optional()},async ({text,filename})=>{
      if(!allowed())return {isError:true,content:[{type:"text",text:"Anti-slop tool is off."}]}
      const report=inspect(text,antiPolicy(tab.store),filename,12)
      const changes=report.changes.slice(0,8).map(c=>"L"+c.line+" · "+JSON.stringify(c.before)+" → "+JSON.stringify(c.after))
      return {content:[{type:"text",text:[reviewText(report),...changes].join("\n")}]}
    })]
}
