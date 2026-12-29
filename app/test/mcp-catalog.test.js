import assert from "node:assert/strict"
import test from "node:test"
import { mcpCatalog, mcpPreset, remoteMcpServer, serviceName } from "../src/context/mcp-catalog.js"
import { mcpByDefault, mcpLabel, mcpPlan, validMcpName } from "../src/context/mcp-routing.js"

test("MCP directory is opt-in and uses stable, unique names and public endpoints",()=>{
  assert.equal(new Set(mcpCatalog.map(service=>service.value)).size,mcpCatalog.length)
  assert.deepEqual(Object.keys(mcpPlan({},{},"codex",[],()=>{}).entries),[])
  for (const service of mcpCatalog) {
    assert.ok(validMcpName(service.value))
    assert.equal(serviceName(service.value),service.title)
    assert.equal(mcpLabel(service.value),service.title)
    if (!service.url) continue
    const server=remoteMcpServer(service)
    assert.match(service.guide,/^https:\/\//)
    const endpoint=new URL(server.url)
    assert.equal(endpoint.protocol,"https:")
    assert.equal(endpoint.username+endpoint.password+endpoint.search+endpoint.hash,"")
    assert.equal(server.headers,undefined)
    assert.equal(server.type,service.value==="replicate"?"sse":"http")
  }
  assert.equal(serviceName("unrelated"),undefined)
})

test("Gmail, Drive and the other Workspace services each use their own endpoint and token",()=>{
  const services={gmail:"gmailmcp",gdrive:"drivemcp",gdocs:"docsmcp",gsheets:"sheetsmcp",
    gslides:"slidesmcp",gcal:"calendarmcp","google-chat":"chatmcp","google-tasks":"tasksmcp","google-contacts":"people"}
  const servers={}
  for (const [id,host] of Object.entries(services)) {
    const server=remoteMcpServer(mcpPreset(id),id+"-test")
    assert.equal(server.url,"https://"+host+".googleapis.com/mcp/v1")
    assert.equal(server.headers.Authorization,"Bearer "+id+"-test")
    servers[id]=server
  }
  const plan=mcpPlan(servers,{mcpAccess:{codex:{gmail:false}}},"codex",[],()=>{})
  assert.equal(plan.entries.gmail,undefined)
  assert.equal(Object.keys(plan.entries).length,8)
  assert.deepEqual(plan.entries.gdrive.headers,[{name:"Authorization",value:"Bearer gdrive-test"}])
  assert.doesNotMatch(JSON.stringify(plan.rows),/gdrive-test|googleapis/)
})

test("social, design and image connectors keep independent settings and auth formats",()=>{
  assert.equal(mcpPreset("twitter").url,"https://api.x.com/mcp")
  assert.equal(mcpPreset("meta-ads").url,"https://mcp.facebook.com/ads")
  assert.ok(mcpCatalog.filter(s=>s.category==="Social" && s.description.includes("Facebook")).length>=2)
  assert.equal(mcpPreset("fal").url,"https://mcp.fal.ai/mcp-relay")
  assert.equal(mcpPreset("replicate").url,"https://mcp.replicate.com/sse")
  assert.equal(mcpPreset("canva").url,"https://api.canva.com/connect/v1/mcp")
  assert.deepEqual(remoteMcpServer(mcpPreset("upload-post"),"fake").headers,{Authorization:"ApiKey fake"})
  assert.deepEqual(remoteMcpServer(mcpPreset("gmaps"),"fake").headers,{"X-Goog-Api-Key":"fake"})
  assert.equal(remoteMcpServer(mcpPreset("gmaps")).headers,undefined)
  assert.equal(remoteMcpServer(mcpPreset("twitter"),"fake").headers.Authorization,"Bearer fake")
})

test("custom endpoints require HTTPS outside loopback and accept no embedded credentials",()=>{
  for (const url of ["https://u:pw@example.org","file:///tmp/file","https://example.org/#secret",
    "http://example.org/mcp","http://localhost.example.org/mcp","bad"])
    assert.throws(()=>remoteMcpServer({url}))
  for (const url of ["http://[::1]:8080/mcp","http://localhost:9000/mcp","http://127.0.0.1:8080/sse"])
    assert.equal(remoteMcpServer({url}).url,url)
  assert.throws(()=>remoteMcpServer({url:"https://example.org",type:"stdio"}))
  assert.throws(()=>remoteMcpServer(mcpPreset("gmail"),"test\r\nOther: data"))
})

test("harness defaults respect saved opt-outs, explicit startup, deferred and inherited grants",()=>{
  assert.equal(mcpByDefault({acodeMcp:false},"acode"),false)
  assert.equal(mcpByDefault({clankerMcp:true,acodeMcp:false},"acode"),true)
  assert.equal(mcpByDefault({claudeMcp:false},"claude"),false)
  const servers={github:{command:"git-example"},gmail:{command:"mail"},gdrive:{command:"drive"}}
  const cfg={codexMcp:false,mcpAccess:{codex:{gmail:"request",github:"startup"}}}
  const plan=()=>mcpPlan(servers,cfg,"codex",[],x=>x)
  assert.deepEqual(Object.keys(plan().entries),["github"])
  cfg.codexMcp=true
  assert.deepEqual(Object.keys(plan().entries).sort(),["gdrive","github"])
  delete cfg.mcpAccess.codex.gmail
  assert.deepEqual(Object.keys(plan().entries).sort(),["gdrive","github","gmail"])
})
