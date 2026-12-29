// Prefer the current name, including an explicitly empty override.
export function clankerEnv(name, env = process.env) {
  return env[`CLANKER_${name}`] ?? env[`CCODE_${name}`] ?? env[`ACODE_${name}`]
}
