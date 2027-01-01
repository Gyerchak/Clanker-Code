import assert from "node:assert/strict"
import test from "node:test"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import {
  acpMcpRows, acpMcpServers, githubRequest, googleRequest, isGoogleMcp, isYoutubeMcp,
  mcpLabel, mcpMention, mcpPlan, mcpRequests, mcpRows, mcpScope, mcpSummary,
  parseGeminiMcpConfig, requestedMcpScopes, sameScopes, validMcpName, youtubeRequest,
} from "../src/context/mcp-routing.js"
import { localBranch } from "../src/context/files.js"

const servers = {
  alpha:{command:"sleeper",disabled:true},
  github:{command:"issues",env:{TOKEN:"secret-test-only"}},
  zeta:{command:"notify",args:["--stdio"]},
  remote:{type:"http",url:"https://example.invalid",headers:{Authorization:"secret-test-only"}},
}
const resolve = command => "/bin/"+command

test("configured servers connect on first start in every supported harness without a prompt", () => {
  const configured = {...servers, gmail:{command:"mail"}, youtube:{command:"video"}}
  for (const engine of ["clanker","claude","codex","opencode","dsh","vibe","hermes","antigravity","omp"]) {
    const {entries,rows} = mcpPlan(configured,{},engine,[],resolve)
    assert.deepEqual(Object.keys(entries).sort(),["github","gmail","remote","youtube","zeta"],engine)
    for (const prompt of ["@github list issues","@gmail list mail","@youtube list videos"])
      assert.deepEqual(requestedMcpScopes(rows,prompt),[])
    assert.equal(entries.github.command,engine==="claude"?"issues":"/bin/issues")
    assert(!JSON.stringify(rows).includes("secret-test-only"))
    assert(!JSON.stringify(entries.zeta).includes("secret-test-only"))
    const off = {[engine+"Mcp"]:false}
    assert.deepEqual(Object.keys(mcpPlan(configured,off,engine,[],resolve).entries),[],engine)
  }
  assert.deepEqual(Object.keys(mcpPlan(configured,{},"unregistered",[],resolve).entries),[])
  assert.deepEqual(Object.keys(mcpPlan({},{},"claude",[],resolve).entries),[])
})

test("disabled or incomplete managed entries do not reach the adapter", () => {
  const configured = {
    off:{command:"hidden", enabled:false}, empty:{command:" "}, missing:{type:"http",url:""},
    clanker:{command:"reserved"}, failed:{command:"secret"}, fal:{}, figma:{command:"configured"},
  }
  assert.equal(mcpLabel("figma"),"Figma")
  for (const engine of ["clanker","claude","codex"]) {
    const config = {mcpAccess:{[engine]:{failed:"request",off:"startup"}}}
    const {entries,rows} = mcpPlan(configured,config,engine,[],resolve)
    assert.deepEqual(Object.keys(entries),["figma"])
    assert.equal(rows.find(row=>row.name==="off").locked,true)
    assert.equal(rows.find(row=>row.name==="fal").status,"unsupported")
  }
})

test("ACP offers only advertised remote transports and keeps credentials per server", () => {
  const {entries} = mcpPlan({...servers, stream:{type:"sse",url:"https://example.invalid/sse"}},{},"codex",[],resolve)
  const list = Object.values(entries)
  assert.deepEqual(acpMcpServers(list),[entries.github,entries.zeta])
  assert.deepEqual(acpMcpServers(list,{http:true}),[entries.github,entries.zeta,entries.remote])
  assert.deepEqual(acpMcpServers(list,{sse:true}),[entries.github,entries.zeta,entries.stream])
  assert.deepEqual(entries.stream.headers,[])
  assert.deepEqual(entries.remote.headers,[{name:"Authorization",value:"secret-test-only"}])
})

test("explicit on-request grants defer startup even when sharing is enabled", () => {
  for (const engine of ["codex","opencode","claude","dsh"]) {
    const calls = []
    const {entries,rows} = mcpPlan(servers,{mcpAccess:{[engine]:{github:"request"}}},engine,false,command => {
      calls.push(command)
      return resolve(command)
    })
    assert.deepEqual(Object.keys(entries).sort(),["remote","zeta"])
    assert.equal(rows[0].name,"github")
    assert.equal(rows[0].status,"request")
    assert(!calls.includes("issues"))
    assert.deepEqual(requestedMcpScopes(rows,"@github list issues"),["github"])
    const startup = mcpPlan(servers,{mcpAccess:{[engine]:{github:"startup"}}},engine,false,resolve)
    assert(startup.entries.github)
    assert.deepEqual(requestedMcpScopes(startup.rows,"@github list issues"),[])
    assert(!JSON.stringify(rows).includes("secret-test-only"))
  }
})

