import assert from "node:assert/strict"
import test from "node:test"
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { acpMcpRows, githubRequest, mcpPlan, mcpRows, mcpSummary } from "../src/context/mcp-routing.js"
import { localBranch } from "../src/context/files.js"

const servers = {
  alpha:{command:"sleeper",disabled:true},
  github:{command:"issues",env:{TOKEN:"secret-test-only"}},
  zeta:{command:"notify",args:["--stdio"]},
  remote:{type:"http",url:"https://example.invalid",headers:{Authorization:"secret-test-only"}},
}
const resolve = command => "/bin/"+command

test("GitHub is absent from ordinary turns even with ACP sharing and automatic Git enabled", () => {
  for (const engine of ["codex","opencode","claude","dsh"]) {
    const calls = []
    const {entries,rows} = mcpPlan(servers,{codexMcp:true,opencodeMcp:true},engine,false,command => {
      calls.push(command)
      return resolve(command)
    })
    assert.deepEqual(Object.keys(entries).sort(),["remote","zeta"])
    assert.equal(rows[0].name,"github")
    assert.equal(rows[0].status,"request")
    assert(!calls.includes("issues"))
    assert(!JSON.stringify(rows).includes("secret-test-only"))
  }
})

test("one GitHub grant shares no other servers and never overrides a disabled entry", () => {
  const grant = {mcpAccess:{codex:{github:true,alpha:true}}}
  for (const [engine,github,expected] of [["codex",false,[]],["codex",true,["github"]],["opencode",true,[]],["acode",true,[]]]) {
    const {entries} = mcpPlan(servers,grant,engine,github,resolve)
    assert.deepEqual(Object.keys(entries),expected)
    if (expected.length) assert.deepEqual(entries.github.env,[{name:"TOKEN",value:"secret-test-only"}])
  }
  assert(!mcpPlan(servers,{},"codex",true,resolve).entries.github)
  assert(!mcpPlan(servers,{codexMcp:true,mcpAccess:{codex:{github:false}}},"codex",true,resolve).entries.github)
  assert.equal(mcpPlan(servers,{},"claude",true,resolve).entries.github.command,"issues")
})

test("status distinguishes active, deferred, unsupported, missing and disabled without exposing credentials", () => {
  const plan = mcpPlan({...servers,lost:{command:"absent"}},{codexMcp:true},"codex",false,c=>c==="absent"?undefined:resolve(c))
  const pending = acpMcpRows(plan.rows,[plan.entries.zeta])
  assert.equal(pending.find(s=>s.name==="zeta").status,"pending")
  const rows = acpMcpRows(plan.rows,[plan.entries.zeta],true)
  assert.deepEqual(rows.map(s=>s.name),["zeta","github","alpha","lost","remote"])
  assert.deepEqual(rows.map(s=>s.status),["shared","request","disabled","missing","unsupported"])
  assert.deepEqual(mcpSummary(rows),{active:1,failed:1,total:5,label:"1/5 · 1 needs attention"})
  const updated = mcpRows(rows,[
    {name:"acode",status:"connected"},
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
