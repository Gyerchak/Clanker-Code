import { join } from "node:path"
import { lstatSync } from "node:fs"
import { setTimeout as delay } from "node:timers/promises"
import { readPrivate, savePrivate } from "./core.mjs"

// The selected app supplies a fresh snapshot, consumes each action ID at
// most once and must ignore expired commands. No shell, keystrokes or URLs.
export function mailbox(dir, signal) {
  let previous
  const path = join(dir, "observation.json")
  return {
    observe() {
      const stat = lstatSync(path)
      if (!stat.isFile() || stat.size > 8192 || Date.now() - stat.mtimeMs > 30000) throw Error("Stale observation")
      const { id, description } = readPrivate(dir, "observation.json")
      if (!Number.isSafeInteger(id) || id === previous || typeof description !== "string") throw Error("Bad observation")
      previous = id
      return description.slice(0, 1800)
    },
    act(action) {
      signal.throwIfAborted()
      savePrivate(dir, "action.json", { id: previous, action, expires: Date.now() + 2000 })
    },
  }
}

// An in-memory movement exercise for trying an agent without an external app.
export function practice() {
  let x = 0, y = 0
  const clamp = n => Math.max(0, Math.min(4,n))
  return {
    observe() {
      return { exercise:"Reach (4, 2). Right increases x, forward increases y. Wait when there.", x, y }
    },
    act(action) {
      x = clamp(x + Number(action === "right") - Number(action === "left"))
      y = clamp(y + Number(action === "forward") - Number(action === "back"))
    },
    progress() { return x === 4 && y === 2 ? "Reached beacon" : "At " + x + "," + y + " → 4,2" },
  }
}

export async function companion(s, session, { dir, signal, fail, status }) {
  const app = s.bridge === "minecraft"
    ? await (await import("./minecraft/client.mjs")).connectMinecraft(s, signal, fail)
    : s.bridge === "local" ? mailbox(join(dir, "apps", s.username), signal) : practice()
  while (!signal.aborted) {
    status("Observing")
    const action = await session.tick(app, signal)
    status((app.progress?.() || "Last action") + " · " + action)
    await delay(session.interval * 1000, null, { signal })
  }
}
