import assert from "node:assert/strict"
import test from "node:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { requestReaPrompt } from "../src/context/rea-prompt.js"
import { REA_VERSION } from "../tools/rea/server.js"

async function fixture(t) {
  const cwd = await mkdtemp(join(tmpdir(),"rea-prompt-"))
  t.after(() => rm(cwd, {force:true,recursive:true}))
  const cliPath = join(cwd,"scripts","rea.mjs")
  await mkdir(join(cwd,"scripts"))
  await mkdir(join(cwd,"dist"))
  await writeFile(cliPath, "// unused placeholder")
  await writeFile(join(cwd,"package.json"), JSON.stringify({name:"rea-agents", version:REA_VERSION}))
  await writeFile(join(cwd,"dist","mcp-catalog.json"), JSON.stringify({
    info:{name:"rea",version:REA_VERSION},
    identity:{counts:{mcp_tools:0,mcp_prompts:1,cli_commands:0}},
    tools:[], prompts:[{name:"sample",arguments:[{name:"feature",required:true},{name:"document"}]}],
  }))
  const nodePath = join(cwd, "test-node")
  if (process.platform !== "win32") await writeFile(nodePath, "#!/bin/sh\necho v26.12.1\n", {mode:0o755})
  return {settings:{enabled:true,cliPath,nodePath:process.platform === "win32" ? process.execPath : nodePath}, cwd, name:"sample", args:{feature:"demo"}}
}

test("unavailable REA and invalid prompt arguments never open a connection", async t => {
  const input = await fixture(t)
  const connect = t.mock.method(Client.prototype,"connect",async () => {})
  for (const change of [
    {settings:{...input.settings,enabled:false}}, {settings:{...input.settings,needsCheck:true}},
    {name:"missing"}, {args:{}}, {args:{feature:" "}}, {args:{feature:3}}, {args:{feature:"demo",extra:"x"}},
    {signal:AbortSignal.abort()},
  ]) await assert.rejects(requestReaPrompt({...input,...change}))
  assert.equal(connect.mock.callCount(),0)
})

test("preview requests only prompts/get and preserves exact upstream text", async t => {
  const input = await fixture(t)
  const text = "  demo\nsecond line\n"
  const calls = []
  t.mock.method(Client.prototype,"connect",async () => {})
  t.mock.method(Client.prototype,"request",async (message, schema, {signal}) => {
    calls.push(message)
    assert.ok(signal instanceof AbortSignal)
    return {messages:[{role:"user",content:{type:"text",text}}]}
  })
  const close = t.mock.method(Client.prototype,"close",async () => {})
  assert.equal(await requestReaPrompt(input),text)
  assert.deepEqual(calls,[{method:"prompts/get", params:{name:input.name, arguments:input.args}}])
  assert.equal(close.mock.callCount(),1)
})

test("preview closes on cancellation, private errors and unsupported responses", async t => {
  const input = await fixture(t)
  const abort = new AbortController()
  t.mock.method(Client.prototype,"connect",async () => {})
  const close = t.mock.method(Client.prototype,"close",async () => {})
  const get = t.mock.method(Client.prototype,"getPrompt",async () => { throw Error("secret") })
  await assert.rejects(requestReaPrompt(input), /^Error: REA could not render this prompt\. Check the arguments and installation\.$/)
  get.mock.mockImplementation(async () => ({messages:[{role:"assistant",content:{type:"text",text:"demo"}}]}))
  await assert.rejects(requestReaPrompt(input),/unsupported prompt/)
  get.mock.mockImplementation(async (params, {signal}) => {
    abort.abort()
    signal.throwIfAborted()
  })
  await assert.rejects(requestReaPrompt({...input, signal:abort.signal}),{name:"AbortError"})
  assert.equal(close.mock.callCount(),3)
})
