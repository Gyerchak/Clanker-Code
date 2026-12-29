import { spawn, spawnSync } from "node:child_process"
import { join } from "node:path"

const windows = process.platform === "win32"
const chunkLimit = 16 * 1024

// A detached POSIX child leads a private process group that includes foreground
// package-manager scripts. Keep the pipes and process referenced across turns.
export function createServerProcess({ command, args = [], cwd, env, onOutput, onExit }) {
  const child = spawn(command, args, {
    cwd, env, detached: !windows, windowsHide: true, shell: false, stdio: "pipe",
  })
  let ownsGroup = Boolean(child.pid)
  let error = null
  let closed = false
  let stopping = false
  let finished = false
  let timer
  const { promise, resolve } = Promise.withResolvers()

  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding("utf8")
    stream.on("data", text => {
      for (let i = 0; i < text.length; i += chunkLimit) onOutput?.(text.slice(i, i + chunkLimit))
    })
    stream.on("error", err => { error ??= err })
  }
  // Many dev servers close stdin. A simultaneous write can fail with EPIPE.
  child.stdin.on("error", () => child.stdin.destroy())
  child.on("error", err => { error ??= err })

  function write(text) {
    if (stopping || finished || !child.stdin.writable || child.stdin.writableNeedDrain) return false
    if (typeof text !== "string" || text.length > chunkLimit) return false
    child.stdin.write(text)
    return true
  }

  function signalTree(signal) {
    if (!ownsGroup || finished) return false
    if (windows) {
      // taskkill needs the parent alive to find descendants, so force the
      // complete tree in one pass. Never target a PID after its handle exits.
      if (child.exitCode !== null || child.signalCode !== null) return false
      if (signal === 0) return true
      const result = spawnSync(join(process.env.SystemRoot, "System32", "taskkill.exe"),
        ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, timeout: 2000, stdio: "ignore" })
      if (result.status !== 0) error ??= result.error ?? new Error("Could not stop server process tree")
      return true
    }
    try {
      process.kill(-child.pid, signal)
      return true
    } catch (err) {
      if (err.code === "ESRCH") {
        // Once the group disappears the OS can reuse its ID.
        ownsGroup = false
        return false
      }
      error ??= err
      return true
    }
  }

  function finish(ok) {
    if (finished) return
    finished = true
    clearTimeout(timer)
    resolve(ok)
    onExit?.({ code: child.exitCode, signal: child.signalCode, error })
  }

  let forced = false
  function beginStop(force) {
    if (finished) return promise
    if (force && !forced) {
      forced = true
      signalTree("SIGKILL")
    }
    if (!stopping) {
      stopping = true
      const started = performance.now()
      if (!forced) signalTree("SIGTERM")
      if (windows) forced = true
      function check() {
        if (closed && !signalTree(0)) return finish(true)
        const elapsed = performance.now() - started
        if (!forced && elapsed >= 1200) {
          beginStop(true)
        }
        if (elapsed >= 2500) {
          error ??= new Error("Timed out stopping server process tree")
          if (closed) return finish(false)
          resolve(false)
          return
        }
        timer = setTimeout(check, 40)
      }
      check()
    }
    return promise
  }

  child.once("exit", () => {
    // A wrapper can exit first while descendants still hold its pipes.
    if (!windows && signalTree(0) && !stopping) beginStop(false)
  })
  child.once("close", () => {
    closed = true
    if (!signalTree(0)) finish(true)
  })

  return { pid: child.pid, write, stop: () => beginStop(false), forceStop: () => beginStop(true) }
}
