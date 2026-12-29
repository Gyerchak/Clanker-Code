import { execFile } from "node:child_process"
import { createHash } from "node:crypto"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { promisify } from "node:util"

export const trashCategories = [
  ["cache", "Caches", "Recognized cache files"],
  ["temporary", "Temporary files", "Scratch files with temporary extensions"],
  ["logs", "Logs", "Diagnostic and rotated logs"],
  ["dumps", "Crash dumps", "Crash and diagnostic dumps"],
  ["backups", "Backup copies", "Old editor and backup copies"],
  ["images", "Images", "Photos and raster images"],
  ["videos", "Videos", "Video and screen recordings"],
  ["audio", "Audio", "Audio files and recordings"],
  ["documents", "Documents", "Text, PDFs and office documents"],
  ["archives", "Archives", "Data archives and compressed files"],
  ["other", "Other media", "Subtitles and 3D exports"],
].map(([id, label, description]) => ({ id, label, description }))

const categories = new Map()
for (const [category, extensions] of Object.entries({
  cache: "cache tmpcache",
  temporary: "tmp temp",
  logs: "log",
  dumps: "dmp dump mdmp crash",
  backups: "bak old orig",
  images: "png jpg jpeg webp heic avif gif bmp tif tiff",
  videos: "mp4 mov mkv webm avi m4v mpg mpeg",
  audio: "flac wav mp3 aac ogg opus m4a aiff",
  documents: "txt pdf rtf doc docx xls xlsx ppt pptx odt ods odp csv",
  archives: "zip tar rar 7z gz bz2 xz zst tgz",
  other: "srt vtt ass glb stl",
})) {
  for (const ext of extensions.split(" ")) categories.set(ext, category)
}

// No catch-all for unknown formats, executables, source, installers or state.
const protectedName = new RegExp([
  "credentials?|auth|oauth|secrets?|seeds?|ssh|gpg|id_rsa|id_ed25519|keystore|passphrase|private|passwords?",
  "keys?|tokens?|wallet|cookies?|accounts?|configs?|settings|preferences|profiles?|bookmarks|prompts?|drafts?",
  "chats?|messages?|patches|sessions?|history|transcripts?|conversations?|memory|usage|database|registry",
  "manifest|lock|active|current|running|setup|install(?:er|ation)?s?|uninstall(?:er)?|packages?|node_modules|bower_components|deps",
  "dependencies|site-packages|steamapps|steam|snap|flatpak|opt|usr|etc|var|sbin|boot|root|dev|proc|sys",
  "recycle|vendor|plugins?|harnesses|providers?|models?|skills?|tools|scripts|bin|lib|lib64|src|source|drivers?|sdk|firmware|runtime",
  "build|dist|target|venv|projekt|projects?|repos?|repositories|workspaces?|knowladge|appdata|applications",
  "library|program files|programdata|windows|system|recovery|lost[+]found|trash|readme|license|changelog",
].map(group => "(?:^|[ ._-])(?:" + group + ")(?:$|[ ._-])").join("|"), "i")
const unsafeSuffix = new Set([
  "deb rpm pkg msu cab vhd vhdx xpi vsix gem crate nupkg apk app appimage exe msi msix dmg iso dll so",
  "jar whl pacman flatpak snap run sh py js jsx ts tsx c cpp h hpp rs go java rb php sql css html xml md",
  "msixbundle msp mst appx appxbundle ipa apkx debuginfo pypi pkgbuild nupkg nupack crx bat ps1 vbs com",
  "json jsonl yaml yml toml ini env pem db sqlite sqlite3 lock part crdownload download",
].join(" ").split(" "))
const markers = [
  ".hg", ".svn", ".keep", ".lock", "package.json", "Cargo.toml", "go.mod", "pyproject.toml",
  "CMakeLists.txt", "Makefile", "pom.xml", "build.gradle", "composer.json", "Gemfile", "requirements.txt", "setup.py",
]
const scratch = /^(?:cache|caches|thumbnails|tmp|temp|temporary|scratch)$/i
const day = 86_400_000

