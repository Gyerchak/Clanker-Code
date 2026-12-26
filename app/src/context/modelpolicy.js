// Treat identity fields as tokens. Do not search prompts, descriptions,
// credentials or arbitrary substrings such as "precursor" and "grokking".
const excluded = /(?:^|[^a-z0-9])(?:grok(?:[0-9]+(?:fast|mini|beta)?|code)?|x[. _-]?ai|cursor(?:[0-9]+|ai|agent|cli|acp|ide|composer)?)(?:$|[^a-z0-9])/i

function blocked(value) {
  if (typeof value !== "string") return false
  if (excluded.test(value)) return true
  if (value.includes("%")) {
    try { value = decodeURIComponent(value) } catch {}
  }
  // DeepSeek selectors can be JSON tuples with escaped characters.
  return excluded.test(value.replace(/\\u([\da-f]{4})/gi, (_, code) => String.fromCharCode(parseInt(code,16))))
}

export function excludedModel(...parts) {
  return parts.some(part => {
    if (!part || typeof part !== "object") return blocked(part)
    if (Array.isArray(part)) return part.some(blocked)
    return [part.id, part.name, part.label, part.value, part.slug, part.model, part.modelId,
      part.displayName, part.display_name, part.resolvedModel, part.owned_by, part.providerId, part.group,
      part.provider, part.provider?.id, part.provider?.name].some(blocked)
  })
}

export function eligibleEndpoint(value) {
  if (!value) return true
  try {
    const url = new URL(value)
    return !blocked(url.hostname) && !blocked(url.pathname)
  } catch { return false }
}

export const allowedProvider = (id, entry) => !excludedModel(id, entry?.name) &&
  eligibleEndpoint(entry?.baseURL) && eligibleEndpoint(entry?.options?.baseURL)
export const eligibleModels = values => Array.isArray(values) ? values.filter(value => !excludedModel(value)) : []

// A gateway may give an excluded backend an opaque ID. Remember that fact
// during the session, including updates containing just the current value.
export function modelChoices(rows, current) {
  const denied = new Set(rows.filter(row => excludedModel(row)).map(row => row.id))
  const list = rows.filter(row => !denied.has(row.id))
  return { current, list, ...(denied.size && { denied:[...denied] }) }
}

// Keep opaque aliases scoped to the provider that advertised them. A fresh
// successful scan replaces its previous evidence, including removed aliases.
const aliases = new Map()
export function discoveredModels(provider, rows, key = "id") {
  const denied = new Set(rows.filter(row => excludedModel(row)).map(row => row[key]))
  if (denied.size) aliases.set(provider, denied)
  else aliases.delete(provider)
  return rows.filter(row => !denied.has(row[key]))
}

export function routeExcluded(value, providers = {}, choices) {
  if (excludedModel(value) || choices?.denied?.includes(value)) return true
  if (typeof value !== "string" || !value.includes("/")) return false
  const route = value.replace(/^acode\//, "").split("#",1)[0]
  const id = route.split("/",1)[0]
  if (aliases.get(id)?.has(route.slice(id.length+1))) return true
  if (!allowedProvider(id, providers?.[id])) return true
  if (id === "opencode") {
    const nested = route.split("/")[1]
    if (!allowedProvider(nested, providers?.[nested]) || aliases.get(nested)?.has(route.slice(id.length+nested.length+2))) return true
  }
  return false
}

export function checkDispatch(upstream, model) {
  if (routeExcluded(upstream?.model) || excludedModel(model) || !eligibleEndpoint(upstream?.baseURL))
    throw new Error("This model or provider is excluded from Agent Code.")
}

// Inspect only effective routing variables. Provider credentials and other
// inherited environment entries never participate in a model decision.
export function excludedClaudeRoute(env, overrides) {
  const get = name => overrides?.[name] ?? env[name]
  return !eligibleEndpoint(get("ANTHROPIC_BASE_URL")) ||
    ["ANTHROPIC_MODEL", "ANTHROPIC_SMALL_FAST_MODEL", "CLAUDE_CODE_SUBAGENT_MODEL",
      "ANTHROPIC_DEFAULT_OPUS_MODEL", "ANTHROPIC_DEFAULT_SONNET_MODEL", "ANTHROPIC_DEFAULT_HAIKU_MODEL"]
      .some(key => excludedModel(get(key)))
}
