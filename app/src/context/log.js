import {
  closeSync, constants, fstatSync, lstatSync, mkdirSync, mkdtempSync, openSync, readSync,
  readdirSync, renameSync, rmdirSync, unlinkSync, writeFileSync, writeSync,
} from "node:fs"
import path from "node:path"
import { stateDir } from "./paths.js"

export const logFile = path.join(stateDir, "log.txt")

const archiveDir = path.join(stateDir, "log-archive")
const lockDir = path.join(stateDir, ".log-rotation")
const maxBytes = 4 * 1024 * 1024
const archives = 3
const refreshBytes = 64 * 1024
const refreshMs = 250
const truncation = Buffer.from(" [truncated]\n")
const appendFlags = constants.O_CREAT | constants.O_RDWR | constants.O_APPEND
  | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0)
const uid = process.getuid?.()
let current

function stat(file) {
  return lstatSync(file, { throwIfNoEntry: false })
}

function owned(info) {
  return info && (uid === undefined || info.uid === uid)
}

function ordinaryFile(info) {
  return owned(info) && info.isFile() && info.nlink === 1
}

function directory(info) {
  return owned(info) && info.isDirectory() && (uid === undefined || !(info.mode & 0o022))
}

function ensureStateDirectory() {
  const resolved = path.resolve(stateDir)
  const root = path.parse(resolved).root
  let next = root
  for (const component of resolved.slice(root.length).split(path.sep).filter(Boolean)) {
    next = path.join(next, component)
    let info = stat(next)
    if (!info) {
      try { mkdirSync(next, { mode: 0o700 }) } catch (error) {
        if (error.code !== "EEXIST") throw error
      }
      info = stat(next)
    }
    if (!info?.isDirectory()) throw new Error("Unsafe log directory")
  }
  if (!directory(stat(resolved))) throw new Error("Unsafe log directory")
}

function closeCurrent() {
  if (!current) return
  const { fd } = current
  current = undefined
  closeSync(fd)
}

function refresh(now) {
  closeCurrent()
  ensureStateDirectory()
  const prior = stat(logFile)
  if (prior && !ordinaryFile(prior)) return
  const fd = openSync(logFile, appendFlags, 0o600)
  try {
    const info = fstatSync(fd)
    if (!ordinaryFile(info) || (prior && (prior.dev !== info.dev || prior.ino !== info.ino))) return
    current = { fd, size: info.size, checkedAt: now, sinceCheck: 0 }
  } finally {
    if (!current) closeSync(fd)
  }
}

function removeEmptyDir(dir) {
  try { rmdirSync(dir) } catch {}
}

function reapLock() {
  if (!directory(stat(lockDir))) return
  const names = readdirSync(lockDir)
  if (names.length === 0) {
    removeEmptyDir(lockDir)
    return
  }
  if (names.length !== 1) return
  const [name] = names
  const match = /^(\d+)-[A-Za-z0-9]{6}$/.exec(name)
  if (!match) return
  const pid = Number(match[1])
  if (!Number.isSafeInteger(pid) || pid <= 0) return
  try {
    process.kill(pid, 0)
    return
  } catch (error) {
    if (error.code !== "ESRCH") return
  }
  const marker = path.join(lockDir, name)
  const info = stat(marker)
  if (!ordinaryFile(info) || info.size !== 0) return
  unlinkSync(marker)
  removeEmptyDir(lockDir)
}

function rotateLock() {
  const staging = mkdtempSync(path.join(stateDir, ".log-lock-"))
  // Publish a nonempty directory atomically. An empty lock can only be in cleanup,
  // and a stale owner marker cannot match the next owner's unique name.
  const name = `${process.pid}-${staging.slice(-6)}`
  try {
    writeFileSync(path.join(staging, name), "", { flag: "wx", mode: 0o600 })
    if (stat(lockDir)) reapLock()
    // On Windows a rename cannot replace an existing directory.
    if (stat(lockDir)) return
    try { renameSync(staging, lockDir) } catch (error) {
      if (!["EEXIST", "ENOTEMPTY", "EPERM", "EACCES"].includes(error.code)) throw error
      return
    }
    return name
  } finally {
    try { unlinkSync(path.join(staging, name)) } catch {}
    removeEmptyDir(staging)
  }
}

function rotate(now, bytes) {
  const owner = rotateLock()
  if (!owner) {
    // The competing rotator may have finished while we tried the lock.
    refresh(now)
    return
  }
  try {
    refresh(now)
    if (!current || current.size + bytes <= maxBytes) return
    try { mkdirSync(archiveDir, { mode: 0o700 }) } catch (error) {
      if (error.code !== "EEXIST") throw error
    }
    if (!directory(stat(archiveDir))) return

    const files = Array.from({ length: archives }, (_, i) => path.join(archiveDir, `log.txt.${i + 1}`))
    const entries = files.map(stat)
    if (entries.some((info) => info && !ordinaryFile(info))) return
    if (entries.at(-1)) unlinkSync(files.at(-1))
    for (let i = files.length - 1; i > 0; i--) {
      if (entries[i - 1]) renameSync(files[i - 1], files[i])
    }
    if (current.size <= maxBytes) {
      renameSync(logFile, files[0])
    } else {
      // Preserve the tail of a legacy unbounded log without copying the whole file.
      const tail = Buffer.alloc(maxBytes)
      const count = readSync(current.fd, tail, 0, tail.length, current.size - tail.length)
      writeFileSync(files[0], tail.subarray(0, count), { flag: "wx", mode: 0o600 })
      unlinkSync(logFile)
    }
    refresh(now)
  } finally {
    unlinkSync(path.join(lockDir, owner))
    removeEmptyDir(lockDir)
  }
}

function format(arg) {
  try {
    if (arg instanceof Error) return String(arg.stack ?? arg.message)
    if (typeof arg === "string") return arg
    return JSON.stringify(arg)
  } catch {
    return "[unserializable]"
  }
}

export function log(...args) {
  try {
    const line = `[${new Date().toISOString()}] ${args.map(format).join(" ")}\n`
    const record = Buffer.from(line)
    let bytes = record
    if (bytes.length > refreshBytes) {
      let end = refreshBytes - truncation.length
      while ((record[end] & 0xc0) === 0x80) end--
      bytes = Buffer.concat([record.subarray(0, end), truncation])
    }
    // Refresh on time or traffic, so other processes' appends and rotations are
    // observed even if this process has not reached its own size limit.
    const now = performance.now()
    if (!current || current.sinceCheck >= refreshBytes || now - current.checkedAt >= refreshMs) refresh(now)
    if (!current) return
    if (current.size + bytes.length > maxBytes) rotate(now, bytes.length)
    if (!current || current.size + bytes.length > maxBytes) return
    const written = writeSync(current.fd, bytes)
    current.size += written
    current.sinceCheck += written
  } catch {
    try { closeCurrent() } catch {}
  }
}
