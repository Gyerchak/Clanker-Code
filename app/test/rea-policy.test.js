import test from "node:test"
import assert from "node:assert/strict"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"
import { presetReaSettings } from "../src/context/setupchoices.js"
import { inspectionReminders, projectActions, projectActionGuidance, reaInstructions, reaConnectionKey } from "../src/context/rea-policy.js"
import { reaRuntime, reaServerAvailable, reaServerInstructions, reaMcpServer } from "../tools/rea/server.js"

async function fixture(t) {
  const cwd = await mkdtemp(join(tmpdir(), "rea-policy-"))
  t.after(() => rm(cwd,{force:true,recursive:true}))
  await mkdir(join(cwd,"scripts"))
  await mkdir(join(cwd,"dist"))
  await writeFile(join(cwd,"scripts","rea.mjs"), "// runtime placeholder\n")
  await writeFile(join(cwd,"package.json"), JSON.stringify({name:"rea-agents",version:"7.2.0"}))
  await writeFile(join(cwd,"dist","mcp-catalog.json"), JSON.stringify({
    info:{name:"rea",version:"7.2.0"},
    instructions:"UPSTREAM REA MCP INSTRUCTIONS",
    tools:[],
    prompts:[],
  }))
  const nodePath = join(cwd, "test-node")
  if (process.platform !== "win32") await writeFile(nodePath, "#!/bin/sh\necho v26.12.1\n", {mode:0o755})
  return { cliPath:join(cwd,"scripts","rea.mjs"), nodePath:process.platform === "win32" ? process.execPath : nodePath }
}

test("REA uses the upstream MCP instructions only while enabled and reports missing access", async t => {
  const runtime = await fixture(t)
  assert.equal(reaInstructions(), undefined)
  assert.equal(reaInstructions({enabled:false}), undefined)
  const settings = { enabled:true, ...runtime }
  const store = { cwd:"/work/project", mode:"build" }
  const access = { runTests:true, installTools:true }
  const text = reaInstructions(settings, true, access, store)
  assert.match(text, /UPSTREAM REA MCP INSTRUCTIONS/)
  assert.match(text, /Workspace directory: \/work\/project/)
  assert.match(text, /selected checks/i)
  assert.match(reaInstructions(settings, false), /unavailable.*\/rea/)
  assert.doesNotMatch(reaInstructions(settings, false), /UPSTREAM/)
  assert.equal(reaServerInstructions(settings), "UPSTREAM REA MCP INSTRUCTIONS")
  const live = reaInstructions(settings, true, access, store, "LIVE SERVER")
  assert.match(live, /^LIVE SERVER/)
  assert.doesNotMatch(live, /UPSTREAM REA MCP INSTRUCTIONS/)
  assert.doesNotMatch(reaInstructions(settings, false, access, store, "LIVE SERVER"), /LIVE SERVER/)
  assert.equal(reaServerAvailable({...settings,needsCheck:true}), false)
  assert.equal(reaServerAvailable(settings), true)
  assert.equal(reaRuntime({ ...runtime, cliPath: runtime.cliPath + "-missing" }), undefined)
  assert.equal(reaRuntime({ ...runtime, cliPath: "relative/rea.mjs" }), undefined)
  assert.equal(reaServerAvailable({ ...runtime, nodePath: "relative/node" }), false)
  const server = reaMcpServer(settings, { hotCold:true, env:{KEEP:"1", REA_MCP_TOOL_CATALOG_PROFILE:""} })
  assert.equal(server.name, "rea")
  assert.equal(server.command, runtime.nodePath)
  assert.deepEqual(server.args, [runtime.cliPath, "mcp"])
  assert.equal(server.env.KEEP, "1")
  assert.equal(server.env.REA_MCP_TOOL_CATALOG_PROFILE, "hot-cold")
})

test("project actions still respect REA and permissions", () => {
  assert.deepEqual(projectActions({}), Object.fromEntries([
    ["source",true],["compile",true],["static",true],["ci",true],
    ["launch",true],["simulation",true],["testBinary",true],["installer",true],
  ]))
  const settings = { enabled:true, projectActions:{ simulation:false } }
  const access = { runTests:true, installTools:true }
  assert.match(projectActionGuidance(settings, access), /launch/i)
  assert.match(projectActionGuidance(settings, access), /simulat/i)
  assert.equal(projectActionGuidance({ enabled:false }, access), undefined)
  assert.equal(projectActionGuidance(settings, { ...access, runTests:false }), undefined)
})

