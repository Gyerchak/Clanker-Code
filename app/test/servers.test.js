import assert from "node:assert/strict"
import test from "node:test"
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createServer } from "node:net"
import { once } from "node:events"
import { setTimeout as sleep } from "node:timers/promises"
import { z } from "zod"
import { createServerRegistry, serverPlan } from "../src/context/servers.js"
import { serverSnapshot, serverAction } from "../src/context/server-web.js"
import { availableServerMode, previewGuidance, previewTools } from "../src/context/server-tools.js"

async function fixture(t) {
  const parent = mkdtempSync(join(tmpdir(),"clanker-servers-"))
  const cwd = join(parent,"site")
  mkdirSync(cwd)
  const registry = createServerRegistry()
  t.after(async () => {
    await registry.shutdown()
    rmSync(parent,{recursive:true,force:true})
  })
  const listener = createServer()
  listener.listen(0,"127.0.0.1")
  await once(listener,"listening")
  const port = listener.address().port
  await new Promise(resolve=>listener.close(resolve))
  const config = {}
  const session = {store:{sessionID:"test",mode:"default",cwd},approveServer:async()=>true}
  const mode = ()=>availableServerMode(config,session,{runTests:true})
  const tools = previewTools(session,{z,tool:(name,description,schema,run) =>
    [name,input=>run(z.object(schema).parse(input))]},mode,registry)
  const input = {
    command:process.execPath, port, label:"Site",
    args:["-e",[
      'const http=require("node:http")',
      'process.stdin.on("data",line=>process.stdout.write(line))',
      'console.log("\\x1b[31mprivate-log\\x1b[0m")',
      'http.createServer((req,res)=>res.end("preview")).listen(+process.env.PORT,process.env.HOST)',
    ].join(";")],
  }
  return {parent,cwd,registry,config,session,input,port,...Object.fromEntries(tools)}
}

test("launch checks the live setting, scope, execution permissions and approval", async t => {
  const {config,session,input,registry,server_start,server_status} = await fixture(t)
  const access = {runTests:true}
  assert.equal(availableServerMode(config,session,access),"background")
  assert.equal(availableServerMode(config,session,{runTests:false}),"off")
  assert.equal(previewGuidance("off"),undefined)
  assert.ok(previewGuidance("terminal").includes("server_start"))
  for (const change of [{mode:"chat"},{mode:"plan"},{approvalOption:{currentValue:"read-only"}},{permissionBlocked:true}])
    assert.equal(availableServerMode(config,{store:change},access),"off")
  let requests = 0
  session.approveServer = async () => {requests++;return false}
  assert.ok((await server_start(input)).isError)
  session.approveServer = async () => {requests++;config.previewServerModes={default:"off"};return true}
  assert.ok((await server_start(input)).isError)
  assert.ok((await server_start(input)).isError)
  assert.ok((await server_status({})).isError)
  assert.equal(requests,2)
  assert.deepEqual(registry.rows(),[])
})

test("only a workspace directory can be selected and a busy port is never adopted",async t=>{
  const {input,port,cwd,parent,server_start,registry} = await fixture(t)
  for (const bad of [{cwd:".."},{cwd:parent},{args:["--host","0.0.0.0"]},{args:["--bind"]},{args:["a\nb"]},{port:0},{port:65536}])
    assert.throws(()=>serverPlan({...input,...bad},cwd))
  if (process.platform !== "win32") {
    symlinkSync(parent,join(cwd,"outside"),"dir")
    assert.throws(()=>serverPlan({...input,cwd:"outside"},cwd))
  }
  const other = createServer()
  other.listen(port,"127.0.0.1")
  await once(other,"listening")
  t.after(()=>other.close())
  assert.ok((await server_start(input)).isError)
  assert.equal(registry.live(),false)
  assert.equal(other.listening,true)
})

test("server survives the turn, reports status without logs, and requires a user restart after stop",async t=>{
  const {input,port,server_start,server_status,session,registry} = await fixture(t)
  let approvals = 0
  session.approveServer = async () => {approvals++;return true}
  const report = await server_start(input)
  assert.ok(!report.isError,report.content[0].text)
  assert.equal(JSON.parse(report.content[0].text).status,"running")
  const [row] = registry.rows()
  const {id,url} = row
  assert.equal(await (await fetch(url)).text(),"preview")
  assert.equal(serverSnapshot(registry)[0].output,undefined)
  assert.equal(await serverAction({action:"stop",pid:row.pid},registry),false)
  assert.equal(await serverAction({id,action:"execute"},registry),false)
  assert.equal(await serverAction({id,action:"stop",pid:row.pid},registry),false)
  assert.equal(await serverAction({id,action:"stop",command:"run"},registry),false)
  assert.equal(await (await fetch(url)).text(),"preview")
  assert.equal(await serverAction({id,action:"terminal"},registry),true)
  assert.ok(registry.write(id,"terminal-only\n"))
  for(let i=0;i<50 && !registry.rows()[0].output.includes("terminal-only");i++) await sleep(20)
  const output = serverSnapshot(registry)[0].output
  assert.match(output,/private-log/)
  assert.match(output,/terminal-only/)
  assert.doesNotMatch(output,/\x1b/)
  assert.doesNotMatch((await server_status({})).content[0].text,/terminal-only|private-log|node:http/)
  session.store.sessionID = "elsewhere"
  assert.equal((await server_status({})).content[0].text,"[]")
  session.store.sessionID = "test"
  assert.equal(await serverAction({id,action:"background"},registry),true)
  assert.equal(await (await fetch(url)).text(),"preview")
  assert.ok((await server_start(input)).isError)
  assert.equal(await serverAction({id,action:"stop"},registry),true)
  assert.equal(registry.rows()[0].status,"stopped")
  await assert.rejects(fetch(url))
  for(const n of [port,port===65535?port-1:port+1]) {
    const blocked=await server_start({...input,port:n})
    assert.ok(blocked.isError)
    assert.match(blocked.content[0].text,/Do not retry/)
  }
  assert.equal(approvals,1)
  const again=await serverAction({id,action:"restart"},registry)
  assert.notEqual(again.id,id)
  assert.equal(await serverAction({id,action:"stop"},registry),false)
  assert.equal(await (await fetch(url)).text(),"preview")
  await registry.shutdown()
  assert.equal(registry.live(),false)
  await assert.rejects(fetch(url))
  assert.equal(await serverAction({id:again.id,action:"clear"},registry),true)
  assert.equal(registry.rows().length,0)
})

test("closing the window cancels pending launches and duplicate requests share no side effects",async t=>{
  const {input,server_start,registry,session} = await fixture(t)
  const approval=Promise.withResolvers()
  session.approveServer=()=>approval.promise
  const pending=server_start(input)
  assert.ok((await server_start(input)).isError)
  await registry.shutdown()
  approval.resolve(true)
  assert.ok((await pending).isError)
  assert.deepEqual(registry.rows(),[])
})

test("a failed launch produces one restartable entry and no automatic retry",async t=>{
  const {input,server_start,registry} = await fixture(t)
  const bad = {...input,command:"clanker-missing-executable-487239"}
  assert.ok((await server_start(bad)).isError)
  assert.equal(registry.live(),false)
  assert.equal(registry.rows()[0].status,"failed")
  assert.ok((await server_start(bad)).isError)
  assert.equal(registry.rows().length,1)
})
