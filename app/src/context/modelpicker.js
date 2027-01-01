import { CLANKER_ENGINE, CLANKER_MODEL_PREFIX, canonicalEngine, canonicalModel, providerModel } from "./identity.js"
import { allowedProvider, eligibleModels, excludedModel } from "./modelpolicy.js"

// Picker and favorite policy. Session, billing and transcript layers still understand historical ids.
const ranks = new Map(["openai", "codex", "anthropic", "claude", "google", "antigravity", "opencode", "opencode-zen", "opencode-go", "deepseek", "dsh"].map((id, i) => [id, i]))
function rank(id) {
  id = providerModel(id)
  if (/^(?:opencode\/)?ollama(?:-local)?(?:\/|$)/.test(id)) return 100
  return ranks.get(id.split("/")[0]) ?? 50
}

export const providerOrder = (a, b) => rank(a.id) - rank(b.id)
export const modelOrder = (a, b) => rank(a.value.includes("/") ? a.value : "anthropic") - rank(b.value.includes("/") ? b.value : "anthropic")

const modelSearchText = value => String(value ?? "").normalize("NFKC").toLowerCase().replace(/\p{Pd}/gu, "-")

/** Search offered rows only. A matching id never restores a hidden route. */
export function searchModelOptions(rows, query) {
  const phrase = modelSearchText(query).trim()
  if (!phrase) return rows
  const terms = phrase.split(/\s+/)
  const matches = []
  for (const row of rows) {
    const title = modelSearchText(row.title)
    const id = modelSearchText(row.model ?? row.value)
    const provider = modelSearchText(row.provider)
    const extras = modelSearchText([row.category, row.aliases, row.keywords, row.description, row.footer].flat().filter(Boolean).join(" "))
    let score = Number(phrase === id) * 70 + Number(phrase === title) * 50
    for (const term of terms) {
      if (title.startsWith(term)) score += 12
      else if (title.includes(term) || id.includes(term)) score += 9
      else if (provider.includes(term)) score += 6
      else if (extras.includes(term)) score += 3
      else { score = -1; break }
    }
    if (score >= 0) matches.push({ row, score })
  }
  const seen = new Set()
  return matches.sort((a, b) => b.score - a.score).flatMap(({ row }) => {
    if (seen.has(row.value)) return []
    seen.add(row.value)
    return [row]
  })
}

export function modelPickerGroups(rows) {
  const counts = new Map()
  for (const row of rows) {
    if (!row.category) continue
    counts.set(row.category, (counts.get(row.category) ?? 0) + 1)
  }
  return [...counts].map(([value, count]) => ({ value, title: value, count }))
}

