import { clankerEnv } from "../env.mjs"
import { spawn } from "node:child_process"
import { constants } from "node:fs"
import { createHash } from "node:crypto"
import { javascriptInput } from "./formats.js"
import { imageStructure } from "./images.js"
import { binaryStructure } from "./structures.js"
import { lstat, mkdir, mkdtemp, open, readFile, realpath, rm, writeFile } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { extname, isAbsolute, join, relative, resolve, sep } from "node:path"
import { pathToFileURL } from "node:url"

const version = "7.2.0"
const descriptions = new Map([
  ["artifact", "Inspect packages and binaries, including PNG, JPEG, PPM, WAVE, SPIR-V, Opus, XMA2, Bink 2 and Vulkan caches."],
  ["javascript", "Inspect JavaScript, JSX or TypeScript source without running it."],
  ["api", "Summarize declarations in local OpenAPI JSON or GraphQL SDL (.graphql or .gql)."],
])

export function reaCapabilities() {
  return Array.from(descriptions, ([id, description]) => ({ id, description }))
}

function settings(options) {
  const data = isAbsolute(process.env.XDG_DATA_HOME || "") ? process.env.XDG_DATA_HOME : join(homedir(), ".local/share")
  const cliPath = options.cliPath || clankerEnv("REA_CLI") ||
    join(data, "clanker-code/tools/rea/node_modules/rea-agents/scripts/rea.mjs")
  const nodePath = options.nodePath || clankerEnv("REA_NODE")
  return { cliPath, nodePath }
}

async function isolated(options, action) {
  const duration = Math.min(120000, Math.max(1, Math.floor(options.timeoutMs || 30000)))
  const timeout = AbortSignal.timeout(duration)
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
  signal.throwIfAborted()
  const dir = await mkdtemp(join(tmpdir(), "clanker-rea-"))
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
    if (result === version) return { ...runtime, available: true, version }
  }
  throw new Error("REA failed its version check. Set CLANKER_REA_NODE to a compatible Node executable (^22.23.4, ^24.22.1 or >=26.12.1).")
}

export async function reaStatus(options = {}) {
  try {
    return await isolated(options, (dir, signal) => locate(options, dir, signal))
  } catch (error) {
    options.signal?.throwIfAborted()
    return { ...settings(options), available: false, version: null, error: error.message }
  }
}

function command(id, extension, input, syntaxOnly = false) {
  const common = ["--json", "--detail", "complete", "--filter-output"]
  switch (id) {
    case "artifact":
      return ["inspect-artifact", input, ...common,
        "normalized_result.subject.root_format,normalized_result.substeps[0].evidence.normalized_result.occurrences"]
    case "javascript":
      if (!javascriptInput(extension)) throw new Error("Select a .js, .mjs, .cjs, .jsx, .ts, .tsx, .mts or .cts file.")
      return ["analyze-javascript-application", "source", "--artifact-format", "directory",
        "--max-semantic-nodes", "1000", "--max-semantic-nodes-per-file", "1000",
        "--max-heap-mb", "256", "--analysis-timeout-ms", "10000",
        ...(syntaxOnly ? ["--semantic-analysis", "structure-only"] : []), ...common,
        "normalized_result.statistics,normalized_result.semantic_graph.nodes,normalized_result.semantic_graph.coverage"]
    case "api":
      if (![".json", ".gql", ".graphql"].includes(extension)) throw new Error("Select a .json, .graphql or .gql file.")
      return ["inspect-api-contract", input, "--contract-format", extension === ".json" ? "openapi-json" : "graphql-sdl",
        ...common, "normalized_result.format,normalized_result.summary"]
    default:
      throw new Error("Unknown REA inspection.")
  }
}

function counts(values) {
  return Object.fromEntries(Object.entries(values ?? {}).filter(([key, value]) =>
    /^[a-z_]{1,60}$/.test(key) && Number.isSafeInteger(value)).slice(0, 40))
}

