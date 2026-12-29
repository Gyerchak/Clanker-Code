import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { constants } from "node:fs"
import { lstat, mkdir, open, opendir, realpath, rename, unlink } from "node:fs/promises"
import path from "node:path"
import { isUtf8 } from "node:buffer"
import { z } from "zod"

const maxFile = 2 * 1024 * 1024
const maxOutput = 24_000
const excluded = new Set([".git", ".hg", ".svn", ".ssh", ".aws", ".gnupg", ".kube", ".cache", "node_modules", ".venv", "dist", "build", "target", ".next"])
const privateFile = /^(?:\.env.*|\.npmrc|\.netrc|\.pypirc|\.git-credentials|id_(?:rsa|dsa|ecdsa|ed25519).*|.*\.(?:pem|key|p12|pfx|seed)|(?:.*[._-])?(?:credentials?|auth\.json|seed\.json|secrets?|private[._ -]?seeds?)(?:\..*)?)$/i
const blocked = name => excluded.has(name.toLowerCase()) || privateFile.test(name) || /[\r\n\0]/.test(name) ||
  (process.platform === "win32" && /[:~]|[. ]$/.test(name))

// Walk every component, including missing parents of a new file. Never follow a
// link through a protected directory or a link whose target is outside cwd.
export async function resolveFile(root, name, signal, create = false) {
  const relative = path.relative(root, path.resolve(root, name))
  const parts = relative ? relative.split(path.sep) : []
  if (path.isAbsolute(relative) || parts.includes("..") || parts.some(blocked)) {
    throw new Error("Outside the workspace or protected path.")
  }
  let file = root
  for (const [index, part] of parts.entries()) {
    signal?.throwIfAborted()
    file = path.join(file, part)
    if (create && index === parts.length - 1) break // exclusive open rejects existing files and links
    if (create) {
      await mkdir(file).catch(error => { if (error.code !== "EEXIST") throw error })
    }
    const info = await lstat(file)
    if (info.isSymbolicLink()) throw new Error("Symbolic links are excluded.")
  }
  return file
}

async function textFile(file, signal) {
  signal?.throwIfAborted()
  const info = await lstat(file)
  if (!info.isFile() || info.nlink !== 1) throw new Error("Expected a regular file without links.")
  if (info.size > maxFile) throw new Error("File exceeds 2 MiB.")
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const current = await handle.stat()
    if (current.ino !== info.ino || current.dev !== info.dev || current.size !== info.size) throw new Error("File changed during read.")
    const buffer = Buffer.alloc(info.size)
    let offset = 0
    while (offset < buffer.length) {
      signal?.throwIfAborted()
      const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset)
      if (!bytesRead) throw new Error("File changed during read.")
      offset += bytesRead
    }
    if (buffer.includes(0) || !isUtf8(buffer)) throw new Error("Expected UTF-8 text.")
    return { text: buffer.toString(), info }
  } finally {
    await handle.close()
  }
}

async function save(file, content, signal, previous) {
  if (Buffer.byteLength(content) > maxFile || content.includes("\0")) throw new Error("Expected text up to 2 MiB.")
  signal?.throwIfAborted()
  const destination = previous ? path.join(path.dirname(file), ".clanker-" + randomUUID()) : file
  const handle = await open(destination, "wx", previous ? 0o600 : 0o666)
  try {
    try {
      await handle.writeFile(content, { signal })
      if (previous) await handle.chmod(previous.mode & 0o777)
    } finally {
      await handle.close()
    }
    if (previous) {
      const current = await lstat(file)
      if (current.ino !== previous.ino || current.dev !== previous.dev || current.ctimeMs !== previous.ctimeMs) {
        throw new Error("File changed during edit. Read it again.")
      }
      signal?.throwIfAborted()
      await rename(destination, file)
    }
  } catch (error) {
    await unlink(destination).catch(() => {})
    throw error
  }
}

async function browse(root, { path: start = ".", pattern }, signal) {
  const first = await resolveFile(root, start, signal)
  const pending = [first]
  let output = "", visited = 0, bytes = 0, skipped = 0
  while (pending.length) {
    const dir = pending.pop()
    signal?.throwIfAborted()
    let stream
    try {
      // A queued directory may have been replaced while visiting its siblings.
      if (await realpath(dir) !== dir) throw new Error("Directory changed during search.")
      stream = await opendir(dir)
    } catch (error) {
      if (dir === first) throw error
      skipped++
      continue
    }
    for await (const entry of stream) {
      signal?.throwIfAborted()
      if (++visited > 10_000 || bytes > 64 * 1024 * 1024) return output + "[scan limit reached, narrow the directory]"
      if (blocked(entry.name) || (!entry.isDirectory() && !entry.isFile())) continue
      const file = path.join(dir, entry.name)
      const relative = path.relative(root, file)
      if (!pattern) output += relative + (entry.isDirectory() ? "/" : "") + "\n"
      else if (entry.isDirectory()) pending.push(file)
      else {
        const result = await textFile(file, signal).catch(() => {
          signal?.throwIfAborted()
          skipped++
        })
        if (!result) continue
        bytes += result.info.size
        let line = 0
        for (const match of result.text.matchAll(/[^\n]*\n|[^\n]+$/g)) {
          line++
          if (match[0].includes(pattern)) output += relative + ":" + line + ":" + match[0].replace(/\r?\n$/, "") + "\n"
          if (output.length >= maxOutput) break
        }
      }
      if (output.length >= maxOutput) return output.slice(0, maxOutput) + "\n[truncated]"
    }
  }
  if (skipped) output += "[skipped " + skipped + " unreadable, linked, binary or oversized entries]"
  return output || (pattern ? "No matches." : "Empty directory.")
}

