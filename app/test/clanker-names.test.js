import test from "node:test"
import assert from "node:assert/strict"
import { clankerEnv, clearClankerEnv } from "../src/context/environment.js"
import { builtInChoice, canonicalModel, normalizeClankerSettings, CLANKER_ENGINE, CLANKER_MODEL_PREFIX, CLANKER_MCP } from "../src/context/identity.js"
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

test("Clanker advertises current model and MCP names and honors older explicit opt-outs", () => {
  assert.equal(CLANKER_MODEL_PREFIX,"clanker/")
  assert.equal(CLANKER_ENGINE,"clanker")
  assert.equal(CLANKER_MCP,"clanker")
  assert.equal(validMcpName("acode"),false)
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

test("settings migrate only identifier fields, keep profile restrictions and prefer current values", () => {
  const prior = "acode/local/chat", model = "clanker/local/chat"
  const settings = { model:prior, acodeMcp:true, clankerMcp:false,
    sessionModels:{s:prior, other:"codex/normal"}, sessionEngines:{s:"acode",other:"codex"},
    favoriteModels:[prior, model, "ollama/acode/chat"], recentModels:[prior],
    favoriteVariants:{[prior]:["medium"]}, modelEffort:{[prior]:"high",[model]:"low"},
    mcpAccess:{acode:{ignored:false,local:true},clanker:{local:false}},
    harnessAccess:{acode:{runTests:false}}, orchestrator:{selected:[prior]},
    sessionDrafts:{s:prior}, sessionMemories:{s:["acode-memory"]},
    providers:{local:{models:[prior],name:"acode"}},promptHistory:["acode","mcp__acode__memory_list"],
  }
  const normalized = normalizeClankerSettings(settings)
  assert.equal(normalized.model,model)
  assert.equal(normalized.clankerMcp,false)
  assert.ok(!Object.hasOwn(normalized,"acodeMcp"))
  assert.deepEqual(normalized.sessionModels,{s:model,other:"codex/normal"})
  assert.deepEqual(normalized.sessionEngines,{s:"clanker",other:"codex"})
  assert.deepEqual(normalized.favoriteModels,[model,"ollama/acode/chat"])
  assert.deepEqual(normalized.recentModels,[model])
  assert.deepEqual(normalized.favoriteVariants,{[model]:["medium"]})
  assert.deepEqual(normalized.modelEffort,{[model]:"low"})
  assert.deepEqual(normalized.harnessAccess,{clanker:{runTests:false}})
  assert.deepEqual(normalized.mcpAccess,{clanker:{ignored:false,local:false}})
  assert.deepEqual(normalized.orchestrator.selected,[model])
  assert.equal(canonicalModel("vendor/acode/foo"),"vendor/acode/foo")
  assert.equal(normalized.sessionDrafts.s,prior)
  assert.deepEqual(normalized.sessionMemories.s,["acode-memory"])
  assert.deepEqual(normalized.providers.local,{models:[prior],name:"acode"})
  assert.deepEqual(normalized.promptHistory,["acode","mcp__acode__memory_list"])
  assert.deepEqual(normalizeClankerSettings(structuredClone(normalized)),normalized)
})