const families = ["opus", "fable", "sonnet", "haiku"]
const family = (model) => (model.resolvedModel ?? model.value).match(/opus|fable|sonnet|haiku/i)?.[0]?.toLowerCase()
const versionOf = (model) => (model.resolvedModel ?? model.value).match(/-(\d{1,2})(?:[.-](\d{1,2}))?(?=$|\[|-\d{8}|-(?:opus|fable|sonnet|haiku))/)
const versionNumber = (model) => {
  const match = versionOf(model)
  return match ? Number(match[1]) + Number(match[2] ?? 0) / 100 : 0
}

export function currentClaudeModels(list) {
  list = eligibleModels(list)
  const newest = new Map()
  for (const model of list) {
    const key = family(model)
    if (key && !model.deprecated) newest.set(key, Math.max(newest.get(key) ?? 0, versionNumber(model)))
  }
  const priority = (model) => {
    const i = families.indexOf(family(model))
    return i < 0 ? families.length : i
  }
  return list.filter((m) => m.value !== "default" && !m.deprecated &&
    (families.includes(m.value) || !family(m) || versionNumber(m) >= newest.get(family(m))))
    .sort((a, b) => priority(a) - priority(b))
    .map((model) => {
      const version = versionOf(model)
      const name = model.displayName.replace(/\s*\(.*\)$/, "")
      const displayName = version && !/\d/.test(name) ? name + " " + version.slice(1).filter(Boolean).join(".") : name
      return { ...model, displayName }
    })
}

// Compare the actual model, including when a gateway prefixes its own provider.
// Only known version schemes participate. A custom id, local install or size
// tag can carry digits without being an upgrade of anything else.
const versioned = new Set([
  "gpt-", "o", "claude-opus-", "claude-sonnet-", "claude-haiku-", "claude-fable-",
  "deepseek-v", "gemini-", "glm-", "kimi-k", "minimax-m", "mimo-v", "qwen",
  "muse-ember-", "muse-spark-", "muse-wonder-", "mistral-large-", "flint-v", "hy",
  "jev-", "longcat-", "nemotron-", "step-", "subq-savant-", "amazon-ergo-",
])
function release(provider, model) {
  const parts = model.id.toLowerCase().split("/")
  if (/^ollama(?:-local)?$/.test(provider) || parts.some((p) => /^ollama(?:-local)?$/.test(p))) return
  let id = parts.at(-1)
  // DeepSeek's model value is a JSON tuple and its rolling alias has no version.
  if (provider === "dsh") id = model.label?.split("·").at(-1).trim().toLowerCase() ?? id
  return parseRelease(id)
}

function parseRelease(id, local = false) {
  const snapshot = id.match(/-(\d{4}-\d\d-\d\d|\d{8})$/)?.[1]
  if (snapshot) id = id.slice(0, -snapshot.length - 1)
  id = id.replace(/^claude-(\d+(?:[.-]\d+)?)-(opus|sonnet|haiku|fable)\b/, "claude-$2-$1")
    .replace(/^(claude-(?:opus|sonnet|haiku|fable)-\d+)-(\d+)\b/, "$1.$2")
  const m = /^([a-z-]+)(\d+)(?:\.(\d+))?(-[a-z][\w-]*)?$/.exec(id)
  if (!m || !(versioned.has(m[1]) || (local && ["llama", "gemma", "phi"].includes(m[1])))) return
  return {
    family: m[1] + (m[4] ?? ""),
    major: Number(m[2]), minor: Number(m[3] ?? 0),
    date: snapshot ? Number(snapshot.replaceAll("-", "")) : Infinity,
  }
}

function newer(a, b) {
  return !b || (a.major - b.major || a.minor - b.minor || a.date - b.date) > 0
}

// Unlike display grouping, a saved choice binds the entire route, tag and
// snapshot policy. Never infer a replacement from a label or resolved alias.
function favoriteRelease(value) {
  if (typeof value !== "string") return
  const slash = value.lastIndexOf("/") + 1
  const route = value.slice(0, slash)
  const name = value.slice(slash)
  const tag = name.match(/:[\w.-]+$|\[\w+\]$/)?.[0] ?? ""
  const local = /(?:^|\/)ollama(?:-local)?\//.test(route)
  const v = parseRelease(name.slice(0, name.length - tag.length), local)
  if (!v || v.major > 99 || v.minor > 99) return
  return { ...v, value, key: JSON.stringify([route, v.family, tag, Number.isFinite(v.date)]) }
}

export function upgradeFavorites(favorites = [], favoriteVariants = {}, providers = [], claudeModels = []) {
  favorites = eligibleModels(favorites).map(canonicalModel)
  favoriteVariants = Object.fromEntries(Object.entries(favoriteVariants).filter(([id]) =>
    !excludedModel(id) && (canonicalModel(id) === id || !Object.hasOwn(favoriteVariants, canonicalModel(id))))
    .map(([id, variants]) => [canonicalModel(id), variants]))
  if (!favorites.length) return { favorites, favoriteVariants, upgrades: [] }
  const newest = new Map()
  const usesClanker = favorites.some(value => typeof value === "string" && value.startsWith(CLANKER_MODEL_PREFIX))
  function offer(value) {
    const v = favoriteRelease(value)
    if (v && newer(v, newest.get(v.key))) newest.set(v.key, v)
  }
  for (const provider of providers) {
    if (!allowedProvider(provider.id, provider)) continue
    for (const model of provider.models) {
      if (model.deprecated || !model.id || excludedModel(model)) continue
      const value = canonicalEngine(provider.id) + "/" + model.id
      offer(value)
      if (usesClanker && canonicalEngine(provider.id) !== CLANKER_ENGINE) offer(CLANKER_MODEL_PREFIX + value)
    }
  }
  for (const model of claudeModels) {
    if (model.value && !model.deprecated && !excludedModel(model)) offer(model.value)
  }

  const upgrades = []
  const result = new Set()
  const variants = { ...favoriteVariants }
  for (const from of new Set(favorites)) {
    const current = favoriteRelease(from)
    const next = current && newest.get(current.key)
    if (!next || !newer(next, current)) {
      result.add(from)
      continue
    }
    const to = next.value
    upgrades.push({ from, to })
    result.add(to)
    if (variants[from]) {
      variants[to] = [...new Set([...(variants[to] ?? []), ...variants[from]])]
      delete variants[from]
    }
  }
  return { favorites: [...result], favoriteVariants: variants, upgrades }
}

// Keep every route to the latest version. A cached list from an inaccessible
// API must never displace a usable native model. Do not edit the raw catalogs
// used to resume a conversation or price a historical turn.
export function currentProviderModels(providers, hosted = true) {
  const newest = new Map()
  const rows = providers.filter(p => allowedProvider(p.id,p)).map((item) => {
    const provider = { ...item, models: eligibleModels(item.models) }
    const own = new Map()
    const available = provider.harness || (hosted && !["access denied", "key rejected", "list unavailable"].includes(provider.status))
    const releases = provider.models.map((model) => {
      const version = release(provider.id, model)
      if (version) {
        const key = version.family
        if (newer(version, own.get(key))) own.set(key, version)
        if (available && newer(version, newest.get(key))) newest.set(key, version)
      }
      return version
    })
    return { provider, releases, own }
  })
  return rows.map(({ provider, releases, own }) => ({
    ...provider,
    models: provider.models.filter((model, i) => {
      const v = releases[i]
      if (!v) return true
      const global = newest.get(v.family)
      return !newer(own.get(v.family), v) && (!global || !newer(global, v))
    }),
  }))
}

// A dated snapshot adds no useful choice when its rolling alias is available.
export function selectableModels(ids, provider, catalogues) {
  const offered = new Set(ids)
  return ids.filter((value) => {
    if (excludedModel(provider, value)) return false
    const nested = provider === "opencode" && value.includes("/")
    const id = nested ? value.slice(value.indexOf("/") + 1) : value
    const source = nested ? value.split("/")[0] : provider
    const catalog = catalogues[source === "opencode-zen" ? "opencode" : source === "codex" ? "openai" : source]
    if (catalog?.[id]?.deprecated || excludedModel(catalog?.[id])) return false
    if (source === "google") {
      if (!/^(gemini-|gemma-)/.test(id) || /embedding|imagen|veo|lyria|aqa|tts|transcribe|audio|realtime|live|image-gen|image-preview|robotics/i.test(id)) return false
      const alias = value.replace(/-(?:\d{3}|\d{2}-\d{4}|\d{4}-\d{2}-\d{2})$/, "")
      return alias === value || !offered.has(alias)
    }
    if (source !== "openai" && source !== "codex") return true
    if (source === "openai" && (!/^(gpt-|o\d|codex|chatgpt)/.test(id) || /audio|realtime|tts|transcribe|image|search|embedding|moderation|instruct/.test(id))) return false
    const alias = value.replace(/-\d{4}-\d{2}-\d{2}$/, "")
    return alias === value || !offered.has(alias)
  })
}
