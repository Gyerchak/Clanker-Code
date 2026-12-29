import assert from "node:assert/strict"
import { createServer } from "node:http"
import { once } from "node:events"
import test from "node:test"
import { ClankerMcp } from "../src/context/clankermcp.js"

async function loopback(t, handler) {
  const server = createServer(handler)
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  return "http://127.0.0.1:" + server.address().port
}

const remote = (name, type, url) => ({
  name, type, url, headers: [{name:"Authorization", value:"Bearer synthetic-" + name}],
})

test("SSE discovery authenticates the event stream and every POST without calling tools", async t => {
  const requests = []
  let stream
  const origin = await loopback(t, async (req, res) => {
    requests.push([req.method,req.url,req.headers.authorization])
    if (req.method === "GET") {
      stream = res
      res.writeHead(200, {"Content-Type":"text/event-stream"})
      res.write("event: endpoint\ndata: /messages?session=local\n\n")
      return
    }
    let body = ""
    for await (const chunk of req) body += chunk
    const {id,method,params} = JSON.parse(body)
    requests.at(-1).push(method)
    res.writeHead(202).end()
    if (id === undefined) return
    const result = method === "initialize"
      ? {protocolVersion:params.protocolVersion, capabilities:{tools:{}}, serverInfo:{name:"mock",version:"1"}}
      : {tools:[{name:"sample",inputSchema:{type:"object"}}]}
    stream.write("data: " + JSON.stringify({jsonrpc:"2.0",id,result}) + "\n\n")
  })
  const client = new ClankerMcp()
  t.after(() => client.close())
  assert.deepEqual(await client.connect([remote("mock","sse",origin+"/events")]),[{name:"mock",status:"connected"}])
  assert.deepEqual(client.tools().map(tool => tool.name),["mcp__mock__sample"])
  assert.deepEqual(requests,[
    ["GET","/events","Bearer synthetic-mock"],
    ...["initialize","notifications/initialized","tools/list"].map(method =>
      ["POST","/messages?session=local","Bearer synthetic-mock",method]),
  ])
  await client.close()
  assert.deepEqual(client.tools(),[])
})

test("HTTP and SSE distinguish authorization failures without exposing responses", async t => {
  const origin = await loopback(t, (req,res) => {
    if (req.url === "/events") {
      res.writeHead(200, {"Content-Type":"text/event-stream"})
      return res.write("event: endpoint\ndata: /403\n\n")
    }
    res.writeHead(Number(req.url.slice(1))).end("private")
  })
  const client = new ClankerMcp()
  t.after(() => client.close())
  const rows = await client.connect([
    remote("stream","sse",origin+"/401"), remote("post","sse",origin+"/events"),
    remote("token","http",origin+"/403"), remote("offline","http",origin+"/503"),
  ])
  assert.deepEqual(Object.fromEntries(rows.map(row=>[row.name,row.status])),{
    stream:"needs-auth", post:"needs-auth", token:"needs-auth", offline:"failed",
  })
  assert.doesNotMatch(JSON.stringify(rows),/private|synthetic/)
})

test("MCP refuses redirects and cross-origin SSE endpoints before forwarding credentials", async t => {
  const leaked = []
  const other = await loopback(t,(req,res) => {
    leaked.push(req.url)
    res.writeHead(400).end()
  })
  const origin = await loopback(t,(req,res) => {
    if (req.url === "/endpoint" || req.url === "/post") {
      res.writeHead(200, {"Content-Type":"text/event-stream"})
      const target = req.url === "/endpoint" ? other + "/foreign" : "/redirect"
      return res.write("event: endpoint\ndata: " + target + "\n\n")
    }
    if (req.url === "/unexpected") {
      leaked.push(req.url)
      return res.writeHead(400).end()
    }
    res.writeHead(307,{Location:req.url === "/redirect" ? "/unexpected" : other + "/redirect"}).end()
  })
  const client = new ClankerMcp()
  t.after(() => client.close())
  const rows = await client.connect([
    remote("stream","sse",origin+"/events"), remote("endpoint","sse",origin+"/endpoint"),
    remote("post","sse",origin+"/post"), remote("http","http",origin+"/redirect"),
  ])
  assert.deepEqual(rows.map(row=>row.status),["failed","failed","failed","failed"])
  assert.deepEqual(leaked,[])
})