test("a runtime edit suspends REA for all profiles until verification", () => {
  const mix = {presetRuntime:{rea:true}}
  const settings = {rea:{enabled:true,needsCheck:true},sessionAgentMix:{one:mix,two:mix,off:{presetRuntime:{rea:false}}}}
  for (const key of ["one","two","off","inherited"]) assert.equal(presetReaSettings(settings,key).enabled,false)
  settings.rea.needsCheck=false
  for (const key of ["one","two","inherited"]) assert.equal(presetReaSettings(settings,key).enabled,true)
  assert.equal(presetReaSettings(settings,"off").enabled,false)
  const before = reaConnectionKey(settings,"one")
  settings.sessionAgentMix.two = settings.sessionAgentMix.off
  assert.equal(reaConnectionKey(settings,"one"),before)
  assert.equal(reaConnectionKey(settings,"two"),undefined)
  settings.rea.nodePath = "/changed"
  assert.notEqual(reaConnectionKey(settings,"one"),before)
})

test("ordinary prompts repeat active REA instructions when the harness did not receive them", () => {
  const config = { rea:{ enabled:true }, reaAnimation:{ enabled:false } }
  const parts = [{ id:"rea", text:"upstream" }, { id:"rea-animation", text:"video" }]
  assert.deepEqual(inspectionReminders(config, parts, "", "one"), ["upstream"])
  assert.deepEqual(inspectionReminders(config, parts, "upstream", "one"), [])
  config.rea.enabled = false
  assert.deepEqual(inspectionReminders(config, parts, "", "one"), [])
})

test("runtime discovery revalidates replaced binaries and rejects unusable overrides", {skip:process.platform==="win32"}, async t => {
  const cfg = await fixture(t)
  assert.equal(reaRuntime({...cfg,nodePath:tmpdir()}),undefined)
  assert.equal(reaRuntime({...cfg,nodePath:cfg.cliPath}),undefined)
  assert.equal(reaRuntime({}, {CLANKER_REA_CLI:cfg.cliPath,CLANKER_REA_NODE:cfg.nodePath}).nodePath,cfg.nodePath)
  await writeFile(cfg.nodePath, "#!/bin/sh\necho v20.0.10\n")
  assert.equal(reaRuntime(cfg),undefined)
  await writeFile(cfg.nodePath, "#!/bin/sh\necho v24.22.1\n# fixed\n")
  assert.equal(reaRuntime(cfg)?.nodePath,cfg.nodePath)
  await rm(cfg.nodePath)
  assert.equal(reaRuntime(cfg),undefined)
})

// Load the real client with provider modules stubbed, as in the offline tests,
// to check that REA is only an ordinary MCP server in the built-in harness.
test("built-in tool list hides REA MCP tools when the switch is off and adds no Read hook", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "rea-client-"))
  t.after(() => rm(cwd,{force:true,recursive:true}))
  const bundle = await build({
    entryPoints:[fileURLToPath(new URL("../src/context/clankerclient.js",import.meta.url))],
    bundle:true, platform:"node", format:"esm", write:false,
    plugins:[{name:"offline",setup(builder) {
      builder.onLoad({filter:/[\\/]context[\\/](providers|proxy|version|conversations)\.js$/}, () => ({
        contents:"export function directProvider() {} export function streamProvider() {} export function appVersion() {} export function readConversation() {}"
      }))
    }}],
  })
  const { ClankerClient } = await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].contents).toString("base64"))
  let reaOn = false
  const tools = []
  const client = new ClankerClient(cwd, { update() {} }, {
    mode:() => "build", enabled:() => true, reaEnabled:() => reaOn,
    permission() { return {behavior:"allow"} },
    tools:[],
  })
  client.workspace = []
  client.mcp.toolList = [{
    name:"mcp__rea__inspect_artifact", kind:"read", mcpServer:"rea", readOnly:true,
    description:"inspect", input_schema:{type:"object"},
    async run() { tools.push("called"); return "ok" },
  }]
  assert.equal(client.availableTools().some(tool=>tool.name==="mcp__rea__inspect_artifact"), false)
  reaOn = true
  assert.equal(client.availableTools().some(tool=>tool.name==="mcp__rea__inspect_artifact"), true)
})
