// Standalone tools and the bundled app accept the same launcher settings.
export { clankerEnv } from "../../tools/env.mjs"

// Consume launcher-only data before spawning tools, including any aliases.
export function clearClankerEnv(env, ...keys) {
  for (const key of keys) {
    delete env["CLANKER_" + key]
    delete env["CCODE_" + key]
    delete env["ACODE_" + key]
  }
  return env
}
