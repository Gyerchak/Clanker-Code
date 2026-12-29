// A window owns its preview processes. Handles never come from the transcript
// or a caller-supplied PID. Only local UI actions can stop or restart a server.
import { randomUUID } from "node:crypto"
import { realpathSync, statSync } from "node:fs"
import net from "node:net"
import path from "node:path"
import { stripVTControlCharacters } from "node:util"
import { createSignal } from "solid-js"
import { createServerProcess } from "./server-process.js"

const loopback = "127.0.0.1"
const tailLimit = 12 * 1024
const active = new Set(["starting", "running", "stopping"])

export function serverPlan(input, workspace) {
  const { command, args = [], port, cwd = ".", label } = input
  if (typeof command !== "string" || !command.trim() || command.length > 1024 ||
      !Array.isArray(args) || args.length > 128 || typeof cwd !== "string" ||
      [command, ...args, cwd].some(value => typeof value !== "string" || /[\p{Cc}\p{Cf}]/u.test(value)) ||
      args.join(" ").length > 8192) throw Error("Use one executable and separate foreground arguments.")
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error("Choose a local port from 1 to 65535.")
  if (args.some((arg,i) => /^(?:--(?:bind|host|hostname|listen))(?:=|$)/.test(arg) &&
      !["localhost",loopback].includes(arg.includes("=") ? arg.slice(arg.indexOf("=")+1) : args[i+1])))
    throw Error("Use 127.0.0.1 for a local preview.")
  if (!workspace || path.isAbsolute(cwd)) throw Error("Choose a folder relative to this workspace.")
  const root = realpathSync(workspace)
  const folder = realpathSync(path.resolve(root, cwd))
  const rel = path.relative(root, folder)
  if (path.isAbsolute(rel) || rel === ".." || rel.startsWith(".." + path.sep) || !statSync(folder).isDirectory())
    throw Error("Choose a directory inside the current workspace.")
  const name = typeof label === "string" && label.replace(/[\p{Cc}\p{Cf}]/gu, "").trim().slice(0, 60)
  return { command, args:[...args], port, cwd:folder, root, label:name || "Local server" }
}

function environment(port) {
  const env = {}
  // Never forward Clanker credentials, provider keys or runtime injection flags.
  for (const key of ["PATH","HOME","USER","LOGNAME","SHELL","LANG","LC_ALL","LC_CTYPE","TZ","TMPDIR",
    "TEMP","TMP","USERPROFILE","LOCALAPPDATA","APPDATA","SystemRoot","ComSpec","PATHEXT","VIRTUAL_ENV",
    "NVM_BIN","PNPM_HOME","XDG_RUNTIME_DIR","XDG_CONFIG_HOME","XDG_CACHE_HOME","XDG_DATA_HOME","XDG_STATE_HOME"])
    if (process.env[key] !== undefined) env[key] = process.env[key]
  return { ...env, PORT:String(port), HOST:loopback, NO_COLOR:"1", BROWSER:"none" }
}

function checkPort(port) {
  return new Promise((resolve,reject) => {
    const probe = net.createServer()
    probe.once("error", () => reject(Error("Port " + port + " is unavailable. No process was started.")))
    probe.listen({host:loopback, port, exclusive:true}, () => probe.close(resolve))
  })
}

function reachable(port) {
  return new Promise(resolve => {
    const socket = net.connect(port,loopback)
    function finish(ok) { socket.destroy(); resolve(ok) }
    socket.once("connect", () => finish(true))
    socket.once("error", () => finish(false))
    socket.setTimeout(400, () => finish(false))
  })
}

