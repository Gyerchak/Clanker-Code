// Skill discovery is a local Codex operation, separate from a conversation.
// Keep process lifetime bounded and only start it when the picker is opened.
import { spawn } from "node:child_process"
import { realpathSync } from "node:fs"
import { createRequire } from "node:module"
import { isAbsolute } from "node:path"
import { createInterface } from "node:readline"

export function skillCommand(find, override = process.env.CODEX_PATH) {
  const args = ["app-server", "--stdio"]
  if (override) return { file: override, args }
  const adapter = find("codex-acp")
  if (adapter) {
    try {
      const cli = createRequire(realpathSync(adapter)).resolve("@openai/codex/bin/codex.js")
      return { file: process.execPath, args: [cli, ...args] }
    } catch {}
  }
  const file = find("codex")
  if (!file) throw Error("Codex CLI unavailable. Install Codex or use the adapter’s commands.")
  return { file, args }
}

export function skillList(result) {
  const entry = result?.data?.[0]
  if (!Array.isArray(entry?.skills)) throw Error("Codex returned no skill catalog for this folder.")
  const entries = entry.skills.filter(s => s?.name && typeof s.name === "string" && typeof s.path === "string" && typeof s.enabled === "boolean")
  return { entries, errors: entry.errors?.length ?? 0 }
}

export async function inspectSkills(request, cwd, change) {
  const list = async () => skillList(await request("skills/list", { cwds: [cwd], forceReload: true }))
  const first = await list()
  if (!change) return first
  const match = rows => rows.entries.find(s => s.path === change.path && s.name === change.name)
  const skill = match(first)
  if (!skill || !isAbsolute(skill.path) || typeof change.enabled !== "boolean")
    throw Error("This skill is no longer available for configuration. Refresh the list.")
  if (skill.enabled === change.enabled) return first
  await request("skills/config/write", { path: skill.path, enabled: change.enabled })
  const after = await list()
  if (match(after)?.enabled !== change.enabled)
    throw Error("Codex did not confirm the change. Check project or name-level rules and refresh.")
  return after
}

export async function codexSkills({ file, args, cwd, env, spawnOptions = {}, change, signal }) {
  if (signal?.aborted) throw Error("Closed")
  const child = spawn(file, args, { ...spawnOptions, env: { ...process.env, ...env }, cwd, stdio: ["pipe", "pipe", "ignore"] })
  const input = createInterface({ input: child.stdout })
  let seq = 0, pending, failure
  const fail = error => {
    failure = error
    pending?.reject(error)
    pending = undefined
  }
  const cancel = () => fail(Error("Skill lookup cancelled"))
  signal?.addEventListener("abort", cancel, { once: true })
  const timer = setTimeout(() => fail(Error("Codex skill request timed out. Refresh to check the current status.")), 20000)
  child.once("error", () => fail(Error("Unable to start Codex for skill discovery.")))
  child.stdin.on("error", () => fail(Error("Codex closed its input.")))
  input.on("error", () => fail(Error("Unable to read the Codex response.")))
  input.once("close", () => fail(Error("Codex closed before returning the skill list.")))
  input.on("line", line => {
    if (!pending) return
    let response
    try { response = JSON.parse(line) } catch { return }
    if (response.method || response.id !== pending.id) return
    const { resolve, reject } = pending
    pending = undefined
    if (response.error) reject(Error("Codex rejected the skill request (" + (response.error.code ?? "unknown") + "). Check the CLI and its configuration."))
    else resolve(response.result)
  })
  const send = message => child.stdin.write(JSON.stringify(message) + "\n")
  const request = (method, params) => new Promise((resolve, reject) => {
    if (failure) return reject(failure)
    pending = { id: ++seq, resolve, reject }
    send({ id: seq, method, params })
  })
  try {
    await request("initialize", { clientInfo: { name: "clanker_code", version: "1.0" }, capabilities: { experimentalApi: false } })
    send({ method: "initialized", params: {} })
    return await inspectSkills(request, cwd, change)
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener("abort", cancel)
    child.stdin.end()
    input.close()
    if (child.exitCode == null && !child.signalCode) {
      const stop = setTimeout(() => child.kill(), 1500)
      stop.unref()
      child.once("close", () => clearTimeout(stop))
    }
  }
}

// An ACP client can also advertise plugin skills that a separate CLI child
// cannot see. Never infer enablement from this list or override a native row.
export function adapterSkills(commands, entries) {
  const names = new Set(entries.map(row => row.name))
  const extra = []
  for (const command of commands) {
    if (!/^\$[\w.:-]+$/.test(command.name)) continue
    const name = command.name.slice(1)
    if (names.has(name)) continue
    names.add(name)
    extra.push({ name, description: command.description, adapterOnly: true, path: "adapter:" + name })
  }
  return extra
}
