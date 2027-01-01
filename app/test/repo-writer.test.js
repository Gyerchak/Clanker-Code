import assert from "node:assert/strict"
import test from "node:test"
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { commitMessage } from "../src/context/repo-auto.js"
import { copilotModel, draftCommit } from "../src/context/repo-writer.js"

const input = {action:"commit",count:2,files:["src/nav.js","test/nav.js"]}
const options = {model:"clanker/local/test",effort:"medium"}
function fake() {
  const calls = []
  const api = {
    config:{providers:{}},
    providers:{
      harnessModel(model) {
        if (model.startsWith("codex/")) return {harness:{id:"codex",name:"Codex"},model:model.slice("codex/".length)}
        if (model.startsWith("clanker/")) return {harness:{builtin:true},model:model.slice("clanker/".length)}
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

test("the default Copilot writer uses a clean, tool-free CLI turn and falls back locally",{skip:process.platform==="win32"},async t=>{
  const dir=await mkdtemp(path.join(tmpdir(),"clanker-copilot-test-"))
  const cli=path.join(dir,"copilot")
  const env={PATH:dir,HOME:dir,XDG_DATA_HOME:dir,COPILOT_HOME:dir,COPILOT_GITHUB_TOKEN:"",GH_TOKEN:"private",GITHUB_TOKEN:"private",
    COPILOT_ALLOW_ALL:"true",COPILOT_PROVIDER_BASE_URL:"private",CLANKER_BOX_DIR:"private"}
  const prior={...process.env}
  t.after(async()=>{
    for (const key of Object.keys(env)) {
      if (key in prior) process.env[key]=prior[key]
      else delete process.env[key]
    }
    await rm(dir,{recursive:true,force:true})
  })
  Object.assign(process.env,env)
  const user={login:"developer",host:"https://github.com"}
  const config="// account\n"+JSON.stringify({lastLoggedInUser:user,plugins:["private"],oauthToken:"private"})
  await writeFile(path.join(dir,"config.json"),config)
  await writeFile(cli,`#!${process.execPath}
    const fs = process.getBuiltinModule("node:fs")
    const env = process.env
    const home = env.COPILOT_HOME
    fs.writeFileSync(env.PATH+"/request",JSON.stringify({
      args:process.argv.slice(2), cwd:process.cwd(), files:fs.readdirSync("."), home,
      leaked:["GH_TOKEN","GITHUB_TOKEN","COPILOT_ALLOW_ALL","COPILOT_PROVIDER_BASE_URL","CLANKER_BOX_DIR"].filter(k=>env[k]),
      config:JSON.parse(fs.readFileSync(home+"/config.json","utf8")), input:fs.readFileSync(0,"utf8")
    }))
    console.log("Update navigation")
  `,{mode:0o700})
  let loads=0
  const write=(data,signal)=>draftCommit(data,undefined,signal,async()=>{loads++;throw Error("unexpected chat adapter")})
  const data={...input,files:["src/nav.js","@/menu","auth.json","api/.env"],diff:"private diff"}
  assert.equal(copilotModel,"github-copilot/auto")
  assert.equal(await write(data),"Update navigation")
  const call=JSON.parse(await readFile(path.join(dir,"request"),"utf8"))
  assert.deepEqual(call.files,[])
  assert.deepEqual(call.leaked,[])
  assert.deepEqual(call.config,{lastLoggedInUser:user,loggedInUsers:[user]})
  assert.equal(await readFile(path.join(dir,"config.json"),"utf8"),config)
  assert.doesNotMatch(call.args.join(" "),/private|nav\.js|--allow-|--trust-folder/)
  for (const arg of ["--model=auto","--silent","--available-tools=ask_user","--no-ask-user","--disable-builtin-mcps",
    "--no-custom-instructions","--no-auto-update","--sync-session=off","--log-level=none"])assert.ok(call.args.includes(arg))
  assert.doesNotMatch(call.input,/@|private diff/)
  assert.deepEqual(JSON.parse(call.input.split("\n")[1]),{...input,files:["src/nav.js","@/menu"]})
  await assert.rejects(stat(call.cwd),{code:"ENOENT"})
  await assert.rejects(stat(call.home),{code:"ENOENT"})
  const fallback=()=>commitMessage([input],"commit",write,new AbortController().signal)
  await writeFile(cli,"#!/bin/sh\nprintf 'first\\nsecond\\n'\n")
  assert.equal(await fallback(),"Update 2 files")
  await writeFile(cli,"#!/bin/sh\necho 'private diagnostic' >&2\nexit 1\n")
  await assert.rejects(write(input),{message:"GitHub Copilot CLI could not draft a commit subject."})
  // Simulate ENOENT without letting discovery fall through to a real system installation.
  await writeFile(cli,"#!/nonexistent/clanker-copilot-stub\n")
  assert.equal(await fallback(),"Update 2 files")
  assert.equal(loads,0)
})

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
  assert.equal(await write({model:"codex/gpt-6.2-sol",effort:"low"}),"Update navigation")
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
