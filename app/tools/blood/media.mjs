import { clankerEnv } from "../env.mjs"
import { execFile } from "node:child_process"
import { constants } from "node:fs"
import { access, copyFile, lstat, mkdir, mkdtemp, open, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { promisify } from "node:util"

const execute = promisify(execFile)
const imageFile = /\.(?:png|jpe?g|exr)$/i
const pictureFile = /\.(?:png|jpe?g)$/i
const timeMedia = /\.(?:mp4|mov|m4v|mkv|webm|wav|m4a|flac|mp3)$/i
const wavFile = /\.wav$/i
const mediaFile = /\.(?:png|jpe?g|exr|mp4|mov|m4v|mkv|webm|wav|m4a|flac|mp3)$/i
const mediaOptions = {
  probe: [],
  landmarks: ["fps", "from", "to"],
  compare: [],
  qa: ["fps"],
  validate: [],
  package: ["max-bytes"],
  "verify-package": [],
}

function parseArgs(action, args) {
  if (!Object.hasOwn(mediaOptions, action)) throw new Error(`Unknown Bloodshot media action: ${action}`)
  const files = []
  const flags = {}
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (!arg.startsWith("--")) {
      files.push(arg)
      continue
    }
    const option = arg.slice(2)
    if (option !== "out" && !mediaOptions[action].includes(option)) throw new Error(`Unsupported option for ${action}: ${arg}`)
    const value = args[++i]
    if (!value || value.startsWith("--") || Object.hasOwn(flags, option)) throw new Error(`Expected one value for ${arg}`)
    flags[option] = value
  }
  if (files.length !== (action === "compare" ? 2 : 1) || !flags.out)
    throw new Error(`Usage: ${action} ${action === "compare" ? "REFERENCE CANDIDATE" : "INPUT"} --out NEW_FOLDER`)
  if (flags.fps) {
    const match = flags.fps.match(/^(\d+)(?:\/(\d+))?$/)
    const rate = match && Number(match[1]) / Number(match[2] ?? 1)
    if (!match || !Number.isSafeInteger(Number(match[1])) || Number(match[2] ?? 1) > 1_000_000 ||
        !Number.isFinite(rate) || rate < 1 || rate > 240) throw new Error("--fps expects 1–240 or a rational such as 30000/1001")
  }
  for (const option of ["from", "to"]) {
    if (flags[option] && !/^(?:f?\d{1,9}|\d{1,9}(?:\.\d{1,6})?s)$/.test(flags[option]))
      throw new Error(`--${option} expects a frame like f120 or seconds like 4.5s`)
  }
  if (flags["max-bytes"] && (!/^\d+$/.test(flags["max-bytes"]) ||
    !Number.isSafeInteger(Number(flags["max-bytes"])) || Number(flags["max-bytes"]) < 1))
    throw new Error("--max-bytes expects a positive integer")
  return { files, flags }
}

async function installedBloodshot() {
  const name = process.platform === "win32" ? "bloodshot.exe" : "bloodshot"
  const override = clankerEnv("BLOODSHOT")
  const candidates = override ? [path.resolve(override)] : [
    ...(process.env.PATH ?? "").split(path.delimiter).filter(Boolean).map((dir) => path.resolve(dir, name)),
    path.join(os.homedir(), ".local", "bin", name),
  ]
  for (const candidate of candidates) {
    try {
      await access(candidate, constants.X_OK)
      if ((await lstat(await realpath(candidate))).isFile()) return candidate
    } catch (error) {
      if (!["ENOENT", "EACCES", "ENOTDIR"].includes(error.code)) throw error
    }
  }
  throw new Error("Bloodshot executable unavailable. Set CLANKER_BLOODSHOT to its installed path.")
}

function localPath(value) {
  if (!value || /^[\\/]{2}|[\x00-\x1f\x7f]/.test(value) ||
      !path.isAbsolute(value) && /^[a-z][a-z\d+.-]*:/i.test(value))
    throw new Error(`Expected a local path: ${value}`)
  return path.resolve(value)
}

function portablePath(value) {
  if (typeof value !== "string" || !value || /[:\\\x00-\x1f\x7f]/.test(value) ||
      value.split("/").some((part) => !part || part === ".."))
    throw new Error(`Expected a project-relative asset path: ${value}`)
  return path.posix.normalize(value)
}

