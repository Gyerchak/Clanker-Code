import test from "node:test"
import assert from "node:assert/strict"
import { staticSummary } from "../tools/rea/summary.js"

test("SQLite shows schema counts only, including empty collections", () => {
  const data = {
    artifact:{ path:"private", bytes:8192 }, rows:[{ text:"private" }],
    schema:{ tables:[{ name:"users", sql:"CREATE TABLE users(secret)" }], views:[], indexes:[], triggers:[], completeness:"complete" }
  }
  for (const detail of ["summary", "standard"])
    assert.deepEqual(staticSummary("inspect-sqlite-database", data, detail), {
      tables:1, views:0, indexes:0, triggers:0, bytes:8192
    })
  const complete = staticSummary("inspect-sqlite-database", data, "complete")
  assert.deepEqual(complete, {
    tables:1, views:0, indexes:0, triggers:0, bytes:8192,
    schema:{ tables:[{ name:"users" }] }
  })
  assert.doesNotMatch(JSON.stringify(complete), /CREATE TABLE|secret/)
  data.schema.completeness = "partial"
  assert.equal(staticSummary("inspect-sqlite-database", data).truncated, true)
})

test("package reports select fixed metrics for each detail level", () => {
  const data = {
    format:"private", filename:{ distribution:"demo", version:"1.2.3" },
    metadata:{ requires_dist:["requests>=2"], summary:"Demo package" },
    contents:[{ path:"demo/__init__.py", uncompressed_size:4, role:"python-source" }],
    top_level:["demo"],
    record:{ rows:2 }, record_states:{ verified:1, hash_mismatch:-1, private:42 },
    coverage:{ status:"complete", entries:1, verified_bytes:8, private:1 }
  }
  const short = { contents:1, inspection:{ entries:1 } }
  const standard = { ...short, record_rows:2, requirements:1 }
  assert.deepEqual(staticSummary("inspect-python-wheel", data, "summary"), short)
  assert.deepEqual(staticSummary("inspect-python-wheel", data), standard)
  assert.deepEqual(staticSummary("inspect-python-wheel", data, "complete"), {
    ...standard, record_states:{ verified:1 }, processing:{ verified_bytes:8 },
    distribution:"demo", version:"1.2.3", package_summary:"Demo package",
    requirements_list:["requests>=2"], top_level:["demo"],
    contents_list:[{ path:"demo/__init__.py", bytes:4, role:"python-source" }]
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

test("new static readers keep fixed counts and enum facts only", () => {
  const native = staticSummary("identify-native-toolchain", {
    artifact:{ bytes:123, path:"private" }, format:"elf", bits:64, byte_order:"little", architecture:"x86_64",
    verdict:{ status:"identified", language:"zig", confidence:"high", unknown_reason:null, version:"private", basis:"private" },
    candidates:[{ language:"zig", supported:true, private:"x" }, { language:"nim", supported:false }],
    markers:[{ language:"zig", strength:"strong", locations:[{ text:"private" }] }],
    coverage:{ status:"complete", examined_bytes:123, image_bytes:123, strings_examined:4, strings_truncated:0 },
  })
  assert.deepEqual(native, {
    format:"elf", bits:64, byte_order:"little", architecture:"x86_64",
    verdict:"identified", language:"zig", confidence:"high", supported_candidates:1,
    candidates:2, markers:1, bytes:123,
    inspection:{ examined_bytes:123, image_bytes:123, strings_examined:4, strings_truncated:0 },
  })
  assert.doesNotMatch(JSON.stringify(native), /private/)

  const flutter = staticSummary("identify-flutter-build", {
    target:{ bytes:100, path:"private" }, flutter_detected:true, coverage:"partial",
    abis:[
      { abi:"arm64-v8a", libapp:{ present:true, snapshot_hash:"a".repeat(32), snapshot_hash_sources:2 }, libflutter:{ present:true, build_id:"abcd" } },
      { abi:"x86_64", libapp:{ present:false, snapshot_hash:null, snapshot_hash_sources:0 }, libflutter:{ present:false, build_id:null } },
    ],
  })
  assert.deepEqual(flutter, {
    abis:2, flutter_detected:true, libapp:1, libflutter:1, snapshot_hashes:1,
    snapshot_hash_sources:2, build_ids:1, bytes:100, truncated:true,
    coverage:"Static metadata coverage is incomplete or unknown.",
  })

  const protobuf = staticSummary("recover-protobuf-descriptors", {
    artifact:{ bytes:200 }, descriptors:[{ bytes:12, file:"private" }, { bytes:8 }],
    descriptor_set:{ bytes:24, base64:"private" }, missing_dependencies:["private"], rejected:[{ type:"T", reason:"private" }],
    coverage:{ status:"complete", static_constructors:2, decode_sites:3 },
  })
  assert.deepEqual(protobuf, {
    descriptors:2, missing_dependencies:1, rejected:1, descriptor_set:true, descriptor_set_bytes:24,
    descriptor_bytes:20, bytes:200, inspection:{ static_constructors:2, decode_sites:3 },
  })

  const nvs = staticSummary("inspect-esp-nvs", {
    artifact:{ bytes:8192 }, partition_range:{ start:0, end:8192, page_count:2, trailing_unaligned_bytes:0 },
    coverage:{ status:"complete", examined_pages:2, retained_entries:3, omitted_entries:0 },
    pages:[{ private:"x" }, { private:"y" }], namespaces:[{}], entries:[{ key:"private" }],
    corrupt_entry_count:0, undecoded_page_count:1, anomalies:["private"], limitations:["private"],
  })
  assert.deepEqual(nvs, {
    pages:2, namespaces:1, entries:1, partition_start:0, partition_end:8192,
    trailing_unaligned_bytes:0, corrupt_entries:0, undecoded_pages:1, bytes:8192,
    inspection:{ examined_pages:2, retained_entries:3, omitted_entries:0 },
  })

  const nvram = staticSummary("inspect-uefi-nvram", {
    input_size:4096, coverage:"partial", stores:[{ offset:1 }], edk2_stores:[{},{}], limitations:["private"],
  })
  assert.deepEqual(nvram, {
    stores:1, edk2_stores:2, bytes:4096, truncated:true,
    coverage:"Static metadata coverage is incomplete or unknown.",
  })

  const firmware = staticSummary("inspect-firmware-architecture-candidates", {
    artifact:{ bytes:512 }, status:"candidates_found", coverage:{ status:"complete", examined_bytes:512, total_bytes:512 },
    detectors:[{ detector:"x" }], candidates:[{ rank:1, private:"x" }],
    uimage_headers:{ total:0, omitted:0, items:[{ private:"x" }] },
    elf_census:{ total_valid_headers:1, omitted_tallies:0 }, elf_dynamic_tables:{ total:2, omitted:1 },
  })
  assert.deepEqual(firmware, {
    detectors:1, candidates:1, status:"candidates_found", uimage_headers:0, uimage_headers_omitted:0,
    elf_headers:1, elf_headers_omitted:0, elf_dynamic_tables:2, elf_dynamic_tables_omitted:1,
    bytes:512, inspection:{ examined_bytes:512, total_bytes:512 },
  })

  const strings = staticSummary("inspect-file-strings", {
    artifact:{ bytes:25 }, window:{ offset:0, length:25 }, min_length:4, encodings:["utf-8","utf-16le"],
    encoding_counts:[{ encoding:"utf-8", count:2 }, { encoding:"utf-16le", count:0 }, { encoding:"latin-1", count:99 }],
    strings:[{ value:"private" }],
  })
  assert.deepEqual(strings, {
    by_encoding:{ "utf-8":2, "utf-16le":0 }, strings:2, encodings:2,
    bytes:25, window_offset:0, window_bytes:25, min_length:4,
  })
  assert.doesNotMatch(JSON.stringify(strings), /private|latin-1/)
  const detailedStrings = staticSummary("inspect-file-strings", {
    artifact:{ bytes:25 }, window:{ offset:0, length:25 }, min_length:4, encodings:["utf-8"],
    encoding_counts:[{ encoding:"utf-8", count:2 }],
    strings:[{ offset:0, byte_length:5, encoding:"utf-8", value:"hello" }],
  }, "complete")
  assert.deepEqual(detailedStrings.samples, [{ offset:0, encoding:"utf-8", value:"hello", bytes:5 }])
  assert.equal(detailedStrings.truncated, true)

  const exposure = staticSummary("audit-release-exposure", {
    target:{ kind:"executable", format:"elf", selected_path:"private" },
    checks:[
      { id:"javascript.source_maps", status:"exposed", severity:"medium", observation:{ samples:["private"] } },
      { id:"native.debug_companions", status:"not_observed", severity:null },
      { id:"text.credential_markers", status:"exposed", severity:"high" },
      { id:"private.check", status:"exposed", severity:"high" },
    ],
    summary:{
      by_status:{ exposed:3, not_observed:1, unknown:2, not_assessed:0, private:9 },
      by_severity:{ high:2, medium:1, low:0, info:0, private:9 },
      highest_exposed_severity:"high",
      no_exposure_observed_in_assessed_checks:false,
    },
    coverage:{ inapplicable_checks:["native.hardening","private"] },
    limitations:["private"],
  })
  assert.deepEqual(exposure, {
    checks:4, kind:"executable", format:"elf",
    by_status:{ exposed:3, not_observed:1, unknown:2, not_assessed:0 },
    by_severity:{ high:2, medium:1, low:0, info:0 },
    highest_exposed_severity:"high",
    no_exposure_observed_in_assessed_checks:false,
    exposed_checks:["javascript.source_maps","text.credential_markers"],
    inapplicable_checks:2,
  })
  assert.doesNotMatch(JSON.stringify(exposure), /private/)
  const exposureDetails = staticSummary("audit-release-exposure", {
    target:{ kind:"executable", format:"elf" },
    checks:[
      { id:"javascript.source_maps", status:"exposed", severity:"medium" },
      { id:"native.debug_companions", status:"not_observed", severity:null },
      { id:"private.check", status:"exposed", severity:"high" },
    ],
    summary:{
      by_status:{ exposed:2, not_observed:1, unknown:0, not_assessed:0 },
      by_severity:{ high:0, medium:1, low:0, info:0 },
      highest_exposed_severity:"medium",
      no_exposure_observed_in_assessed_checks:false,
    },
    coverage:{ inapplicable_checks:[] },
  }, "complete")
  assert.deepEqual(exposureDetails.check_results, [
    { id:"javascript.source_maps", status:"exposed", severity:"medium" },
    { id:"native.debug_companions", status:"not_observed" },
  ])
})

test("complete dependency and binary facts stay bounded and sanitized", () => {
  const elf = staticSummary("inspect-elf-dependencies", {
    format:"elf64", artifact:{ bytes:10 }, coverage:{ status:"complete" },
    needed:[{ name:"libc.so.6" }], imports:[{ name:"puts" }, { name:"bad\u0000name" }],
    interpreter:{ status:"present", path:"/lib64/ld-linux-x86-64.so.2" },
    dynamic:{ soname:"libdemo.so", rpath:"$ORIGIN", runpath:null },
    derived_version_maxima:[{ namespace:"GLIBC", maximum:"GLIBC_2.34" }],
    limitations:["Static observation only."],
  }, "complete")
  assert.deepEqual(elf.needed_libraries, ["libc.so.6"])
  assert.deepEqual(elf.import_names, ["puts", "bad name"])
  assert.equal(elf.interpreter, "/lib64/ld-linux-x86-64.so.2")
  assert.equal(elf.soname, "libdemo.so")
  assert.equal(elf.rpath, "$ORIGIN")
  assert.deepEqual(elf.version_maxima, [{ namespace:"GLIBC", maximum:"GLIBC_2.34" }])
  assert.deepEqual(elf.limitations, ["Static observation only."])

  const pe = staticSummary("inspect-pe-imports", {
    format:"pe32", artifact:{ bytes:10 }, coverage:{ status:"complete" },
    imports:[{ name:"kernel32.dll", functions:[{ name:"GetProcAddress" }, { ordinal:7 }] }],
    delay_imports:[], issues:[],
  }, "complete")
  assert.deepEqual(pe.libraries, [{ name:"kernel32.dll", functions:2 }])
  assert.deepEqual(pe.function_imports, [
    { library:"kernel32.dll", name:"GetProcAddress" },
    { library:"kernel32.dll", name:"#7" },
  ])

  const nvs = staticSummary("inspect-esp-nvs", {
    artifact:{ bytes:8192 }, partition_range:{ start:0, end:8192, page_count:2, trailing_unaligned_bytes:0 },
    coverage:{ status:"complete", examined_pages:2, retained_entries:1, omitted_entries:0 },
    pages:[], namespaces:[], corrupt_entry_count:0, undecoded_page_count:0,
    entries:[{
      namespace:"wifi", key:"ssid", data_type:"sz", span:2, value_text:"private",
      crc_valid:true, completeness:"complete", blob_size:null,
    }],
  }, "complete")
  assert.deepEqual(nvs.entry_list, [
    { key:"ssid", namespace:"wifi", type:"sz", span:2, crc_valid:true, completeness:"complete" },
  ])
  assert.doesNotMatch(JSON.stringify(nvs), /private/)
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
