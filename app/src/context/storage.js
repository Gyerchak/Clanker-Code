import { existsSync, lstatSync, renameSync, symlinkSync } from "node:fs"
import path from "node:path"

export const APP = "clanker-code"
const previous = ["agent-code", "open-claude-code", "opencode-claude"]

// Shared by the GUI, server, box and standalone connect client. Never merge
// two installations. The old name remains valid for already-running clients.
export function storageDirectory(root) {
  const next = path.join(root, APP)
  if (existsSync(next)) return next
  for (const name of previous) {
    const old = path.join(root, name)
    const stat = lstatSync(old,{throwIfNoEntry:false})
    if (!stat?.isDirectory()) continue
    try {
      renameSync(old,next)
    } catch (error) {
      if (existsSync(next)) return next
      // An older app can still have a Windows file open, or be read-only.
      if (existsSync(old)) return old
      throw error
    }
    try { symlinkSync(next,old,process.platform==="win32" ? "junction" : "dir") }
    catch (error) {
      if (error.code !== "EEXIST") process.stderr.write("Clanker-Code could not link the old "+name+" folder: "+error.message+"\n")
    }
    return next
  }
  return next
}
