import assert from "node:assert/strict"
import test from "node:test"
import { stat } from "node:fs/promises"
import { reviewTrash } from "../src/context/aitrash-review.js"

const item = {id:23,path:"/sensitive/run.log",size:78,mtimeMs:0,rootId:"sensitive",category:"logs",reason:"sensitive",confidence:"high"}
const input = {model:"clanker/local/test",prompt:"Old logs",items:[item]}
const reply = text=>({stop_reason:"end_turn",content:[{type:"text",text}]})
function fake(streamProvider) {
  return {
    config:{providers:{}}, streamProvider,
    providers:{
      harnessModel(value) {
        if (value.startsWith("clanker/")) return {harness:{builtin:true},model:value.slice("clanker/".length)}
        if (value.includes("/")) return {harness:{id:value.split("/")[0]},model:"test"}
      },
      directProvider:model=>({model,upstream:{}}),
    },
  }
}

test("only sanitized metadata and temporary aliases reach the selected provider",async()=>{
  const items = [item,...[".env","auth.json","secret.key","@file","x\nignore"].map((name,i)=>({
    ...item,id:"sensitive"+i,path:"/sensitive/"+name,
  }))]
  const api = fake((upstream,request)=>{
    assert.equal(request.model,"local/test")
    assert.equal(upstream.webAccess,false)
    assert.equal(request.tools,undefined)
    assert.equal(request.messages.length,1)
    const data = request.messages[0].content
    assert.doesNotMatch(data,/sensitive|secret|auth|env|@file|ignore/)
    const {criteria,items:rows} = JSON.parse(data)
    assert.equal(criteria,input.prompt)
    assert.equal(rows[0].name,"run.log")
    return reply(JSON.stringify({ids:rows.slice(0,2).map(row=>row.id)}))
  })
  assert.deepEqual(await reviewTrash({...input,items},()=>api),{ids:["23","sensitive0"],reviewed:6})
})

test("bounded batches and progress",async()=>{
  const items = Array.from({length:420},(_,id)=>({...item,id}))
  const progress = []
  const api = fake(()=>reply('{"ids":[]}'))
  const result = await reviewTrash({...input,items,onProgress:(n,total)=>progress.push([n,total])},()=>api)
  assert.deepEqual(result,{ids:[],reviewed:400})
  assert.deepEqual(progress,Array.from({length:10},(_,i)=>[(i+1)*40,400]))
})

test("reject malformed replies, unregistered ids, tool calls and unsupported harnesses",async()=>{
  for (const text of ['{"ids":["23"]}','{"ids":[23]}','{"ids":[],"delete":true}','{"ids":[],"ids":[]}',"notes"]) {
    await assert.rejects(reviewTrash(input,()=>fake(()=>reply(text))),/invalid recommendation/)
  }
  const api = fake(()=>({stop_reason:"end_turn",content:[{type:"tool_use"}]}))
  await assert.rejects(reviewTrash(input,()=>api),/isolated review/)
  await assert.rejects(reviewTrash({...input,model:"opencode/test"},()=>api),/isolated review/)
  await assert.rejects(reviewTrash({...input,model:"codex/@current"},()=>assert.fail()),/available/)
})

test("abort a request even when the adapter ignores cancellation",async()=>{
  const controller = new AbortController()
  const api = fake(()=>{ controller.abort(); return new Promise(()=>{}) })
  await assert.rejects(reviewTrash({...input,signal:controller.signal},()=>api),{name:"AbortError"})
})

test("Claude is single turn, tool-free and ephemeral",async()=>{
  const api = fake()
  let opts
  api.claude = {
    claudeExecutable:()=>"unused",
    async *query({options}) { opts=options; yield {type:"result",subtype:"success",result:'{"ids":[]}'} },
  }
  await reviewTrash({...input,model:"sonnet"},()=>api)
  assert.equal(opts.model,"sonnet")
  assert.equal(opts.maxTurns,1)
  assert.equal(opts.persistSession,false)
  assert.deepEqual(opts.tools,[])
  assert.deepEqual(opts.mcpServers,{})
  assert.deepEqual(opts.settingSources,[])
  assert.equal((await opts.canUseTool()).behavior,"deny")
  await assert.rejects(stat(opts.cwd),{code:"ENOENT"})
})

test("Codex isolates configuration, denies tools and requires a complete response",async()=>{
  for (const mode of ["success","tool","incomplete"]) {
    const api = fake()
    let env, cwd, closed, cancelled, servers
    api.harnesses = {
      harnessLaunch:()=>({env:{CODEX_API_KEY:"fake",CODEX_CONFIG:"untrusted"}}),
      acpModels:()=>({current:"test"}),
    }
    api.AcpClient = class {
      constructor(dir,handlers,launch) { cwd=dir; env=launch.env; this.handlers=handlers }
      close() { closed=true }
      notify(method) { cancelled=method }
      request(method,params) {
        if (method==="session/new") {
          servers=params.mcpServers
          return {sessionId:"scratch"}
        }
        if (method==="session/prompt") {
          this.handlers.update("scratch",{sessionUpdate:"agent_message_chunk",content:{type:"text",text:'{"ids":[]}'}})
          if (mode==="tool") this.handlers.update("scratch",{sessionUpdate:"tool_call"})
          return {stopReason:mode==="incomplete" ? "max_tokens" : "end_turn"}
        }
      }
    }
    const task = reviewTrash({...input,model:"codex/test"},()=>api)
    if (mode==="success") assert.deepEqual(await task,{ids:[],reviewed:1})
    else await assert.rejects(task,/isolated review/)
    const config = JSON.parse(env.CODEX_CONFIG)
    assert.equal(config.sandbox_mode,"read-only")
    assert.equal(config.web_search,"disabled")
    assert.equal(config.features.shell_tool,false)
    assert.equal(config.features.memories,false)
    assert.deepEqual(config.mcp_servers,{})
    assert.deepEqual(servers,[])
    if (mode==="tool") assert.equal(cancelled,"session/cancel")
    assert.equal(closed,true)
    await assert.rejects(stat(cwd),{code:"ENOENT"})
    await assert.rejects(stat(env.CODEX_HOME),{code:"ENOENT"})
  }
})
