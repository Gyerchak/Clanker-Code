import { clankerEnv } from "./environment.js"
import { storageDirectory } from "./storage.js"
import { randomUUID } from "node:crypto"
import {
  constants, lstatSync, mkdirSync, mkdtempSync, opendirSync, readFileSync, readdirSync, realpathSync, renameSync,
  rmdirSync, unlinkSync, writeFileSync,
} from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

const idPattern = /^[a-f0-9]{32}$/
const user = process.getuid?.()
const lockWait = new Int32Array(new SharedArrayBuffer(4))
const idFile = (dir) => path.join(dir, "box", "id")
const newId = () => randomUUID().replaceAll("-", "")
const stat = (file) => lstatSync(file, { throwIfNoEntry: false })
const privateDirectory = (info) => info?.isDirectory() && (user === undefined || (info.uid === user && !(info.mode & 0o022)))
const regular = (info) => info?.isFile() && info.nlink === 1 && (user === undefined || info.uid === user)

export function boxRegistryDir() {
  const state = clankerEnv("SHARED_STATE") || storageDirectory(process.env.XDG_STATE_HOME || path.join(os.homedir(), ".local", "state"))
  return path.resolve(state, "boxes")
}

function boxFolder(candidate) {
  const dir = realpathSync(candidate)
  if (!privateDirectory(stat(dir)) || !privateDirectory(stat(path.join(dir, "box"))) ||
      !privateDirectory(stat(path.join(dir, "box", "scripts"))) ||
      !["clanker-box.sh","ccode-box.sh","acode-box.sh"].some(file=>regular(stat(path.join(dir, "box", "scripts", file))))) {
    throw new Error(`Expected a Clanker-Box at ${dir}`)
  }
  return dir
}

function smallFile(file, limit) {
  const info = stat(file)
  if (!info) return undefined
  if (!regular(info) || info.size > limit) throw new Error(`Unexpected file at ${file}`)
  return readFileSync(file, { encoding: "utf8", flag: constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) })
}

function readId(dir) {
  const id = smallFile(idFile(dir), 64)?.trim()
  if (id !== undefined && !idPattern.test(id)) throw new Error(`Invalid box ID at ${idFile(dir)}`)
  return id
}

function readEntry(id) {
  if (!idPattern.test(id ?? "")) return undefined
  const registry = boxRegistryDir()
  if (!privateDirectory(stat(registry))) return undefined
  const text = smallFile(path.join(registry, id + ".json"), 131072)
  if (text === undefined) return undefined
  const entry = JSON.parse(text)
  if (entry?.id !== id || !path.isAbsolute(entry.dir ?? "") ||
      !Number.isSafeInteger(entry.dev) || !Number.isSafeInteger(entry.ino)) return undefined
  entry.aliases = Array.isArray(entry.aliases) ? entry.aliases.filter(item => typeof item === "string" && path.isAbsolute(item)).slice(0, 24) : []
  return entry
}

function findFolder(entry) {
  try {
    const dir = boxFolder(entry.dir)
    return readId(dir) === entry.id ? dir : undefined
  } catch { return undefined }
}

// Directory identity survives a same-filesystem rename. Only look in the old
// parent and only when its saved path disappeared. This lookup never writes.
function findRenamedFolder(entry) {
  let siblings
  try {
    if (stat(entry.dir)) return undefined
    const parent = path.dirname(entry.dir)
    if (realpathSync(parent) !== parent) return undefined
    siblings = opendirSync(parent)
    for (let count = 0; count < 256; count++) {
      const sibling = siblings.readSync()
      if (!sibling) break
      if (!sibling.isDirectory()) continue
      const candidate = path.join(parent, sibling.name)
      const info = stat(candidate)
      if (info?.dev === entry.dev && info.ino === entry.ino && boxFolder(candidate) === candidate && readId(candidate) === entry.id) return candidate
    }
  } catch { return undefined }
  finally { siblings?.closeSync() }
  return undefined
}

function removeEmpty(dir) {
  try { rmdirSync(dir) } catch {}
}