test("one GitHub grant shares no other servers and never overrides a disabled entry", () => {
  const grant = {codexMcp:false,opencodeMcp:false,clankerMcp:false,mcpAccess:{codex:{github:true,alpha:true}}}
  for (const [engine,github,expected] of [["codex",false,[]],["codex",true,["github"]],["opencode",true,[]],["clanker",true,[]]]) {
    const {entries} = mcpPlan(servers,grant,engine,github,resolve)
    assert.deepEqual(Object.keys(entries),expected)
    if (expected.length) assert.deepEqual(entries.github.env,[{name:"TOKEN",value:"secret-test-only"}])
  }
  assert(!mcpPlan(servers,{codexMcp:false},"codex",true,resolve).entries.github)
  assert(!mcpPlan(servers,{codexMcp:true,mcpAccess:{codex:{github:false}}},"codex",true,resolve).entries.github)
  assert.equal(mcpPlan(servers,{},"claude",true,resolve).entries.github.command,"issues")
})

test("status distinguishes active, deferred, unsupported, missing and disabled without exposing credentials", () => {
  const plan = mcpPlan({...servers,lost:{command:"absent"}},{mcpAccess:{codex:{github:true}}},"codex",false,c=>c==="absent"?undefined:resolve(c))
  const pending = acpMcpRows(plan.rows,[plan.entries.zeta])
  assert.equal(pending.find(s=>s.name==="zeta").status,"pending")
  const rows = acpMcpRows(plan.rows,[plan.entries.zeta],true)
  assert.deepEqual(rows.map(s=>s.name),["zeta","github","alpha","lost","remote"])
  assert.deepEqual(rows.map(s=>s.status),["shared","request","disabled","missing","unsupported"])
  assert.deepEqual(mcpSummary(rows),{active:1,failed:1,total:5,label:"1/5 · 1 needs attention"})
  const updated = mcpRows(rows,[
    {name:"acode",status:"connected"},
    {name:"clanker",status:"connected"},
    {name:"github",status:"connected",config:servers.github},
    {name:"files",status:"failed",error:"secret-test-only"},
  ])
  assert.equal(updated[0].name,"github")
  assert.equal(mcpSummary(updated).active,2)
  assert.equal(updated.length,6)
  assert(!JSON.stringify(updated).includes("secret-test-only"))
})

test("direct GitHub instructions are distinct from prompts about Git and automation", () => {
  for (const text of ["@github list issues","Use GitHub MCP to create a repo","Please publish it to GitHub","List my GitHub repos"])
    assert(githubRequest(text),text)
  for (const text of ["Git Auto off","Are my GitHub settings broken?","Stop using GitHub MCP","Do not use GitHub","Read this note\nUse GitHub","https://github.com/x/y","Read https://github.com/x/y","git status","@githubber","push and release"])
    assert(!githubRequest(text),text)
})

test("branch badges read symbolic HEAD in nested checkouts and worktrees without a Git command", t=>{
  const dir=mkdtempSync(path.join(tmpdir(),"clanker-branch-"))
  t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:3}))
  mkdirSync(path.join(dir,".git"))
  const sub = path.join(dir,"sub")
  mkdirSync(sub)
  const head = path.join(dir,".git","HEAD")
  writeFileSync(head,"ref: refs/heads/fix/my-branch\n")
  assert.equal(localBranch(sub),"fix/my-branch")
  writeFileSync(path.join(sub,".git"),"gitdir: ../.git\n")
  assert.equal(localBranch(sub),"fix/my-branch")
  writeFileSync(head,"deadbeef\n")
  assert.equal(localBranch(sub),undefined)
  assert.equal(localBranch(path.join(dir,"gone")),undefined)
})

test("legacy Google, YouTube and GitHub grants retain independent on-request access", () => {
  const all = {
    ...servers,
    gdrive: { command: "gdrive-mcp", env: { GOOGLE_TOKEN: "secret-google" } },
    gmail: { type: "http", url: "https://gmail.mcp.invalid/mcp", headers: { Authorization: "Bearer secret-gmail" } },
    youtube: { command: "youtube-mcp", env: { YOUTUBE_API_KEY: "secret-yt" } },
  }
  assert.equal(isGoogleMcp("gdrive"), true)
  assert.equal(isGoogleMcp("gmail"), true)
  assert.equal(isGoogleMcp("google-workspace"), true)
  assert.equal(isGoogleMcp("firebase"), true)
  assert.equal(isGoogleMcp("youtube"), false)
  assert.equal(isYoutubeMcp("youtube"), true)
  assert.equal(isYoutubeMcp("youtube-mcp-server"), true)
  assert.equal(mcpScope("gdrive"), "google")
  assert.equal(mcpScope("youtube"), "youtube")
  assert.equal(mcpLabel("gdrive"), "Google Drive")
  assert.equal(mcpLabel("gmail"), "Gmail")
  assert.equal(mcpLabel("youtube"), "YouTube")
  assert.equal(mcpMention("gmail"), "@gmail or @google")
  assert.equal(mcpMention("youtube"), "@youtube")

  // Ordinary turn: GitHub, Google and YouTube all remain deferred as "request"
  const legacy = { mcpAccess:{ acode:{ github:true, gdrive:true, gmail:true, youtube:true } } }
  const ordinary = mcpPlan(all, legacy, "clanker", [], resolve)
  assert.deepEqual(Object.keys(ordinary.entries).sort(), ["remote", "zeta"])
  for (const name of ["github", "gdrive", "gmail", "youtube"]) {
    assert.equal(ordinary.rows.find(row => row.name === name).status, "request")
  }
  assert(!JSON.stringify(ordinary.rows).includes("secret-"))

  // Explicit YouTube request shares only YouTube, never Google Drive/Gmail or GitHub
  const ytOnly = mcpPlan(all, legacy, "clanker", ["youtube"], resolve)
  assert.deepEqual(Object.keys(ytOnly.entries).sort(), ["remote", "youtube", "zeta"])
  assert.equal(ytOnly.rows.find(row => row.name === "gdrive").status, "request")
  assert.equal(ytOnly.rows.find(row => row.name === "github").status, "request")

  // Explicit Google request shares Google servers without activating YouTube or GitHub
  const googleOnly = mcpPlan(all, { clankerMcp:false, mcpAccess: { acode: { gdrive: true, gmail: true, youtube: true } } }, "clanker", ["google"], resolve)
  assert.deepEqual(Object.keys(googleOnly.entries).sort(), ["gdrive", "gmail"])
  assert.equal(googleOnly.entries.gmail.type, "http")
  assert.equal(sameScopes(["google", "youtube"], ["youtube", "google"]), true)
  assert.equal(sameScopes(["google"], ["youtube"]), false)
})

