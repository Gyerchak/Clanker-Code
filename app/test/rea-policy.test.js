import test from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"
import { presetReaSettings } from "../src/context/setupchoices.js"
import { reaAfterRead, reaAnalysis, reaInstructions } from "../src/context/rea-policy.js"

test("REA requires supported local inspections only while enabled and reports missing access", () => {
  assert.equal(reaInstructions(), undefined)
  assert.equal(reaInstructions({ enabled:false }), undefined)
  const settings = { enabled:true, analysis:"api" }
  assert.match(reaInstructions(settings), /Always use rea_inspect/)
  assert.match(reaInstructions(settings), /Selected analysis is api/)
  assert.match(reaInstructions(settings, false), /unavailable.*\/rea/)
  assert.doesNotMatch(reaInstructions(settings, false), /Always use/)
  for (const suffix of ["js","mjs","cjs","jsx","ts","mts","cts","tsx"])
    assert.equal(reaAnalysis("src/Button."+suffix.toUpperCase()),"javascript")
  assert.equal(reaAnalysis("article.md"),"artifact")
  assert.equal(reaAnalysis("schema.graphql"), "api")
  assert.equal(reaAnalysis("schema.json", "api"), "api")
  assert.equal(reaAnalysis("movie.bk2", "javascript"), "artifact")
})

test("REA remembers explicit checks until a workspace edit and skips ambiguous JSON", async () => {
  const follow = reaAfterRead(process.cwd())
  const inspect = input => ({ content: input.analysis })
  await follow("rea_inspect", { file:"main.js" })
  const read = file_path => follow("Read", {file_path}, inspect)
  assert.equal(await read("./main.js"), undefined)
  await follow("Edit", { file_path:"main.js" })
  assert.match(await read("main.js"), /javascript/)
  assert.equal(await read("main.js"), undefined)
  assert.equal(await read("package.json"), undefined)
  assert.match(await read("Button.jsx"), /javascript/)
  assert.match(await read("Button.tsx"), /javascript/)
  assert.match(await read("api/openapi.json"), /api/)
})

// Use real workspace reads and Clanker-Code permission handling without loading any provider.
test("Clanker-Code checks REA permission separately after a successful supported read", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "rea-read-"))
  t.after(() => rm(cwd, {force:true, recursive:true}))
  await writeFile(join(cwd,"example.js"), "const value = 2")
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
  const permissions = []
  let enabled = true, allow = false, calls = 0
  const client = new ClankerClient(cwd, { update() {} }, {
    mode:() => "build", enabled:() => enabled,
    permission(tool) {
      permissions.push(tool.name)
      return {behavior:tool.name === "Read" || allow ? "allow" : "deny"}
    },
    tools:[{ name:"rea_inspect", schema:{}, run() {
      calls++
      return {content:[{type:"text",text:"checked"}]}
    }}],
  })
  const read = file_path => client.execute({name:"Read", input:{file_path}}, client.availableTools(), new AbortController().signal, reaAfterRead(cwd))
  assert.equal((await read("../example.js")).is_error, true)
  const denied = await read("example.js")
  assert.match(denied.content, /REA inspection failed.*Permission denied/)
  assert.match(denied.content, /const value/)
  assert.equal(calls, 0)
  allow = true
  assert.match((await read("example.js")).content, /checked/)
  enabled = false
  assert.doesNotMatch((await read("example.js")).content, /REA/)
  assert.equal(calls, 1)
  assert.deepEqual(permissions, ["Read","Read","rea_inspect","Read","rea_inspect","Read"])

  await writeFile(join(cwd,"clip.mp4"),Buffer.from([0,1,2]))
  const video = new ClankerClient(cwd, { update() {} }, {
    mode:() => "plan", enabled:() => enabled,
    permission(tool) {
      permissions.push(tool.name)
      return {behavior:allow ? "allow" : "deny"}
    },
    tools:[{name:"rea_animation_inspect",schema:{}, run() {
      calls++
      return {content:[{type:"text",text:"timing"}]}
    }}],
  })
  const inspect = file_path => video.execute({name:"Read", id:"input", input:{file_path}},video.availableTools(),new AbortController().signal)
  assert.equal((await inspect("clip.mp4")).is_error,true)
  assert.equal(permissions.at(-1),"Read")
  enabled = true
  allow = false
  assert.equal((await inspect("clip.mp4")).is_error,true)
  assert.equal(permissions.at(-1),"rea_animation_inspect")
  allow = true
  assert.equal((await inspect("../clip.mp4")).is_error,true)
  assert.equal(calls,1)
  const videoResult = await inspect("clip.mp4")
  assert.equal(videoResult.content,"timing")
  assert.equal(videoResult.tool_use_id,"input")
  assert.equal(calls,2)
})

test("repeated reads retain a denial until a separately approved inspection or an edit", async () => {
  const follow = reaAfterRead(process.cwd())
  let calls = 0
  const read = () => follow("Read", {file_path:"view.tsx"}, async () => {
    calls++
    return {is_error:true,content:"Permission denied"}
  })
  assert.match(await read(), /Permission denied/)
  assert.match(await read(), /Permission denied/)
  assert.equal(calls,1)
  await follow("rea_inspect", {file:"./view.tsx"})
  assert.equal(await read(),undefined)
  await follow("Write", {file_path:"view.tsx"})
  assert.match(await read(), /Permission denied/)
  await follow("Bash", {})
  assert.match(await read(), /Permission denied/)
  assert.equal(calls,3)
})

test("a runtime edit suspends REA for all profiles until verification", () => {
  const mix = {presetRuntime:{rea:true}}
  const settings = {rea:{enabled:true,needsCheck:true},sessionAgentMix:{one:mix,two:mix,off:{presetRuntime:{rea:false}}}}
  for (const key of ["one","two","off","inherited"]) assert.equal(presetReaSettings(settings,key).enabled,false)
  settings.rea.needsCheck=false
  for (const key of ["one","two","inherited"]) assert.equal(presetReaSettings(settings,key).enabled,true)
  assert.equal(presetReaSettings(settings,"off").enabled,false)
})

test("saved analyses follow text reads, avoid duplicate checks and invalidate on changes", async () => {
  const settings = {enabled:true,analyses:["javascript","api","byte-entropy","maven"]}
  assert.match(reaInstructions(settings),/Selected analyses are javascript, api, byte-entropy, maven/)
  const follow = reaAfterRead(process.cwd(),()=>settings)
  const calls = []
  const read = file_path => follow("Read",{file_path},input=>{
    calls.push(input.analyses)
    return {content:"ok"}
  })
  await follow("rea_inspect",{file:"one.ts",analysis:"javascript"})
  await read("one.ts")
  await read("./one.ts")
  await read("schema.graphqls")
  await read("pom.xml")
  await read("unknown.json")
  await read("note.txt")
  assert.deepEqual(calls,[["byte-entropy"],["api","byte-entropy"],["byte-entropy","maven"]])
  settings.analyses = ["javascript"]
  await read("one.ts")
  await read("one.ts")
  await read("pom.xml")
  assert.equal(calls.length,4)
  settings.detail = "summary"
  await read("one.ts")
  assert.equal(calls.length,5)
  await follow("rea_inspect",{file:"one.ts",analysis:"javascript"},undefined,"denied")
  assert.match(await read("one.ts"),/denied/)
  settings.analyses = []
  assert.match(reaInstructions(settings),/No file analyses/)
  assert.equal(await read("one.ts"),undefined)
  assert.equal(calls.length,5)
})
