import { createRequire } from "node:module"
import { existsSync } from "node:fs"
import path from "node:path"
import os from "node:os"

// Resolve an explicitly installed, per-user Claude SDK without changing the
// packaged application or falling back to modules in the current project.
export function userClaudeSdk(env = process.env, home = os.homedir()) {
  const base = env.XDG_DATA_HOME || path.join(home, ".local", "share")
  if (!path.isAbsolute(base)) return
  const root = path.join(base, "clanker-code", "claude-sdk")
  const name = "@anthropic-ai/claude-agent-sdk"
  if (!existsSync(path.join(root,"node_modules",name,"package.json"))) return
  const load = createRequire(path.join(root,"package.json"))
  try { return load.resolve(name) } catch {}
}
