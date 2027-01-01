// Counts come from fixed field names. Complete detail adds bounded, sanitized
// structural facts from documented fields; raw content is never copied.
const collections = {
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
  "esp-nvs": ["pages", "namespaces", "entries"],
  "evtx-archive": ["events", "chunks", "diagnostics"],
  "file-strings": [],
  "firmware-architecture-candidates": ["detectors", "candidates"],
  "flutter-build": ["abis"],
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
  "native-toolchain": ["candidates", "markers"],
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
  "protobuf-descriptors": ["descriptors", "missing_dependencies", "rejected"],
  "release-exposure": ["checks"],
  "rust-binary": ["packages", "dependencies", "crates"],
  "sqlite-database": ["tables", "indexes", "views", "triggers"],
  "uniffi-library": ["namespaces"],
  "v8-code-cache": ["embedded_strings"],
  "vsix-package": ["activation_events", "assets", "contents", "duplicate_paths"],
  "windows-shortcut": ["extra_data_blocks", "items"],
  "evm-interface": ["functions"],
  "keyed-archive": ["objects", "references", "classes"],
  "uefi-firmware": ["firmware_volumes", "unknown_regions", "psp_tables"],
  "uefi-nvram": ["stores", "edk2_stores"]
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

export function cleanFactText(value, max = 240) {
  if (typeof value !== "string") return undefined
  const cleaned = value.replace(/[\p{Cc}\p{Cf}]+/gu, " ").trim()
  if (!cleaned) return undefined
  return cleaned.length > max ? cleaned.slice(0, max - 1) + "…" : cleaned
}

export function takeFacts(summary, value, limit) {
  if (!Array.isArray(value)) return []
  if (value.length > limit) summary.truncated = true
  return value.slice(0, limit)
}

const coverageCounts = [
  "entries", "examined_entries", "examined_sections", "examined_tables", "examined_nodes",
  "examined_properties", "total_entries", "returned_entries", "examined_bytes",
  "ar_members", "control_entries", "data_entries", "examined_pages", "retained_entries",
  "omitted_entries", "image_bytes", "strings_examined", "strings_truncated",
  "total_bytes", "static_constructors", "decode_sites"
]

const commandReaders = {
  "inventory-managed-features": "inventory-managed-features",
  "identify-native-toolchain": "native-toolchain",
  "identify-flutter-build": "flutter-build",
  "recover-protobuf-descriptors": "protobuf-descriptors",
  "audit-release-exposure": "release-exposure"
}

const releaseExposureChecks = [
  "javascript.source_map_sources", "javascript.source_maps", "electron.run_as_node",
  "electron.asar_integrity", "electron.only_load_from_asar", "electron.node_cli_inspect",
  "packaging.extractable_payload", "native.debug_companions", "native.pdb_path",
  "go.build_paths", "rust.dependency_metadata", "text.credential_markers",
  "native.hardening", "macho.hardened_runtime", "android.manifest"
]

function readerFor(command) {
  if (typeof command !== "string") return ""
  if (Object.hasOwn(commandReaders, command)) return commandReaders[command]
  return command.startsWith("inspect-") ? command.slice(8) : ""
}

export function staticSummary(command, data, detail = "standard") {
  const reader = readerFor(command)
  if (!Object.hasOwn(collections, reader) || !data || typeof data !== "object")
    throw new Error("REA returned no recognized static metadata.")

  const coverage = data.coverage ?? data.source_coverage
  const source = reader === "sqlite-database" ? data.schema : data
  const status = typeof coverage === "string" ? coverage :
    coverage?.status ?? coverage?.state ?? data.libapp?.coverage ?? (reader === "sqlite-database" ? source?.completeness : undefined)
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
  if (reader === "apple-ips") count(summary, "frames", coverage?.frames)
  if (reader === "apk-signature") {
    const schemes = ["v1", "v2", "v3", "v3.1"].map(key => data.schemes?.[key])
    if (schemes.every(row => typeof row?.present === "boolean" && Array.isArray(row.signers))) {
      summary.schemes = schemes.filter(row => row.present).length
      summary.signers = schemes.reduce((n, row) => n + row.signers.length, 0)
    }
  }
  if (reader === "native-toolchain") {
    if (["elf", "pe", "macho"].includes(data.format)) summary.format = data.format
    if ([32, 64].includes(data.bits)) summary.bits = data.bits
    if (["little", "big"].includes(data.byte_order)) summary.byte_order = data.byte_order
    if (typeof data.architecture === "string" && /^[a-z0-9_]{1,32}$/.test(data.architecture) &&
        !Object.hasOwn(Object.prototype, data.architecture)) summary.architecture = data.architecture
    if (data.verdict && typeof data.verdict === "object") {
      const { status: verdict, language, confidence, unknown_reason: reason } = data.verdict
      if (["identified", "unknown"].includes(verdict)) summary.verdict = verdict
      if (["nim", "zig", "haskell", "ocaml", "d", "fortran"].includes(language)) summary.language = language
      if (["high", "medium"].includes(confidence)) summary.confidence = confidence
      if (["no_markers", "insufficient_markers", "conflicting_markers"].includes(reason)) summary.unknown_reason = reason
    }
    if (Array.isArray(data.candidates))
      summary.supported_candidates = data.candidates.filter(candidate => candidate?.supported === true).length
  }
  if (reader === "flutter-build") {
    if (typeof data.flutter_detected === "boolean") summary.flutter_detected = data.flutter_detected
    if (Array.isArray(data.abis)) {
      summary.libapp = data.abis.filter(abi => abi?.libapp?.present === true).length
      summary.libflutter = data.abis.filter(abi => abi?.libflutter?.present === true).length
      summary.snapshot_hashes = data.abis.filter(abi => typeof abi?.libapp?.snapshot_hash === "string").length
      summary.snapshot_hash_sources = data.abis.reduce((total, abi) =>
        total + (Number.isSafeInteger(abi?.libapp?.snapshot_hash_sources) && abi.libapp.snapshot_hash_sources >= 0
          ? abi.libapp.snapshot_hash_sources : 0), 0)
      summary.build_ids = data.abis.filter(abi => typeof abi?.libflutter?.build_id === "string").length
    }
    count(summary, "bytes", data.target?.bytes)
  }
  if (reader === "protobuf-descriptors") {
    if (data.descriptor_set != null) summary.descriptor_set = true
    count(summary, "descriptor_set_bytes", data.descriptor_set?.bytes)
    if (Array.isArray(data.descriptors) && data.descriptors.every(item =>
      Number.isSafeInteger(item?.bytes) && item.bytes >= 0))
      count(summary, "descriptor_bytes", data.descriptors.reduce((total, item) => total + item.bytes, 0))
  }
  if (reader === "release-exposure") {
    if (["app", "directory", "asar", "executable", "file"].includes(data.target?.kind))
      summary.kind = data.target.kind
    if (typeof data.target?.format === "string" && /^[a-z0-9_.-]{1,32}$/.test(data.target.format))
      summary.format = data.target.format
    group(summary, "by_status", select(data.summary?.by_status,
      ["exposed", "not_observed", "unknown", "not_assessed"]))
    group(summary, "by_severity", select(data.summary?.by_severity, ["high", "medium", "low", "info"]))
    if (["high", "medium", "low", "info"].includes(data.summary?.highest_exposed_severity))
      summary.highest_exposed_severity = data.summary.highest_exposed_severity
    if (typeof data.summary?.no_exposure_observed_in_assessed_checks === "boolean")
      summary.no_exposure_observed_in_assessed_checks = data.summary.no_exposure_observed_in_assessed_checks
    if (Array.isArray(data.checks)) {
      const exposed = data.checks.filter(check => check?.status === "exposed" &&
        releaseExposureChecks.includes(check?.id)).map(check => check.id)
      if (exposed.length) summary.exposed_checks = [...new Set(exposed)].sort()
    }
    if (Array.isArray(data.coverage?.inapplicable_checks))
      summary.inapplicable_checks = data.coverage.inapplicable_checks.length
  }
  if (reader === "esp-nvs") {
    const range = data.partition_range
    count(summary, "partition_start", range?.start)
    count(summary, "partition_end", range?.end)
    count(summary, "trailing_unaligned_bytes", range?.trailing_unaligned_bytes)
    count(summary, "corrupt_entries", data.corrupt_entry_count)
    count(summary, "undecoded_pages", data.undecoded_page_count)
  }
  if (reader === "uefi-nvram") count(summary, "bytes", data.input_size)
  if (reader === "firmware-architecture-candidates") {
    if (["candidates_found", "unknown"].includes(data.status)) summary.status = data.status
    count(summary, "uimage_headers", data.uimage_headers?.total)
    count(summary, "uimage_headers_omitted", data.uimage_headers?.omitted)
    count(summary, "elf_headers", data.elf_census?.total_valid_headers)
    count(summary, "elf_headers_omitted", data.elf_census?.omitted_tallies)
    count(summary, "elf_dynamic_tables", data.elf_dynamic_tables?.total)
    count(summary, "elf_dynamic_tables_omitted", data.elf_dynamic_tables?.omitted)
  }
  if (reader === "file-strings") {
    const encodings = {}
    if (Array.isArray(data.encoding_counts)) {
      for (const row of data.encoding_counts) {
        const name = row?.encoding
        if (["utf-8", "utf-16le", "utf-16be"].includes(name) && Number.isSafeInteger(row?.count) && row.count >= 0)
          encodings[name] = row.count
      }
    }
    if (Object.keys(encodings).length) {
      summary.by_encoding = encodings
      summary.strings = Object.values(encodings).reduce((total, value) => total + value, 0)
    }
    if (Array.isArray(data.encodings) && data.encodings.every(name =>
      ["utf-8", "utf-16le", "utf-16be"].includes(name)))
      summary.encodings = data.encodings.length
    count(summary, "window_offset", data.window?.offset)
    count(summary, "window_bytes", data.window?.length)
    count(summary, "min_length", data.min_length)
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
    const limit = 128
    if (reader === "sqlite-database") {
      const schema = data.schema ?? {}
      const facts = {}
      const scope = cleanFactText(schema.scope, 32)
      if (scope) facts.scope = scope
      const tables = []
      const columns = []
      for (const table of takeFacts(summary, schema.tables, limit)) {
        const name = cleanFactText(table?.name)
        if (!name) continue
        const row = { name }
        const kind = cleanFactText(table?.kind, 32)
        if (kind) row.kind = kind
        if (Number.isSafeInteger(table?.column_count) && table.column_count >= 0)
          row.columns = table.column_count
        tables.push(row)
        if (Array.isArray(table?.columns)) {
          for (const column of table.columns) {
            if (columns.length >= limit) { summary.truncated = true; break }
            const columnName = cleanFactText(column?.name)
            if (!columnName) continue
            const item = { table: name, name: columnName }
            const type = cleanFactText(column?.declared_type, 80)
            if (type) item.type = type
            if (column?.not_null === true) item.not_null = true
            if (Number.isSafeInteger(column?.primary_key_position) && column.primary_key_position > 0)
              item.primary_key = true
            columns.push(item)
          }
        }
      }
      if (tables.length) facts.tables = tables
      if (columns.length) facts.columns = columns
      const indexes = takeFacts(summary, schema.indexes, limit).flatMap(index => {
        const name = cleanFactText(index?.name)
        if (!name) return []
        const table = cleanFactText(index?.table)
        return [table ? { name, table } : { name }]
      })
      if (indexes.length) facts.indexes = indexes
      const views = takeFacts(summary, schema.views, limit).flatMap(view => {
        const name = cleanFactText(typeof view === "string" ? view : view?.name)
        return name ? [name] : []
      })
      if (views.length) facts.views = views
      const triggers = takeFacts(summary, schema.triggers, limit).flatMap(trigger => {
        const name = cleanFactText(trigger?.name)
        if (!name) return []
        const table = cleanFactText(trigger?.table)
        return [table ? { name, table } : { name }]
      })
      if (triggers.length) facts.triggers = triggers
      const engineName = cleanFactText(data.engine?.name, 40)
      const engineVersion = cleanFactText(data.engine?.version, 40)
      if (engineName || engineVersion)
        facts.engine = { ...(engineName && { name: engineName }), ...(engineVersion && { version: engineVersion }) }
      if (Object.keys(facts).length) summary.schema = facts
    }
    if (reader === "python-wheel") {
      const distribution = cleanFactText(data.filename?.distribution ?? data.metadata?.name, 120)
      const version = cleanFactText(data.filename?.version ?? data.metadata?.version, 80)
      const summaryText = cleanFactText(data.metadata?.summary)
      const requiresPython = cleanFactText(data.metadata?.requires_python, 80)
      if (distribution) summary.distribution = distribution
      if (version) summary.version = version
      if (summaryText) summary.package_summary = summaryText
      if (requiresPython) summary.requires_python = requiresPython
      const requirements = takeFacts(summary, data.metadata?.requires_dist, limit)
        .map(value => cleanFactText(value)).filter(Boolean)
      if (requirements.length) summary.requirements_list = requirements
      const topLevel = takeFacts(summary, data.top_level, limit)
        .map(value => cleanFactText(value, 120)).filter(Boolean)
      if (topLevel.length) summary.top_level = topLevel
      const contents = takeFacts(summary, data.contents, limit).flatMap(item => {
        const path = cleanFactText(item?.path ?? item?.name)
        if (!path) return []
        const row = { path }
        if (Number.isSafeInteger(item?.uncompressed_size) && item.uncompressed_size >= 0)
          row.bytes = item.uncompressed_size
        const role = cleanFactText(item?.role, 40)
        if (role) row.role = role
        return [row]
      })
      if (contents.length) summary.contents_list = contents
    }
    if (reader === "elf-dependencies") {
      const needed = takeFacts(summary, data.needed, limit).flatMap(item => {
        const name = cleanFactText(typeof item === "string" ? item : item?.name)
        return name ? [name] : []
      })
      if (needed.length) summary.needed_libraries = needed
      const imported = takeFacts(summary, data.imports, limit).flatMap(item => {
        const name = cleanFactText(item?.name)
        return name ? [name] : []
      })
      if (imported.length) summary.import_names = imported
      const maxima = takeFacts(summary, data.derived_version_maxima, limit).flatMap(item => {
        const namespace = cleanFactText(item?.namespace, 80)
        const maximum = cleanFactText(item?.maximum, 120)
        return namespace && maximum ? [{ namespace, maximum }] : []
      })
      if (maxima.length) summary.version_maxima = maxima
      const interpreter = cleanFactText(data.interpreter?.path)
      if (interpreter) summary.interpreter = interpreter
      for (const key of ["soname", "rpath", "runpath"]) {
        const value = cleanFactText(data.dynamic?.[key])
        if (value) summary[key] = value
      }
    }
    if (reader === "pe-imports") {
      const rows = [
        ...(Array.isArray(data.imports) ? data.imports.map(item => ({ item, delay: false })) : []),
        ...(Array.isArray(data.delay_imports) ? data.delay_imports.map(item => ({ item, delay: true })) : []),
      ]
      const libraries = []
      const functions = []
      for (const { item, delay } of rows) {
        if (libraries.length >= limit) { summary.truncated = true; break }
        const library = cleanFactText(item?.name)
        if (!library) continue
        const list = Array.isArray(item?.functions) ? item.functions : []
        const row = { name: library, functions: list.length }
        if (delay) row.delay = true
        libraries.push(row)
        for (const fn of list) {
          if (functions.length >= limit) { summary.truncated = true; break }
          const name = cleanFactText(fn?.name ?? (Number.isSafeInteger(fn?.ordinal) ? "#" + fn.ordinal : undefined))
          if (name) functions.push({ library, name })
        }
      }
      if (libraries.length) summary.libraries = libraries
      if (functions.length) summary.function_imports = functions
    }
    if (reader === "dwarf-units") {
      const units = []
      for (const unit of takeFacts(summary, data.units, 32)) {
        const row = {}
        for (const key of ["name", "comp_dir", "producer", "language"]) {
          const value = cleanFactText(unit?.[key])
          if (value) row[key] = value
        }
        if (Object.keys(row).length) units.push(row)
      }
      if (units.length) summary.unit_facts = units
      const omissions = takeFacts(summary, data.omissions, 16)
        .map(item => cleanFactText(item?.name, 120)).filter(Boolean)
      if (omissions.length) summary.omitted_sections = omissions
    }
    if (reader === "go-binary" && data.build_info && typeof data.build_info === "object") {
      const goVersion = cleanFactText(data.build_info.go_version, 80)
      if (goVersion) summary.go_version = goVersion
      const module = data.build_info.module
      const modulePath = cleanFactText(module?.path ?? module?.main?.path)
      if (modulePath) summary.module_path = modulePath
      const dependencies = takeFacts(summary, module?.dependencies, limit).flatMap(item => {
        const path = cleanFactText(item?.path)
        if (!path) return []
        const row = { path }
        const version = cleanFactText(item?.version, 120)
        if (version) row.version = version
        const replacement = item?.replacement
        if (replacement?.path) {
          const value = cleanFactText(replacement.path)
          if (value) row.replacement = value
        }
        return [row]
      })
      if (dependencies.length) summary.dependencies_list = dependencies
      const settings = takeFacts(summary, module?.settings, limit).flatMap(item => {
        const key = cleanFactText(item?.key, 80), value = cleanFactText(item?.value, 240)
        return key && value !== undefined ? [{ key, value }] : []
      })
      if (settings.length) summary.settings_list = settings
    }
    if (reader === "rust-binary" && data.auditable_metadata && typeof data.auditable_metadata === "object") {
      const packages = takeFacts(summary, data.auditable_metadata.packages, limit).flatMap(item => {
        const name = cleanFactText(item?.name, 120)
        if (!name) return []
        const row = { name }
        const version = cleanFactText(item?.version, 80)
        if (version) row.version = version
        const kind = cleanFactText(item?.kind, 20)
        if (kind) row.kind = kind
        return [row]
      })
      if (packages.length) summary.package_list = packages
    }
    if (reader === "native-toolchain") {
      const version = cleanFactText(data.verdict?.version, 80)
      if (version) summary.compiler_version = version
      const candidates = takeFacts(summary, data.candidates, 16).flatMap(item => {
        const language = cleanFactText(item?.language, 32)
        if (!language) return []
        const row = { language }
        if (Number.isSafeInteger(item?.strong_markers) && item.strong_markers >= 0)
          row.strong_markers = item.strong_markers
        if (Number.isSafeInteger(item?.weak_markers) && item.weak_markers >= 0)
          row.weak_markers = item.weak_markers
        if (typeof item?.supported === "boolean") row.supported = item.supported
        return [row]
      })
      if (candidates.length) summary.candidate_list = candidates
    }
    if (reader === "flutter-build") {
      const builds = takeFacts(summary, data.abis, 32).flatMap(item => {
        const abi = cleanFactText(item?.abi, 80)
        if (!abi) return []
        const row = { abi }
        if (typeof item?.libapp?.present === "boolean") row.libapp = item.libapp.present
        if (typeof item?.libflutter?.present === "boolean") row.libflutter = item.libflutter.present
        if (typeof item?.libapp?.snapshot_hash === "string" && /^[0-9a-f]{32}$/i.test(item.libapp.snapshot_hash))
          row.snapshot_hash = item.libapp.snapshot_hash
        if (typeof item?.libflutter?.build_id === "string" && /^(?:[0-9a-f]{2}){1,64}$/i.test(item.libflutter.build_id))
          row.build_id = item.libflutter.build_id
        const dartVersion = cleanFactText(item?.libflutter?.dart_version, 120)
        if (dartVersion) row.dart_version = dartVersion
        return [row]
      })
      if (builds.length) summary.build_list = builds
    }
    if (reader === "protobuf-descriptors") {
      const descriptors = takeFacts(summary, data.descriptors, limit).flatMap(item => {
        const file = cleanFactText(item?.file)
        if (!file) return []
        const row = { file }
        const packageName = cleanFactText(item?.package, 160)
        if (packageName) row.package = packageName
        const syntax = cleanFactText(item?.syntax, 24)
        if (syntax) row.syntax = syntax
        for (const [key, source] of [["messages", item?.message_types], ["enums", item?.enum_types], ["services", item?.services]]) {
          if (Array.isArray(source)) row[key] = source.length
        }
        if (Number.isSafeInteger(item?.bytes) && item.bytes >= 0) row.bytes = item.bytes
        return [row]
      })
      if (descriptors.length) summary.descriptor_list = descriptors
    }
    if (reader === "firmware-architecture-candidates") {
      const candidates = takeFacts(summary, data.candidates, 32).flatMap((item, index) => {
        const family = cleanFactText(item?.cpu_family, 32)
        if (!family) return []
        const row = { rank: Number.isSafeInteger(item?.rank) && item.rank > 0 ? item.rank : index + 1, cpu_family: family }
        for (const [key, target] of [["isa_mode", "isa_mode"], ["detector", "detector"], ["confidence", "confidence"], ["byte_order", "byte_order"]]) {
          const value = cleanFactText(item?.[key], 40)
          if (value) row[target] = value
        }
        if ([8, 16, 32, 64, "unknown"].includes(item?.word_size)) row.word_size = item.word_size
        if (typeof item?.raw_binary_support?.admitted_today === "boolean")
          row.admitted_raw = item.raw_binary_support.admitted_today
        return [row]
      })
      if (candidates.length) summary.candidate_list = candidates
    }
    if (reader === "release-exposure") {
      const results = []
      for (const check of takeFacts(summary, data.checks, releaseExposureChecks.length)) {
        if (!releaseExposureChecks.includes(check?.id)) continue
        const row = { id: check.id }
        if (["exposed", "not_observed", "unknown", "not_assessed"].includes(check?.status))
          row.status = check.status
        if (["high", "medium", "low", "info"].includes(check?.severity))
          row.severity = check.severity
        results.push(row)
      }
      if (results.length) summary.check_results = results
    }
    if (reader === "file-strings") {
      const samples = Array.isArray(data.strings) ? data.strings.slice(0, 64).flatMap(item => {
        if (!Number.isSafeInteger(item?.offset) || item.offset < 0) return []
        const encoding = cleanFactText(item?.encoding, 24)
        if (!["utf-8", "utf-16le", "utf-16be"].includes(encoding)) return []
        const value = cleanFactText(item?.value, 240)
        if (value === undefined) return []
        const row = { offset: item.offset, encoding, value }
        if (Number.isSafeInteger(item?.byte_length) && item.byte_length >= 0)
          row.bytes = item.byte_length
        return [row]
      }) : []
      if (samples.length) summary.samples = samples
      if (Number.isSafeInteger(summary.strings) && Array.isArray(data.strings) && summary.strings > data.strings.length)
        summary.truncated = true
    }
    if (reader === "esp-nvs") {
      const entries = takeFacts(summary, data.entries, limit).flatMap(item => {
        const key = cleanFactText(item?.key)
        if (!key) return []
        const row = { key }
        const namespace = cleanFactText(item?.namespace, 120)
        if (namespace) row.namespace = namespace
        const dataType = cleanFactText(item?.data_type, 32)
        if (dataType) row.type = dataType
        if (Number.isSafeInteger(item?.span) && item.span > 0) row.span = item.span
        if (typeof item?.crc_valid === "boolean") row.crc_valid = item.crc_valid
        const completeness = cleanFactText(item?.completeness, 32)
        if (completeness) row.completeness = completeness
        if (Number.isSafeInteger(item?.blob_size) && item.blob_size >= 0) row.blob_size = item.blob_size
        return [row]
      })
      if (entries.length) summary.entry_list = entries
    }
    for (const [key, max] of [["limitations", 8], ["unknowns", 8]]) {
      const values = takeFacts(summary, data[key], max)
        .map(item => cleanFactText(item, 300)).filter(Boolean)
      if (values.length) summary[key] = values
    }
    group(summary, "processing", select(coverage, ["examined_metadata_bytes", "verified_bytes",
      "examined_manifest_bytes", "examined_nuspec_bytes", "examined_control_bytes", "examined_data_bytes"]))
    if (reader === "python-wheel") group(summary, "record_states", select(data.record_states,
      ["verified", "hash_mismatch", "size_mismatch", "no_hash", "unsupported_algorithm", "not_listed", "not_verified"]))
    if (reader === "vsix-package") group(summary, "members", select(data.member_kind_counts,
      ["javascript", "native_addon", "wasm", "executable", "shell_script", "nested_archive", "unknown"]))
  }
  return summary
}
