import test from "node:test"
import assert from "node:assert/strict"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { runRea, runReaProject } from "../tools/rea/index.js"

async function fixture(t, script) {
  const cwd = await mkdtemp(join(tmpdir(), "rea-settings-"))
  t.after(() => rm(cwd, { force:true, recursive:true }))
  const cliPath = join(cwd, "scripts", "rea.mjs")
  await mkdir(join(cwd, "scripts"))
  await writeFile(join(cwd, "package.json"), JSON.stringify({ name:"rea-agents", version:"7.2.0" }))
  await writeFile(cliPath, `
    if (process.argv[2] === "--version") {
      console.log("7.2.0")
      process.exit(0)
    }
    const option = flag => process.argv[process.argv.indexOf(flag) + 1]
    const emit = normalized_result => console.log(JSON.stringify({ normalized_result }))
    ${script}
  `)
  await writeFile(join(cwd, "input.js"), "throw new Error('never run the input')")
  return { cwd, workspace:cwd, cliPath, nodePath:process.execPath, cache:true }
}

test("invalid settings fail before reading a file or starting REA", async () => {
  for (const [options, flag] of [
    [{ detail:"raw" }, /--detail/],
    [{ semanticAnalysis:"--help" }, /--semantic-analysis/],
    [{ maxSemanticNodes:"500" }, /--max-semantic-nodes/],
    [{ maxSemanticNodes:1001 }, /--max-semantic-nodes/],
    [{ timeoutMs:120001 }, /--timeout-ms/],
    [{ artifactFallback:"false" }, /--artifact-fallback/],
  ]) await assert.rejects(runRea("javascript", "missing.js", options), flag)
})

test("detail and node caps isolate cached reports, even with identical source bytes", async t => {
  const options = await fixture(t, `
    const limit = option("--max-semantic-nodes")
    if (limit !== option("--max-semantic-nodes-per-file") || option("--max-heap-mb") !== "256") process.exit(1)
    const nodes = Array.from({length:70}, () => ({kind:"function",label:"draw"}))
    nodes.push({kind:"literal",label:"private text"})
    emit({ statistics:{parsed_javascript_files:1, findings:Number(limit)},
      semantic_graph:{nodes, coverage:{status:"complete", truncated:false}} })
  `)
  const inspect = extra => runRea("javascript", "input.js", { ...options, ...extra })
  const standard = await inspect()
  assert.equal(JSON.parse(standard.output).functions.length, 64)
  assert.equal((await inspect({detail:"standard",maxSemanticNodes:5000})).cached, true)
  const summary = await inspect({detail:"summary"})
  assert(!summary.cached)
  assert(!Object.hasOwn(JSON.parse(summary.output), "functions"))
  const full = await inspect({detail:"complete"})
  assert.equal(JSON.parse(full.output).functions.length, 70)
  assert.equal(JSON.parse(full.output).node_kinds.literal, 1)
  assert.doesNotMatch(full.output, /private text/)
  for (const maxSemanticNodes of [250, 500, 2500, 10000]) {
    const limited = await inspect({maxSemanticNodes})
    assert(!limited.cached)
    assert.equal(JSON.parse(limited.output).findings, maxSemanticNodes)
  }
})

test("explicit structure can cache, automatic retry stays partial and strict semantic mode fails", async t => {
  const options = await fixture(t, `
    if (option("--semantic-analysis") === "structure-only") {
      emit({ statistics:{parsed_javascript_files:1} })
    } else {
      console.log(JSON.stringify({code:"provider_timeout",category:"timeout"}))
      process.exitCode = 1
    }
  `)
  const inspect = semanticAnalysis => runRea("javascript", "input.js", { ...options, semanticAnalysis })
  const syntax = await inspect("structure-only")
  assert.equal(JSON.parse(syntax.output).semantic_analysis, "structure-only")
  assert.equal(syntax.truncated, false)
  assert.equal((await inspect("structure-only")).cached, true)
  const retry = await inspect("auto")
  assert.equal(retry.partial, true)
  assert(!retry.cached)
  assert(!(await inspect("auto")).cached)
  await assert.rejects(inspect("semantic"), /analysis time limit/)
})

test("disabling local fallback rejects even a previously cached structure report", async t => {
  const options = await fixture(t, `
    console.log(JSON.stringify({code:"target_unavailable",category:"unsupported_target"}))
    process.exitCode = 1
  `)
  await writeFile(join(options.cwd, "image.ppm"), Buffer.from("P6\n1 1\n255\nabc"))
  const inspect = artifactFallback => runRea("artifact", "image.ppm", { ...options, artifactFallback })
  assert.equal(JSON.parse((await inspect(true)).output).format, "ppm")
  await assert.rejects(inspect(false), /supported format/)
})

