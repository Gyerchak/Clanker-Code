import test from "node:test"
import assert from "node:assert/strict"
import { z } from "zod"
import {
  mainProfile, resolveWorkerProfile, updateWorkerPolicy, workerContext,
  workerInstructions, workerProfileTool, workerProfilesEnabled,
} from "../src/context/workerprofiles.js"
import { taskEntries } from "../src/context/tasklist.js"
import { taskSnapshot } from "../src/context/remoteview.js"
import { agentIdentity } from "../phone/tree.js"

function settings(choice) {
  return {
    workerProfiles: choice && { choice },
    agentMix:{ handwritten:"personal" },
    sessionAgentMix:{ parent:{ setupId:"build", setupDirty:true, character:["precise"], handwritten:"edited", liveMix:{ handwritten:"unsaved" } } },
    agentSetups:[{ name:"My writer", id:"writer", keywords:"essay", mix:{ handwritten:"custom" } }],
  }
}

test("off means no extra profile, no composition or native tool, even with saved exceptions", () => {
  for (const config of [settings(), { ...settings("auto"), subagents:false }, { workerProfiles:{ choice:"off", roles:{ Plan:"auto" } } }]) {
    assert.equal(workerProfilesEnabled(config), false)
    assert.equal(workerInstructions(config, "parent", "Plan", "film", assert.fail), undefined)
    assert.equal(workerProfileTool(config, {}, assert.fail, z, assert.fail), undefined)
  }
})

test("inherit respects the parent session, the shared file target and the live snapshot", () => {
  const config = settings("inherit")
  const read = () => workerInstructions(config, "parent", "Plan", "", mix => mix.handwritten)
  const before = structuredClone(config)
  assert.deepEqual(read(), { profile:"Agent Code * · precise", text:"edited" })
  assert.deepEqual(config, before)
  config.agentMixFile = "agents"
  assert.equal(read().text, "personal")
  config.agentMixFile = "prompt"
  config.workerProfiles.choice = "live"
  assert.deepEqual(read(), { profile:"Live", text:"unsaved" })
  config.workerProfiles.choice = "setup:writer"
  assert.equal(read().text, "custom")
  config.agentSetups = []
  assert.equal(read(), undefined)
})

test("automatic selection uses local keywords with explicit role exceptions and an off switch", () => {
  const config = settings("auto")
  const choose = (role, task) => resolveWorkerProfile(config, "parent", role, task)?.name
  assert.equal(choose("worker", "animation scene for film"), "VideoCreator")
  assert.equal(choose("worker", "unknown"), "Agent Code")
  assert.equal(choose("worker", "essay"), "My writer")
  const set = (role, value) => config.workerProfiles = updateWorkerPolicy(config.workerProfiles, role, value)
  set("worker", "setup:debug")
  assert.equal(choose("worker", "film"), "Bug investigation")
  set("worker", "off")
  assert.equal(choose("worker", "film"), undefined)
  set("worker", "reset")
  assert.equal(choose("worker", "film"), "VideoCreator")
  set(null, "off")
  set("review", "setup:writer")
  assert.equal(choose("review", ""), "My writer")
  assert.equal(choose("other", ""), undefined)
  set("review", "reset")
  assert.equal(workerProfilesEnabled(config), false)
})

test("native profile tool uses the live session and returns only the selected instructions", async () => {
  const config = settings("inherit")
  const make = (name, description, schema, run) => ({ name, schema, run })
  const tool = workerProfileTool(config, {store:{sessionID:"parent"}}, make, z, mix => mix.handwritten)
  const args = z.object(tool.schema).parse({ role:"test", task:"debug", choice:"setup:writer" })
  assert.equal(tool.name, "worker_profile")
  const result = await tool.run(args)
  assert.equal(result.content[0].text, "edited")
  assert.deepEqual(result._meta, { workerProfile:"Agent Code * · precise", workerRole:"test" })
  config.workerProfiles.choice = "off"
  assert.equal((await tool.run(args)).content[0].text, "No additional instructions.")
})

test("workflow labels come from recorded settings without loading profile bodies", () => {
  const config = settings("inherit")
  Object.defineProperty(config.sessionAgentMix.parent, "handwritten", { get:assert.fail })
  const parent = { mode:"Build", profile:mainProfile(config,"parent") }
  assert.equal(agentIdentity({level:0},parent).context,"Build · Agent Code * · precise")
  const mode = workerContext({configOptions:[{id:"mode", currentValue:"plan"}]})
  const part = { id:"worker", name:"Agent", type:"tool", input:{prompt:"hidden"}, status:"running",
    workerRoute:{profile:"My writer", role:"author"}, workerContext:mode }
  const entries = taskEntries({messages:[{type:"assistant", parts:[part]}]})
  const snapshot = taskSnapshot(entries)
  for (const node of [entries[0], snapshot.workflow.nodes[0], snapshot.tasks[0]]) {
    assert.equal(agentIdentity(node, parent).context, "plan · My writer")
    assert.doesNotMatch(JSON.stringify(node), /hidden/)
  }
  assert.equal(agentIdentity({worker:true},parent).context, undefined)
})