// The harness must approve each command. A shell runs as the local user and
// is not restricted by the file tools' path checks.
function execute(cwd, { command, timeout = 120_000 }, signal) {
  const windows = process.platform === "win32"
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const child = spawn(command, { cwd, shell: true, detached: !windows, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] })
    let output = "", truncated = false
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding("utf8").on("data", chunk => {
        const room = maxOutput - output.length
        output += chunk.slice(0, room)
        if (chunk.length > room) truncated = true
      })
    }
    const timer = setTimeout(() => stop(new Error("Command timed out.")), timeout)
    const abort = () => stop(signal.reason)
    signal?.addEventListener("abort", abort, { once: true })
    function cleanup() {
      clearTimeout(timer)
      signal?.removeEventListener("abort", abort)
    }
    function stop(error) {
      cleanup()
      if (child.pid && windows) {
        spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" })
          .on("error", () => child.kill())
      } else if (child.pid) {
        try { process.kill(-child.pid, "SIGKILL") } catch { child.kill() }
      }
      child.stdout.destroy()
      child.stderr.destroy()
      reject(error)
    }
    child.once("error", error => { cleanup(); reject(error) })
    child.once("close", (code, reason) => {
      cleanup()
      const message = "Exit " + (code ?? reason) + "\n" + output + (truncated ? "\n[truncated]" : "")
      if (code === 0) resolve(message)
      else reject(new Error(message))
    })
  })
}

const filename = z.string().min(1).max(4096)
const directory = { path: filename.optional() }
const content = z.string().max(maxFile)

export function workspaceTools(cwd) {
  let workspace
  function tool(name, kind, description, fields, action) {
    const schema = z.strictObject(fields)
    const { $schema, ...input_schema } = z.toJSONSchema(schema)
    return {
      name, kind, description, input_schema,
      async run(input, { signal } = {}) {
        signal?.throwIfAborted()
        const args = schema.parse(input)
        const root = await realpath(cwd)
        workspace ??= root
        if (root !== workspace) throw new Error("Workspace path changed. Reopen the workspace.")
        return action(root, args, signal)
      },
    }
  }

  return [
    tool("List", "search", "List one workspace directory (default .). Links, protected and generated paths are excluded.", directory, browse),
    tool("Grep", "search", "Search recursively for a case-sensitive literal in UTF-8 files up to 2 MiB under a workspace directory (default .).",
      { pattern: z.string().min(1).max(4096), ...directory }, browse),
    tool("Read", "read", "Read a workspace UTF-8 file up to 2 MiB, with one-based line numbers. Default offset 1, limit 200.",
      { file_path: filename, offset: z.int().positive().optional(), limit: z.int().min(1).max(1000).optional() },
      async (root, { file_path, offset = 1, limit = 200 }, signal) => {
        const { text } = await textFile(await resolveFile(root, file_path, signal), signal)
        let line = 0, output = ""
        for (const match of text.matchAll(/[^\n]*\n|[^\n]+$/g)) {
          if (++line < offset) continue
          if (line >= offset + limit) return output + "[more lines available]"
          output += line + "\t" + match[0]
          if (output.length > maxOutput) return output.slice(0, maxOutput) + "\n[truncated]"
        }
        return output || (text ? "Offset past end of file." : "Empty file.")
      }),
    tool("Edit", "edit", "Replace a unique exact string in a workspace text file. Include surrounding text if ambiguous.",
      { file_path: filename, old_string: content.min(1), new_string: content },
      async (root, { file_path, old_string, new_string }, signal) => {
        const file = await resolveFile(root, file_path, signal)
        const { text, info } = await textFile(file, signal)
        const index = text.indexOf(old_string)
        if (index < 0) throw new Error("Text not found.")
        if (text.indexOf(old_string, index + 1) >= 0) throw new Error("Multiple matches. Include more context.")
        await save(file, text.replace(old_string, () => new_string), signal, info)
        return "Edited " + file_path
      }),
    tool("Write", "edit", "Create a new UTF-8 workspace file and missing directories. Existing files are never overwritten.",
      { file_path: filename, content },
      async (root, { file_path, content }, signal) => {
        await save(await resolveFile(root, file_path, signal, true), content, signal)
        return "Created " + file_path
      }),
    tool("Bash", "execute", "Run a noninteractive local shell command in the workspace with explicit user approval. Timeout in milliseconds, default 120000.",
      { command: z.string().min(1).max(32_000), timeout: z.int().min(1).max(600_000).optional() }, execute),
  ]
}