function protectedEntry(name, directory) {
  return /^[.$~]/.test(name) || /[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/.test(name)
    || protectedName.test(name) || /(?:^|[-_. ])(?:x86_64|linux|win32|win64|darwin|aarch64|amd64|arm64|portable|appimage|binaries)(?:[-_. ]|$)/i.test(name)
    || name.toLowerCase().split(".").slice(1).some(part => unsafeSuffix.has(part)) || (directory && /\.(?:bundle|framework|git)$/i.test(name))
}

function classify(file) {
  const name = path.basename(file).toLowerCase()
  const rotated = /\.log\.\d+(?:\.gz)?$/.test(name)
  const category = rotated ? "logs" : categories.get(path.extname(name).slice(1))
  return { category, rotated }
}

function confidenceFor(file, root, age, category, rotated) {
  const parent = path.basename(path.dirname(file))
  const generated = (category === "cache" || category === "temporary") && scratch.test(parent)
    || rotated && /^logs?$/i.test(parent)
  return generated && age >= 7 && ["clanker", "box", "drive"].includes(root.kind) && process.platform === "linux"
    ? "high" : "review"
}

async function linuxMounts() {
  const data = await fs.readFile("/proc/self/mountinfo", "utf8")
  return data.trim().split("\n").map(line => {
    const [fields, source] = line.split(" - ")
    const [, , , , mount, options] = fields.split(" ")
    return {
      path: mount.replace(/\\([0-7]{3})/g, (_, code) => String.fromCharCode(parseInt(code, 8))),
      local: source.split(" ")[1].startsWith("/dev/") && options.split(",").includes("rw"),
    }
  })
}

export async function discoverDrives({ home = os.homedir(), platform = process.platform } = {}) {
  const drives = [{ id: "home", label: "System drive (home folder only)", path: home }]
  let paths = []
  if (platform === "linux") {
    paths = (await linuxMounts()).filter(m => m.local && /^\/(?:mnt|media|run\/media|data|volumes|drive)(?:\/|$)/i.test(m.path)).map(m => m.path)
  } else if (platform === "darwin") {
    const { stdout } = await promisify(execFile)("/sbin/mount", [], { timeout: 5000 })
    paths = stdout.split("\n").flatMap(line => {
      const match = /^\/dev\/\S+ on (\/Volumes\/.+) \((.+)\)$/.exec(line)
      return match && !match[2].includes("read-only") ? [match[1]] : []
    })
  } else if (platform === "win32") {
    const query = "Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DriveType -in 2,3 -and $_.DeviceID -ne $env:SystemDrive } | ForEach-Object { $_.DeviceID }"
    const { stdout } = await promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", query], { timeout: 5000 })
    paths = stdout.split(/\s+/).filter(p => /^[A-Z]:$/i.test(p)).map(p => p + "\\")
  }
  for (const file of new Set(paths)) {
    if (file !== home && !/[\x00-\x1f\x7f]/.test(file)) drives.push({ id: "drive-" + fingerprint(file), path: file, label: file })
  }
  return drives
}

function fingerprint(value) {
  return createHash("sha256").update(value).digest("hex").slice(0, 24)
}

function inside(base, file) {
  const rel = path.relative(base, file)
  return rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel)
}

// Linux exposes open paths without opening file contents. Processes and
// descriptors can disappear between reads. Never collect paths outside scope.
async function openFiles(roots, signal) {
  const open = new Set()
  if (process.platform !== "linux") return open
  let remaining = 100_000
  for await (const proc of await fs.opendir("/proc")) {
    signal?.throwIfAborted()
    if (!/^\d+$/.test(proc.name)) continue
    const base = "/proc/" + proc.name
    try {
      if ((await fs.lstat(base)).uid !== process.getuid()) continue
      for await (const descriptor of await fs.opendir(base + "/fd")) {
        signal?.throwIfAborted()
        if (--remaining < 0) throw new Error("Open file check exceeded its limit")
        const file = await fs.readlink(base + "/fd/" + descriptor.name).catch(() => "")
        if (file.startsWith("/") && roots.some(r => inside(r.path, file))) open.add(file)
      }
    } catch (error) {
      if (!["ENOENT", "EACCES", "EPERM", "ESRCH"].includes(error.code)) throw error
    }
  }
  return open
}

async function exists(file) {
  try {
    await fs.lstat(file)
    return true
  } catch (error) {
    if (error.code === "ENOENT") return false
    throw error
  }
}

async function safeDirectory(dir, root, context) {
  if (dir !== root.path && (protectedEntry(path.basename(dir), true) || context.mounts.has(dir))) return false
  if (root.exclude?.some(p => inside(p, dir)) || context.exclude.some(p => inside(p, dir))) return false
  const stat = await fs.lstat(dir)
  if (!stat.isDirectory() || (dir !== root.path && stat.dev !== context.dev) || await fs.realpath(dir) !== dir) return false
  if (dir===root.path && root.dev != null && (root.dev!==stat.dev || root.ino!==stat.ino)) return false
  if (root.kind === "drive") {
    const box = path.join(dir, "box")
    if (await exists(box) && (await fs.lstat(box)).isDirectory() && await exists(path.join(box, "id"))) return false
  }
  const git = path.join(dir, ".git")
  if (await exists(git)) {
    // A box may have an empty .git sentinel. Never descend into repositories.
    if (dir !== root.path || root.kind !== "box" || !(await fs.lstat(git)).isDirectory()) return false
    for await (const entry of await fs.opendir(git)) return false
  }
  if ((await Promise.all(markers.map(marker => exists(path.join(dir, marker))))).some(Boolean)) return false
  return stat
}

