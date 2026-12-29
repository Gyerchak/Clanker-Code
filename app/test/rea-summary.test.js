import test from "node:test"
import assert from "node:assert/strict"
import { staticSummary } from "../tools/rea/summary.js"

test("SQLite shows schema counts only, including empty collections", () => {
  const data = {
    artifact:{ path:"private", bytes:8192 }, rows:[{ text:"private" }],
    schema:{ tables:[{ name:"private", sql:"private" }], views:[], indexes:[], triggers:[], completeness:"complete" }
  }
  for (const detail of ["summary", "standard", "complete"])
    assert.deepEqual(staticSummary("inspect-sqlite-database", data, detail), {
      tables:1, views:0, indexes:0, triggers:0, bytes:8192
    })
  data.schema.completeness = "partial"
  assert.equal(staticSummary("inspect-sqlite-database", data).truncated, true)
})

test("package reports select fixed metrics for each detail level", () => {
  const data = {
    format:"private", metadata:{ requires_dist:["private"] }, contents:["private"],
    record:{ rows:2 }, record_states:{ verified:1, hash_mismatch:-1, private:42 },
    coverage:{ status:"complete", entries:1, verified_bytes:8, private:1 }
  }
  const short = { contents:1, inspection:{ entries:1 } }
  const standard = { ...short, record_rows:2, requirements:1 }
  assert.deepEqual(staticSummary("inspect-python-wheel", data, "summary"), short)
  assert.deepEqual(staticSummary("inspect-python-wheel", data), standard)
  assert.deepEqual(staticSummary("inspect-python-wheel", data, "complete"), {
    ...standard, record_states:{ verified:1 }, processing:{ verified_bytes:8 }
  })
})

test("model declarations exclude tensor values and unsafe integers", () => {
  const data = {
    format:"safetensors", tensors:[{ name:"private" }], totals:{ parameter_count:"42", tensor_bytes:84 },
    coverage:{ header:"complete", tensor_data:"not-interpreted" }
  }
  assert.deepEqual(staticSummary("inspect-model-artifact", data), {
    format:"safetensors", tensors:1, parameter_count:42, tensor_bytes:84
  })
  data.coverage.header = "partial"
  data.totals.parameter_count = "9007199254740993"
  const partial = staticSummary("inspect-model-artifact", data)
  assert.equal(partial.truncated, true)
  assert.equal(partial.parameter_count, undefined)
})

test("unsupported, missing or unrecognized results cannot look complete", () => {
  for (const data of [null, {}, { artifact:{ bytes:1 } }, { exports:99 }, { exports:[], coverage:{ status:"unsupported" } }])
    assert.throws(() => staticSummary("inspect-native-exports", data), /REA/)
  for (const name of ["unknown", "inspect-constructor", "native-exports"])
    assert.throws(() => staticSummary(name, { exports:[] }), /REA/)
  assert.equal(staticSummary("inspect-dwarf-units", { units:[], page:{ next_offset:2 } }).truncated, true)
})

test("real reader shapes include empty PE tables, nested counts and interop without raw contents", () => {
  const hidden = { note:"private text", next_probe:"private text" }
  assert.deepEqual(staticSummary("inspect-pe-load-config", { examined_callbacks:0, tls:null }), { examined_callbacks:0 })
  assert.deepEqual(staticSummary("inspect-binary-hardening", { images:[{rows:[hidden]}, {rows:[hidden,hidden]}] }),
    { images:2, checks:3 })
  assert.deepEqual(staticSummary("inspect-elf-dependencies", { imports:[hidden], version_requirements:{ files:[hidden] } }),
    { imports:1, required_files:1 })
  assert.deepEqual(staticSummary("inspect-managed-native-boundaries", { module_refs:[], pinvoke_imports:[hidden], coverage:{state:"complete"} }),
    { module_refs:0, pinvoke_imports:1 })
  assert.equal(staticSummary("inspect-managed-artifact", { references:[], coverage:{state:"partial"} }).truncated, true)
})

test("nested 7.2 reader layouts reduce to known keys and totals", () => {
  const row = { path:"private", value:"private" }
  const sources = [
    ["go-binary",{build_info:{module:{dependencies:[row],settings:[]}}},{build_info:true,dependencies:1,settings:0}],
    ["rust-binary",{auditable_metadata:{packages:[row],dependency_edges:[]}},{auditable:true,packages:1,dependency_edges:0}],
    ["apk-signature",{schemes:Object.fromEntries(["v1","v2","v3","v3.1"].map(k=>[k,{present:k==="v1",signers:k==="v1"?[row]:[]}]))},{schemes:1,signers:1}],
    ["evtx-archive",{events:[row]},{events:1}],
    ["dart-aot",{libapp:{sections:[row]}},{sections:1}],
    ["kernel-module",{modinfo:{entries:[row]}},{module_entries:1}],
    ["kernel-build-config",{config:{entries:[row]}},{entries:1}],
    ["windows-shortcut",{id_list:{items:[row]},extra_data:{blocks:[]}},{items:1,extra_data_blocks:0}],
    ["uefi-firmware",{firmware_volumes:[row],input_size:4100},{firmware_volumes:1,bytes:4100}],
    ["v8-code-cache",{embedded_strings:[row],payload:{bytes:7}},{embedded_strings:1,payload_bytes:7}],
    ["uniffi-library",{namespaces:[row]},{namespaces:1}],
    ["evm-interface",{functions:[row]},{functions:1}],
    ["macho-function-starts",{starts:[row]},{starts:1}],
  ]
  for (const [reader,input,expected] of sources)
    assert.deepEqual(staticSummary("inspect-"+reader, input),expected,reader)
})

test("Apple readers count property list and Mach-O metadata without exposing a value or field name", () => {
  const hidden = {private_key:"private text"}
  const plist = staticSummary("inspect-plist", {format:"xml",value:hidden})
  assert.deepEqual(plist,{format:"xml",entries:1})
  const image = staticSummary("inspect-macho", {architectures:{items:[hidden],exhaustive:false}})
  assert.equal(image.architectures,1)
  assert.equal(image.truncated,true)
  assert.doesNotMatch(JSON.stringify(image), /private/)
})
