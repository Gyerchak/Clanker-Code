import { mkdirSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { storageDirectory as migrated } from "./storage.js"
export { APP } from "./storage.js"

function base(env                    , fallback          ) {
  return env ?? path.join(os.homedir(), ...fallback)
}

export const configDir = migrated(base(process.env.XDG_CONFIG_HOME, [".config"]))
export const stateDir = migrated(base(process.env.XDG_STATE_HOME, [".local", "state"]))
export const cacheDir = migrated(base(process.env.XDG_CACHE_HOME, [".cache"]))
/** Secrets (provider API keys): ~/.local/share/clanker-code. */
export const dataDir = migrated(base(process.env.XDG_DATA_HOME, [".local", "share"]))

export function ensureDir(dir        ) {
  mkdirSync(dir, { recursive: true })
  return dir
}
