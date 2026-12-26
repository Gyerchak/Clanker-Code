import test from "node:test"
import assert from "node:assert/strict"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { reaCapabilities, reaStatus, runRea } from "../tools/rea/index.js"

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
  assert.deepEqual(reaCapabilities().map(row => row.id), ["artifact", "javascript", "api"])
  await assert.rejects(runRea("--help", "x.js"), /Unknown REA inspection/)
  await assert.rejects(runRea("artifact", "https://example.invalid"), /local file/)
  await assert.rejects(runRea("javascript", "example.json"), /Select a .js/)
  await assert.rejects(runRea("artifact", "."), /regular file/)
  assert.equal((await reaStatus({ cliPath: "./relative" })).available, false)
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
