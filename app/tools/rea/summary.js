// Fixed names only. Array elements and arbitrary dictionaries can contain private text.
const collections = {
  "android-package": ["permissions", "activities", "services", "receivers", "providers"],
  "apk-signature": ["schemes", "signers"],
  "apple-ips": ["threads", "images", "binary_images"],
  baml: ["assemblies", "types", "elements", "bindings", "resource_references"],
  "binary-hardening": ["images", "properties", "checks", "features"],
  "byte-entropy": ["blocks", "runs"],
  "dart-aot": ["sections", "headers"],
  "deb-package": ["data_entries"],
  devicetree: ["nodes", "references", "reservations"],
  "dwarf-units": ["units", "sections"],
  "electron-fuses": ["fuses", "slices"],
  "elf-debug-link": ["lookup_paths"],
  "elf-dependencies": ["needed", "imports", "dependencies", "libraries", "versions"],
  "elf-notes": ["entries", "tables"],
  "elf-unwind-ranges": ["ranges", "entries"],
  "erlang-beam": ["chunks", "atoms", "exports", "imports"],
  "evtx-archive": ["events", "chunks", "diagnostics"],
  "go-binary": ["modules", "dependencies", "settings"],
  "gpu-code-objects": ["objects", "kernels", "targets"],
  "il2cpp-metadata": ["images", "assemblies", "types", "methods", "fields"],
  "kernel-build-config": ["entries", "options"],
  "kernel-module": ["sections", "dependencies", "parameters"],
  "labview-artifact": ["blocks", "sections"],
  macho: ["architectures", "build_metadata", "entrypoints", "load_commands", "dependencies", "imports", "exports", "segments"],
  "macho-function-starts": ["starts", "data_in_code_entries"],
  "managed-artifact": ["references", "resources", "attributes", "target_frameworks", "assembly_references"],
  "managed-members": ["types", "members", "fields", "methods", "properties", "events", "member_refs", "call_edges"],
  "managed-native-boundaries": ["module_refs", "pinvoke_imports", "native_implementations", "methods", "imports", "boundaries"],
  "inventory-managed-features": ["enums", "enum_arguments", "guid_literals"],
  "maven-gradle-metadata": ["dependencies", "dependency_management", "properties", "unresolved"],
  "model-artifact": ["tensors", "metadata"],
  "native-exports": ["exports"],
  "native-initializers": ["entries"],
  "nuget-nupkg": ["dependency_groups", "contents"],
  "pe-certificates": ["certificates", "entries"],
  "pe-imports": ["imports", "delay_imports", "libraries"],
  "pe-load-config": ["tls_callbacks"],
  "pe-overlay": ["sections", "regions", "ranges"],
  "pe-resources": ["resources", "entries", "icon_groups"],
  "pe-unwind-ranges": ["ranges", "entries"],
  "playwright-trace": ["events", "streams", "members", "diagnostics"],
  plist: ["entries"],
  "python-pyc": ["code_objects", "objects"],
  "python-wheel": ["entry_points", "contents"],
  "rust-binary": ["packages", "dependencies", "crates"],
  "sqlite-database": ["tables", "indexes", "views", "triggers"],
  "uniffi-library": ["namespaces"],
  "v8-code-cache": ["embedded_strings"],
  "vsix-package": ["activation_events", "assets", "contents", "duplicate_paths"],
  "windows-shortcut": ["extra_data_blocks", "items"],
  "evm-interface": ["functions"],
  "keyed-archive": ["objects", "references", "classes"],
  "uefi-firmware": ["firmware_volumes", "unknown_regions", "psp_tables"]
}

function count(out, key, value) {
  if (Number.isSafeInteger(value) && value >= 0) out[key] = value
}

function select(source, keys) {
  const values = {}
  for (const key of keys) count(values, key, source?.[key])
  return values
}

function group(out, key, values) {
  if (Object.keys(values).length) out[key] = values
}

const coverageCounts = [
  "entries", "examined_entries", "examined_sections", "examined_tables", "examined_nodes",
  "examined_properties", "total_entries", "returned_entries", "examined_bytes",
  "ar_members", "control_entries", "data_entries"
]