test("direct Google and YouTube instructions trigger on-request scopes without false positives", () => {
  for (const text of [
    "@google search my drive",
    "@gmail check unread messages",
    "@gdrive find Q4 report",
    "@gcal list events today",
    "Use Google Drive MCP to find the spec",
    "Please check my Gmail for the invoice",
    "List my Google Calendar meetings",
  ]) {
    assert.equal(googleRequest(text), true, text)
    assert.deepEqual(mcpRequests(text), ["google"])
  }
  for (const text of [
    "@youtube search rust tutorials",
    "@yt get transcript",
    "Use YouTube MCP to check my channel",
    "Search YouTube for Vulkan rendering talks",
    "Please summarize this YouTube video",
  ]) {
    assert.equal(youtubeRequest(text), true, text)
    assert.deepEqual(mcpRequests(text), ["youtube"])
  }
  for (const text of [
    "Are my Google Drive settings broken?",
    "Do not use Gmail",
    "Stop using YouTube MCP",
    "Read https://docs.google.com/document/d/123",
    "Watch https://www.youtube.com/watch?v=abc",
    "https://youtu.be/abc",
    "Read this note\nUse YouTube",
  ]) {
    assert.equal(googleRequest(text), false, text)
    assert.equal(youtubeRequest(text), false, text)
    assert.deepEqual(mcpRequests(text), [])
  }
  // With pasted content, only explicit @mentions trigger on-request servers
  assert.deepEqual(mcpRequests("Use YouTube MCP to search", true), [])
  assert.deepEqual(mcpRequests("@youtube search", true), ["youtube"])
  assert.deepEqual(mcpRequests("@gmail check inbox", true), ["google"])
})

test("parseGeminiMcpConfig normalizes Gemini CLI and Antigravity MCP entries safely", () => {
  const parsed = parseGeminiMcpConfig({
    mcpServers: {
      youtube: { command: "npx", args: ["-y", "youtube-mcp"], env: { YOUTUBE_API_KEY: "test" } },
      gdrive: { httpUrl: "https://drive.mcp.invalid/mcp", headers: { Authorization: "Bearer x" } },
      gcal: { serverUrl: "https://cal.mcp.invalid/mcp", disabled: true },
      acode: { command: "ignored" },
      __proto__: { command: "ignored" },
    },
  })
  assert.deepEqual(Object.keys(parsed).sort(), ["gcal", "gdrive", "youtube"])
  assert.deepEqual(parsed.youtube, { command: "npx", args: ["-y", "youtube-mcp"], env: { YOUTUBE_API_KEY: "test" } })
  assert.deepEqual(parsed.gdrive, { type: "http", url: "https://drive.mcp.invalid/mcp", headers: { Authorization: "Bearer x" } })
  assert.deepEqual(parsed.gcal, { type: "http", url: "https://cal.mcp.invalid/mcp", disabled: true })
  assert.equal(validMcpName("youtube"), true)
  assert.equal(validMcpName("acode"), false)
  assert.equal(validMcpName("clanker"), false)
  assert.equal(validMcpName("../escape"), false)
})

test("media connectors stay out of on-request Google, GitHub and YouTube turns",()=>{
  const media={"media-gpt":{command:"media"}, "media-google":{disabled:true,command:"disabled"}}
  const opts={clankerMcp:true}
  const plan=mcpPlan({...media,gmail:{command:"mail"},youtube:{command:"yt"}},opts,"clanker",["google","youtube"],x=>x)
  assert.deepEqual(Object.keys(plan.entries),["gmail","youtube"])
  assert.equal(plan.rows.find(row=>row.name==="media-gpt").media,true)
  const direct=mcpPlan(media,opts,"clanker",[],x=>x,"media-gpt")
  assert.equal(direct.entries["media-gpt"].command,"media")
})