// Serialize registration across launchers, including the first launch of an old box.
// A PID marker is already present when a lock directory is published.
function locked(registry, run) {
  mkdirSync(registry, { recursive: true, mode: 0o700 })
  if (!privateDirectory(stat(registry))) throw new Error("Box registry directory must be owned and writable only by you")
  const lock = path.join(registry, ".register")
  const pending = mkdtempSync(path.join(registry, ".pending-"))
  const owner = `${process.pid}-${pending.slice(-6)}`
  const pendingMarker = path.join(pending, owner)
  try {
    writeFileSync(pendingMarker, "", { flag: "wx", mode: 0o600 })
    const until = performance.now() + 2000
    while (true) {
      const current = stat(lock)
      if (!current) {
        try {
          renameSync(pending, lock)
          break
        } catch (error) {
          if (!["EEXIST", "ENOTEMPTY", "EPERM", "EACCES"].includes(error.code)) throw error
        }
      } else {
        if (!privateDirectory(current)) throw new Error("Unexpected box registry lock")
        let names
        try { names = readdirSync(lock) } catch (error) {
          if (error.code !== "ENOENT") throw error
          names = []
        }
        const stale = names.length === 1 && /^(\d+)-[A-Za-z0-9]{6}$/.exec(names[0])
        if (stale && Number(stale[1]) > 0) {
          try { process.kill(Number(stale[1]), 0) } catch (error) {
            if (error.code === "ESRCH") {
              const marker = path.join(lock, stale[0])
              if (regular(stat(marker))) {
                try { unlinkSync(marker) } catch (cause) { if (cause.code !== "ENOENT") throw cause }
              }
              removeEmpty(lock)
            }
          }
        } else if (names.length === 0) removeEmpty(lock)
      }
      if (performance.now() >= until) throw new Error("Box registry is busy, try again")
      Atomics.wait(lockWait, 0, 0, 15)
    }
    try { return run() } finally {
      unlinkSync(path.join(lock, owner))
      removeEmpty(lock)
    }
  } finally {
    try { unlinkSync(pendingMarker) } catch {}
    removeEmpty(pending)
  }
}

function save(file, text, replace = true) {
  const temp = `${file}.tmp-${newId()}`
  try {
    writeFileSync(temp, text, { flag: "wx", mode: 0o600 })
    if (!replace) {
      // Only used inside the registration lock.
      if (stat(file)) throw new Error(`Box identity already exists at ${file}`)
    } else if (stat(file) && !regular(stat(file))) throw new Error(`Unexpected file at ${file}`)
    renameSync(temp, file)
  } finally {
    try { unlinkSync(temp) } catch {}
  }
}

function result(entry, dir = entry.dir) {
  const aliases = [...new Set([entry.dir, ...entry.aliases])].filter(old => old !== dir).slice(0, 24)
  return { id: entry.id, name: path.basename(dir), dir, aliases }
}

export function registerBox(candidate) {
  const dir = boxFolder(candidate)
  const registry = boxRegistryDir()
  return locked(registry, () => {
    const info = stat(dir)
    let id = readId(dir)
    let previous = id && readEntry(id)
    const located = previous && (findFolder(previous) ?? findRenamedFolder(previous))
    const sameFolder = previous && previous.dev === info.dev && previous.ino === info.ino
    if (!id || (located && located !== dir && !sameFolder)) {
      const replacing = !!id
      id = newId()
      save(idFile(dir), id + "\n", replacing)
      previous = undefined
    }
    const aliases = [...new Set([previous?.dir, ...(previous?.aliases ?? [])])]
      .filter((older) => typeof older === "string" && path.isAbsolute(older) && older !== dir).slice(0, 24)
    const next = { id, dir, dev: info.dev, ino: info.ino, aliases }
    const entry = path.join(registry, id + ".json")
    if (JSON.stringify(previous) !== JSON.stringify(next)) save(entry, JSON.stringify(next) + "\n")
    return result(next)
  })
}

/** Only an existing folder that still carries the registered identity can be launched. */
export function getBox(id) {
  try {
    const entry = readEntry(id)
    const dir = entry && (findFolder(entry) ?? findRenamedFolder(entry))
    const info = dir && stat(dir)
    return info && info.dev === entry.dev && info.ino === entry.ino ? result(entry, dir) : undefined
  } catch { return undefined }
}