async function mediaHeader(file) {
  const handle = await open(file, "r")
  const data = Buffer.alloc(16)
  try {
    await handle.read(data)
  } finally { await handle.close() }
  const four = (offset = 0) => data.toString("ascii", offset, offset + 4)
  const ext = path.extname(file).toLowerCase()
  switch (ext) {
    case ".png": return data.subarray(0, 8).toString("hex") === "89504e470d0a1a0a"
    case ".jpg":
    case ".jpeg": return data.subarray(0, 3).toString("hex") === "ffd8ff"
    case ".exr": return data.readUInt32LE() === 20000630
    case ".wav": return ["RIFF", "RF64", "RIFX"].includes(four()) && four(8) === "WAVE"
    case ".flac": return four() === "fLaC"
    case ".mp3": return data.subarray(0, 3).toString("ascii") === "ID3" || data[0] === 255 && (data[1] & 224) === 224
    case ".mp4":
    case ".m4a":
    case ".m4v":
    case ".mov": return ["ftyp", "moov", "mdat", "free", "wide", "skip"].includes(four(4))
    case ".mkv":
    case ".webm": return data.readUInt32BE() === 0x1a45dfa3
    default: return false
  }
}

async function stageFile(source, target, type) {
  const entry = await lstat(source)
  if (!entry.isFile() || await realpath(source) !== source) throw new Error(`Expected a regular local file: ${source}`)
  if (type && !type.test(source)) throw new Error(`Unsupported media file: ${source}`)
  await mkdir(path.dirname(target), { recursive: true })
  await copyFile(source, target, constants.COPYFILE_FICLONE | constants.COPYFILE_EXCL)
  if (type && !await mediaHeader(target)) throw new Error(`Mismatched media file: ${source}`)
}

const generators = new Set(["adjustment", "gradient", "glyph", "particles", "path", "solid", "text"])
async function stageProject(file, scratch) {
  if (path.extname(file).toLowerCase() !== ".json") throw new Error("Expected a Bloodshot JSON project")
  const source = path.join(scratch, "project.json")
  await stageFile(file, source)
  if ((await lstat(source)).size > 16 * 1024 * 1024) throw new Error("Project JSON exceeds 16 MiB")
  const project = JSON.parse(await readFile(source, "utf8"))
  if (project?.version !== 1 || !project.media || typeof project.media !== "object" || Array.isArray(project.media))
    throw new Error("Expected a version 1 Bloodshot JSON project with a media map")
  const copied = new Set()
  async function asset(value, type) {
    const relative = portablePath(value)
    if (copied.has(relative)) return
    await stageFile(path.join(path.dirname(file), relative), path.join(scratch, relative), type)
    copied.add(relative)
  }
  for (const entry of Object.values(project.media)) {
    if (typeof entry === "string") {
      if (path.extname(entry).toLowerCase() === ".cube") await asset(entry)
      else await asset(entry, mediaFile)
    } else {
      if (!entry || !generators.has(entry.type)) throw new Error("Use a flat project with local media and generators")
      if (entry.font && !["system", "mono", "tabular"].includes(entry.font)) {
        if (typeof entry.font !== "string" || !/\.(?:ttf|otf)$/i.test(entry.font)) throw new Error("Use a built-in font or a local TTF/OTF file")
        await asset(entry.font)
      }
    }
  }
  return source
}

async function stagePackage(root, target) {
  if (!(await lstat(root)).isDirectory() || await realpath(root) !== root) throw new Error("Expected an ordinary Bloodshot package folder")
  await mkdir(target)
  const directories = [""]
  let entries = 0
  while (directories.length) {
    const folder = directories.pop()
    for (const entry of await readdir(path.join(root, folder), { withFileTypes: true })) {
      if (++entries > 8192) throw new Error("Package contains too many entries")
      const relative = path.join(folder, entry.name)
      const location = path.join(target, relative)
      if (entry.isDirectory()) {
        await mkdir(location)
        directories.push(relative)
      } else {
        await stageFile(path.join(root, relative), location)
      }
    }
  }
}

