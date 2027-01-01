import { providerModel } from "./identity.js"

// Treat identity fields as tokens. Do not search prompts, descriptions,
// credentials or arbitrary substrings such as "precursor" and "grokking".
const excluded = /(?:^|[^a-z0-9])(grok(?:[ ._-]?build|[0-9]+(?:fast|mini|beta)?|code)?|(?:space[ ._-]?)?x[. _-]?ai|cursor(?:[0-9]+|ai|agent|cli|acp|ide|composer)?)(?=$|[^a-z0-9])/i

function brand(value) {
  if (typeof value !== "string") return
  if (value.includes("%")) {
    try { value = decodeURIComponent(value) } catch {}
  }
  // DeepSeek selectors can be JSON tuples with escaped characters.
  const word = excluded.exec(value.replace(/\\u([\da-f]{4})/gi, (_, code) => String.fromCharCode(parseInt(code,16))))?.[1]
  if (word) return /cursor|build/i.test(word) ? "Cursor" : "Grok"
}

export function modelBrand(...parts) {
  for (const part of parts) {
    const values = Array.isArray(part) ? part : !part || typeof part !== "object" ? [part] : [
      part.id, part.name, part.label, part.value, part.slug, part.model, part.modelId,
      part.displayName, part.display_name, part.resolvedModel, part.owned_by, part.providerId, part.group,
      part.provider, part.provider?.id, part.provider?.name]
    for (const value of values) {
      const result = brand(value)
      if (result) return result
    }
  }
}

export const excludedModel = (...parts) => !!modelBrand(...parts)

export function endpointBrand(value) {
  if (!value) return
  try {
    const url = new URL(value)
    return modelBrand(url.hostname, url.pathname)
  } catch { return }
}

export function eligibleEndpoint(value) {
  if (!value) return true
  try {
    const url = new URL(value)
    return !modelBrand(url.hostname, url.pathname)
  } catch { return false }
}

export const allowedProvider = (id, entry) => !excludedModel(id, entry?.name) &&
  eligibleEndpoint(entry?.baseURL) && eligibleEndpoint(entry?.options?.baseURL)
export const eligibleModels = values => Array.isArray(values) ? values.filter(value => !excludedModel(value)) : []

// A gateway may give an excluded backend an opaque ID. Remember that fact
// during the session, including updates containing just the current value.
export function modelChoices(rows, current) {
  const brands = new Map(rows.filter(row => excludedModel(row)).map(row => [row.id, modelBrand(row)]))
  const denied = new Set(brands.keys())
  const list = rows.filter(row => !denied.has(row.id))
  return { current, list, ...(denied.size && { denied:[...denied], deniedBrands:Object.fromEntries(brands) }) }
}

// Keep opaque aliases scoped to the provider that advertised them. A fresh
// successful scan replaces its previous evidence, including removed aliases.
const aliases = new Map()
export function discoveredModels(provider, rows, key = "id") {
  const denied = new Map(rows.filter(row => excludedModel(row)).map(row => [row[key], modelBrand(row)]))
  if (denied.size) aliases.set(provider, denied)
  else aliases.delete(provider)
  return rows.filter(row => !denied.has(row[key]))
}

export function routeBrand(value, providers = {}, choices) {
  const direct = modelBrand(value)
  if (direct || typeof value !== "string") return direct
  if (choices?.denied?.includes(value)) return choices.deniedBrands?.[value] ?? "Grok"
  const path = providerModel(value).split("#",1)[0].split("/")
  for (let i=0; i<(path[0]==="opencode" ? 2 : 1); i++) {
    const id = path[i], entry = providers?.[id]
    const kind = modelBrand(entry?.name) || endpointBrand(entry?.baseURL) || endpointBrand(entry?.options?.baseURL) ||
      aliases.get(id)?.get(path.slice(i+1).join("/"))
    if (kind) return kind
  }
}

export function routeExcluded(value, providers = {}, choices) {
  if (excludedModel(value) || choices?.denied?.includes(value)) return true
  if (typeof value !== "string" || !value.includes("/")) return false
  const route = providerModel(value).split("#",1)[0]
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
    throw new Error("This model or provider is excluded from Clanker-Code.")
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
