import {test} from "node:test"
import assert from "node:assert/strict"
import {nativeChanges, codexApprovalOption, openingPermission, nativeLabel} from "../src/context/nativechanges.js"
import {queueTime, editWaiting, moveWaiting, waitingPrompt} from "../src/context/promptqueue.js"
import {nextPromptBatch} from "../src/context/followups.js"

const mode = currentValue => ({id:"mode",currentValue,options:[{value:"agent",name:"Auto review"},{value:"agent-full-access",name:"Full access"}]})
const control = currentValue => ({id:"short",name:"Short",type:"boolean",currentValue,options:[{value:true,name:"On"},{value:false,name:"Off"}]})
function fixture(){
  const calls=[],notes=[],saved={}
  const store={sessionID:"one", ready:true,approvalOption:codexApprovalOption([mode("agent")]),nativeOptions:[control(false)]}
  let busy=true
  let owner={id:"one",harness:"codex",client:{request:async (method,req,timeout)=>{
    calls.push(req)
    assert.equal(method,"session/set_config_option")
    assert.equal(timeout,15000)
    return {configOptions:[mode(req.configId==="mode"?req.value:store.approvalOption.currentValue),control(req.configId==="short"?req.value:false)]}
  }}}
  const q=nativeChanges({store,session:()=>owner,busy:()=>busy,pending:id=>store.nativeOptionPending=id,publish:rows=>store.nativeQueued=rows,
    learn:r=>{store.approvalOption=codexApprovalOption(r.configOptions);store.nativeOptions=r.configOptions.filter(o=>o.id!=="mode")},
    permissionResult:ok=>store.permissionBlocked=!ok,
    warn:x=>notes.push(x),notice:x=>notes.push(x),remember:(id,value)=>saved[id]=value})
  return {q,store,owner,calls,notes,saved,idle:()=>busy=false,replace:()=>owner={...owner}}
}
test("new Codex chats use only the explicit default, resumed threads use only their own request",()=>{
  const cfg={codexNativeDefault:"agent-full-access",sessionCodexPermissionQueue:{a:"read-only"}}
  assert.equal(openingPermission(cfg,"codex",null,"b"),"agent-full-access")
  assert.equal(openingPermission(cfg,"codex","a","a"),"read-only")
  for(const [h,r,id] of [["codex","b","b"],["codex","a","b"],["dsh",null,"a"]]) assert.equal(openingPermission(cfg,h,r,id),undefined)
  assert.equal(openingPermission({codexNativeDefault:"arbitrary"},"codex",null,"b"),undefined)
  for(const rows of [[],[mode("agent"),mode("agent")],[{...mode("agent"),readOnly:true}]])assert.equal(codexApprovalOption(rows),undefined)
})
test("approved changes can be replaced, cancelled and serialized with unrelated options",async()=>{
  const {q,store,calls,saved}=fixture()
  assert.equal(q.set("approval","mode","agent-full-access"),"queued")
  assert.match(nativeLabel(store,store.approvalOption),/Auto review.*Full access.*queued/)
  assert.equal(q.set("approval","mode","agent"),"cancelled")
  assert.equal(saved.one,undefined)
  assert.equal(q.set("native","mode","agent-full-access"),false)
  assert.equal(q.set("approval","mode","agent-full-access"),"queued")
  assert.equal(q.set("native","short",true),"queued")
  assert.equal(calls.length,0)
  assert.deepEqual(await Promise.all([q.flush(),q.flush()]),[true,true])
  assert.deepEqual(calls.map(x=>x.configId),["mode","short"])
  assert.equal(saved.one,undefined)
  assert.equal(store.approvalOption.currentValue,"agent-full-access")
  assert.equal(store.nativeOptions[0].currentValue,true)
})
test("no early success on rejection, stale reconnect, or removal of an advertised choice", async()=>{
  for(const reason of ["reject","remove","reconnect"]){
    const {q,store,owner,calls,replace}=fixture()
    q.set("approval","mode","agent-full-access")
    if(reason==="remove")store.approvalOption=undefined
    if(reason==="reject")owner.client.request=async()=>{throw Error("refused")}
    if(reason==="reconnect")replace()
    assert.equal(await q.flush(),false)
    assert.equal(calls.length,0)
    q.reset()
    assert.equal(q.pending(),false)
  }
  const {q,store,idle}=fixture()
  idle()
  assert.equal(await q.set("approval","mode","agent-full-access"),true)
  assert.equal(store.approvalOption.currentValue,"agent-full-access")
})
test("only previously approved changes can settle under a child view, with a durable hold on rejection",async()=>{
  for(const rejected of [false,true]){
    const {q,store,owner,saved,calls}=fixture()
    q.set("approval","mode","agent-full-access")
    store.child={id:"worker"}
    assert.equal(q.set("approval","mode","agent"),false)
    if(rejected)owner.client.request=async()=>{throw Error("refused")}
    assert.equal(await q.flush(),!rejected)
    assert.equal(store.permissionBlocked,rejected)
    assert.equal(calls.length,rejected?0:1)
    assert.equal(openingPermission({sessionCodexPermissionQueue:saved},"codex","one","one"),rejected?false:undefined)
  }
})
test("queue edits preserve identity, order, files and command boundaries",()=>{
  const file={path:"x"},first={id:1,text:"a",attachments:[file]},items=[first,{id:2,text:"b"},{id:3,text:"/compact"}]
  const command=t=>t.startsWith("/")
  assert.ok(editWaiting(first,"updated","a",command))
  assert.equal(editWaiting(first,"stale","a",command),false)
  assert.equal(editWaiting(first,"/compact","updated",command),false)
  assert.ok(moveWaiting(items,1,2))
  assert.equal(items[1].attachments[0],file)
  assert.equal(nextPromptBatch(items,"codex",command,"all").count,2)
  assert.equal(nextPromptBatch(items,"opencode",command,"one").count,1)
  assert.ok(!waitingPrompt({type:"user",unsent:true,followup:"steering"}))
  assert.ok(!waitingPrompt({type:"user",unsent:true,followup:"unknown"}))
  assert.ok(waitingPrompt({type:"user",unsent:true,followup:"scheduled"}))
})
test("local scheduling rejects impossible dates and rolls elapsed times into tomorrow",()=>{
  const now=new Date(2026,1,28,12,30).getTime()
  assert.equal(queueTime("12:31",now),now+60000)
  assert.equal(queueTime("09:00",now),new Date(2026,2,1,9).getTime())
  for(const bad of ["2026-02-29 12:00","2026-01-02 12:00","24:00","12:99","abc"])assert.equal(queueTime(bad,now),undefined)
})
