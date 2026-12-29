// Persisted model IDs, session indexes, usage archives and MCP permissions
// use these protocol IDs. Renaming a JS symbol must not orphan existing data.
export const CLANKER_ENGINE = "acode"
export const CLANKER_MODEL_PREFIX = CLANKER_ENGINE + "/"
export const CLANKER_MCP = "acode"

// A current selection, including false, takes precedence over an old one.
// Limit fallback to built-ins so third-party plugin names remain distinct.
export function builtInChoice(choices, id) {
  const value = choices?.[id]
  if (value !== undefined || !id.startsWith("clanker-")) return value
  const suffix = id.slice("clanker-".length)
  return choices?.["acode-" + suffix] ?? choices?.["occ-" + suffix]
}
