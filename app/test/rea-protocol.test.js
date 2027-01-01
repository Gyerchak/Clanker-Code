import assert from "node:assert/strict"
import test from "node:test"
import { setImmediate } from "node:timers/promises"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { ClankerMcp } from "../src/context/clankermcp.js"

test("a tools/list_changed during startup cannot restore a stale REA catalog", async t => {
  const mcp = new ClankerMcp()
  t.after(() => mcp.close())
  t.mock.method(Client.prototype, "connect", async () => {})
  let changed
  t.mock.method(Client.prototype, "setNotificationHandler", (schema, handler) => {
    if (schema.safeParse({method:"notifications/tools/list_changed"}).success) changed = handler
  })
  let requests = 0
  t.mock.method(Client.prototype, "listTools", async ({cursor}) => {
    if (++requests === 1) {
      changed()
      await setImmediate()
      return { tools:[{name:"stale"}] }
    }
    if (!cursor) return { tools:[{name:"discover_tools"}], nextCursor:"page2" }
    assert.equal(cursor, "page2")
    return { tools:[{name:"inspect_artifact"}] }
  })
  assert.deepEqual(await mcp.connect([{ name:"rea", command:"never-launched" }]), [{ name:"rea", status:"connected" }])
  assert.deepEqual(mcp.tools().map(tool => tool.name), ["mcp__rea__discover_tools", "mcp__rea__inspect_artifact"])
})

test("REA keeps the upstream description, schema, evidence, and analysis time", async () => {
  const calls = []
  const client = { async callTool(params, schema, options) {
    calls.push({params, options})
    return {content:[{type:"text", text:"upstream evidence"}]}
  } }
  const mcp = new ClankerMcp()
  const tool = {name:"inspect_artifact", description:"Upstream description", inputSchema:{type:"object"}}
  const signal = new AbortController().signal
  const rea = mcp.toolFor({name:"rea",client}, tool)
  assert.equal(rea.input_schema, tool.inputSchema)
  assert.equal(await rea.run({}, {signal}), "upstream evidence")
  assert.equal(calls[0].options.signal, signal)
  assert.ok(calls[0].options.timeout > 300_000)
  assert.equal(rea.description, tool.description)
  const input = {analysis_timeout_ms:600_000}
  await rea.run(input)
  assert.deepEqual(calls[1].params, {name:tool.name, arguments:input})
  assert.ok(calls[1].options.timeout > input.analysis_timeout_ms)
})

test("other MCP servers keep the SDK timeout and server prefix", async () => {
  const client = { async callTool(params, schema, options) {
    assert.equal(options?.timeout, undefined)
    return {content:[{type:"text", text:"ok"}]}
  } }
  const tool = new ClankerMcp().toolFor({name:"other",client}, {name:"inspect", description:"Read"})
  assert.equal(tool.description, "[MCP: other] Read")
  assert.equal(await tool.run({analysis_timeout_ms:600_000}), "ok")
})

test("REA keeps the untrusted-content warning without exposing private MCP metadata", async () => {
  const mcp = new ClankerMcp()
  const text = '{"evidence_id":"synthetic"}'
  const result = {
    content:[{type:"text", text}],
    structuredContent:JSON.parse(text),
    _meta:{provenance:{untrusted_content:true}, private:"hidden"},
  }
  const client = { async callTool() { return result } }
  const tool = mcp.toolFor({name:"rea",client}, {name:"inspect_artifact"})
  const marked = await tool.run({})
  assert.match(marked, /untrusted_content/)
  assert.ok(marked.endsWith(text))
  assert.doesNotMatch(marked, /hidden/)
  assert.equal(marked.split(text).length, 2)
  assert.equal(await mcp.toolFor({name:"other",client}, {name:"inspect"}).run({}), text)
  result._meta.provenance.untrusted_content = false
  assert.equal(await tool.run({}), text)
  result.isError = true
  await assert.rejects(tool.run({}), error => error.message === text)
})

test("one initial listing, refresh after discovery, and failure handling", async t => {
  const mcp = new ClankerMcp()
  t.after(() => mcp.close())
  t.mock.method(Client.prototype, "connect", async () => {})
  let requests = 0
  t.mock.method(Client.prototype, "listTools", async () => {
    if (++requests > 2) throw Error("offline")
    return {tools:[{name:requests === 1 ? "discover_tools" : "inspect_artifact"}]}
  })
  t.mock.method(Client.prototype, "callTool", async () => {
    void mcp.scheduleRefresh(mcp.connections[0], mcp.revision)
    return {content:[{type:"text",text:"discovered"}]}
  })
  const servers = [{name:"rea", command:"never-launched"}]
  await mcp.connect(servers)
  assert.equal(requests, 1)
  assert.equal(mcp.tools()[0].name, "mcp__rea__discover_tools")
  assert.equal(await mcp.tools()[0].run({}), "discovered")
  assert.equal(mcp.tools()[0].name, "mcp__rea__inspect_artifact")
  await mcp.scheduleRefresh(mcp.connections[0], mcp.revision)
  assert.equal(mcp.tools()[0].name, "mcp__rea__inspect_artifact")
  assert.deepEqual(await mcp.connect(servers), [{name:"rea", status:"failed"}])
  assert.deepEqual(mcp.tools(), [])
})
