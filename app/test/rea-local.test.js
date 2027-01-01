import test from "node:test"
import assert from "node:assert/strict"
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { reaCapabilities, reaStatus, runRea, writableTempDir } from "../tools/rea/index.js"

async function fixture(t, script) {
  const cwd = await mkdtemp(join(tmpdir(), "rea test "))
  t.after(() => rm(cwd, { force: true, recursive: true }))
  const cliPath = join(cwd, "scripts", "rea.mjs")
  await mkdir(join(cwd, "scripts"))
  await writeFile(join(cwd, "package.json"), JSON.stringify({ name: "rea-agents", version: "7.2.0" }))
  await writeFile(cliPath, `
    if (process.argv[2] === "--version") {
      console.log("7.2.0")
      process.exit(0)
    }
    ${script}
  `)
  await writeFile(join(cwd, "--help.js"), "throw new Error('never execute this')")
  return { cwd, cliPath, nodePath: process.execPath }
}

test("REA restricts commands and input types without requiring an installation", async () => {
  const ids=reaCapabilities().map(row=>row.id)
  assert.deepEqual(ids.slice(0,3),["artifact","javascript","api"])
  assert.ok(ids.includes("sqlite") && ids.includes("python-wheel") && ids.includes("managed-artifact"))
  assert.equal(new Set(ids).size,ids.length)
  await assert.rejects(runRea("--help", "x.js"), /Unknown REA inspection/)
  await assert.rejects(runRea("artifact", "https://example.invalid"), /local file/)
  await assert.rejects(runRea("javascript", "example.json"), /Select a .js/)
  await assert.rejects(runRea("artifact", "."), /regular file/)
  assert.equal((await reaStatus({ cliPath: "./relative" })).available, false)
})

test("REA temporary folders use a writable fallback and report a clear failure", async t => {
  const options = await fixture(t, "")
  const blocked = join(options.cwd, "not-a-directory")
  await writeFile(blocked, "x")
  await assert.rejects(writableTempDir([blocked]), /writable temporary folder/)
  const dir = await writableTempDir([blocked, tmpdir()])
  t.after(() => rm(dir, { recursive:true, force:true }))
  assert.ok(dir.includes("clanker-rea-"))
})

test("REA isolates a single input and returns only bounded structure", async t => {
  const options = await fixture(t, `
    import assert from "node:assert/strict"
    import { readdirSync } from "node:fs"
    assert.equal(process.env.HOME, process.cwd())
    assert.equal(process.env.NODE_OPTIONS, undefined)
    assert.equal(process.argv[2], "analyze-javascript-application")
    assert.equal(process.argv[3], "source")
    assert.deepEqual(readdirSync("source"), ["sample.js"])
    console.error("private diagnostic")
    const nodes = Array.from({length: 70}, () => ({kind:"function",label:"render"}))
    nodes.push({kind:"expression",label:"private literal"})
    console.log(JSON.stringify({normalized_result:{
      statistics:{modules:1, raw:"private text"},
      semantic_graph:{nodes},
    }}))
  `)
  assert.equal((await reaStatus(options)).available, true)
  const result = await runRea("javascript", "--help.js", options)
  assert.equal(result.truncated, true)
  assert.equal(JSON.parse(result.output).functions.length, 64)
  assert.doesNotMatch(result.output, /private/)
  assert.match(await readFile(join(options.cwd, "--help.js"), "utf8"), /never execute/)
})

test("REA respects cancellation and time limits", async t => {
  const options = await fixture(t, "setInterval(() => {}, 1000)")
  await assert.rejects(runRea("javascript", "--help.js", { ...options, signal: AbortSignal.abort() }), { name: "AbortError" })
  await assert.rejects(runRea("javascript", "--help.js", { ...options, timeoutMs: 300 }), /timed out/)
})

