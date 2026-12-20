import test from "node:test"
import assert from "node:assert/strict"
import path from "node:path"
import { adapterSkills, inspectSkills, skillCommand, skillList } from "../src/context/codexskills.js"
import { sdkLaunchOptions } from "../src/context/sdkdefaults.js"

const cwd = path.resolve("test/workspace")
const skill = { name: "pdf", scope: "user", path: path.join(cwd,"skills/pdf/SKILL.md"), enabled: true }
const twin = { ...skill, scope: "repo", path: path.join(cwd,".agents/skills/pdf/SKILL.md") }
const result = (...skills) => ({ data: [{ cwd, skills, errors: [] }] })

test("Codex lookup uses the opted-in CLI or a local fallback", () => {
  const find = name => name === "codex" ? "codex" : undefined
  assert.deepEqual(skillCommand(find,""), {file:"codex",args:["app-server","--stdio"]})
  assert.equal(skillCommand(find,"custom").file,"custom")
  assert.throws(() => skillCommand(() => undefined,""),/unavailable/)
})

test("Codex checks the exact file and confirms the effective state after a write", async () => {
  let enabled = true
  const calls = []
  const rows = await inspectSkills(async (method,params) => {
    calls.push(method)
    if (method === "skills/config/write") {
      assert.deepEqual(params, { path: skill.path, enabled:false })
      enabled = false
      return {effectiveEnabled:false}
    }
    assert.deepEqual(params, {cwds:[cwd], forceReload:true})
    return result({...skill,enabled},twin)
  },cwd,{...skill,enabled:false})
  assert.deepEqual(calls,["skills/list","skills/config/write","skills/list"])
  assert.deepEqual(rows.entries.map(s=>s.enabled),[false,true])
})

test("stale, invalid or already matching choices never write", async () => {
  const request = async method => {
    assert.equal(method,"skills/list")
    return result(skill)
  }
  for(const other of [twin,{...skill,name:"changed"},{...skill,enabled:"yes"}])
    await assert.rejects(inspectSkills(request,cwd,other),/no longer/)
  assert.equal((await inspectSkills(request,cwd,skill)).entries.length,1)
  assert.throws(()=>skillList({}),/no skill catalog/)
})

test("a name override can keep a skill disabled after a successful path write",async()=>{
  await assert.rejects(inspectSkills(async method=>method==="skills/list"
    ? result({...skill,enabled:false}):{effectiveEnabled:true},cwd,skill),/did not confirm/)
})

test("adapter mentions supplement the native list without overriding disabled skills",()=>{
  const commands = ["help","$pdf","$pages:preview","$pages:preview","$bad\nname"].map(name=>({name}))
  const extras=adapterSkills(commands,[{...skill,enabled:false}])
  assert.deepEqual(extras.map(row=>row.name),["pages:preview"])
  assert.equal(extras[0].adapterOnly,true)
  assert.equal(extras[0].enabled,undefined)
})

test("Claude SDK settings are opt-out per provider and leave unrelated options alone",()=>{
  const defaults={ promptSuggestions:true,agentProgressSummaries:true,thinking:{type:"adaptive",display:"summarized"} }
  const settings={example:{promptSuggestions:false,thinkingSummary:false,agentProgressSummaries:false,permissionMode:"invalid"}}
  assert.deepEqual(sdkLaunchOptions(settings.example), {promptSuggestions:false,agentProgressSummaries:false,thinking:{type:"adaptive",display:"omitted"}})
  assert.deepEqual(sdkLaunchOptions(settings.claude),defaults)
})
