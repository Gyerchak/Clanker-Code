import test from "node:test"
import assert from "node:assert/strict"
import { clankerEnv, clearClankerEnv } from "../src/context/environment.js"
import { builtInChoice, CLANKER_ENGINE, CLANKER_MODEL_PREFIX, CLANKER_MCP } from "../src/context/identity.js"
import { changeWhen, override, optionalPart } from "../src/context/profile-policy.js"
import { mcpAccess, mcpPlan, validMcpName } from "../src/context/mcp-routing.js"

test("Clanker launcher values take precedence and consuming secrets clears all aliases", () => {
  const env = { ACODE_WEB_TOKEN:"old", CCODE_WEB_TOKEN:"mid", CLANKER_WEB_TOKEN:"new", ACODE_WEB_CODE:"one-use", HOME:"/test" }
  assert.equal(clankerEnv("WEB_TOKEN", env),"new")
  assert.equal(clankerEnv("WEB_TOKEN", { ...env, CLANKER_WEB_TOKEN:"" }),"")
  delete env.CLANKER_WEB_TOKEN
  assert.equal(clankerEnv("WEB_TOKEN", env),"mid")
  delete env.CCODE_WEB_TOKEN
  assert.equal(clankerEnv("WEB_TOKEN", env),"old")
  clearClankerEnv(env,"WEB_TOKEN","WEB_CODE")
  assert.deepEqual(env,{HOME:"/test"})
})

test("renaming Clanker classes preserves stored model and MCP IDs and honors explicit opt-outs", () => {
  assert.equal(CLANKER_MODEL_PREFIX,"acode/")
  assert.equal(CLANKER_ENGINE,"acode")
  assert.equal(CLANKER_MCP,"acode")
  assert.equal(validMcpName("clanker"),false)
  const legacy={acodeMcp:true}
  assert.equal(mcpAccess(legacy,CLANKER_ENGINE,"local-test"),"enabled")
  assert.equal(mcpAccess({...legacy,clankerMcp:false},CLANKER_ENGINE,"local-test"),"unshared")
  assert.equal(mcpAccess({clankerMcp:true, mcpAccess:{acode:{"local-test":false}}},CLANKER_ENGINE,"local-test"),"disabled")
  assert.deepEqual(Object.keys(mcpPlan({acode:{command:"hidden"}},legacy,CLANKER_ENGINE,false,x=>x).entries),[])
})

test("older built-in settings still control the correct plugins, including excluded guidance", () => {
  assert.equal(builtInChoice({"acode-tools":false},"clanker-tools"),false)
  assert.equal(builtInChoice({"occ-agents":false},"clanker-agents"),false)
  assert.equal(builtInChoice({"clanker-memory":false,"acode-memory":true},"clanker-memory"),false)
  const old = { contextRules:{when:{"acode-memory-tools":"exclude","acode-testing":"exclude"}} }
  assert.equal(optionalPart(old,"clanker-memory-tools","private"),undefined)
  assert.equal(optionalPart(old,"memory-manual","private"),undefined)
  const restored = {contextRules:changeWhen(old,"clanker-memory-tools","inherit")}
  assert.equal(override(restored,"clanker-memory-tools"),undefined)
  assert.equal(override(restored,"clanker-testing"),"exclude")
  assert.deepEqual(restored.contextRules.when,{"acode-testing":"exclude"})
})
