import { clankerEnv } from "../env.mjs"
import { spawn } from "node:child_process"
import { constants } from "node:fs"
import { createHash } from "node:crypto"
import { apiInput, checkFor, javascriptInput, matchingAnalyses, reaAnalysis, reaCapabilities } from "./formats.js"
import { stageProject } from "./project.js"
import { installedCatalog } from "./catalog.js"
import { rememberReaRuntime } from "./server.js"
import { cleanFactText, staticSummary, takeFacts } from "./summary.js"
import { imageStructure } from "./images.js"
import { binaryStructure } from "./structures.js"
import { lstat, mkdir, mkdtemp, open, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { basename, extname, isAbsolute, join, relative, resolve, sep } from "node:path"
import { pathToFileURL } from "node:url"

const version = "7.2.0"
export { reaCapabilities }

function settings(options) {
  const data = isAbsolute(process.env.XDG_DATA_HOME || "") ? process.env.XDG_DATA_HOME : join(homedir(), ".local/share")
  const cliPath = options.cliPath || clankerEnv("REA_CLI") ||
    join(data, "clanker-code/tools/rea/node_modules/rea-agents/scripts/rea.mjs")
  const nodePath = options.nodePath || clankerEnv("REA_NODE")
  return { cliPath, nodePath }
}

export async function writableTempDir(bases) {
  const candidates = bases ?? [...new Set([tmpdir(), ...(process.platform === "win32" ? [] : ["/tmp"])])]
  for (const base of candidates) {
    if (typeof base !== "string" || !base) continue
    try { return await mkdtemp(join(base, "clanker-rea-")) } catch {}
  }
  throw new Error("REA needs a writable temporary folder. Check TMPDIR.")
}

async function isolated(options, action) {
  const duration = Math.min(120000, Math.max(1, Math.floor(options.timeoutMs || 30000)))
  const timeout = AbortSignal.timeout(duration)
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
  signal.throwIfAborted()
  const dir = await writableTempDir()
  try {
    return await action(dir, signal)
  } catch (error) {
    if (timeout.aborted) throw new Error("REA timed out.")
    signal.throwIfAborted()
    throw error
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

// Child diagnostics can contain filenames, source or raw bytes. Only use
// recognized machine-readable codes and fixed messages outside this adapter.
function cliFailure(text) {
  let issue
  try { issue = JSON.parse(text) } catch {}
  if (issue?.code === "target_unavailable" && issue.category === "unsupported_target")
    return Object.assign(new Error("REA could not recognize a supported format or valid structure in this file."), {code:"unsupported"})
  if (issue?.code === "provider_timeout" && issue.category === "timeout")
    return Object.assign(new Error("REA reached its analysis time limit."), {code:"workerTimeout"})
  if (issue?.code === "capability_unavailable" && issue.category === "unsupported_provider")
    return new Error("This REA check needs an additional local provider that Clanker-Code does not supply. Check /rea.")
  return new Error("REA could not inspect the file. Check its format and size in /rea.")
}

// Never inherit provider credentials, startup hooks, project configuration or PATH.
function invoke({ nodePath, cliPath }, args, dir, signal) {
  signal.throwIfAborted()
  const detached = process.platform !== "win32"
  return new Promise((accept, reject) => {
    const child = spawn(nodePath, [cliPath, ...args], {
      cwd: dir, detached, windowsHide: true, stdio: ["ignore", "pipe", "ignore"],
      env: {
        HOME: dir, USERPROFILE: dir, TMPDIR: dir, TEMP: dir, TMP: dir,
        PATH: dir, NO_COLOR: "1", CI: "1",
      },
    })
    let overflow = false
    const chunks = []
    let size = 0
    function stop() {
      if (!child.pid) return
      // The JavaScript analyzer starts its own Node worker.
      try {
        if (detached) process.kill(-child.pid, "SIGKILL")
        else child.kill("SIGKILL")
      } catch (error) {
        if (error.code !== "ESRCH") child.kill("SIGKILL")
      }
    }
    signal.addEventListener("abort", stop, { once: true })
    child.stdout.on("data", chunk => {
      size += chunk.length
      if (overflow) return
      if (size > 8 * 1024 * 1024) {
        overflow = true
        stop()
      } else chunks.push(chunk)
    })
    child.once("error", () => reject(new Error("Cannot start REA with the configured Node executable.")))
    child.once("close", code => {
      signal.removeEventListener("abort", stop)
      if (signal.aborted) return reject(signal.reason)
      if (overflow) return reject(Object.assign(new Error("REA exceeded the 8 MiB result limit."), {code:"outputLimit"}))
      const text = Buffer.concat(chunks).toString("utf8").trim()
      if (code !== 0) return reject(cliFailure(text))
      accept(text)
    })
  })
}

async function locate(options, dir, signal) {
  const { cliPath, nodePath } = settings(options)
  if (!isAbsolute(cliPath) || (nodePath && !isAbsolute(nodePath))) {
    throw new Error("REA and Node settings require absolute paths.")
  }
  const cli = await realpath(cliPath).catch(() => null)
  if (!cli) throw new Error("Install rea-agents@7.2.0 or set CLANKER_REA_CLI to scripts/rea.mjs.")
  const root = resolve(cli, "../..")
  const pkg = await readFile(join(root, "package.json"), "utf8").then(JSON.parse).catch(() => null)
  if (pkg?.name !== "rea-agents" || pkg.version !== version || cli !== join(root, "scripts/rea.mjs")) {
    throw new Error("Select the npm rea-agents@7.2.0 scripts/rea.mjs entry point.")
  }
  const nodes = nodePath ? [nodePath] : [process.execPath, "/usr/bin/node", "/usr/local/bin/node"]
  for (const candidate of new Set(nodes)) {
    const runtime = { cliPath: cli, nodePath: candidate }
    const result = await invoke(runtime, ["--version"], dir, signal).catch(() => null)
    signal.throwIfAborted()
    if (result === version) {
      rememberReaRuntime(runtime)
      return { ...runtime, available: true, version }
    }
  }
  throw new Error("REA failed its version check. Set CLANKER_REA_NODE to a compatible Node executable (^22.23.4, ^24.22.1 or >=26.12.1).")
}

export async function reaStatus(options = {}) {
  try {
    return await isolated(options, async (dir, signal) => {
      const runtime = await locate(options, dir, signal)
      return {...runtime, catalog:await installedCatalog(runtime,signal,options.descriptions === true)}
    })
  } catch (error) {
    options.signal?.throwIfAborted()
    return { ...settings(options), available: false, version: null, error: error.message }
  }
}

// All values passed to the subprocess are constants or selected from these sets.
// The timeout applies to the whole inspection, including verification and retry.
const choices = [
  ["detail", "--detail", ["standard", "summary", "complete"]],
  ["semanticAnalysis", "--semantic-analysis", ["auto", "semantic", "structure-only"]],
  ["maxSemanticNodes", "--max-semantic-nodes", [250, 500, 1000, 2500, 5000, 10000]],
  ["artifactFallback", "--artifact-fallback", [true, false]],
  ["timeoutMs", "--timeout-ms", [30000, 15000, 60000, 120000]],
]
const defaults = {
  detail:"standard", semanticAnalysis:"auto", maxSemanticNodes:5000,
  artifactFallback:true, timeoutMs:30000,
}

function preferences(options) {
  const values = {}
  for (const [key, flag, allowed] of choices) {
    const value = options[key] === undefined ? defaults[key] : options[key]
    // Programmatic callers can supply a shorter cancellation deadline.
    if (!(key === "timeoutMs" && Number.isSafeInteger(value) && value > 0 && value <= 120000) &&
        !allowed.includes(value)) throw new Error(`Invalid ${flag}. Choose ${allowed.join(", ")}.`)
    values[key] = value
  }
  return values
}

function cliPreferences(args) {
  const values = {}
  for (let i = 0; i < args.length; i += 2) {
    const choice = choices.find(([, flag]) => flag === args[i])
    if (!choice || Object.hasOwn(values, choice[0])) throw new Error("Unknown or duplicate REA option.")
    const [key, flag, allowed] = choice
    const value = allowed.find(item => String(item) === args[i + 1])
    if (value === undefined) throw new Error(`Invalid ${flag}. Choose ${allowed.join(", ")}.`)
    values[key] = value
  }
  return values
}

// Only a subset of the 7.2.0 CLI commands accept the --detail option.
const fullDetail = new Set([
  "inspect-apk-signature", "inspect-baml",
  "inspect-byte-entropy", "inspect-deb-package", "inspect-devicetree",
  "inspect-elf-dependencies", "inspect-erlang-beam", "inspect-evtx-archive",
  "inspect-go-binary", "inspect-gpu-code-objects", "inspect-il2cpp-metadata",
  "inspect-labview-artifact", "inspect-macho", "inspect-managed-artifact",
  "inspect-managed-members", "inspect-model-artifact", "inspect-native-exports",
  "inspect-nuget-nupkg", "inspect-pe-imports", "inspect-pe-resources",
  "inspect-playwright-trace", "inspect-python-pyc", "inspect-python-wheel",
  "inspect-rust-binary", "inspect-sqlite-database", "inspect-uniffi-library",
  "inspect-vsix-package", "inventory-managed-features",
])

function command(id, extension, input, prefs, retry = false, project = false) {
  // REA's raw summary has a different schema. Retain the single-call filtered
  // result and project Clanker detail levels locally without retaining Evidence.
  const common = ["--json", "--no-retain", "--detail", "complete", "--filter-output"]
  const nodes = String(prefs.maxSemanticNodes)
  // Upstream bounds the whole application and each source separately. Single
  // files use one limit; folders keep the per-file choice and a bounded total.
  const totalNodes = String(project ? Math.min(20000, prefs.maxSemanticNodes * 16) : prefs.maxSemanticNodes)
  const syntax = prefs.semanticAnalysis === "structure-only"
  switch (id) {
    case "artifact":
      return ["inspect-artifact", input, ...common,
        "normalized_result.subject.root_format,normalized_result.substeps[0].evidence.normalized_result.occurrences,normalized_result.limitations"]
    case "javascript":
      if (!javascriptInput(extension) && extension!==".asar") throw new Error("Select a .js, .mjs, .cjs, .jsx, .ts, .tsx, .mts, .cts or .asar file.")
      const coverage = "normalized_result.semantic_graph.coverage.status,normalized_result.semantic_graph.coverage.truncated,normalized_result.semantic_graph.coverage.omitted_nodes,normalized_result.semantic_graph.coverage.omitted_relations,normalized_result.semantic_graph.coverage.limits[].name,normalized_result.semantic_graph.coverage.limits[].value,normalized_result.semantic_graph.coverage.limits[].unit"
      const nodeFields = "normalized_result.semantic_graph.nodes[].kind,normalized_result.semantic_graph.nodes[].label,normalized_result.semantic_graph.nodes[].identity.source_range.start.line"
      return ["analyze-javascript-application", extension===".asar" ? input : "source", "--artifact-format", extension===".asar" ? "asar" : "directory",
        "--max-semantic-nodes", totalNodes, "--max-semantic-nodes-per-file", nodes,
        "--max-heap-mb", "256", "--analysis-timeout-ms", "10000",
        "--semantic-analysis", syntax ? "structure-only" : "complete", ...common,
        "normalized_result.statistics" + (syntax ? "" : "," + coverage +
          (prefs.detail === "summary" ? "" : "," + nodeFields +
            (prefs.detail === "complete" ? ",normalized_result.summary,normalized_result.limitations" : "")))]
    case "api": {
      if (!apiInput(extension)) throw new Error("Select a .json, .graphql, .graphqls or .gql file.")
      const openapi = extension === ".json"
      const extra = (openapi ? ",normalized_result.operations" : ",normalized_result.types") +
        (prefs.detail === "complete" ? ",normalized_result.limitations" : "")
      return ["inspect-api-contract", input, "--contract-format", openapi ? "openapi-json" : "graphql-sdl",
        ...common, "normalized_result.format,normalized_result.summary,normalized_result.source_coverage" +
          (prefs.detail === "complete" ? extra : "")]
    }
    case "file-strings":
      return ["inspect-file-strings", input, ...common,
        "normalized_result.artifact.bytes,normalized_result.window.offset,normalized_result.window.length,normalized_result.min_length,normalized_result.encodings,normalized_result.encoding_counts" +
        (prefs.detail === "complete" ? ",normalized_result.strings[0,64]" : "")]
    case "release-exposure":
      return ["audit-release-exposure", input, "--json", "--no-retain", "--filter-output",
        "normalized_result.target.kind,normalized_result.target.format,normalized_result.checks[].id,normalized_result.checks[].status,normalized_result.checks[].severity,normalized_result.summary,normalized_result.coverage.inapplicable_checks"]
    case "native-toolchain":
      return ["identify-native-toolchain", input, "--json", "--no-retain", "--filter-output",
        "normalized_result.artifact.bytes,normalized_result.format,normalized_result.bits,normalized_result.byte_order,normalized_result.architecture,normalized_result.verdict.status,normalized_result.verdict.language,normalized_result.verdict.confidence,normalized_result.verdict.unknown_reason,normalized_result.verdict.version,normalized_result.candidates[].language,normalized_result.candidates[].supported,normalized_result.candidates[].strong_markers,normalized_result.candidates[].weak_markers,normalized_result.markers[].language,normalized_result.markers[].strength,normalized_result.coverage.status,normalized_result.coverage.examined_bytes,normalized_result.coverage.image_bytes,normalized_result.coverage.strings_truncated"]
    case "flutter-build":
      return ["identify-flutter-build", input, "--json", "--no-retain", "--filter-output",
        "normalized_result.target.bytes,normalized_result.flutter_detected,normalized_result.coverage,normalized_result.abis[].abi,normalized_result.abis[].libapp.present,normalized_result.abis[].libapp.snapshot_hash_sources,normalized_result.abis[].libapp.snapshot_hash,normalized_result.abis[].libflutter.present,normalized_result.abis[].libflutter.build_id,normalized_result.abis[].libflutter.dart_version"]
    case "protobuf-descriptors":
      return ["recover-protobuf-descriptors", input, ...common,
        "normalized_result.artifact.bytes,normalized_result.descriptors[].bytes,normalized_result.descriptors[].file,normalized_result.descriptors[].package,normalized_result.descriptors[].syntax,normalized_result.descriptors[].message_types,normalized_result.descriptors[].enum_types,normalized_result.descriptors[].services[].name,normalized_result.descriptor_set.bytes,normalized_result.missing_dependencies,normalized_result.rejected[].type,normalized_result.coverage.status,normalized_result.coverage.static_constructors,normalized_result.coverage.decode_sites"]
    case "esp-nvs":
      return ["inspect-esp-nvs", input, ...common,
        "normalized_result.artifact.bytes,normalized_result.partition_range.start,normalized_result.partition_range.end,normalized_result.partition_range.page_count,normalized_result.partition_range.trailing_unaligned_bytes,normalized_result.coverage.status,normalized_result.coverage.examined_pages,normalized_result.coverage.retained_entries,normalized_result.coverage.omitted_entries,normalized_result.pages[].page_index,normalized_result.namespaces[].namespace_id,normalized_result.entries[].namespace,normalized_result.entries[].key,normalized_result.entries[].data_type,normalized_result.entries[].span,normalized_result.entries[].crc_valid,normalized_result.entries[].completeness,normalized_result.entries[].blob_size,normalized_result.corrupt_entry_count,normalized_result.undecoded_page_count"]
    case "uefi-nvram":
      return ["inspect-uefi-nvram", input, "--json", "--no-retain", "--filter-output",
        "normalized_result.input_size,normalized_result.coverage,normalized_result.stores[].offset,normalized_result.edk2_stores[].offset"]
    case "firmware-architecture":
      return ["inspect-firmware-architecture-candidates", input, "--json", "--no-retain", "--filter-output",
        "normalized_result.artifact.bytes,normalized_result.status,normalized_result.coverage.status,normalized_result.coverage.examined_bytes,normalized_result.coverage.total_bytes,normalized_result.detectors[].detector,normalized_result.candidates[].rank,normalized_result.candidates[].cpu_family,normalized_result.candidates[].isa_mode,normalized_result.candidates[].word_size,normalized_result.candidates[].byte_order,normalized_result.candidates[].detector,normalized_result.candidates[].confidence,normalized_result.candidates[].raw_binary_support.admitted_today,normalized_result.uimage_headers.total,normalized_result.uimage_headers.omitted,normalized_result.elf_census.total_valid_headers,normalized_result.elf_census.omitted_tallies,normalized_result.elf_dynamic_tables.total,normalized_result.elf_dynamic_tables.omitted"]
    default: {
      const reader = checkFor(id)?.command
      if (!reader) throw new Error("Unknown REA inspection.")
      const extra = reader==="inspect-sqlite-database"
        ? (prefs.detail === "complete" ? ["--schema-scope", "database"] : [])
        : reader==="inspect-evm-interface" ? [extension===".hex" ? "hex" : "raw"] : []
      return [reader,input,...extra,"--json","--no-retain",
        ...(fullDetail.has(reader) ? ["--detail","complete"] : []),"--filter-output","normalized_result"]
    }
  }
}

function counts(values) {
  return Object.fromEntries(Object.entries(values ?? {}).filter(([key, value]) =>
    (key === "invalid_utf8_files" || /^[a-z_]{1,60}$/.test(key)) && Number.isSafeInteger(value) && value >= 0).slice(0, 40))
}

function count(out, key, value) {
  if (Number.isSafeInteger(value) && value >= 0) out[key] = value
}

function tally(rows, key, allowed) {
  const result = {}
  for (const row of rows) {
    const value = row?.[key]
    if (allowed.includes(value)) result[value] = (result[value] ?? 0) + 1
  }
  return result
}

function formatName(value) {
  return typeof value === "string" && /^[\w.-]{1,64}$/.test(value) && !Object.hasOwn(Object.prototype, value)
}

function artifactReport(data, detail) {
  const rows = data.substeps?.[0]?.evidence?.normalized_result?.occurrences
  if (!Array.isArray(rows) || !rows.length || !formatName(data.subject?.root_format))
    throw new Error("REA returned no artifact inventory.")
  const root = rows.find(row => row?.parent_occurrence_id === null)
  const summary = { format:data.subject.root_format, ...counts({bytes:root?.declared_size}), entries:rows.length }
  if (detail === "summary") return summary
  const formats = new Map()
  const largest = new Map()
  for (const row of rows) {
    const format = row?.artifact_format
    if (!formatName(format)) continue
    if (!formats.has(format) && formats.size >= 64) {
      summary.truncated = true
      continue
    }
    formats.set(format, (formats.get(format) ?? 0) + 1)
    if (detail === "complete" && row !== root && Number.isSafeInteger(row.declared_size) && row.declared_size >= 0)
      largest.set(format, Math.max(largest.get(format) ?? 0, row.declared_size))
  }
  summary.formats = Object.fromEntries(formats)
  if (detail === "complete") {
    const members = rows.filter(row => row !== root)
    summary.members = members.length
    summary.largest_member_bytes_by_format = Object.fromEntries(largest)
    const contents = takeFacts(summary, members, 128).flatMap(row => {
      const path = cleanFactText(row?.logical_path ?? row?.path)
      if (!path) return []
      const item = { path }
      if (formatName(row?.artifact_format)) item.format = row.artifact_format
      if (Number.isSafeInteger(row?.declared_size) && row.declared_size >= 0) item.bytes = row.declared_size
      return [item]
    })
    if (contents.length) summary.contents = contents
  }
  const media = root?.format_metadata
  if (["ogg-opus", "riff-xma2", "bink2", "vulkan-pipeline-cache"].includes(media?.kind))
    summary.metadata = counts(media)
  if (detail === "complete") {
    const limitations = takeFacts(summary, data.limitations, 8)
      .map(value => cleanFactText(value, 300)).filter(Boolean)
    if (limitations.length) summary.limitations = limitations
  }
  return summary
}

function javascriptReport(data, prefs, retry) {
  // Keep the worker diagnostics ahead of the generic 40-counter display limit.
  const {parsed_javascript_files, skipped_javascript_files, invalid_utf8_files, parse_failures} = data.statistics ?? {}
  const summary = counts({parsed_javascript_files, skipped_javascript_files, invalid_utf8_files, parse_failures, ...data.statistics})
  if (!Object.keys(summary).length) throw new Error("REA returned no source statistics.")
  if (summary.parsed_javascript_files === 0) {
    const skipped = summary.skipped_javascript_files ?? 0
    const invalid = summary.invalid_utf8_files ?? 0
    const failures = summary.parse_failures ?? 0
    const error = new Error("REA parsed no source files. Skipped " + skipped +
      ", invalid UTF-8 " + invalid + ", parse failures " + failures + ". Check /rea.")
    if (skipped && !invalid && !failures) error.code = "workerSkipped"
    throw error
  }
  if (summary.parse_failures || summary.invalid_utf8_files || summary.skipped_javascript_files) {
    summary.coverage = "Partial syntax results. Some input could not be parsed."
    summary.truncated = true
  }
  if (retry || prefs.semanticAnalysis === "structure-only") {
    summary.semantic_analysis = "structure-only"
    if (retry) {
      summary.coverage = "Syntax counts only. The semantic worker skipped the file or exceeded its time or output budget."
      summary.truncated = true
    }
    return summary
  }
  const graph = data.semantic_graph
  if (prefs.semanticAnalysis === "semantic" && !graph?.coverage && !Array.isArray(graph?.nodes))
    throw new Error("REA returned no semantic graph. Choose Auto or structure-only in /rea.")
  const coverage = graph?.coverage
  const omittedNodes = coverage?.omitted_nodes
  const omittedRelations = coverage?.omitted_relations
  if (coverage?.truncated || ["partial", "unavailable"].includes(coverage?.status) ||
      (Number.isSafeInteger(omittedNodes) && omittedNodes > 0) ||
      (Number.isSafeInteger(omittedRelations) && omittedRelations > 0)) {
    summary.coverage ??= "Semantic coverage is incomplete or unknown."
    summary.truncated = true
  } else if (coverage?.status === "unknown") {
    // Static semantic graphs intentionally report unknown coverage when no
    // output was omitted. Keep that caveat without calling the report cut off.
    summary.coverage ??= "Semantic coverage is unknown for static analysis."
  }
  if (Array.isArray(coverage?.limits)) {
    const limits = coverage.limits.slice(0, 16).flatMap(limit => {
      const name = limit?.name, value = limit?.value, unit = limit?.unit
      return typeof name === "string" && /^[a-z0-9_]{1,60}$/.test(name) &&
        Number.isSafeInteger(value) && value >= 0 &&
        ["items", "bytes", "milliseconds", "depth", "other"].includes(unit)
        ? [{ name, value, unit }] : []
    })
    if (limits.length) summary.limits = limits
  }
  if (prefs.detail === "summary") return summary
  const nodes = Array.isArray(graph?.nodes) ? graph.nodes : []
  const functions = nodes.filter(node => node?.kind === "function")
  const limit = prefs.detail === "complete" ? 128 : 64
  summary.functions = functions.slice(0, limit).map(node => {
    const line = node.identity?.source_range?.start?.line
    return {
      name: typeof node.label === "string" && /^[a-z_$][\w$]{0,63}$/i.test(node.label) ? node.label : null,
      line: Number.isSafeInteger(line) && line > 0 ? line : undefined,
    }
  })
  if (functions.length > limit) summary.truncated = true
  if (prefs.detail === "complete") {
    summary.semantic_nodes = nodes.length
    summary.node_kinds = tally(nodes, "kind", [
      "module", "function", "parameter", "binding", "expression", "literal", "property-slot", "call-site",
      "return-site", "closure-capture", "promise", "task", "event", "listener", "timer", "child-process",
      "stdio", "signal", "config-source", "request", "response", "boundary", "resource", "unknown-frontier",
    ])
    Object.assign(summary, counts({ omitted_nodes:coverage?.omitted_nodes, omitted_relations:coverage?.omitted_relations }))
    if (data.summary && typeof data.summary === "object") {
      const facts = {}
      for (const key of [
        "browser_windows", "explicit_web_preferences", "preload_entrypoints", "context_bridge_apis",
        "exposed_api_members", "sender_validation_observations", "utility_processes",
        "resolved_utility_entrypoints", "native_addon_bindings", "resolved_native_addon_bindings",
        "protocol_registrations", "v8_cached_data_compilations",
      ]) count(facts, key, data.summary[key])
      if (data.summary.ipc && typeof data.summary.ipc === "object") {
        const ipc = {}
        for (const key of [
          "operations", "literal_channels", "dynamic_channel_operations",
          "renderer_transmissions", "renderer_listeners", "main_handlers",
          "paired_renderer_transmissions", "ambiguous_renderer_transmissions",
          "unpaired_literal_renderer_transmissions",
        ]) count(ipc, key, data.summary.ipc[key])
        if (Object.keys(ipc).length) facts.ipc = ipc
      }
      if (Object.keys(facts).length) summary.application = facts
    }
    const limitations = takeFacts(summary, data.limitations, 8)
      .map(value => cleanFactText(value, 300)).filter(Boolean)
    if (limitations.length) summary.limitations = limitations
  }
  return summary
}

function apiReport(data, detail) {
  const openapi = data.format === "openapi-json"
  const values = counts(data.summary)
  if ((!openapi && data.format !== "graphql-sdl") || !Object.keys(values).length)
    throw new Error("REA returned no API contract summary.")
  const summary = { format:data.format, ...values }
  const coverage = data.source_coverage
  if (coverage?.status === "partial") {
    summary.coverage = "Partial declaration coverage."
    summary.truncated = true
  }
  if (detail === "summary") return summary
  if (openapi) {
    Object.assign(summary, counts({path_entries_examined:coverage?.path_entries_examined}))
    if (detail === "complete" && Array.isArray(data.operations)) {
      const methods = data.operations.filter(op => op?.state === "declared" && typeof op.method === "string")
        .map(op => ({method:op.method.toUpperCase()}))
      summary.declared_methods = tally(methods, "method", ["GET", "HEAD", "POST", "PUT", "DELETE", "OPTIONS", "PATCH", "TRACE", "QUERY"])
      const operations = takeFacts(summary, data.operations, 128).flatMap(op => {
        if (op?.state !== "declared" || typeof op.method !== "string") return []
        const method = op.method.toUpperCase()
        if (!["GET", "HEAD", "POST", "PUT", "DELETE", "OPTIONS", "PATCH", "TRACE", "QUERY"].includes(method)) return []
        const path = cleanFactText(op.path)
        if (!path) return []
        const row = { method, path }
        const name = cleanFactText(op.declared_id, 120)
        if (name) row.name = name
        return [row]
      })
      if (operations.length) summary.operations = operations
    }
  } else {
    if (["constructed", "unavailable"].includes(coverage?.schema_model)) summary.schema_model = coverage.schema_model
    if (detail === "complete" && Array.isArray(data.types)) {
      summary.type_kinds = tally(data.types, "kind", ["object", "interface", "input-object", "scalar", "enum", "union"])
      const types = takeFacts(summary, data.types, 128).flatMap(item => {
        const name = cleanFactText(item?.name)
        const kind = ["object", "interface", "input-object", "scalar", "enum", "union"].includes(item?.kind) ? item.kind : undefined
        return name && kind ? [{ name, kind }] : []
      })
      if (types.length) summary.types = types
    }
  }
  if (detail === "complete") {
    const limitations = takeFacts(summary, data.limitations, 8)
      .map(value => cleanFactText(value, 300)).filter(Boolean)
    if (limitations.length) summary.limitations = limitations
  }
  return summary
}

// Do not forward raw Evidence, strings, suggested probes, diagnostics or code.
function report(id, text, prefs, retry = false) {
  let data
  try { data = JSON.parse(text).normalized_result } catch {}
  if (!data) throw new Error("REA returned no supported result for this file.")
  const summary = id === "artifact" ? artifactReport(data, prefs.detail)
    : id === "javascript" ? javascriptReport(data, prefs, retry)
    : id === "api" ? apiReport(data, prefs.detail)
    : staticSummary(checkFor(id).command,data,prefs.detail)
  const truncated = summary.truncated === true
  return { output:JSON.stringify(summary, null, 2), truncated, ...(summary.coverage && truncated && {partial:true}) }
}

const reports = new Map()

// Each check is cached independently. A later selection can reuse its
// intersection with a previous request. Failed and partial results never stick.
async function inspectSnapshot(id, ctx, project) {
  const {runtime,dir,signal,input,extension,bytes,source,digest,prefs,cache} = ctx
  const key = cache && JSON.stringify([source, id, input, prefs, runtime.cliPath,
    runtime.nodePath, runtime.version, digest, project])
  signal.throwIfAborted()
  const hit = key && reports.get(key)
  if (hit) {
    reports.delete(key)
    reports.set(key,hit)
    return { ...hit, cached:true }
  }
  if (!ctx.staged) {
    await mkdir(join(dir, "source"))
    await writeFile(join(dir,input),bytes,{signal,flag:"wx",mode:0o400})
    ctx.staged = true
  }
  async function analyze(retry = false) {
    const args = command(id,extension,input,retry ? {...prefs,semanticAnalysis:"structure-only"} : prefs,retry,Boolean(project))
    return report(id,await invoke(runtime,args,dir,signal),prefs,retry)
  }
  let result
  try {
    result = await analyze()
  } catch (error) {
    signal.throwIfAborted()
    if (id==="javascript" && prefs.semanticAnalysis==="auto" && ["workerTimeout","outputLimit","workerSkipped"].includes(error.code)) {
      result = await analyze(true)
    } else if (id==="artifact" && prefs.artifactFallback && error.code==="unsupported") {
      const structure = imageStructure(bytes) ?? binaryStructure(bytes)
      if (!structure) throw error
      const summary = { ...(prefs.detail==="summary" ? {format:structure.format} : structure), bytes:bytes.length,
        inspector:"Clanker-Code", scope:"Container structure only. REA did not recognize this format." }
      result = {output:JSON.stringify(summary,null,2),truncated:false}
    } else throw error
  }
  signal.throwIfAborted()
  if (project) {
    const summary = {...JSON.parse(result.output),project}
    result = {...result,output:JSON.stringify(summary,null,2),
      ...(project.truncated ? {partial:true,truncated:true} : {})}
  }
  if (key && !result.partial) {
    reports.set(key,result)
    if (reports.size>96) reports.delete(reports.keys().next().value)
  }
  return result
}

function localPath(file,cwd) {
  if (typeof file !== "string" || !file.trim() || /[\p{Cc}\p{Cf}]/u.test(file) ||
      /^(?:[a-z][\w+.-]*:|[\\/]{2})/i.test(file) && !(process.platform === "win32" && /^[a-z]:[\\/]/i.test(file)))
    throw new Error("Select one local file.")
  return resolve(cwd || process.cwd(), file)
}

function sampleName(path,ext) {
  const name = basename(path)
  // These readers interpret the file name as part of the format.
  if (/^pom\.xml$/i.test(name)) return "pom.xml"
  if (/^global-metadata\.dat$/i.test(name)) return "global-metadata.dat"
  if (/^[A-Za-z0-9][A-Za-z0-9_.+-]{1,204}\.whl$/i.test(name)) return name
  if (/\.ko\.(?:xz|gz|zst)$/i.test(name)) return "sample.ko"+ext
  if (/\.evm\.hex$/i.test(name)) return "sample.evm.hex"
  return "sample"+(/^\.[a-z0-9]{1,16}$/.test(ext) ? ext : ".bin")
}

export async function runRea(selection, file, options = {}) {
  const path = localPath(file,options.cwd)
  const extension = extname(path).toLowerCase()
  const input = join("source",sampleName(path,extension))
  const prefs = preferences(options)
  const auto = selection==="auto" || selection===undefined
  const list = auto ? reaCapabilities().map(row=>row.id) : Array.isArray(selection) ? selection : [selection]
  if (!list.length) throw new Error("No analyses selected. Choose one or more in /rea.")
  if (list.length>reaCapabilities().length || list.some(id=>!checkFor(id))) throw new Error("Unknown REA inspection.")
  const ids = [...new Set(list)]
  const single = !auto && !Array.isArray(selection)
  if (single) command(selection,extension,input,prefs)
  const type = single ? selection : reaAnalysis(file,ids.length===1 ? ids[0] : undefined)
  const limit = type==="javascript" && extension!==".asar" ? "javascript" : type==="api" ? "api" : "artifact"
  return isolated(options,async (dir,signal)=>{
    const {bytes,source} = await snapshot(path,limit,options.workspace,signal)
    const matching = single ? ids : matchingAnalyses(ids,file,bytes)
    if (!matching.length) throw new Error("None of the selected REA checks match this file. Review Analysis in /rea.")
    const runtime = await locate(options,dir,signal)
    const digest = options.cache && createHash("sha256").update(bytes).digest("hex")
    const ctx = {runtime,dir,signal,input,extension,bytes,source,digest,prefs,cache:options.cache}
    if (matching.length===1) {
      const id = matching[0]
      return {id,file:source,...await inspectSnapshot(id,ctx),
        ...(single ? {} : {notApplicable:ids.length-1})}
    }
    const checks = []
    let completed = 0, cached = 0, truncated = false, partial = false
    for (const id of matching) {
      try {
        const result = await inspectSnapshot(id,ctx)
        completed++
        if (result.cached) cached++
        truncated ||= result.truncated
        partial ||= !!result.partial
        checks.push({id,status:result.partial ? "partial" : "ok",report:JSON.parse(result.output),
          ...(result.cached ? {cached:true} : {}),...(result.truncated ? {truncated:true} : {})})
      } catch (error) {
        signal.throwIfAborted()
        partial = true
        // Never forward subprocess output or raw file-system errors.
        if (!ctx.staged) throw error
        const failure = error.code==="unsupported" ? "Unsupported input" :
          error.code==="outputLimit" ? "Report size limit reached" : "No usable metadata. Check format and runtime requirements."
        checks.push({id,status:"failed",error:failure})
      }
    }
    if (!completed) throw new Error("No selected REA check succeeded ("+matching.join(", ")+"). Check the input and /rea.")
    const result = {completed,failed:matching.length-completed,notApplicable:ids.length-matching.length,checks}
    return {id:"multiple",file:source,output:JSON.stringify(result,null,2),truncated,partial,
      completed,failed:result.failed,notApplicable:result.notApplicable,cached:cached===matching.length}
  })
}

// Folder access is a separate, local action. The file MCP never accepts a
// directory or widens a workspace approval to neighboring sources.
export async function runReaProject(folder, options = {}) {
  if (options.workspace) throw new Error("Choose a source folder locally in /rea.")
  const source = localPath(folder,options.cwd)
  const prefs = preferences(options)
  return isolated(options,async (dir,signal)=>{
    const runtime = await locate(options,dir,signal)
    const {digest,...project} = await stageProject(source,dir,signal,snapshot)
    const ctx = {runtime,dir,signal,source,digest,prefs,staged:true,input:"source",extension:".js",cache:options.cache}
    return {id:"project",file:source,...await inspectSnapshot("javascript",ctx,project)}
  })
}

// Pin the identity of the opened regular file as well as its size and
// timestamps. A symlinked workspace root is allowed, an escape is not.
async function snapshot(path, id, workspace, signal) {
  const root = workspace && await realpath(workspace)
  const source = root ? await realpath(path) : path
  if (root) {
    const rel = relative(root, source)
    if (isAbsolute(rel) || rel === ".." || rel.startsWith(".." + sep))
      throw new Error("Choose a file inside this workspace or open /rea manually.")
  }
  const before = await lstat(source)
  if (!before.isFile()) throw new Error("Select a regular file.")
  const handle = await open(source, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW)
  const same = stat => stat.isFile() && stat.dev === before.dev && stat.ino === before.ino &&
    stat.size === before.size && stat.mtimeMs === before.mtimeMs && stat.ctimeMs === before.ctimeMs
  try {
    if (!same(await handle.stat()) || (root && await realpath(path) !== source))
      throw new Error("File changed during inspection.")
    const limit = id === "artifact" ? 128 : id === "api" ? 32 : 4
    if (!before.size || before.size > limit * 1024 * 1024)
      throw new Error(`Select a nonempty regular file up to ${limit} MiB.`)
    const bytes = Buffer.alloc(before.size)
    let offset = 0
    while (offset < bytes.length) {
      signal.throwIfAborted()
      const { bytesRead } = await handle.read(bytes, offset, Math.min(1024 * 1024, bytes.length - offset))
      if (!bytesRead) throw new Error("File changed during inspection.")
      offset += bytesRead
    }
    if (!same(await handle.stat()) || !same(await lstat(source)) || (root && await realpath(path) !== source))
      throw new Error("File changed during inspection.")
    return { bytes, source }
  } finally { await handle.close() }
}

async function main(args) {
  const [action, id, file] = args
  if (action === "list" && args.length === 1) return reaCapabilities()
  if (action === "status" && args.length === 1) {
    const {catalog,...info} = await reaStatus()
    return {...info,...(catalog ? {tools:catalog.tools,commands:catalog.commands,prompts:catalog.prompts} : {})}
  }
  if (action === "catalog" && args.length === 1) {
    const info = await reaStatus()
    if (!info.catalog) throw new Error(info.error || "Installed REA catalog unavailable.")
    return info.catalog
  }
  if (action === "project" && args.length>=2) return runReaProject(id,cliPreferences(args.slice(2)))
  if (action === "run" && args.length >= 3) {
    const controller = new AbortController()
    for (const name of ["SIGINT", "SIGTERM"]) process.once(name, () => controller.abort())
    return runRea(id.includes(",") ? id.split(",") : id, file, { ...cliPreferences(args.slice(3)), signal: controller.signal })
  }
  throw new Error("Usage: node tools/rea/index.js status | list | catalog | project <folder> | run <auto|id|id,id> <file> [--detail standard|summary|complete] [--semantic-analysis auto|semantic|structure-only] [--max-semantic-nodes 250|500|1000|2500|5000|10000] [--artifact-fallback true|false] [--timeout-ms 30000|15000|60000|120000]")
}

// The TUI bundles this module into its main entry point.
if (import.meta.url.endsWith("/rea/index.js") && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(result => console.log(JSON.stringify(result)), error => {
    console.error(JSON.stringify({ error: error.message }))
    process.exitCode = 1
  })
}