// Do not forward raw Evidence, strings, suggested probes, diagnostics or code.
function report(id, text, syntaxOnly = false) {
  let data
  try { data = JSON.parse(text).normalized_result } catch {}
  if (!data) throw new Error("REA returned no supported result for this file.")
  let summary
  let truncated = false
  if (id === "artifact") {
    const rows = data.substeps?.[0]?.evidence?.normalized_result?.occurrences
    if (!rows?.length) throw new Error("REA returned no artifact inventory.")
    const formats = new Map()
    for (const row of rows) {
      const format = row.artifact_format
      if (typeof format === "string" && /^[\w.-]{1,64}$/.test(format)) formats.set(format, (formats.get(format) ?? 0) + 1)
    }
    const root = rows.find(row => row.parent_occurrence_id === null)
    const media = root?.format_metadata
    summary = { format: data.subject.root_format, bytes: root?.declared_size,
      entries: rows.length, formats: Object.fromEntries([...formats].slice(0, 64)) }
    if (["ogg-opus", "riff-xma2", "bink2", "vulkan-pipeline-cache"].includes(media?.kind)) {
      summary.metadata = counts(media)
    }
    truncated = formats.size > 64
  } else if (id === "javascript") {
    const nodes = data.semantic_graph?.nodes ?? []
    const functions = nodes.filter(node => node.kind === "function")
    summary = { ...counts(data.statistics), functions: functions.slice(0, 64).map(node => ({
      name: /^[a-z_$][\w$]{0,63}$/i.test(node.label) ? node.label : null,
      line: node.identity?.source_range?.start?.line,
    })) }
    if (!data.statistics || summary.parsed_javascript_files === 0)
      throw new Error("REA did not parse this source file. Check the encoding and extension.")
    if (syntaxOnly) {
      delete summary.functions
      summary.coverage = "Syntax counts only. The semantic analysis exceeded its time or output budget."
    } else if (summary.parse_failures || summary.invalid_utf8_files || summary.skipped_javascript_files) {
      summary.coverage = "Partial syntax results. Some input could not be parsed."
    }
    truncated = !!summary.coverage || functions.length > 64 || data.semantic_graph?.coverage?.truncated === true
  } else {
    summary = { format: data.format, ...counts(data.summary) }
  }
  if (truncated) summary.truncated = true
  return { output: JSON.stringify(summary, null, 2), truncated, ...(summary.coverage && {partial:true}) }
}

export async function runRea(id, file, options = {}) {
  if (typeof file !== "string" || !file.trim() || /[\p{Cc}\p{Cf}]/u.test(file) ||
      /^(?:[a-z][\w+.-]*:|[\\/]{2})/i.test(file) && !(process.platform === "win32" && /^[a-z]:[\\/]/i.test(file))) {
    throw new Error("Select one local file.")
  }
  const extension = extname(file).toLowerCase()
  const input = join("source", "sample" + (/^\.[a-z0-9]{1,16}$/.test(extension) ? extension : ".bin"))
  const args = command(id, extension, input)
  const path = resolve(options.cwd || process.cwd(), file)
  return isolated(options, async (dir, signal) => {
    const { bytes, source } = await snapshot(path, id, options.workspace, signal)
    // Approval, scope, snapshot and runtime verification always precede a
    // cache lookup. Never keep raw input, rejected results or failed runs.
    const runtime = await locate(options, dir, signal)
    const key = options.cache && JSON.stringify([source, id, extension, runtime.cliPath,
      runtime.nodePath, runtime.version, createHash("sha256").update(bytes).digest("hex")])
    signal.throwIfAborted()
    const hit = key && reports.get(key)
    if (hit) {
      reports.delete(key)
      reports.set(key, hit)
      return { id, file:source, ...hit, cached:true }
    }
    await mkdir(join(dir, "source"))
    await writeFile(join(dir, input), bytes, { signal, mode:0o400 })
    let result
    try {
      result = report(id, await invoke(runtime, args, dir, signal))
    } catch (error) {
      signal.throwIfAborted()
      if (id === "javascript" && ["workerTimeout","outputLimit"].includes(error.code)) {
        // One bounded retry against the very same snapshot. Keep the
        // original deadline, heap cap, node limits and output ceiling.
        const retry = command(id, extension, input, true)
        result = report(id, await invoke(runtime, retry, dir, signal), true)
      } else if (id === "artifact" && error.code === "unsupported") {
        // 7.2 reports unsupported_target for ordinary PNGs, for example.
        // Match actual structure, not the extension, and label the source.
        const structure = imageStructure(bytes) ?? binaryStructure(bytes)
        if (!structure) throw error
        const summary = { ...structure, bytes:bytes.length, inspector:"Clanker-Code",
          scope:"Container structure only. REA did not recognize this format." }
        result = { output:JSON.stringify(summary,null,2), truncated:false }
      } else throw error
    }
    signal.throwIfAborted()
    if (key && !result.partial) {
      reports.set(key, result)
      if (reports.size > 96) reports.delete(reports.keys().next().value)
    }
    return { id, file:source, ...result }
  })
}

const reports = new Map()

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
  if (action === "status" && args.length === 1) return reaStatus()
  if (action === "run" && args.length === 3) {
    const controller = new AbortController()
    for (const name of ["SIGINT", "SIGTERM"]) process.once(name, () => controller.abort())
    return runRea(id, file, { signal: controller.signal })
  }
  throw new Error("Usage: node tools/rea/index.js status | list | run <id> <file>")
}

// The TUI bundles this module into its main entry point.
if (import.meta.url.endsWith("/rea/index.js") && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).then(result => console.log(JSON.stringify(result)), error => {
    console.error(JSON.stringify({ error: error.message }))
    process.exitCode = 1
  })
}
