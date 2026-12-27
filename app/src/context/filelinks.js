import { AsyncLocalStorage } from "node:async_hooks"
import { spawn } from "node:child_process"
import { realpathSync, statSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { isLocalFileHref, markdown, stripFileLine } from "../../web/markdown.js"
import { openCommand } from "./platform.js"

// Remote screen input also reaches the terminal's mouse handlers.
const remoteInput = new AsyncLocalStorage()
export const withRemoteLinkInput = (input) => remoteInput.run(true, input)
export const isRemoteLinkInput = () => remoteInput.getStore() === true

export function hasRenderedFileLink(text, href) {
  let found = false
  markdown(text, (target) => {
    if (target === href) found = true
    return ""
  })
  return found
}

// Treat files with executable associations as unsafe even when their executable bit is unset.
const unsafeType = /\.(?:app|appimage|application|appref-ms|bat|cmd|com|command|cpl|desktop|directory|dll|exe|hta|inf|ins|isp|jar|jse|lnk|msc|msi|msp|pif|ps1|reg|scf|scr|sh[bqs]?|url|vb[es]|workflow|ws[cfh])$/i
const windowsScript = /\.(?:js|mjs|cjs|pyw?|rb|pl|php)$/i

export function linkedFileTarget(href, cwd, kind) {
  if (!href || !isLocalFileHref(href) || !cwd || !["file", "directory"].includes(kind)) return
  const destination = stripFileLine(href)
  try {
    const url = /^file:/i.test(destination) ? new URL(destination) : undefined
    if (url && (url.hash || url.search || url.username || url.password)) return
    let candidate = url ? fileURLToPath(url) : decodeURIComponent(destination)
    if (!candidate || /^[\\/]{2}|[\x00-\x1f\x7f]/.test(candidate)) return
    if (process.platform === "win32") {
      const withoutDrive = candidate.replace(/^[a-z]:[\\/]/i, "")
      if (/[:<>|?*"]|[. ](?:[\\/]|$)/.test(withoutDrive.replace(/(^|[\\/])\.{1,2}(?=[\\/]|$)/g, "$1"))) return
    }
    candidate = path.resolve(cwd, candidate)
    const real = realpathSync(candidate)
    const entry = statSync(real)
    if (!entry.isFile() && !entry.isDirectory()) return
    const target = kind === "directory" && entry.isFile() ? path.dirname(candidate) : candidate
    const resolvedTarget = kind === "directory" && entry.isFile() ? realpathSync(target) : real
    const names = [target, resolvedTarget]
    if (names.some((name) => unsafeType.test(name))) return
    if (kind === "file" && entry.isFile() && (entry.mode & 0o111 && process.platform !== "win32" ||
      process.platform === "win32" && names.some((name) => windowsScript.test(name)))) return
    return resolvedTarget
  } catch {
    return undefined
  }
}

export function openLinkedFile(href, cwd, kind) {
  const target = linkedFileTarget(href, cwd, kind)
  if (!target) return Promise.resolve(false)
  const [command, args] = openCommand(target)
  return new Promise((resolve) => {
    const child = spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true })
    child.once("error", () => resolve(false))
    child.once("spawn", () => {
      child.unref()
      resolve(true)
    })
  })
}
