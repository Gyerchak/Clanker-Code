import { clankerEnv } from "../env.mjs"
import { execFile } from "node:child_process"
import { constants } from "node:fs"
import { access, copyFile, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { mediaJob } from "./media.mjs"

const execute = promisify(execFile)
const templates = fileURLToPath(new URL("templates/", import.meta.url))
const mediaActions = new Set(["probe", "landmarks", "compare", "qa", "validate", "package", "verify-package"])
const compilerActions = new Set(["check", "test", "lint"])
const generatorTypes = new Set(["adjustment", "glyph", "gradient", "particles", "path", "solid", "text"])
const projectFields = new Set(["version", "size", "rate", "media", "markers", "groups", "tracks", "clips", "shutter"])

const help = `Blood Studio
  blood status
  blood new app|film --out NEW_FOLDER
  blood check|test|lint --trusted-project DIRECTORY
  blood render PROJECT.json --out NEW_FOLDER
  blood probe FILE --out NEW_FOLDER
  blood landmarks FILE --out NEW_FOLDER [--fps RATE] [--from FRAME|SECONDS] [--to FRAME|SECONDS]
  blood compare REFERENCE CANDIDATE --out NEW_FOLDER
  blood qa FRAME_FOLDER|AUDIO.wav --out NEW_FOLDER [--fps RATE]
  blood validate|package PROJECT.json --out NEW_FOLDER
  blood verify-package PACKAGE_FOLDER --out NEW_FOLDER

Render accepts generator-only projects with built-in fonts and exports a silent render.mp4.`

async function executable(name) {
  const override = clankerEnv(name === "blood" ? "BLOOD" : "BLOODSHOT")
  const filename = process.platform === "win32" ? `${name}.exe` : name
  const candidates = override ? [path.resolve(override)] : [
    ...(process.env.PATH ?? "").split(path.delimiter).filter(Boolean).map((dir) => path.resolve(dir, filename)),
    path.join(os.homedir(), ".local", "bin", filename),
    ...(name === "blood" ? [path.join(os.homedir(), ".blood", "bin", filename)] : []),
  ]
  for (const candidate of candidates) {
    try {
      await access(candidate, constants.X_OK)
      const resolved = await realpath(candidate)
      if ((await lstat(resolved)).isFile()) return resolved
    } catch (error) {
      if (!["EACCES", "ENOENT", "ENOTDIR"].includes(error.code)) throw error
    }
  }
}

async function run(binary, args, settings = {}) {
  try {
    const { stdout, stderr } = await execute(binary, args, { maxBuffer: 8 * 1024 * 1024, ...settings })
    return { status: 0, stdout: stdout.trim(), stderr: stderr.trim() }
  } catch (error) {
    if (!Number.isInteger(error.code)) throw error
    return { status: error.code, stdout: (error.stdout ?? "").trim(), stderr: (error.stderr ?? error.message).trim() }
  }
}

async function version(name) {
  try {
    const binary = await executable(name)
    if (!binary) return { available: false, path: null, version: null }
    const result = await run(binary, ["--version"], { timeout: 5000 })
    return {
      available: result.status === 0,
      path: binary,
      version: (result.stdout || result.stderr).split("\n")[0] || null,
    }
  } catch (error) {
    return { available: false, path: null, version: null, error: error.message }
  }
}

async function tool(name) {
  const binary = await executable(name)
  if (!binary) throw new Error(`${name} unavailable. Set ${name === "blood" ? "CLANKER_BLOOD" : "CLANKER_BLOODSHOT"} to its installed executable.`)
  return binary
}

function localPath(value) {
  if (!value || /^[\\/]{2}|[\x00-\x1f\x7f]/.test(value) ||
      !path.isAbsolute(value) && /^[a-z][a-z\d+.-]*:/i.test(value))
    throw new Error("Expected a local filesystem path")
  return path.resolve(value)
}

function outputArgs(args, usage) {
  if (args.length !== 3 || args[1] !== "--out" || !args[2] || args[2].startsWith("--"))
    throw new Error(usage)
  return [args[0], args[2]]
}

async function freshFolder(value) {
  if (value.split(/[\\/]/).includes("..")) throw new Error("--out expects a fresh folder without parent traversal")
  const out = localPath(value)
  const parent = path.dirname(out)
  if (await realpath(parent) !== parent) throw new Error("--out expects a regular parent directory")
  await mkdir(out, { mode: 0o700 })
  return out
}

async function copyTemplate(source, out, prefix = "") {
  const files = []
  for (const entry of (await readdir(source, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const origin = path.join(source, entry.name)
    const target = path.join(out, entry.name)
    const relative = prefix + entry.name
    if (entry.isDirectory()) {
      await mkdir(target)
      files.push(...await copyTemplate(origin, target, relative + "/"))
    } else if (entry.isFile()) {
      await copyFile(origin, target, constants.COPYFILE_EXCL)
      files.push(relative)
    } else {
      throw new Error(`Invalid template entry: ${relative}`)
    }
  }
  return files
}

async function newProject(args) {
  const [template, folder] = outputArgs(args, "Usage: blood new app|film --out NEW_FOLDER")
  if (!["app", "film"].includes(template)) throw new Error("Choose the app or film template")
  const source = path.join(templates, template)
  if (await realpath(source) !== source) throw new Error("Template folder cannot be a symbolic link")
  const out = await freshFolder(folder)
  try {
    return { ok: true, action: "new", template, out, files: await copyTemplate(source, out) }
  } catch (error) {
    await rm(out, { recursive: true, force: true })
    throw error
  }
}

async function compiler(action, args) {
  if (args.length !== 2 || args[0] !== "--trusted-project" || args[1].startsWith("--"))
    throw new Error(`Usage: blood ${action} --trusted-project DIRECTORY`)
  const project = localPath(args[1])
  if (!(await lstat(project)).isDirectory() || await realpath(project) !== project)
    throw new Error("--trusted-project requires a regular Blood project directory")
  const manifests = await Promise.all(["package.blood", "workspace.blood"].map(async (name) => {
    try { return (await lstat(path.join(project, name))).isFile() }
    catch (error) {
      if (error.code !== "ENOENT") throw error
      return false
    }
  }))
  if (!manifests.some(Boolean)) throw new Error("Expected package.blood or workspace.blood in --trusted-project")
  const binary = await tool("blood")
  const scratch = await mkdtemp(path.join(os.tmpdir(), "clanker-blood-compiler-"))
  try {
    const result = await run(binary, ["--db", path.join(scratch, "store"), "--frozen", "--no-color", action], {
      cwd: project,
      env: { ...process.env, BLOOD_DAEMON: "0" },
    })
    return { ok: result.status === 0, action, project, ...result }
  } finally { await rm(scratch, { recursive: true, force: true }) }
}

function object(value) {
  return value && typeof value === "object" && !Array.isArray(value)
}

function externalReference(value) {
  if (Array.isArray(value)) return value.some(externalReference)
  if (!object(value)) return false
  return Object.entries(value).some(([key, item]) =>
    (["file", "filename", "path", "pattern", "pin", "uri", "url"].includes(key) && item != null) ||
    (key === "font" && item != null && !["system", "mono", "tabular"].includes(item)) ||
    externalReference(item))
}

async function staticProject(input) {
  const source = await lstat(input)
  if (path.extname(input).toLowerCase() !== ".json" || !source.isFile() ||
      source.size > 16 * 1024 * 1024 || await realpath(input) !== input)
    throw new Error("Render expects a regular local Bloodshot JSON file under 16 MiB")
  const content = await readFile(input, "utf8")
  const project = JSON.parse(content)
  if (project?.version !== 1 || !object(project.media) || !Array.isArray(project.clips) ||
      Object.keys(project).some((key) => !projectFields.has(key)) ||
      Object.values(project.media).some((source) => !object(source) || !generatorTypes.has(source.type)) ||
      externalReference(project))
    throw new Error("Render expects a static Bloodshot project with only generators and built-in fonts")
  return content
}

async function renderProject(args) {
  const [source, folder] = outputArgs(args, "Usage: blood render PROJECT.json --out NEW_FOLDER")
  const project = localPath(source)
  const document = await staticProject(project)
  const binary = await tool("bloodshot")
  const out = await freshFolder(folder)
  const report = path.join(out, "report.json")
  const video = path.join(out, "render.mp4")
  const scratch = await mkdtemp(path.join(os.tmpdir(), "clanker-blood-render-"))
  try {
    const input = path.join(scratch, "project.json")
    await writeFile(input, document, { flag: "wx" })
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("BLOODSHOT_")))
    const result = await run(binary, ["project", "render", input, "--no-audio", "-o", video], { cwd: scratch, env })
    let ok = false
    if (result.status === 0) {
      try {
        const output = await lstat(video)
        ok = output.isFile() && output.size > 0
      } catch (error) {
        if (error.code !== "ENOENT") throw error
      }
    }
    const summary = { ok, action: "render", project, out, report, status: result.status, ...(ok ? { video } : {}) }
    await writeFile(report, JSON.stringify({ ...summary, stdout: result.stdout, stderr: result.stderr }, null, 2) + "\n", { flag: "wx" })
    return summary
  } finally { await rm(scratch, { recursive: true, force: true }) }
}

export async function bloodCommand(args = []) {
  const [action, ...rest] = args
  if (!action || ["help", "--help", "-h"].includes(action)) return help
  if (action === "status") {
    if (rest.length) throw new Error("Usage: blood status")
    const [blood, bloodshot] = await Promise.all([version("blood"), version("bloodshot")])
    return { ok: blood.available && bloodshot.available, blood, bloodshot }
  }
  if (action === "new") return newProject(rest)
  if (action === "render") return renderProject(rest)
  if (compilerActions.has(action)) return compiler(action, rest)
  if (mediaActions.has(action)) return mediaJob(action, rest)
  throw new Error(`Unknown Blood Studio command: ${action}`)
}
