// Advertise the current names everywhere. Older session, provider and MCP
// records are translated only at the boundaries that read their identifiers.
export const CLANKER_ENGINE = "clanker"
export const CLANKER_MODEL_PREFIX = CLANKER_ENGINE + "/"
export const CLANKER_MCP = "clanker"
export const LEGACY_ENGINE = "acode"
export const LEGACY_MCP = "acode"

export function canonicalEngine(value) {
  return value === LEGACY_ENGINE ? CLANKER_ENGINE : value
}

export function canonicalModel(value) {
  return typeof value === "string" && value.startsWith(LEGACY_ENGINE + "/")
    ? CLANKER_MODEL_PREFIX + value.slice(LEGACY_ENGINE.length + 1) : value
}

export function providerModel(value) {
  const name = canonicalModel(value)
  return typeof name === "string" && name.startsWith(CLANKER_MODEL_PREFIX)
    ? name.slice(CLANKER_MODEL_PREFIX.length) : name
}

export function isClankerMcp(name) {
  return name === CLANKER_MCP || name === LEGACY_MCP
}

// A current selection, including false, takes precedence over an old one.
// Limit fallback to built-ins so third-party plugin names remain distinct.
export function builtInChoice(choices, id) {
  const value = choices?.[id]
  if (value !== undefined || !id.startsWith("clanker-")) return value
  const suffix = id.slice("clanker-".length)
  return choices?.["acode-" + suffix] ?? choices?.["occ-" + suffix]
}

const record = value => value !== null && typeof value === "object" && !Array.isArray(value)

function renameKeys(map, identify) {
  if (!record(map)) return
  for (const key of Object.keys(map)) {
    const next = identify(key)
    if (next === key) continue
    const saved = map[key]
    if (!Object.hasOwn(map,next)) map[next] = saved
    else if (record(saved) && record(map[next])) map[next] = { ...saved, ...map[next] }
    delete map[key]
  }
}

function modelList(object, key) {
  const values = object?.[key]
  if (Array.isArray(values) && values.some(value => canonicalModel(value) !== value))
    object[key] = [...new Set(values.map(canonicalModel))]
}

// Normalize detached settings before merging them with other windows. Use
// only typed fields. In particular, prompts, titles, file names, secrets,
// memory IDs and arbitrary provider data may contain the same characters.
export function normalizeClankerSettings(settings) {
  if (!record(settings)) return settings
  if (typeof settings.model === "string") settings.model = canonicalModel(settings.model)
  if (Object.hasOwn(settings,"acodeMcp")) {
    settings.clankerMcp ??= settings.acodeMcp
    delete settings.acodeMcp
  }
  for (const map of [settings.mcpAccess, settings.harnessAccess, settings.sdkDefaults,
    settings.orchestrator?.harnesses, settings.subagentRouting?.harnesses])
    renameKeys(map, canonicalEngine)
  for (const map of [settings.modelEffort, settings.favoriteVariants, settings.modelContextLimits])
    renameKeys(map, canonicalModel)
  for (const key of ["favoriteModels", "recentModels"]) modelList(settings,key)
  for (const [map, normalize] of [[settings.sessionEngines,canonicalEngine],[settings.sessionModels,canonicalModel]]) {
    if (record(map)) for (const id of Object.keys(map)) map[id] = normalize(map[id])
  }
  for (const key of ["selected","excluded"]) modelList(settings.orchestrator,key)
  for (const row of [settings.fableFallback, ...Object.values(settings.repoWorkspaces ?? {})])
    if (record(row) && typeof row.model === "string") row.model = canonicalModel(row.model)
  return settings
}