async function candidate(file, root, context) {
  const name = path.basename(file)
  if (protectedEntry(name, false) || (root.kind === "clanker" && name === "log.txt") || context.open.has(file) || context.mounts.has(file)
    || root.exclude?.some(p => inside(p, file)) || context.exclude.some(p => inside(p, file))) return
  const { category, rotated } = classify(file)
  if (!category || (context.selected && !context.selected.has(category))) return
  const stat = await fs.lstat(file)
  if (!stat.isFile() || stat.nlink !== 1 || stat.dev !== context.dev || stat.mtimeMs > context.now
    || (process.platform !== "win32" && ((stat.mode & 0o111) || stat.uid !== process.getuid()))) return
  const age = Math.floor((context.now - stat.mtimeMs) / day)
  if (age < context.minDays || age > context.maxDays || await exists(file + ".lock")) return
  const confidence = confidenceFor(file, root, age, category, rotated)
  const reason = confidence === "high" ? "Scratch or rotated log file, at least 7 days old" : "File type match only. Review before moving."
  const { dev, ino, ctimeMs, mtimeMs, size } = stat
  return {
    id: fingerprint(JSON.stringify([root.id, file, dev, ino, ctimeMs, mtimeMs, size])),
    path: file, rootId: root.id, dev, ino, ctimeMs, mtimeMs, size, category, confidence, reason,
  }
}

async function metadata(roots, signal) {
  signal?.throwIfAborted()
  const mounts = process.platform === "linux" ? (await linuxMounts()).map(m => m.path) : []
  return { mounts: new Set(mounts), open: await openFiles(roots, signal) }
}

export async function scanCandidates({
  roots, categories, minDays = null, maxDays = null, signal, now = Date.now(),
  exclude = [], maxEntries = 20_000, maxItems = 400,
}) {
  if ([minDays, maxDays].some(n => n !== null && (!Number.isSafeInteger(n) || n < 0))
    || (minDays ?? 0) > (maxDays ?? Infinity)) throw new RangeError("Invalid modified age range")
  const selected = new Set(categories)
  const result = { items: [], skipped: 0, truncated: false, visited: 0 }
  if (!roots.length || !selected.size) return result
  const seen = new Set()
  const context = { ...await metadata(roots, signal), exclude, selected, now, minDays: minDays ?? 0, maxDays: maxDays ?? Infinity }

  let entryLimit, itemLimit
  async function visit(dir, root, depth) {
    signal?.throwIfAborted()
    if (depth > 48) {
      result.truncated = true
      return
    }
    try {
      const stat = await safeDirectory(dir, root, context)
      if (!stat) {
        result.skipped++
        return
      }
      if (!depth) context.dev = stat.dev
      for await (const entry of await fs.opendir(dir)) {
        signal?.throwIfAborted()
        if (result.visited >= entryLimit || result.items.length >= itemLimit) {
          result.truncated = true
          return
        }
        result.visited++
        const file = path.join(dir, entry.name)
        if (entry.isDirectory()) await visit(file, root, depth + 1)
        else if (entry.isFile() && !seen.has(file)) {
          try {
            const item = await candidate(file, root, context)
            if (item) {
              seen.add(file)
              result.items.push(item)
            } else result.skipped++
          } catch {
            result.skipped++
          }
        } else result.skipped++
      }
    } catch {
      signal?.throwIfAborted()
      result.skipped++
    }
  }

  // Reserve capacity for later locations and roll unused capacity forward.
  const targets = [...new Map(roots.map(root => [root.path, root])).values()]
  for (const [index, root] of targets.entries()) {
    const remaining = targets.length - index
    entryLimit = result.visited + Math.ceil((maxEntries - result.visited) / remaining)
    itemLimit = result.items.length + Math.ceil((maxItems - result.items.length) / remaining)
    if (!path.isAbsolute(root.path) || root.path === "/") result.skipped++
    else await visit(root.path, root, 0)
  }
  signal?.throwIfAborted()
  return result
}

// Refresh the process and mount snapshot once per confirmed batch. Check the
// actual path, directory markers, exclusions and identity immediately per file.
export async function prepareRecheck(roots, signal) {
  const snapshot = await metadata(roots, signal)
  return async (item, root) => {
    signal?.throwIfAborted()
    const authorized = roots.find(r => r.id === root?.id && r.path === root.path)
    if (!authorized) return false
    const ok = await verify(item, authorized, snapshot)
    signal?.throwIfAborted()
    return ok
  }
}

export async function recheckCandidate(item, root) {
  const check = await prepareRecheck([root])
  return check(item, root)
}

async function verify(item, root, snapshot) {
  try {
    if (item.rootId !== root.id || !inside(root.path, item.path) || path.resolve(item.path) !== item.path
      || root.path === "/" || root.path === item.path) return false
    const context = { ...snapshot, exclude: [], now: Date.now(), minDays: 0, maxDays: Infinity }
    let dir = root.path
    const stat = await safeDirectory(dir, root, context)
    if (!stat) return false
    context.dev = stat.dev
    for (const part of path.relative(root.path, item.path).split(path.sep).slice(0, -1)) {
      dir = path.join(dir, part)
      if (!await safeDirectory(dir, root, context)) return false
    }
    const current = await candidate(item.path, root, context)
    return !!current && ["id", "category", "size", "mtimeMs", "ctimeMs", "dev", "ino"].every(k => current[k] === item[k])
      && (item.confidence !== "high" || current.confidence === "high")
  } catch {
    return false
  }
}