export function listBoxes() {
  const registry = boxRegistryDir()
  if (!privateDirectory(stat(registry))) return []
  return readdirSync(registry).filter((file) => /^[a-f0-9]{32}\.json$/.test(file))
    .map((file) => getBox(file.slice(0, -5))).filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name) || a.dir.localeCompare(b.dir))
}

export function currentBox() {
  const root = clankerEnv("BOX_DIR")
  if (!root) return undefined
  try { return registerBox(root) } catch (error) {
    const relocated = clankerEnv("BOX_ID") && getBox(clankerEnv("BOX_ID"))
    if (error.code === "ENOENT" && relocated) return relocated
    throw error
  }
}

function relativeInside(root, target) {
  const relative = path.relative(root, target)
  return relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative) ? undefined : relative
}

/** Read-only ownership check for history kept in the current box state. */
export function boxHistoryScope(cwd) {
  if (!cwd || !clankerEnv("BOX_DIR") || !process.env.XDG_STATE_HOME) return undefined
  try {
    const root = boxFolder(clankerEnv("BOX_DIR"))
    if (path.resolve(process.env.XDG_STATE_HOME) !== path.join(root, "sessions", "state")) return undefined
    // Historical matches are only useful when this box owns its state files.
    for (const dir of ["sessions", "sessions/state", "sessions/state/clanker-code"]) {
      const info = stat(path.join(root, dir))
      if (info && !privateDirectory(info)) return undefined
    }
    const id = readId(root)
    if (clankerEnv("BOX_ID") && clankerEnv("BOX_ID") !== id) return undefined
    const box = getBox(id)
    if (box?.dir !== root) return undefined
    const current = realpathSync(cwd)
    const relative = relativeInside(root, current)
    if (relative === undefined) return undefined
    // A nested box has its own identity and must not inherit these aliases.
    for (let dir = current; dir !== root; dir = path.dirname(dir)) {
      if (["clanker-box.sh","ccode-box.sh","acode-box.sh"].some(file=>stat(path.join(dir, "box", "scripts", file)))) return undefined
    }
    const aliases = box.aliases.filter((previous) => {
      try { return !stat(previous) || realpathSync(previous) === root } catch { return false }
    })
    return { id, root, relative, aliases }
  } catch { return undefined }
}

export function boxHistoryDirs(cwd) {
  if (!cwd) return []
  const scope = boxHistoryScope(cwd)
  return [path.resolve(cwd), ...(scope?.aliases.map(root => path.join(root, scope.relative)) ?? [])]
}

/** Resolve a portable in-folder launcher using the desktop environment's %k. */
export function boxFromDesktop(id, location) {
  if (!idPattern.test(id ?? "") || typeof location !== "string" || !location) return undefined
  let file
  try { file = location.startsWith("file:") ? fileURLToPath(location) : location } catch { return getBox(id) }
  if (path.isAbsolute(file)) {
    let local
    try {
      const dir = boxFolder(path.dirname(file))
      const marker = smallFile(file, 16384)
      if (marker?.split(/\r?\n/).some(line => line==="X-Clanker-Code-BoxId="+id || line==="X-Agent-Code-BoxId="+id) && readId(dir) === id) local = dir
    } catch {}
    if (local) return registerBox(local)
  }
  return getBox(id)
}

if (path.basename(process.argv[1] ?? "") === "boxidentity.js" &&
    path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [verb, first, second] = process.argv.slice(2)
  try {
    const box = verb === "register" ? registerBox(first)
      : verb === "resolve" ? getBox(first)
      : verb === "desktop" ? boxFromDesktop(first, second)
      : undefined
    if (!box) throw new Error("Box folder is unavailable. Open its launcher in the moved folder to register the new location.")
    process.stdout.write(verb === "register" ? box.id : box.dir)
  } catch (error) {
    console.error(`clanker-box: ${error.message}`)
    process.exitCode = 1
  }
}
