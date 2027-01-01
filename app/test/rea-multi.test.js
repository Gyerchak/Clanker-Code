import test from "node:test"
import assert from "node:assert/strict"
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { installedCatalog } from "../tools/rea/catalog.js"
import { matchingAnalyses, selectedAnalyses, checkFor } from "../tools/rea/formats.js"
import { reaCapabilities, runRea, runReaProject } from "../tools/rea/index.js"

async function fixture(t) {
  const cwd = await mkdtemp(join(tmpdir(),"rea-multi-"))
  t.after(()=>rm(cwd,{recursive:true,force:true}))
  const cliPath = join(cwd,"scripts","rea.mjs")
  const log = join(cwd,"calls")
  await mkdir(join(cwd,"scripts"))
  await writeFile(join(cwd,"package.json"), JSON.stringify({name:"rea-agents",version:"7.2.0"}))
  await writeFile(join(cwd,"input.ts"),"throw Error('private input')")
  await writeFile(cliPath,`
    import { appendFileSync, readFileSync, readdirSync } from "node:fs"
    import { join } from "node:path"
    import assert from "node:assert/strict"
    const [cmd,file,...args]=process.argv.slice(2)
    appendFileSync(${JSON.stringify(log)},JSON.stringify([cmd,process.cwd()])+"\\n")
    if (cmd==="--version") {
      console.log("7.2.0")
      process.exit(0)
    }
    assert.ok(args.includes("--no-retain") && args.includes("--json"))
    assert.deepEqual(readdirSync("source"),["sample.ts"])
    const source=join("source","sample.ts")
    assert.match(readFileSync(source,"utf8"),/private input/)
    if (cmd==="analyze-javascript-application") {
      assert.equal(file,"source")
      console.log(JSON.stringify({normalized_result:{statistics:{parsed_javascript_files:1,parse_failures:0}}}))
    } else if (cmd==="inspect-byte-entropy") {
      assert.equal(file,source)
      if (readFileSync(source,"utf8").includes("fail-reader")) {
        console.log("private diagnostic")
        process.exit(1)
      }
      console.log(JSON.stringify({normalized_result:{file_entropy:4,blocks:[{value:"private"}]}}))
    } else process.exit(1)
  `)
  return {options:{cwd,workspace:cwd,cliPath,nodePath:process.execPath,cache:true},
    calls:async ()=> (await readFile(log,"utf8")).trim().split("\n").map(line=>JSON.parse(line))}
}

test("selection distinguishes cleared, legacy and default picks, and recognizes headers", () => {
  const defaults = ["artifact","javascript","api"]
  assert.deepEqual(selectedAnalyses(),defaults)
  assert.deepEqual(selectedAnalyses({analysis:"artifact"}),defaults)
  assert.deepEqual(selectedAnalyses({analyses:[]}),[])
  assert.deepEqual(selectedAnalyses({analyses:["sqlite","sqlite","--help","__proto__"]}),["sqlite"])
  const ids = reaCapabilities().map(row=>row.id)
  assert.ok(ids.length>=54)
  for (const id of ids) assert.match(checkFor(id).command,/^(?:inspect|analyze|inventory|identify|recover|audit)-[a-z0-9-]+$/)
  const match=(file,raw="")=>matchingAnalyses(ids,file,Buffer.from(raw))
  assert.deepEqual(match("app.CTS"),["javascript","byte-entropy","file-strings"])
  assert.deepEqual(match("schema.graphqls"),["api","byte-entropy","file-strings"])
  assert.deepEqual(match("service.json",'{"openapi":"3.1.0"}'),["api","byte-entropy","file-strings"])
  assert.deepEqual(match("package.json",'{"name":"demo"}'),["artifact","byte-entropy","file-strings"])
  assert.deepEqual(match("app.asar"),["artifact","javascript","byte-entropy","file-strings","release-exposure"])
  assert.ok(match("unknown","SQLite format 3\0").includes("sqlite"))
  assert.ok(match("unknown","\x7fELF").includes("elf-dependencies"))
  assert.ok(match("unknown","\x7fELF").includes("native-toolchain"))
  assert.ok(match("unknown","\x7fELF").includes("release-exposure"))
  assert.ok(!match("app.dll","MZ").includes("managed-members"))
  assert.ok(!match("anything.zip").includes("playwright"))
  assert.ok(match("demo.apk","libapp.so").includes("dart-aot"))
  assert.ok(match("demo.apk","libapp.so").includes("flutter-build"))
  assert.ok(match("pom.xml").includes("maven"))
  assert.ok(match("module.ko").includes("kernel-module"))
  assert.ok(!match("module.ko.zst").includes("kernel-module"))
  assert.ok(match("test.js","MZ").includes("javascript"))
  assert.ok(match("nvs.bin").includes("esp-nvs"))
  assert.ok(match("firmware.bin").includes("firmware-architecture"))
  const kernel=Buffer.alloc(0x206)
  kernel.write("HdrS",0x202,"latin1")
  assert.ok(match("boot.img",kernel).includes("kernel-build-config"))
  const arm64=Buffer.alloc(60)
  arm64.writeUInt32LE(0x644d5241,0x38)
  assert.ok(match("kernel.dat",arm64).includes("kernel-build-config"))
  const uefi=Buffer.alloc(0x30)
  uefi.write("_FVH",0x28,"latin1")
  assert.ok(match("image.bin",uefi).includes("uefi-firmware"))
  assert.ok(match("image.bin",uefi).includes("uefi-nvram"))
  assert.ok(match("image.bin",uefi).includes("firmware-architecture"))
  const managed=Buffer.alloc(328)
  managed.write("MZ",0,"latin1")
  managed.writeUInt32LE(64,60)
  managed.writeUInt32LE(0x4550,64)
  managed.writeUInt16LE(0x20b,88)
  managed.writeUInt16LE(240,84)
  managed.writeUInt32LE(1,312)
  assert.ok(match("managed.dll",managed).includes("protobuf-descriptors"))
})

