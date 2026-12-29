import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"

const marker = ".clanker-web.pid"
const previous = ".acode-web.pid"

function occupied(file) {
  try {
    const stat = lstatSync(file)
    if (!stat.isFile() || stat.size > 32) return true
    const pid = Number(readFileSync(file, "utf8"))
    if (!Number.isInteger(pid) || pid <= 0 || pid > 0x7fffffff) return true
    process.kill(pid, 0)
    return true
  } catch (error) {
    // An inaccessible profile may still be open in a different window.
    return error.code !== "ENOENT" && error.code !== "ESRCH"
  }
}

function claim(dir) {
  const file = join(dir, marker)
  // Older windows keep their own marker until they exit.
  if (occupied(join(dir, previous))) return false
  if (lstatSync(file, { throwIfNoEntry:false })) {
    if (occupied(file)) return false
    rmSync(file, { force:true })
  }
  try {
    writeFileSync(file, String(process.pid), { flag:"wx", mode:0o600 })
    return true
  } catch (error) {
    if (error.code === "EEXIST") return false
    throw error
  }
}

/** Preserve the named browser profile. Only an extra window owns a disposable directory. */
export function acquireProfile(parent, name) {
  const main = join(parent, name)
  mkdirSync(main, { recursive:true })
  const temporary = !claim(main)
  const dir = temporary ? mkdtempSync(join(parent, name + "-")) : main
  if (temporary) writeFileSync(join(dir, marker), String(process.pid), { flag:"wx", mode:0o600 })
  let released = false
  return {
    dir,
    release() {
      if (released) return
      released = true
      const file = join(dir, marker)
      if (readFileSync(file, "utf8") !== String(process.pid)) return
      if (temporary) rmSync(dir, { recursive:true, force:true })
      else rmSync(file, { force:true })
    },
  }
}