export function createServerRegistry() {
  const [rows, publish] = createSignal([])
  const records = new Map()
  const pending = new Set()
  let closing = false
  let flush
  function update() {
    clearTimeout(flush)
    flush = undefined
    publish([...records.values()].map(item => ({...item.row})))
  }
  function live() {
    return [...records.values()].some(item => active.has(item.row.status))
  }
  function commandKey(plan) {
    // Changing only the port cannot undo an intentional stop.
    const port = String(plan.port)
    return JSON.stringify([plan.cwd,plan.command,...plan.args.map(arg =>
      arg === port ? "<port>" : arg === "--port=" + port ? "--port=<port>" : arg)])
  }
  function assertAvailable(plan, replacing) {
    if (closing) throw Error("Clanker-Code is closing.")
    for (const item of records.values()) {
      if (item === replacing) continue
      const samePort = item.plan.port === plan.port
      const sameCommand = !active.has(item.row.status) && commandKey(item.plan) === commandKey(plan)
      if (!samePort && !sameCommand) continue
      if (active.has(item.row.status)) throw Error("Server already managed. Check server_status instead of launching again.")
      throw Error("This server stopped. Do not retry. The user can restart it from /servers.")
    }
    if (!replacing && records.size >= 48) throw Error("Clear finished entries in /servers before starting more.")
  }

  async function launch(plan, mode, sessionId, authorize, replacing) {
    assertAvailable(plan, replacing)
    if (pending.has(plan.port)) throw Error("This server is already awaiting startup.")
    pending.add(plan.port)
    try {
      if (authorize && !await authorize()) throw Error("Server launch declined. Do not retry.")
      assertAvailable(plan, replacing)
      await checkPort(plan.port)
      assertAvailable(plan, replacing)
      if (replacing && records.get(replacing.row.id) !== replacing) throw Error("Server selection changed.")
      if (realpathSync(plan.cwd) !== plan.cwd) throw Error("Server folder changed. Review the path again.")
      const id = randomUUID()
      const row = { id, label:plan.label, port:plan.port, sessionId, mode, startedAt:Date.now(),
        status:"starting", output:"", detail:"Waiting for localhost", url:"" }
      const ready = Promise.withResolvers()
      const item = {plan,row,ready}
      if (replacing) records.delete(replacing.row.id)
      records.set(id,item)
      const finish = ({code, signal, error}) => {
        clearTimeout(item.poll)
        const stopped = row.status === "stopping"
        row.status = stopped ? "stopped" : "failed"
        row.detail = stopped ? "Stopped by user" : error?.code === "ENOENT" ? "Executable not found" :
          "Server exited" + (signal ? " · " + signal : code != null ? " · code " + code : "")
        row.url = ""
        row.pid = undefined
        item.child = undefined
        update()
        ready.resolve()
      }
      try {
        item.child = createServerProcess({
          command:plan.command, args:plan.args, cwd:plan.cwd, env:environment(plan.port),
          onOutput:chunk => {
            const clean = stripVTControlCharacters(chunk).replace(/\r\n?/g,"\n").replace(/[^\P{C}\n\t]/gu,"")
            row.output = (row.output + clean).slice(-tailLimit)
            if (!flush) flush = setTimeout(update,100)
          },
          onExit:finish,
        })
        row.pid = item.child.pid
      } catch (error) {
        finish({error})
      }
      update()
      async function poll() {
        if (row.status !== "starting") return
        const listening = await reachable(row.port)
        if (row.status !== "starting") return
        if (listening) {
          row.status = "running"
          row.url = "http://" + loopback + ":" + row.port + "/"
          row.detail = "Listening on localhost"
          update()
          ready.resolve()
        } else {
          const slow = Date.now()-row.startedAt > 4000
          if (slow) ready.resolve()
          item.poll = setTimeout(poll, slow ? 1500 : 125)
          item.poll.unref?.()
        }
      }
      void poll()
      await ready.promise
      return {...row}
    } finally { pending.delete(plan.port) }
  }

  async function stop(id) {
    const item = records.get(id)
    if (!item?.child) return false
    const {row,child} = item
    row.status = "stopping"
    row.detail = "Stopping"
    row.url = ""
    clearTimeout(item.poll)
    item.ready.resolve()
    update()
    const done = await child.stop()
    if (!done) {
      row.detail = "Could not confirm process exit"
      update()
    }
    return done
  }
  function restart(id) {
    const item = records.get(id)
    if (!item || active.has(item.row.status)) throw Error("This server cannot be restarted.")
    return launch(item.plan,item.row.mode,item.row.sessionId,undefined,item)
  }
  function setMode(id,mode) {
    const item = records.get(id)
    if (!item || !["background","terminal"].includes(mode)) return false
    item.row.mode = mode
    update()
    return true
  }
  function clear(id) {
    const item = records.get(id)
    if (!item || active.has(item.row.status)) return false
    records.delete(id)
    update()
    return true
  }
  function write(id, text) {
    return records.get(id)?.child?.write(text) ?? false
  }
  function shutdown(force = false) {
    closing = true
    if (force) {
      for (const item of records.values()) item.child?.forceStop()
      return
    }
    return Promise.all([...records.keys()].map(stop))
  }
  return {rows, live, start:(plan,mode,sessionId,authorize)=>launch(plan,mode,sessionId,authorize),
    stop,restart,setMode,clear,write,shutdown}
}

export const managedServers = createServerRegistry()
export const {rows:servers, stop:stopServer, restart:restartServer, setMode:setServerMode,
  clear:clearStoppedServer, write:writeServer} = managedServers