test("the JavaScript worker receives JSX and TypeScript snapshots with the correct suffix",async t=>{
  const options = await fixture(t, `
    import {readdirSync} from "node:fs"
    const file = readdirSync("source")[0]
    if (!/^sample\\.(jsx|tsx|ts|cts|mts)$/.test(file)) process.exit(1)
    console.log(JSON.stringify({normalized_result:{statistics:{parsed_javascript_files:1,parse_failures:0}}}))
  `)
  for (const ext of ["JSX","tsx","ts","cts","mts"]) {
    const name="component."+ext
    await writeFile(join(options.cwd,name),"export const value = 42")
    assert.equal(JSON.parse((await runRea("javascript",name,options)).output).parsed_javascript_files,1)
  }
})

test("structural reports require verified REA and a recognized unsupported input",async t=>{
  const options=await fixture(t, `
    console.log(JSON.stringify({code:"target_unavailable",category:"unsupported_target",details:{bytes:"never disclose"}}))
    process.exitCode=1
  `)
  const name=join(options.cwd,"preview.bin")
  await writeFile(name,Buffer.from("P6\n1 1\n255\nabc"))
  const summary=JSON.parse((await runRea("artifact",name,options)).output)
  assert.equal(summary.inspector,"Clanker-Code")
  assert.equal(summary.format,"ppm")
  assert.equal(summary.metadata.width,1)
  assert.doesNotMatch(JSON.stringify(summary),/never disclose/)
  await assert.rejects(runRea("artifact",name,{...options,cliPath:"relative"}),/absolute/)
  await writeFile(name,Buffer.from("P6\n1 1\n255\na"))
  await assert.rejects(runRea("artifact",name,options),/supported format/)
  const broken=await fixture(t,'console.error("private diagnostic");process.exitCode=1')
  await writeFile(name,Buffer.from("P6\n1 1\n255\nabc"))
  await assert.rejects(runRea("artifact",name,broken),/could not inspect/)
})

test("semantic timeouts get one clearly partial retry, never a cached or fabricated function list", async t=>{
  const options=await fixture(t,`
    import {readFileSync} from "node:fs"
    if (!process.argv.includes("structure-only")) {
      console.log(JSON.stringify({code:"provider_timeout",category:"timeout",message:"secret diagnostic"}))
      process.exitCode=1
    } else {
      if (!process.argv.includes("256") || !readFileSync("source/sample.js","utf8").includes("never execute")) process.exit(2)
      console.log(JSON.stringify({normalized_result:{statistics:{parsed_javascript_files:1,ast_nodes:12}}}))
    }
  `)
  const inspect=()=>runRea("javascript","--help.js",{...options,cache:true})
  const result=await inspect()
  assert.equal(result.truncated,true)
  assert.equal(result.partial,true)
  assert.equal(JSON.parse(result.output).ast_nodes,12)
  assert.match(result.output,/Syntax counts only/)
  assert.doesNotMatch(result.output,/functions|secret/)
  assert(!((await inspect()).cached))
})

test("same bytes reuse only a verified report after checking scope, identity and cancellation", async t=>{
  const options=await fixture(t,`
    import {readFileSync} from "node:fs"
    const value=Number(readFileSync("source/sample.js","utf8"))
    console.log(JSON.stringify({normalized_result:{statistics:{parsed_javascript_files:1,ast_nodes:value,parse_failures:value===3?1:0}}}))
  `)
  const root=join(options.cwd,"workspace")
  const target=join(root,"item.js")
  await mkdir(root)
  const inspect=(extra={})=>runRea("javascript",target,{...options,cache:true,workspace:root,...extra})
  await writeFile(target,"1")
  assert.equal(JSON.parse((await inspect()).output).ast_nodes,1)
  assert.equal((await inspect()).cached,true)
  await assert.rejects(inspect({signal:AbortSignal.abort()}),{name:"AbortError"})
  await assert.rejects(inspect({cliPath:"relative"}),/absolute/)
  await assert.rejects(inspect({workspace:join(options.cwd,"scripts")}),/inside this workspace/)
  await writeFile(target,"2")
  const changed=await inspect()
  assert(!changed.cached)
  assert.equal(JSON.parse(changed.output).ast_nodes,2)
  await writeFile(target,"3")
  assert((await inspect()).partial)
  assert(!((await inspect()).cached))
  if (process.platform !== "win32") {
    await rm(target)
    await symlink(join(options.cwd,"--help.js"),target)
    await assert.rejects(inspect(),/inside this workspace/)
  }
})
