import { closeSync, constants, fstatSync, lstatSync, openSync, readFileSync, realpathSync } from "node:fs"
import path from "node:path"

// Read project-owned instruction text only on a local card inspection.
// Other paths from a tool are metadata only. Never follow a tool's link
// outside the workspace or ask the desktop to open it.
export function projectInstructions(cwd) {
  if (!cwd || !path.isAbsolute(cwd)) return
  const file=path.join(cwd,"AGENTS.md")
  let fd
  try {
    const before=lstatSync(file)
    if (!before.isFile()) return
    fd=openSync(file,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
    const info=fstatSync(fd)
    if (!info.isFile() || info.ino!==before.ino || info.dev!==before.dev) return
    if (info.size>512*1024) return "AGENTS.md · over 512 KiB, open it in Files"
    const text=readFileSync(fd,"utf8").trim()
    if (text) return "Workspace · AGENTS.md\n\n"+text
  } catch (error) {
    if (error.code!=="ENOENT") return "AGENTS.md · "+(error.code || "unavailable")
  } finally { if (fd!==undefined) closeSync(fd) }
}

export function assignmentFile(cwd, value) {
  const name=String(value).replace(/[\x00-\x1f\x7f-\x9f]/g," ")
  if (!cwd || !name || name!==value) return name
  try {
    const file=path.resolve(cwd,name)
    const root=realpathSync(cwd)
    const relative=path.relative(path.resolve(cwd),file)
    if (path.isAbsolute(relative) || relative===".." || relative.startsWith(".."+path.sep)) return name
    const location=path.join(root,relative)
    if (location!==root && realpathSync(path.dirname(location))!==path.dirname(location)) return name
    const info=lstatSync(location)
    const kind=info.isDirectory()?"Directory":info.isSymbolicLink()?"Symbolic link":info.isFile()?info.size.toLocaleString("en-US")+" bytes":"Other"
    return name+"\n"+kind+" · modified "+info.mtime.toLocaleString()
  } catch { return name+" · details unavailable" }
}