async function commandFor(action, files, flags, scratch, out) {
  const input = files[0]
  const stage = async (file, label, type) => {
    const filename = path.join(scratch, label + path.extname(file).toLowerCase())
    await stageFile(file, filename, type)
    return filename
  }
  switch (action) {
    case "probe":
      if (imageFile.test(input)) return ["image", "probe", await stage(input, "input", imageFile), "--json"]
      return ["project", "probe", await stage(input, "input", timeMedia)]
    case "landmarks":
      return ["project", "landmarks", await stage(input, "input", timeMedia), "--rate", flags.fps ?? "60",
        ...["from", "to"].flatMap((key) => flags[key] ? ["--" + key, flags[key]] : [])]
    case "compare":
      return ["measure", "compare", await stage(input, "reference", imageFile),
        await stage(files[1], "candidate", imageFile), "--out", path.join(out, "comparison"), "--grid", "--heatmap", "--json"]
    case "qa": {
      if (wavFile.test(input)) {
        if (flags.fps) throw new Error("--fps applies to a frame folder")
        return ["qa", "--audio", await stage(input, "input", wavFile), "--json"]
      }
      if (!(await lstat(input)).isDirectory() || await realpath(input) !== input)
        throw new Error("QA expects a PNG/JPEG frame folder or a WAV file")
      const frames = path.join(scratch, "frames")
      const candidates = (await readdir(input)).filter((name) => pictureFile.test(name)).sort()
      if (!candidates.length) throw new Error("QA frame folder contains no PNG/JPEG files")
      for (const name of candidates) await stageFile(path.join(input, name), path.join(frames, name), pictureFile)
      const [numerator, denominator = "1"] = (flags.fps ?? "60").split("/")
      return ["qa", "--frames", frames, "--fps", String(Number(numerator) / Number(denominator)), "--json"]
    }
    case "validate":
      return ["project", "validate", await stageProject(input, scratch)]
    case "package":
      return ["project", "package", await stageProject(input, scratch), "-o", path.join(out, "package"),
        ...(flags["max-bytes"] ? ["--max-bytes", flags["max-bytes"]] : [])]
    case "verify-package": {
      const bundle = path.join(scratch, "package")
      await stagePackage(input, bundle)
      return ["project", "verify-package", bundle]
    }
  }
}

function reportResult(action, report, out, data, status) {
  const ok = status === 0 && data.ok !== false && data.passed !== false
  return {
    ok, action, report, status,
    ...(action === "qa" && typeof data.passed === "boolean" ? { passed: data.passed } : {}),
    ...(action === "verify-package" && typeof data.verified === "boolean" ? { verified: data.verified } : {}),
    ...(action === "compare" && ok ? { comparison: path.join(out, "comparison", "compare.png"), mae: data.mae } : {}),
    ...(action === "package" && ok ? { project: path.join(out, "package", "project.json"), manifest: path.join(out, "package", "manifest.json") } : {}),
    ...(!ok && typeof data.message === "string" ? { message: data.message } : {}),
  }
}

export async function mediaJob(action, args) {
  const { files, flags } = parseArgs(action, args)
  const bloodshot = await installedBloodshot()
  const requested = localPath(flags.out)
  const out = path.join(await realpath(path.dirname(requested)), path.basename(requested))
  const inputs = files.map(localPath)
  const scratch = await mkdtemp(path.join(os.tmpdir(), "clanker-blood-media-"))
  try {
    const command = await commandFor(action, inputs, flags, scratch, out)
    await mkdir(out)
    const report = path.join(out, "report.json")
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("BLOODSHOT_")))
    let status = 0, stdout, stderr
    try {
      ({ stdout, stderr } = await execute(bloodshot, command, { cwd: scratch, env, maxBuffer: 8 * 1024 * 1024 }))
    } catch (error) {
      if (!Number.isInteger(error.code)) throw error
      status = error.code
      stdout = error.stdout ?? ""
      stderr = error.stderr ?? error.message
    }
    let data
    try {
      data = JSON.parse(stdout)
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Expected a JSON report object")
    }
    catch {
      data = { ok: false, message: stderr.trim() || stdout.trim() || "Bloodshot returned no JSON report" }
    }
    const result = reportResult(action, report, out, data, status)
    await writeFile(report, JSON.stringify({ ...result, inputs, data, ...(stderr.trim() ? { stderr: stderr.trim() } : {}) }, null, 2) + "\n", { flag: "wx" })
    return result
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
}
