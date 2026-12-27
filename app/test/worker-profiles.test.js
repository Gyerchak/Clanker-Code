import test from "node:test"
import assert from "node:assert/strict"
import { z } from "zod"
import {
  mainProfile, resolveWorkerProfile, updateWorkerPolicy, workerContext,
  configuredRole, idleWorkerSeats, nativeRoleGuidance, plannedWorkerTree, updateWorkerOption, updateWorkerParent, workerDisplayPolicy,
  workerInstructions, workerOptions, workerProfileTool, workerProfilesEnabled, workerRoleLimits,
} from "../src/context/workerprofiles.js"
import { taskEntries } from "../src/context/tasklist.js"
import { taskSnapshot } from "../src/context/remoteview.js"
import { agentIdentity, liveTree } from "../phone/tree.js"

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
  assert.deepEqual(read(), { profile:"Clanker-Code * · precise", text:"edited" })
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
  assert.equal(choose("worker", "unknown"), "Clanker-Code")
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
  assert.deepEqual(result._meta, { workerProfile:"Clanker-Code * · precise", workerRole:"test" })
  config.workerProfiles.choice = "off"
  assert.equal((await tool.run(args)).content[0].text, "No additional instructions.")
})

test("workflow labels come from recorded settings without loading profile bodies", () => {
  const config = settings("inherit")
  Object.defineProperty(config.sessionAgentMix.parent, "handwritten", { get:assert.fail })
  const parent = { mode:"Build", profile:mainProfile(config,"parent") }
  assert.equal(agentIdentity({level:0},parent).context,"Build · Clanker-Code * · precise")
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

test("advanced worker settings isolate roles and harness model choices", () => {
  const config = settings("inherit")
  const set = (role, field, value, engine) => config.workerProfiles = updateWorkerOption(config.workerProfiles, role, field, value, engine)
  set(null, "model", "codex/gpt-6.2-sol", "codex")
  set(null, "model", "sonnet")
  set(null, "max", 2)
  set("Review", "name", "Reviewer")
  set("Review", "max", 1)
  set("Review", "effort", "high")
  set("Review", "mode", "plan")
  set("Review", "seat", true)
  set("Review", "instructions", "Private report instructions")
  config.workerProfiles = updateWorkerPolicy(config.workerProfiles, "Review", "setup:writer")
  assert.equal(workerOptions(config, "Review", "codex").model, "codex/gpt-6.2-sol")
  assert.equal(workerOptions(config, "Review").model, "sonnet")
  assert.equal(workerOptions(config, "Review", "dsh").model, "")
  assert.equal(workerOptions(config, "Review").max, 1)
  assert.equal(workerOptions(config, "review").max, 2)
  assert.equal(configuredRole(config, "Review", "simple-task"), "Review")
  assert.equal(workerOptions(config, "Explore").name, "")
  const project = workerDisplayPolicy(config, "codex")
  assert.doesNotMatch(JSON.stringify(project), /Private report instructions/)
  assert.equal(project.roles.Review.name, "Reviewer")
  const mode = id => id === "plan" ? {name:"Plan",prompt:"Inspect before making changes."} : undefined
  assert.equal(workerInstructions(config, "parent", "Review", "", mix => mix.handwritten, mode).text,
    "Inspect before making changes.\n\ncustom\n\nPrivate report instructions")
  const request = nativeRoleGuidance(config, "codex", options => ({
    model: options.model && {id:"gpt-6.2-sol"}, effort:options.effort,
  }), mode)
  assert.match(request.join("\n"), /"Review".*model "gpt-6.2-sol".*reasoning high.*at most 1 at once/)
  assert.doesNotMatch(request.join("\n"), /Private report instructions/)
  assert.match(nativeRoleGuidance(config, "codex", () => ({}), mode).join("\n"), /configured model is unavailable/)
  set("Review", "model", "", "codex")
  assert.equal(workerOptions(config, "Review", "codex").model, "")
  set("Review", "model", undefined, "codex")
  assert.equal(workerOptions(config, "Review", "codex").model, "codex/gpt-6.2-sol")
})

test("Claude worker cap counts pending, foreground, and running background work separately by role", () => {
  const limits = workerRoleLimits()
  assert.equal(limits.admit("a", "Review", "review-routed", 1), true)
  assert.equal(limits.admit("b", "Review", "review-routed", 1), false)
  assert.equal(limits.admit("a", "Review", "review-routed", 1), true)
  assert.equal(limits.admit("c", "Build", "build-routed", 1), true)
  limits.started("build-agent", "build-routed")
  limits.started("review-agent", "review-routed")
  limits.finished("a")
  limits.turnEnded()
  assert.equal(limits.admit("b", "Review", "review-routed", 1), false)
  assert.equal(limits.admit("d", "Build", "build-routed", 1), false)
  limits.stopped("review-agent")
  assert.equal(limits.admit("b", "Review", "review-routed", 1), true)
  limits.finished("b")
  assert.equal(limits.admit("e", "Review", "review-routed", 1), true)
  limits.reset()
  assert.equal(limits.admit("f", "Build", "build-routed", 1), true)
})

test("idle seats are visible without counting as live work, and launch names stay in safe snapshots", () => {
  const config = { workerProfiles: { advanced: { Review: { name:"Reviewer", seat:true,
    instructions:"Do not send this in snapshots" } } } }
  const seats = idleWorkerSeats(config, [], "codex")
  assert.equal(seats.length, 1)
  const tree = liveTree(seats, [])
  assert.equal(tree.nodes[1].title, "Reviewer")
  assert.equal(tree.nodes[0].live, false)
  assert.equal(idleWorkerSeats(config, [{kind:"subagent",role:"Review",running:true}], "codex").length, 0)
  const part = { id:"worker", name:"Agent", type:"tool", input:{ description:"Check output", prompt:"Private assignment" },
    status:"running", workerRoute:{ role:"Review", name:"Reviewer at launch" } }
  const entries = taskEntries({messages:[{type:"assistant", parts:[part]}]})
  const snapshot = taskSnapshot(entries)
  assert.match(snapshot.workflow.nodes[0].title, /Reviewer at launch/)
  assert.doesNotMatch(JSON.stringify(snapshot), /Private assignment/)
})

test("the planned worker tree registers root roles, nests roles, and rejects circles", () => {
  const root = updateWorkerParent({}, "Coordinator", "")
  const branch = updateWorkerParent(root, "Review", "Coordinator")
  const plan = updateWorkerParent(branch, "Check", "Review")
  assert.equal(updateWorkerParent(plan, "Coordinator", "Check"), plan)
  assert.equal(updateWorkerParent(plan, "Check", "Check"), plan)
  assert.deepEqual(plannedWorkerTree({workerProfiles:plan}).map(({role,parent,depth}) => [role,parent,depth]), [
    ["Coordinator", "", 0], ["Review", "Coordinator", 1], ["Check", "Review", 2],
  ])
  const loaded = plannedWorkerTree({workerProfiles:{parents:{first:"second",second:"first",third:"third"}}})
  assert.equal(loaded.length, 3)
  for (const [i, row] of loaded.entries()) if (row.parent) assert(loaded.slice(0, i).some(parent => parent.role === row.parent))
})

test("planned idle seats attach to available parents without changing reported ancestry", () => {
  const base = { parents:{Review:"Build", Audit:"Review"}, advanced:{
    Build:{seat:true}, Review:{seat:true}, Audit:{seat:true},
  } }
  const settings = { workerProfiles:base }
  const planned = idleWorkerSeats(settings, [], "codex")
  assert.deepEqual(planned.map(row => [row.key,row.parent]), [
    ["seat:Build", null], ["seat:Review", "seat:Build"], ["seat:Audit", "seat:Review"],
  ])
  const actual = {key:"live-review", kind:"subagent", role:"Review", running:true, parent:"reported-parent"}
  assert.deepEqual(idleWorkerSeats(settings, [actual], "codex").map(row => [row.key,row.parent]), [
    ["seat:Build", null], ["seat:Audit", "live-review"],
  ])
  assert.equal(actual.parent, "reported-parent")
  assert.match(nativeRoleGuidance(settings, "codex", () => ({})).join("\n"), /planned parent "Review" if nesting is supported/)
})