export function staticSummary(command, data, detail = "standard") {
  const reader = command === "inventory-managed-features" ? command :
    typeof command === "string" && command.startsWith("inspect-") ? command.slice(8) : ""
  if (!Object.hasOwn(collections, reader) || !data || typeof data !== "object")
    throw new Error("REA returned no recognized static metadata.")

  const coverage = data.coverage ?? data.source_coverage
  const source = reader === "sqlite-database" ? data.schema : data
  const status = coverage?.status ?? coverage?.state ?? data.libapp?.coverage ?? (reader === "sqlite-database" ? source?.completeness : undefined)
  if (["unsupported", "failed", "unavailable"].includes(status))
    throw new Error("REA could not inspect this file with the selected reader.")

  const summary = {}
  const keys = collections[reader]
  for (const key of keys) {
    const value = source?.[key]
    if (Array.isArray(value)) summary[key] = value.length
  }
  // Some readers wrap each collection in a format-specific envelope. Only
  // count documented arrays. Never copy their content or user-defined keys.
  const length = (key, value) => {
    if (Array.isArray(value)) summary[key] = value.length
  }
  if (reader === "macho") {
    for (const key of keys) {
      length(key, data[key]?.items)
      if (data[key]?.exhaustive === false) {
        summary.truncated = true
        summary.coverage = "Some Mach-O collections are incomplete."
      }
    }
  }
  if (reader === "plist" && ["xml", "binary", "json", "unknown"].includes(data.format) && Object.hasOwn(data,"value")) {
    summary.format = data.format
    if (data.value && typeof data.value === "object") summary.entries = Object.keys(data.value).length
    else summary.scalar = true
  }
  if (reader === "android-package") {
    count(summary, "classes", data.class_count)
    count(summary, "resources", data.resource_count)
  }
  if (reader === "apple-ips") count(summary, "frames", coverage?.frames)
  if (reader === "apk-signature") {
    const schemes = ["v1", "v2", "v3", "v3.1"].map(key => data.schemes?.[key])
    if (schemes.every(row => typeof row?.present === "boolean" && Array.isArray(row.signers))) {
      summary.schemes = schemes.filter(row => row.present).length
      summary.signers = schemes.reduce((n, row) => n + row.signers.length, 0)
    }
  }
  if (reader === "go-binary") {
    if (data.build_info === null || data.build_info?.module) summary.build_info = data.build_info !== null
    length("dependencies", data.build_info?.module?.dependencies)
    length("settings", data.build_info?.module?.settings)
  }
  if (reader === "rust-binary") {
    if (data.auditable_metadata === null || data.auditable_metadata?.packages)
      summary.auditable = data.auditable_metadata !== null
    length("packages", data.auditable_metadata?.packages)
    length("dependency_edges", data.auditable_metadata?.dependency_edges)
  }
  if (reader === "kernel-module") {
    length("module_entries", data.modinfo?.entries)
    length("versions", data.versions?.entries)
    length("extended_versions", data.extended_versions?.entries)
  }
  if (reader === "kernel-build-config") length("entries", data.config?.entries)
  if (reader === "windows-shortcut") {
    length("items", data.id_list?.items)
    length("extra_data_blocks", data.extra_data?.blocks)
  }
  if (reader === "dart-aot") length("sections", data.libapp?.sections)
  if (reader === "v8-code-cache") count(summary, "payload_bytes", data.payload?.bytes)
  if (reader === "uefi-firmware") count(summary, "bytes", data.input_size)
  group(summary, "inspection", select(coverage, coverageCounts))
  group(summary, "totals", select(data.summary, [...keys, ...keys.map(key => key + "_count")]))
  if (reader === "model-artifact") {
    const parameters = data.totals?.parameter_count
    count(summary, "parameter_count", typeof parameters === "string" && /^(0|[1-9]\d{0,15})$/.test(parameters)
      ? Number(parameters) : parameters)
    count(summary, "tensor_bytes", data.totals?.tensor_bytes)
  }
  if (reader === "maven-gradle-metadata" && Array.isArray(data.gradle?.variants))
    summary.variants = data.gradle.variants.length
  if (reader === "byte-entropy" && Number.isFinite(data.file_entropy) && data.file_entropy >= 0 && data.file_entropy <= 8)
    summary.file_entropy = data.file_entropy
  if (reader === "dwarf-units") count(summary, "total_units", data.total_units)
  if (reader === "binary-hardening" && Array.isArray(data.images) && data.images.every(image => Array.isArray(image?.rows)))
    summary.checks = data.images.reduce((n, image) => n + image.rows.length, 0)
  if (reader === "elf-dependencies") {
    if (Array.isArray(data.version_requirements?.files)) summary.required_files = data.version_requirements.files.length
    if (Array.isArray(data.version_definitions?.names)) summary.defined_versions = data.version_definitions.names.length
  }
  if (reader === "pe-load-config") count(summary, "examined_callbacks", data.examined_callbacks)
  if (reader === "pe-overlay") {
    count(summary, "overlay_bytes", data.overlay_bytes)
    if (typeof data.present === "boolean") summary.present = data.present
  }
  if (!Object.keys(summary).length) throw new Error("REA returned no recognized static metadata.")

  if (["safetensors", "gguf", "maven-pom", "gradle-module", "elf32", "elf64", "elf", "pe", "macho", "mach-o", "mach-o-universal"].includes(data.format))
    summary.format = data.format
  count(summary, "bytes", data.artifact?.bytes ?? data.artifact?.file_size)
  const incompleteModel = reader === "model-artifact" && ["header", "tensor_ranges", "storage_sizes", "array_values"]
    .some(key => ["partial", "truncated", "unknown", "unavailable"].includes(coverage?.[key]))
  if (incompleteModel || (status && status !== "complete") || data.rustc_commit_omission || data.build_info?.module?.complete === false || coverage?.truncated === true ||
      data.truncated === true || Number.isSafeInteger(data.page?.next_offset)) {
    summary.truncated = true
    summary.coverage = "Static metadata coverage is incomplete or unknown."
  }
  if (detail === "summary") return summary

  if (reader === "python-wheel") {
    count(summary, "record_rows", data.record?.rows)
    if (Array.isArray(data.metadata?.requires_dist)) summary.requirements = data.metadata.requires_dist.length
  }
  if (reader === "vsix-package") count(summary, "commands", data.contributes?.commands_total)
  if (reader === "byte-entropy") count(summary, "block_size", data.block_size)
  if (reader === "model-artifact" && Array.isArray(data.totals?.by_type)) summary.tensor_types = data.totals.by_type.length
  if (Array.isArray(data.issues)) summary.issues = data.issues.length
  if (detail === "complete") {
    group(summary, "processing", select(coverage, ["examined_metadata_bytes", "verified_bytes",
      "examined_manifest_bytes", "examined_nuspec_bytes", "examined_control_bytes", "examined_data_bytes"]))
    if (reader === "python-wheel") group(summary, "record_states", select(data.record_states,
      ["verified", "hash_mismatch", "size_mismatch", "no_hash", "unsupported_algorithm", "not_listed", "not_verified"]))
    if (reader === "vsix-package") group(summary, "members", select(data.member_kind_counts,
      ["javascript", "native_addon", "wasm", "executable", "shell_script", "nested_archive", "unknown"]))
  }
  return summary
}