test("one runtime check and snapshot serve compatible readers, and cache entries overlap", async t => {
  const {options,calls} = await fixture(t)
  const run = ids=>runRea(ids,"input.ts",options)
  const first = await run(["javascript","gpu","byte-entropy","javascript"])
  const result = JSON.parse(first.output)
  assert.equal(first.notApplicable,1)
  assert.equal(first.completed,2)
  assert.deepEqual(result.checks.map(c=>c.id),["javascript","byte-entropy"])
  assert.doesNotMatch(first.output,/private/)
  const before = await calls()
  assert.deepEqual(before.map(x=>x[0]),["--version","analyze-javascript-application","inspect-byte-entropy"])
  assert.equal(new Set(before.map(x=>x[1])).size,1)
  const second = await run(["byte-entropy","api"])
  assert.equal(second.cached,true)
  assert.equal(second.notApplicable,1)
  assert.equal((await calls()).length,4)
  await appendFile(join(options.cwd,"input.ts"),"// changed")
  assert.equal((await run(["javascript","byte-entropy"])).cached,false)
  assert.equal((await calls()).length,7)
})

test("a failing reader preserves other results and can be retried without leaking diagnostics",async t=>{
  const {options,calls} = await fixture(t)
  await appendFile(join(options.cwd,"input.ts"),"// fail-reader")
  for (let i=0;i<2;i++) {
    const report = await runRea(["javascript","byte-entropy"],"input.ts",options)
    assert.equal(report.partial,true)
    assert.equal(report.completed,1)
    assert.equal(report.failed,1)
    assert.doesNotMatch(report.output,/private/)
    assert.equal(JSON.parse(report.output).checks[1].status,"failed")
  }
  assert.equal((await calls()).filter(x=>x[0]==="inspect-byte-entropy").length,2)
})

test("bad or incompatible lists and agent folder requests fail before runtime startup",async t=>{
  const {options,calls} = await fixture(t)
  await assert.rejects(runRea([],"missing",options),/No analyses selected/)
  await assert.rejects(runRea(["api","--help"],"missing",options),/Unknown REA/)
  await assert.rejects(runRea(["sqlite","gpu"],"input.ts",options),/None of the selected/)
  await assert.rejects(runReaProject(options.cwd,options),/locally/)
  await assert.rejects(calls(),{code:"ENOENT"})
})

test("the optional catalog supplies identifiers only and never creates commands",async t=>{
  const {options,calls} = await fixture(t)
  const runtime = {...options, version:"7.2.0"}
  await mkdir(join(options.cwd,"dist"))
  const catalog = {info:{name:"rea",version:"7.2.0"},identity:{counts:{mcp_tools:2,cli_commands:4,mcp_prompts:0}},
    tools:[{name:"inspect_sqlite_database"},{name:"other_tool",description:"private"}],prompts:[],
    toolFamilies:{inspect_sqlite_database:"artifact",other_tool:"other"}}
  const load = async () => {
    await writeFile(join(options.cwd,"dist","mcp-catalog.json"),JSON.stringify(catalog))
    return installedCatalog(runtime)
  }
  const inventory = await load()
  assert.deepEqual(inventory.entries.map(row=>row.name),["inspect_sqlite_database","other_tool"])
  assert.deepEqual(inventory.entries.map(row=>row.family),["artifact","other"])
  assert.equal(inventory.tools,2)
  assert.equal(inventory.commands,4)
  assert.equal(inventory.prompts,0)
  assert.equal(inventory.instructions,"")
  assert.doesNotMatch(JSON.stringify(inventory),/private/)
  assert.equal(checkFor("other_tool"),undefined)
  catalog.tools[1].name = "bad\nname"
  assert.equal(await load(),undefined)
  catalog.tools[1].name = "inspect_sqlite_database"
  assert.equal(await load(),undefined)
  await assert.rejects(calls(),{code:"ENOENT"})
})