test("complete API output counts declared methods and includes bounded operation paths", async t => {
  const options = await fixture(t, `
    if (!option("--filter-output").includes("normalized_result.operations")) process.exit(1)
    emit({ format:"openapi-json", summary:{declared:2, unknown:1},
      source_coverage:{status:"partial", path_entries_examined:3},
      operations:[{method:"get",state:"declared",path:"/private"},
        {method:"POST",state:"unknown"}, {method:"private",state:"declared"}] })
  `)
  await writeFile(join(options.cwd, "api.json"), "{}")
  const result = await runRea("api", "api.json", { ...options, detail:"complete" })
  const summary = JSON.parse(result.output)
  assert.equal(result.partial, true)
  assert.equal(summary.path_entries_examined, 3)
  assert.deepEqual(summary.declared_methods, { GET:1 })
  assert.deepEqual(summary.operations, [{ method:"GET", path:"/private" }])
  assert.doesNotMatch(result.output, /operation_id|source_pointer/)
})

test("unknown semantic coverage is a coverage note, not truncation or a cache blocker", async t => {
  const options = await fixture(t, `
    emit({statistics:{parsed_javascript_files:1},semantic_graph:{
      nodes:[{kind:"function",label:"add",identity:{source_range:{start:{line:1}}}}],
      coverage:{status:"unknown",truncated:false,omitted_nodes:0,omitted_relations:0}
    }})
  `)
  const inspect = extra => runRea("javascript", "input.js", { ...options, ...extra })
  const first = await inspect()
  assert.equal(first.partial, undefined)
  assert.equal(first.truncated, false)
  const summary = JSON.parse(first.output)
  assert.match(summary.coverage, /unknown/i)
  assert.equal(summary.truncated, undefined)
  assert.equal((await inspect()).cached, true)

  const truncated = await fixture(t, `
    emit({statistics:{parsed_javascript_files:1},semantic_graph:{
      nodes:[],coverage:{status:"partial",truncated:true,omitted_nodes:1,omitted_relations:0,
        limits:[{name:"javascript_semantic_nodes",value:1000,unit:"items"}]}
    }})
  `)
  const partial = await runRea("javascript", "input.js", truncated)
  assert.equal(partial.partial, true)
  assert.equal(partial.truncated, true)
  assert.deepEqual(JSON.parse(partial.output).limits,
    [{ name:"javascript_semantic_nodes", value:1000, unit:"items" }])
  assert.equal((await runRea("javascript", "input.js", truncated)).cached, undefined)
})

test("source folders keep the selected per-file node budget and a bounded total", async t => {
  const options = await fixture(t, `
    const total = Number(option("--max-semantic-nodes"))
    const per = Number(option("--max-semantic-nodes-per-file"))
    if (![1000,10000].includes(per) || total !== Math.min(20000, per * 16)) process.exit(1)
    emit({statistics:{parsed_javascript_files:1},semantic_graph:{
      nodes:[],coverage:{status:"unknown",truncated:false,omitted_nodes:0,omitted_relations:0}
    }})
  `)
  const folder = join(options.cwd, "project")
  await mkdir(folder)
  await writeFile(join(folder, "main.js"), "export const value = 1")
  const inspect = extra => runReaProject(folder, {
    ...options, workspace:undefined, detail:"complete", cache:true, ...extra,
  })
  const first = await inspect({ maxSemanticNodes:1000 })
  assert.equal(first.partial, undefined)
  assert.equal(JSON.parse(first.output).project.files, 1)
  assert.equal((await inspect({ maxSemanticNodes:1000 })).cached, true)
  const capped = await inspect({ maxSemanticNodes:10000 })
  assert.equal(capped.partial, undefined)
})

test("a skipped semantic worker can retry once without masking an encoding error",async t=>{
  const options=await fixture(t, `
    if (option("--semantic-analysis")==="structure-only")
      emit({ statistics:{parsed_javascript_files:1,visited_ast_nodes:5} })
    else emit({ statistics:{parsed_javascript_files:0,skipped_javascript_files:1,invalid_utf8_files:0,parse_failures:0} })
  `)
  const result=await runRea("javascript","input.js",options)
  assert.equal(result.partial,true)
  assert.equal(JSON.parse(result.output).semantic_analysis,"structure-only")
  await assert.rejects(runRea("javascript","input.js",{...options,semanticAnalysis:"semantic"}),/Skipped 1/)
  const invalid=await fixture(t,`
    if (option("--semantic-analysis")==="structure-only") throw Error("encoding failures must not retry")
    const extra = Object.fromEntries(Array.from({length:50},(_,i)=>["extra_"+"a".repeat(i+1),i]))
    emit({statistics:{...extra,parsed_javascript_files:0,skipped_javascript_files:1,invalid_utf8_files:1}})
  `)
  await assert.rejects(runRea("javascript","input.js",invalid),/invalid UTF-8 1/)
})
