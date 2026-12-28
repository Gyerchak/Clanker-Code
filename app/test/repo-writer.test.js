import assert from "node:assert/strict"
import test from "node:test"
import { readdir, stat } from "node:fs/promises"
import { draftCommit } from "../src/context/repo-writer.js"

const input = {action:"commit",count:2,files:["src/nav.js","test/nav.js"]}
const options = {model:"acode/local/test",effort:"medium"}
function fake() {
  const calls = []
  const api = {
    config:{providers:{}},
    providers:{
      harnessModel(model) {
        if (model.startsWith("codex/")) return {harness:{id:"codex",name:"Codex"},model:model.slice(6)}
        if (model.startsWith("acode/")) return {harness:{builtin:true},model:model.slice(6)}
      },
      async directProvider(model,id,effort) { return {model,upstream:{id,effort}} },
    },
    harnesses:{
      harnessLaunch:()=>({command:"unused",args:[],env:{CODEX_API_KEY:"fake"}}),
      acpModels:reply=>reply.models,
      acpEffort:reply=>reply.effort,
    },
    async streamProvider(upstream,body) {
      calls.push({upstream,body})
      return {stop_reason:"end_turn",content:[{type:"text",text:"Update navigation"}]}
    },
  }
  return {api,calls,write:(opts,data=input,signal)=>draftCommit(data,opts,signal,async()=>api)}
}

test("one direct turn receives only bounded relative filenames and no repository contents",async()=>{
  const {calls,write}=fake()
  const files=["/home/user/file","../a","a/../b","C:\\work\\x","src/.env.local","auth.json","x\ny","a.key",
    "src/nav.js",...Array(35).fill("safe")]
  assert.equal(await write(options,{...input,files,diff:"never send",cwd:"private"}),"Update navigation")
  assert.equal(calls.length,1)
  const [{upstream,body}]=calls
  assert.equal(upstream.effort,"medium")
  assert.equal(body.model,"local/test")
  assert.equal(body.tools,undefined)
  assert.deepEqual(JSON.parse(body.messages[0].content),{action:"commit",count:2,files:["src/nav.js",...Array(23).fill("safe")]})
})

test("Sol Low starts an empty ACP session and reads only that session's answer",async()=>{
  const {api,calls,write}=fake()
  let folder,closed=false
  api.AcpClient=class {
    constructor(cwd,handlers,launch) {
      folder=cwd
      this.handlers=handlers
      assert.equal(JSON.parse(launch.env.CODEX_CONFIG).sandbox_mode,"read-only")
      assert.notEqual(launch.env.CODEX_HOME,cwd)
    }
    close(){closed=true}
    async request(method,params) {
      calls.push(method)
      if (method==="session/new") {
        assert.deepEqual(params,{cwd:folder,mcpServers:[]})
        assert.deepEqual(await readdir(folder),[])
        return {sessionId:"scratch",models:{current:"other",via:"set_model"},
          effort:{configId:"reasoning",values:["low","high"],current:"high"}}
      }
      if (method==="session/set_model") {
        assert.equal(params.modelId,"gpt-6.2-sol")
        return {models:{current:params.modelId}}
      }
      if (method==="session/set_config_option") {
        assert.deepEqual(params,{sessionId:"scratch",configId:"reasoning",value:"low"})
        return {effort:{current:"low"}}
      }
      if (method==="session/prompt") {
        assert.equal((await this.handlers.request("session/request_permission")).outcome.outcome,"cancelled")
        const chunk=text=>({sessionUpdate:"agent_message_chunk",content:{type:"text",text}})
        this.handlers.update("other",chunk("ignored"))
        this.handlers.update("scratch",chunk("Update "))
        this.handlers.update("scratch",chunk("navigation"))
        return {stopReason:"end_turn"}
      }
    }
  }
  assert.equal(await write(),"Update navigation")
  assert.deepEqual(calls,["initialize","session/new","session/set_model","session/set_config_option","session/prompt"])
  assert.equal(closed,true)
  await assert.rejects(stat(folder),{code:"ENOENT"})
})

test("Claude receives no tools, settings, MCP servers, or persistent session",async()=>{
  const {api,write}=fake()
  api.claude={
    claudeExecutable:()=>undefined,
    async *query({options}) {
      assert.deepEqual(options.tools,[])
      assert.deepEqual(options.mcpServers,{})
      assert.deepEqual(options.settingSources,[])
      assert.equal(options.strictMcpConfig,true)
      assert.equal(options.persistSession,false)
      assert.equal(options.maxTurns,1)
      assert.equal(options.effort,undefined)
      assert.equal((await options.canUseTool()).behavior,"deny")
      assert.deepEqual(await readdir(options.cwd),[])
      yield {type:"result",subtype:"success",result:"Update navigation"}
    },
  }
  assert.equal(await write({model:"sonnet",effort:"default"}),"Update navigation")
})

test("excluded routes, incomplete turns, tools and multiline answers never retry",async()=>{
  const {api,calls,write}=fake()
  await assert.rejects(write({model:"xai/grok"}))
  assert.equal(calls.length,0)
  for(const [stop_reason,type,text] of [["max_tokens","text","Partial"],["end_turn","tool_use","Call"],["end_turn","text","a\nb"]]) {
    api.streamProvider=async()=>{calls.push(type); return {stop_reason,content:[{type,text}]}}
    await assert.rejects(write(options))
  }
  assert.deepEqual(calls,["text","tool_use","text"])
})

test("abort stops a stalled writer even if the provider ignores its signal",async()=>{
  const {api,write}=fake()
  const controller = new AbortController()
  api.streamProvider=async()=>{
    controller.abort(Error("Cancelled"))
    return new Promise(()=>{})
  }
  await assert.rejects(write(options,input,controller.signal),/Cancelled/)
})
