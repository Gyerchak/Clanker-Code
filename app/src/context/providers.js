import { CLANKER_ENGINE, CLANKER_MODEL_PREFIX, canonicalEngine, canonicalModel } from "./identity.js"
import { clankerEnv } from "./environment.js"
import { allowedProvider, eligibleEndpoint, excludedModel, eligibleModels, discoveredModels, routeExcluded, checkDispatch } from "./modelpolicy.js"
import { currentProviderModels, providerOrder, selectableModels, upgradeFavorites } from "./modelpicker"
import { claudeAvailable } from "./claudesdk"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { createStore, reconcile } from "solid-js/store"
import { config, saveConfig } from "./config"
import { log } from "./log"
import { localModel, VARIANT } from "./local"
import { proxyURL, routerURL } from "./proxy"
import { authFile, readAuthFile, writeAuthEntries } from "./auth"
import { stateDir } from "./paths"
import { codexModels, discoverHarness, harnessById, harnessInfo, HARNESSES } from "./harnesses"
import { findBinary } from "./platform"
import { applyPersonalSeed } from "./personal"
import { instantEffort, isSolInstant } from "./solinstant"
import { GEMINI_BASE_URL, geminiAuthHeaders, isGeminiModel, isGoogleOpenAICompat, openAIPath, resolveGeminiSettings } from "./geminidefaults.js"

// ---------------------------------------------------------------------------
// Non-Anthropic providers. Claude Code talks to them through ANTHROPIC_BASE_URL: directly when the
// model answers the Anthropic Messages API, otherwise through Clanker-Code's translating proxy (proxy.ts).
// A model from one is stored as "<provider>/<model>".
// Clanker-Code keeps its own providers (config.json → providers) and keys (auth.ts: <data>/clanker-code/auth.json, 0600).
// On first start it imports what opencode has once (its config's providers, its auth.json keys); after that
// opencode's files are never read again and /connect writes only Clanker-Code's own file.
// ---------------------------------------------------------------------------



/** appOnly: served only to the provider's own app (OpenCode Zen's free tier); Clanker-Code runs these through opencode. */














const INFERENCE = "https://opencode.ai/inference"
const GO = INFERENCE + "/go"
const isConsole = (base) => base === INFERENCE || base === GO

const BUILTIN = {
  "opencode-zen": { name: "OpenCode Zen", baseURL: INFERENCE, kind: "opencode", order: 1 },
  "opencode-go": { name: "OpenCode Go", baseURL: GO, kind: "opencode", order: 3 },
  ollama: { name: "Ollama (local)", baseURL: "http://127.0.0.1:11434", kind: "ollama", order: 6 },
  "ollama-cloud": { name: "Ollama Cloud", baseURL: "https://ollama.com", kind: "ollama", order: 4 },
  // Listed once a key is saved (/connect); their models also run inside Claude Code through Clanker-Code's proxy.
  google: { name: "Google Gemini", baseURL: GEMINI_BASE_URL, kind: "gemini", order: 5 },
  deepseek: { name: "DeepSeek", baseURL: "https://api.deepseek.com", kind: "openai", order: 7 },
  anthropic: { name: "Anthropic API", baseURL: "https://api.anthropic.com", kind: "anthropic", order: 9 },
  openai: { name: "OpenAI", baseURL: "https://api.openai.com", kind: "openai", order: 8 },
}

/** models.dev ids for the opencode gateways, for per-model protocol and pricing. */
const MODELS_DEV                         = { openai: "openai", anthropic: "anthropic", google: "google", "opencode-zen": "opencode", "opencode-go": "opencode-go" }

export const [providers, setProviders] = createStore                          ({ list: [] })

const cacheFile = path.join(stateDir, "providers.json")







let cache
function loadCache()        {
  if (cache) return cache
  try {
    cache = JSON.parse(readFileSync(cacheFile, "utf8"))
  } catch {
    cache = {}
  }
  return cache
}
function saveCache() {
  try {
    mkdirSync(stateDir, { recursive: true })
    writeFileSync(cacheFile, JSON.stringify(cache))
  } catch (error) {
    log("provider cache write failed", error)
  }
}

// ---------------------------------------------------------------------------
// Clanker-Code's key store
// ---------------------------------------------------------------------------

export { authFile }

/** Provider keys from Clanker-Code's secrets file (auth.ts). */
function readAuth()                         {
  const out                         = {}
  for (const [id, value] of Object.entries     (readAuthFile())) if (value?.type === "api" && typeof value.key === "string" && value.key) out[id] = value.key
  return out
}

/** A provider's saved API key (Clanker-Code's auth.json), for harnesses that read it from their environment. */
export function apiKeyFor(id        ) {
  return readAuth()[id]
}

function writeAuth(keys                        ) {
  writeAuthEntries(
    (_, value) => value?.type === "api",
    Object.fromEntries(Object.entries(keys).map(([id, key]) => [id, { type: "api", key }])),
  )
  resolved = undefined
  goReading = undefined
}

/** Save (or with no key, remove) a provider's API key in Clanker-Code's own store. */
export function saveKey(id        , key                    ) {
  const keys = readAuth()
  if (key) keys[id] = key
  else delete keys[id]
  writeAuth(keys)
}

// ---------------------------------------------------------------------------
// One-time import from opencode (its config's providers and its auth.json keys)
// ---------------------------------------------------------------------------

const xdg = (env                    , ...fallback          ) => env ?? path.join(os.homedir(), ...fallback)

/** The opencode config's provider section; old (`provider`/`options`) and new (`providers`/`settings`) shapes. */
function opencodeProviders()                                                                                         {
  const dir = path.join(xdg(process.env.XDG_CONFIG_HOME, ".config"), "opencode")
  for (const file of ["opencode.json", "opencode.jsonc"]) {
    try {
      const text = readFileSync(path.join(dir, file), "utf8").replace(/^\s*\/\/.*$/gm, "")
      const json = JSON.parse(text)
      const section = json.providers ?? json.provider ?? {}
      const out                                       = {}
      for (const [id, value] of Object.entries     (section)) {
        const settings = value?.settings ?? value?.options ?? {}
        const models = Object.entries(value?.models ?? {}).filter(([key, info]) => !excludedModel(key, info)).map(([key]) => key)
        out[id] = { name: value?.name, apiKey: settings.apiKey, baseURL: settings.baseURL, models }
      }
      return out
    } catch {}
  }
  return {}
}

function opencodeAuth()                         {
  try {
    const json = JSON.parse(readFileSync(path.join(xdg(process.env.XDG_DATA_HOME, ".local", "share"), "opencode", "auth.json"), "utf8"))
    const out                         = {}
    for (const [id, value] of Object.entries     (json)) if (value?.type === "api" && typeof value.key === "string") out[id] = value.key
    return out
  } catch {
    return {}
  }
}

/** The key opencode would pick for a provider: its credential store by id ("opencode" = Zen) or endpoint, then its config. */
function opencodeKey(auth                        , id        , baseURL        , configKey         ) {
  const own = auth[id === "opencode-zen" ? "opencode" : id]
  if (own) return own
  if (baseURL === GO) return auth["opencode-go"] ?? configKey
  if (baseURL === INFERENCE) return auth["opencode"] ?? configKey
  if (baseURL.includes("ollama.com")) return auth["ollama-cloud"] ?? configKey
  return configKey
}

/**
 * Copy opencode's providers and keys into Clanker-Code's own config and key store, once (or again on request,
 * filling in only what Clanker-Code doesn't have yet). Keys that were in Clanker-Code's config.json move to the key store.
 */
export function importFromOpencode(force = false) {
  if (config.providersImported && !force) return { providers: 0, keys: 0 }
  const keys = readAuth()
  const before = { providers: Object.keys(config.providers ?? {}).length, keys: Object.keys(keys).length }
  const list = { ...(config.providers ?? {}) }
  for (const [id, entry] of Object.entries(list)) {
    if (entry.apiKey) keys[id] ??= entry.apiKey
    const { apiKey: _, ...rest } = entry
    list[id] = rest
  }
  const auth = opencodeAuth()
  const known = loadCache().modelsDev?.apis ?? {}
  for (const [id, oc] of Object.entries(opencodeProviders())) {
    if (!allowedProvider(id, oc)) continue
    const match = oc.name?.match(/^\s*(\d+)\.\s*(.*)$/)
    list[id] ??= {
      name: match?.[2]?.replace(/-/g, " ") ?? oc.name,
      baseURL: oc.baseURL,
      models: oc.models.length ? eligibleModels(oc.models) : undefined,
      order: match ? Number(match[1]) : undefined,
    }
    const baseURL = trimBase(list[id].baseURL ?? oc.baseURL ?? BUILTIN[id]?.baseURL ?? "")
    const key = opencodeKey(auth, id, baseURL, oc.apiKey)
    if (key) keys[id] ??= key
  }
  // Providers opencode only knew through a stored key (e.g. "llama"): endpoint and name from models.dev.
  for (const [id, key] of Object.entries(auth)) {
    if (!allowedProvider(id, list[id])) continue
    if (id === "opencode") keys["opencode-zen"] ??= key
    else if (BUILTIN[id] || list[id]) keys[id] ??= key
    else if (known[id] && allowedProvider(id, { name:known[id].name, baseURL:known[id].api })) {
      list[id] = { name: known[id].name, baseURL: known[id].api }
      keys[id] ??= key
    }
  }
  config.providers = list
  config.providersImported = new Date().toISOString()
  saveConfig()
  writeAuth(keys)
  const imported = { providers: Object.keys(list).length - before.providers, keys: Object.keys(keys).length - before.keys }
  log("imported from opencode", imported)
  return imported
}

// Saved Zen URLs and SDK-specific URLs both identify the same Console catalog.
// Keep custom endpoints intact, including Console connections under /custom/.
function trimBase(url) {
  const base = url.replace(/\/+$/, "").replace(/\/v1$/, "")
  const root = base.replace(/\/(anthropic|openai)$/, "")
  if (root === "https://opencode.ai/zen") return INFERENCE
  if (root === "https://opencode.ai/zen/go") return GO
  if (isConsole(root)) return root
  if (/^https:\/\/generativelanguage\.googleapis\.com\/v1beta$/i.test(base)) return GEMINI_BASE_URL
  return base
}

function upstreamBase(provider, protocol) {
  const base = provider.baseURL
  if (provider.kind !== "opencode" || !isConsole(base)) return base
  return base + (protocol === "anthropic" ? "/anthropic" : "/openai")
}
const isLocal = (url        ) => /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:|\/|$)/.test(url)

function kindOf(id        , baseURL        )                   {
  if (BUILTIN[id]) return BUILTIN[id].kind
  if (isConsole(baseURL)) return "opencode"
  if (baseURL.includes("ollama.com") || /:11434$/.test(baseURL)) return "ollama"
  if (/^https:\/\/generativelanguage\.googleapis\.com(?:\/|$)/i.test(baseURL) && !isGoogleOpenAICompat(baseURL)) return "gemini"
  return "openai"
}

/** Every configured provider, without models (cheap, synchronous; re-read every few seconds). */
let resolved
function resolveAll()             {
  if (resolved && Date.now() - resolved.time < 3000) return resolved.list
  resolved = { time: Date.now(), list: readAll() }
  return resolved.list
}

function readAll()             {
  applyPersonalSeed()
  importFromOpencode()
  const keys = readAuth()
  const ids = [...new Set([...Object.keys(BUILTIN), ...Object.keys(config.providers ?? {})])]
  const list             = []
  for (const id of ids) {
    const own = config.providers?.[id]
    const builtin = BUILTIN[id]
    if (own?.enabled === false || !allowedProvider(id,own)) continue
    const rawBase = own?.baseURL ?? builtin?.baseURL
    if (!rawBase) continue
    const baseURL = own?.custom ? rawBase : trimBase(rawBase)
    const local = isLocal(baseURL)
    const apiKey = keys[id] ?? own?.apiKey ?? (local && !own?.custom ? "local" : undefined)
    if (!apiKey && !own?.custom) continue
    const kind = own?.custom ? "openai" : kindOf(id, baseURL)
    const name = builtin?.name ?? own?.name ?? id
    const order = own?.order ?? builtin?.order ?? 50
    const protocol = ["chat", "responses", "anthropic", "gemini"].includes(own?.protocol) ? own.protocol :
      kind === "gemini" ? "gemini" :
      kind === "anthropic" || /^https:\/\/api\.anthropic\.com(?:\/|$)/.test(baseURL) ? "anthropic" : undefined
    list.push({ id, name, baseURL, apiKey, kind, protocol, local, configModels: eligibleModels(own?.models), order, sessionHeader: kind === "opencode" })
  }
  // Built-in entries only when Clanker-Code's own providers don't already point at the same endpoint.
  const configured = (item          ) => !!config.providers?.[item.id]
  return list
    .filter((item) => !BUILTIN[item.id] || configured(item) || !list.some((other) => other !== item && configured(other) && other.baseURL === item.baseURL))
    .sort((a, b) => a.order - b.order)
}

// The public catalog cannot confirm Go access. Share the authenticated usage
// request between the meters and /connect, including during startup.
let goReading
let reportGo
export function onGoUsage(fn) { reportGo = fn }
export function goUsage() {
  const provider = resolveAll().find((item) => item.id === "opencode-go" && item.baseURL === GO)
  if (!provider) {
    goReading = undefined
    reportGo?.()
    return Promise.resolve({})
  }
  if (goReading?.key === provider.apiKey && Date.now() - goReading.time < 30_000) return goReading.result
  const result = getJSON(GO + "/v1/usage", provider.apiKey, 10_000)
    .then(({ usage }) => ({ usage }))
    .catch((error) => {
      if (error.status === 401) return { status: "key rejected" }
      if (error.status === 403) return { status: "Go access denied" }
      log("go usage unavailable", String(error))
      return {}
    })
  goReading = { key: provider.apiKey, time: Date.now(), result }
  result.then(data => {
    if (goReading?.result === result) reportGo?.(data.usage)
  })
  return result
}

function resolve(id        ) {
  if (!allowedProvider(id, config.providers?.[id])) return
  return resolveAll().find((item) => item.id === id) ?? (BUILTIN[id] ? { id, ...BUILTIN[id], apiKey: "local", configModels: [], sessionHeader: false } : undefined)
}

async function getJSON(url, apiKey, timeout = 4000, protocol = false)               {
  if (!eligibleEndpoint(url)) throw new Error("Provider excluded")
  const auth = protocol === true || protocol === "anthropic"
    ? { "anthropic-version": "2023-06-01", ...(apiKey && { "x-api-key": apiKey }) }
    : protocol === "gemini"
      ? geminiAuthHeaders(apiKey)
      : apiKey ? { authorization: `Bearer ${apiKey}` } : {}
  const response = await fetch(url, {
    redirect: "error",
    headers: { "user-agent": "clanker-code/1.0", ...auth },
    signal: AbortSignal.timeout(timeout),
  })
  if (!response.ok) throw Object.assign(new Error(`${response.status} ${url}`), { status: response.status })
  return response.json()
}

// Pricing and protocol caches normalize different parts of the same directory.
let directoryRequest
export function modelDirectory() {
  directoryRequest ??= getJSON("https://models.dev/api.json", undefined, 8000)
    .then(all => Object.fromEntries(Object.entries(all)
      .filter(([id, entry]) => allowedProvider(id, entry) && eligibleEndpoint(entry.api))
      .map(([id, entry]) => [id, { ...entry, models:Object.fromEntries(Object.entries(entry.models ?? {})
        .filter(([key, info]) => !excludedModel(key, info))) }])))
    .finally(() => { directoryRequest = undefined })
  return directoryRequest
}

/** models.dev catalogue (cached for a day): per-model protocol and pricing for the opencode gateways. */
async function modelsDev(force = false) {
  const state = loadCache()
  if (!force && state.modelsDev?.apis && state.modelsDev.v === 3 && Date.now() - state.modelsDev.time < 86_400_000) return state.modelsDev.data
  try {
    const all = await modelDirectory()
    const data                      = {}
    for (const id of Object.values(MODELS_DEV)) {
      data[id] = Object.fromEntries(
        Object.entries     (all[id]?.models ?? {}).filter(([key]) => !excludedModel(key)).map(([model, info]) => [
          model,
          { npm: info.provider?.npm, free: info.cost?.input === 0 && info.cost?.output === 0, deprecated: ["deprecated", "retired", "removed"].includes(info.status) || undefined },
        ]),
      )
    }
    const apis                                                = {}
    for (const [id, info] of Object.entries     (all))
      if (!excludedModel(id,info?.name) && typeof info?.api === "string" && /openai-compatible/.test(info.npm ?? "")) apis[id] = { api: info.api, name: info.name ?? id }
    state.modelsDev = { v: 3, time: Date.now(), data, apis }
    resolved = undefined
    saveCache()
    return data
  } catch (error) {
    log("models.dev unavailable", error)
    return state.modelsDev?.data ?? {}
  }
}

/** The main Clanker-Code's provider cache, for a box (its launcher names the main state folder). */
function sharedModels(key        )                       {
  const dir = clankerEnv("SHARED_STATE")
  if (!dir) return undefined
  try {
    return JSON.parse(readFileSync(path.join(dir, "providers.json"), "utf8")).models?.[key]
  } catch {
    return undefined
  }
}

async function listModels(provider, data)                           {
  const state = loadCache()
  const go = provider.id === "opencode-go" && provider.baseURL === GO ? goUsage() : undefined
  const key = `${provider.id}@${provider.baseURL}`
  const catalogue = MODELS_DEV[provider.id] ? (data[MODELS_DEV[provider.id]] ?? {}) : {}
  let ids = []
  let status = "connected"
  const failed = (error) => {
    if (error.status === 401) status = "key rejected"
    else if (error.status === 403) status = "access denied"
    else if (status === "connected") status = "list unavailable"
  }
  try {
    if (provider.kind === "ollama") {
      // Local Ollama lists what is installed; for Ollama Cloud the configured list is the user's pick.
      if (!isLocal(provider.baseURL) && provider.configModels.length) {
        ids = provider.configModels
        status = "configured"
      }
      else ids = discoveredModels(provider.id, (await getJSON(`${provider.baseURL}/api/tags`, provider.apiKey, 2000)).models ?? [], "name")
        .map(model => model.name).filter(name => !VARIANT.test(name)).sort()
    } else if (provider.protocol === "gemini" || provider.kind === "gemini") {
      const answer = await getJSON(`${provider.baseURL}/v1beta/models?pageSize=1000`, provider.apiKey, 8000, "gemini")
      ids = discoveredModels(provider.id, (answer.models ?? [])
        .filter((model) => !Array.isArray(model.supportedGenerationMethods) || model.supportedGenerationMethods.includes("generateContent"))
        .map((model) => ({ ...model, id: String(model.name ?? model.id ?? "").replace(/^models\//, "") })))
        .map((model) => model.id).sort()
    } else {
      const list = (apiKey         ) => getJSON(`${provider.baseURL}${openAIPath(provider.baseURL, "/models")}`, apiKey, 8000, provider.protocol === "anthropic")
      // Prefer the workspace catalog. A public list never proves the key works.
      const answer = await list(provider.apiKey).catch((error) => {
        if (!isConsole(provider.baseURL) || ![401, 403].includes(error.status)) throw error
        failed(error)
        log("model list authorization", provider.id, error.status, "using public catalog")
        return list(undefined)
      })
      ids = discoveredModels(provider.id, answer.data ?? [])
        .filter((model) => !isConsole(provider.baseURL) || !model.type || model.type === "chat")
        .map((model) => model.id).sort()
    }
    ids = [...new Set(eligibleModels(ids).filter(id => typeof id === "string" && id.trim()))]
    if (status === "connected") {
      state.models = { ...state.models, [key]: ids }
      saveCache()
    }
  } catch (error) {
    failed(error)
    log("model list failed", provider.id, String(error))
    // Without a live list (a rejected key, offline): everything known about the provider, so no model goes missing.
    const known = Object.entries(provider.id === "openai" ? {} : catalogue)
      .filter(([, info]     ) => !info?.deprecated)
      .map(([id]) => id)
    const legacy = isConsole(provider.baseURL) ? key.replace(INFERENCE, "https://opencode.ai/zen") : undefined
    const local = state.models?.[key] ?? (legacy && state.models?.[legacy])
    const shared = sharedModels(key) ?? (legacy && sharedModels(legacy))
    ids = [...new Set([...(local ?? []), ...(shared ?? []), ...provider.configModels, ...known])].sort()
  }
  if (!ids.length && provider.configModels.length) {
    ids = provider.configModels
    if (status === "connected") status = "configured"
  }
  ids = selectableModels(ids, provider.id, data).filter(id => !routeExcluded(provider.id + "/" + id, config.providers))
  const models = ids.map((id) => ({ id, free: catalogue[id]?.free || /-free$/.test(id) || undefined }))
  // Zen's free tier only serves the opencode app itself ("FreeTierError"): these tabs run inside opencode (acp.ts).
  if (provider.id === "opencode-zen") for (const model of models) if (model.free) model.appOnly = true
  if (go && status !== "key rejected") status = (await go).status ?? status
  return { models, status }
}

/**
 * OpenCode Zen's free models answer only the opencode app ("FreeTierError" elsewhere): Clanker-Code runs them
 * through opencode itself. Returns opencode's own id ("opencode/<model>") for such models.
 */
export function opencodeModel(value                    )                     {
  const split = splitModel(value)
  if (split?.provider.id !== "opencode-zen") return undefined
  const listed = providers.list.find((provider) => provider.id === "opencode-zen")?.models.find((model) => model.id === split.model)
  const free = listed ? !!listed.appOnly : !!loadCache().modelsDev?.data?.opencode?.[split.model]?.free || /-free$/.test(split.model)
  return free ? `opencode/${split.model}` : undefined
}

// Recompute the whole picker after any adapter refresh. Otherwise an old
// gateway entry can survive when Codex discovers a newer release later, or a
// still-available older release can disappear permanently on withdrawal.
let catalogues = []
function publishProviders(list) {
  list = list.filter(provider => allowedProvider(provider.id, provider))
  catalogues = list
  // Connected providers now have an independent runner even without the Claude SDK.
  // A faster release on a different route must not remove a connected server's only model.
  const choices = currentProviderModels(list.filter(p => p.harness))
  const connected = list.filter(p => !p.harness).map(p => currentProviderModels([p])[0])
  const visible = [...choices, ...connected].filter(p => p.models.length).sort(providerOrder)
  setProviders("list", visible)
  return visible
}

// Only confirmed catalogues move a saved favourite. A tab's model, recent
// history and per-session effort are deliberately independent of this list.
export function updateModelFavorites(sources, claude = []) {
  const change = upgradeFavorites(config.favoriteModels, config.favoriteVariants, sources, claude)
  if (!change.upgrades.length) return
  config.favoriteModels = change.favorites
  config.favoriteVariants = change.favoriteVariants
  for (const { from, to } of change.upgrades) {
    if (config.modelEffort?.[from] && !config.modelEffort[to]) config.modelEffort[to] = config.modelEffort[from]
  }
  saveConfig()
  setProviders("upgrades", old => [...(old ?? []), ...change.upgrades].slice(-30))
}

let generation = 0
let manualRefresh
export function refreshModelLists() {
  manualRefresh ??= refreshProviders({ force: true }).finally(() => { manualRefresh = undefined })
  return manualRefresh
}

export function modelScanSummary() {
  const local = providers.list.filter(p => p.local && p.status === "connected").reduce((n, p) => n + p.models.length, 0)
  const unavailable = Object.values(providers.statuses ?? {}).filter(status => !["connected", "configured"].includes(status)).length
  const upgrades = providers.upgrades?.length ?? 0
  return { local, unavailable, upgrades }
}

/** Whether a direct provider is already configured or offers a usable model. */
export function directProviderReady() {
  const connections = resolveAll()
  return connections.some(provider => !provider.local && provider.apiKey &&
    !["key rejected", "access denied"].includes(providers.statuses?.[provider.id])) ||
    providers.list.some(provider => provider.status === "connected" && provider.models.some(model => !model.appOnly))
}

/** Read model metadata only. Publish the installed models while the network
 * is still busy. A later refresh always supersedes obsolete network results. */
export async function refreshProviders({ discover = true, force = false } = {}) {
  const scan = ++generation
  resolved = undefined
  const connections = resolveAll()
  const started = Date.now()
  const native = discover ? discoverHarnessModels(force) : undefined
  const metadata = modelsDev(force)
  const rows = new Map()
  const publish = () => {
    if (scan !== generation) return
    const list = connections.map(p => rows.get(p.id) ?? catalogues.find(prev => prev.id === p.id)).filter(Boolean)
    setProviders("statuses", reconcile(Object.fromEntries(list.map(({ id, status }) => [id, status]))))
    return publishProviders([...list, ...harnessProviders()])
  }
  setProviders("refreshing", true)
  publish()
  try {
    await Promise.all(connections.map(async provider => {
      const { id, name, local, baseURL, kind } = provider
      const data = MODELS_DEV[id] ? await metadata : {}
      const found = await listModels(provider, data)
      if (scan !== generation) return
      const row = { id, name, local, baseURL, kind, ...found }
      rows.set(id, row)
      if (row.status === "connected") updateModelFavorites([row])
      if (local) publish()
    }))
    const usable = publish()
    if (force) await Promise.all([native, metadata])
    if (scan === generation) setProviders("lastRefresh", started)
    return usable ?? providers.list
  } finally {
    if (scan === generation) setProviders("refreshing", false)
  }
}

// Session options and adapter setup only. No session/prompt is dispatched.
export async function discoverHarnessModels(force = false) {
  await Promise.all(HARNESSES.filter(h => !h.builtin && findBinary(h.bin, { refresh: force })).map(async harness => {
    const entry = await discoverHarness(harness, apiKeyFor, force)
    if (!entry || (entry.error && !harness.setup)) return
    refreshHarnessModels(harness.id, !entry.error)
  }))
}

export function refreshHarnessModels(id, confirmed = false) {
  const harness = harnessById(id)
  const entry = harnessInfo(id)
  if (!harness || harness.builtin || (!entry?.models && id !== "codex" && !harness.setup)) return
  const next = harnessProvider(harness, entry)
  if (confirmed) updateModelFavorites([next])
  const current = catalogues.find((provider) => provider.id === id)
  if (current && JSON.stringify(current.models) === JSON.stringify(next.models)) return
  publishProviders([...catalogues.filter((provider) => provider.id !== id), next])
}

function harnessProvider(harness, entry) {
  const codex = harness.id === "codex" ? codexModels() : undefined
  let list = (entry?.models ?? []).filter((m) => typeof m?.id === "string" && m.id && m.id !== "@current")
  if (harness.setup && entry?.error) list = []
  if (codex?.size) {
    // A fresh cache can add a model before daily ACP discovery, or withdraw one
    // while a resumed conversation still advertises it. Preserve custom gateways.
    const refreshed = !entry?.error && entry?.time > codex.fetchedAt
    const custom = list.filter((m) => !codex.has(m.id) && (refreshed || !/^(?:gpt-|codex-|o\d)/i.test(m.id)))
    list = [...codex].filter(([id, m]) => !m.hidden && (!isSolInstant("codex/" + id) || instantEffort(m.efforts)))
      .sort(([, a], [, b]) => (a.priority ?? Infinity) - (b.priority ?? Infinity))
      .map(([id, m]) => ({ id, name: m.name, maxContext: m.maxContext }))
      .concat(custom)
  }
  const visible = new Set(selectableModels(list.map((m) => m.id), harness.id, loadCache().modelsDev?.data ?? {}))
  const models = list.filter((m) => visible.delete(m.id) && !(m.id.startsWith("ollama/") && VARIANT.test(m.id)))
    .filter(model => !excludedModel(model.name)).map((model) => ({ id: model.id, label: model.name, maxContext: model.maxContext }))
  return { id: harness.id, name: harness.name, baseURL: "", harness: true, models }
}

// Read the actual /models rows. Before the picker loads, use its exact builder.
export function workerModelOptions(engine) {
  const listed = providers.list.find((provider) => provider.id === engine)
  if (listed) return listed.models
  if (catalogues.some((provider) => provider.id === engine)) return []
  const harness = harnessById(engine)
  if (!harness || harness.builtin) return []
  return currentProviderModels([...catalogues.filter(p => p.harness), harnessProvider(harness, harnessInfo(engine))]).at(-1).models
}

/** The installed harnesses with the models they listed last time. */
function harnessProviders() {
  return HARNESSES.filter((harness) => !harness.builtin && findBinary(harness.bin)).map((harness) => harnessProvider(harness, harnessInfo(harness.id)))
}

/** Each harness: installed or not, its models, the last discovery error and how to install it. */
export function harnessStatus() {
  return HARNESSES.map((harness) => ({ ...harness, installed: harness.builtin === true || !!findBinary(harness.bin), info: harnessInfo(harness.id) }))
}

/**
 * The harness that runs a model value, with the harness's own model id: "dsh/<model>", "codex/<model>",
 * "opencode/<provider/model>", and OpenCode Zen's free models (served only to opencode itself).
 */
export function harnessModel(value                    ) {
  value = canonicalModel(value)
  if (value?.startsWith(CLANKER_MODEL_PREFIX)) return { harness: harnessById(CLANKER_ENGINE), model: value.slice(CLANKER_MODEL_PREFIX.length) }
  const zen = opencodeModel(value)
  if (zen) return { harness: harnessById("opencode"), model: zen }
  const split = splitModel(value)
  const harness = split && harnessById(split.provider.id)
  return harness ? { harness, model: split.model } : undefined
}

/** Split "ollama/qwen3:14b" into provider + model; Anthropic models return undefined. */
export function splitModel(value                    )                                                                         {
  if (!value) return undefined
  value = canonicalModel(value)
  // Keep the underlying provider for prices, local capabilities and variants.
  // harnessModel() alone decides who runs a turn.
  if (value.startsWith(CLANKER_MODEL_PREFIX) && value !== CLANKER_MODEL_PREFIX + "@current") value = value.slice(CLANKER_MODEL_PREFIX.length)
  const slash = value.indexOf("/")
  if (slash < 0) return undefined
  const id = value.slice(0, slash)
  const harness = harnessById(id)
  const known =
    providers.list.find((item) => item.id === id) ?? (BUILTIN[id] ? { id, name: BUILTIN[id].name } : harness ? { id, name: harness.name } : resolve(id))
  if (!known) return undefined
  return { provider: known, model: value.slice(slash + 1) }
}

export function providerName(value                    ) {
  const split = splitModel(value)
  return split ? (split.provider.name ?? split.provider.id) : "Anthropic"
}

/** Resolve the API from configuration, provider metadata or a previously recorded choice. */
async function protocolOf(provider, model) {
  if (provider.protocol) return provider.protocol
  if (provider.kind === "ollama") return "anthropic"
  if (provider.kind === "gemini") return "gemini"
  // OpenAI's own API serves its newest models (gpt-5, *-codex) only through the Responses API.
  if (provider.id === "openai") return "responses"
  if (provider.kind === "openai") return "chat"
  const npm = (await modelsDev())[MODELS_DEV[provider.id] ?? "opencode"]?.[model]?.npm
  if (npm === "@ai-sdk/anthropic") return "anthropic"
  if (npm === "@ai-sdk/openai") return "responses"
  // Console translates text models. Never spend a prompt probing for a protocol.
  if (isConsole(provider.baseURL)) return npm === "@ai-sdk/openai-compatible" ? "chat" : "anthropic"
  const state = loadCache()
  const key = `${provider.baseURL}|${model}`
  if (state.protocols?.[key]) return state.protocols[key]
  return npm === "@ai-sdk/openai-compatible" ? "chat" : "anthropic"
}

// Only a user turn may create a context variant. Metadata discovery never
// generates a token, starts a model or creates a new local tag.
export async function directProvider(value, sessionId, effort, signal) {
  if (routeExcluded(value, config.providers)) throw new Error("This model is excluded from Clanker-Code.")
  const slash = value.indexOf("/")
  const id = value.slice(0, slash)
  const model = value.slice(slash + 1)
  const provider = slash > 0 && model && !harnessById(id) && resolveAll().find(item => item.id === id)
  if (!provider) throw new Error("Connect this provider with /connect or choose another model with /models.")
  if (opencodeModel(value)) throw new Error("This model requires opencode. Choose its opencode entry in /models.")
  const protocol = await protocolOf(provider, model)
  signal?.throwIfAborted()
  const actual = provider.kind === "ollama" && provider.local ? await localModel(provider.baseURL, model, signal) : model
  checkDispatch(provider, actual)
  const gemini = protocol === "gemini" || isGeminiModel(value) ? resolveGeminiSettings(config.geminiDefaults) : undefined
  return {
    model: actual,
    upstream: {
      baseURL: upstreamBase(provider, protocol), protocol, apiKey: provider.apiKey,
      headers: provider.sessionHeader ? { "x-opencode-session": sessionId } : undefined,
      model: value + "#" + (effort || "default"),
      webAccess: false,
      ...(gemini && Object.keys(gemini).length ? { gemini } : {}),
    },
  }
}

/** Environment for a Claude Code process that should talk to a third-party provider. */
export async function providerEnv(value, sessionId, webAccess = false)                                              {
  if (routeExcluded(value, config.providers)) throw new Error("This model is excluded from Clanker-Code.")
  const split = splitModel(value)
  if (!split) return undefined
  const provider = resolve(split.provider.id)
  if (!provider?.apiKey) {
    log("provider without api key", split.provider.id)
    return undefined
  }
  const protocol = await protocolOf(provider, split.model)
  const session = provider.sessionHeader && sessionId ? { "x-opencode-session": sessionId } : undefined
  const gemini = protocol === "gemini" || isGeminiModel(value) ? resolveGeminiSettings(config.geminiDefaults) : undefined
  // Always through Clanker-Code's proxy: it translates protocols and writes the model's variant into each request.
  const baseURL = await proxyURL({
    sessionId, webAccess,
    baseURL: upstreamBase(provider, protocol), apiKey: provider.apiKey, protocol, headers: session, model: value,
    ...(gemini && Object.keys(gemini).length ? { gemini } : {}),
  })
  // Local Ollama: a variant whose context fits the GPU (the default 4K would cut Claude Code's prompt).
  const model = provider.kind === "ollama" && provider.local ? await localModel(provider.baseURL, split.model) : split.model
  log("provider", split.provider.id, model, protocol)
  const env                         = {
    ANTHROPIC_BASE_URL: baseURL,
    ANTHROPIC_API_KEY: provider.apiKey,
    ANTHROPIC_AUTH_TOKEN: provider.apiKey,
    // Claude Code's own background calls (titles, Haiku helpers, subagents) must use this model too.
    ANTHROPIC_MODEL: model,
    ANTHROPIC_DEFAULT_OPUS_MODEL: model,
    ANTHROPIC_DEFAULT_SONNET_MODEL: model,
    ANTHROPIC_DEFAULT_HAIKU_MODEL: model,
    ANTHROPIC_SMALL_FAST_MODEL: model,
    CLAUDE_CODE_SUBAGENT_MODEL: model,
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
  }
  if (session) env.ANTHROPIC_CUSTOM_HEADERS = `x-opencode-session: ${sessionId}`
  return env
}

/**
 * Mixed providers in one Claude Code process: Claude Code keeps its Claude login and talks to Clanker-Code's router,
 * which sends "<provider>/<model>" requests to that provider and everything else to Anthropic.
 */
export async function routerEnv(sessionId, main, webAccess = false)                                  {
  if (routeExcluded(main, config.providers)) throw new Error("This model is excluded from Clanker-Code.")
  const url = await routerURL({
    async resolve(model) {
      if (routeExcluded(model, config.providers)) throw new Error("Model unavailable")
      const split = splitModel(model)
      if (!split) return undefined
      const provider = resolve(split.provider.id)
      if (!provider?.apiKey) return undefined
      const protocol = await protocolOf(provider, split.model)
      const name = provider.kind === "ollama" && provider.local ? await localModel(provider.baseURL, split.model) : split.model
      const headers = provider.sessionHeader && sessionId ? { "x-opencode-session": sessionId } : undefined
      const gemini = protocol === "gemini" || isGeminiModel(model) ? resolveGeminiSettings(config.geminiDefaults) : undefined
      return {
        model: name,
        protocol,
        upstream: {
          baseURL: upstreamBase(provider, protocol), apiKey: provider.apiKey, protocol, headers, webAccess,
          ...(gemini && Object.keys(gemini).length ? { gemini } : {}),
        },
      }
    },
  })
  // A tab on a non-Claude model keeps Claude Code's own background calls (titles, summaries) on that
  // model too, so it never spends the Claude plan; Claude subagents still reach Claude by alias.
  return splitModel(main) ? { ANTHROPIC_BASE_URL: url, ANTHROPIC_SMALL_FAST_MODEL: main  } : { ANTHROPIC_BASE_URL: url }
}



/** Where a model runs: Claude plan, this machine, a free/paid cloud, or an OpenCode gateway. */
export function providerKind(value                    )               {
  const split = splitModel(value)
  if (!split) return "anthropic"
  if (split.provider.id === "opencode-go") return "go"
  if (split.provider.id === "opencode-zen") return "zen"
  if (harnessById(split.provider.id)) return "harness"
  const provider = resolve(split.provider.id)
  if (provider?.kind === "ollama") return isLocal(provider.baseURL) ? "local" : "cloud"
  if (provider && isLocal(provider.baseURL)) return "local"
  return "other"
}

export const KIND_ICON                               = { anthropic: "✻", local: "⌂", cloud: "☁", go: "◆", zen: "◇", harness: "◈", other: "○" }

// A connected model has two distinct session routes. New choices use Clanker-Code.
// Keep saved Claude Code routes addressable without changing existing tabs.
export function modelRoutes(scope = "all", hosted = claudeAvailable()) {
  scope = canonicalEngine(scope)
  const saved = new Set([config.model, ...(config.favoriteModels ?? []), ...(config.recentModels ?? [])])
  const latest = new Map((providers.upgrades ?? []).map(({ from, to }) => [to, from]))
  const rows = []
  for (const provider of providers.list) {
    if (!allowedProvider(provider.id, provider)) continue
    const installed = provider.local && provider.status === "connected" ? provider.models.map(model => provider.id + "/" + model.id) : []
    const updates = upgradeFavorites(installed, {}, [provider]).upgrades
    const newer = new Map(updates.map(({ from, to }) => [from, to.slice(provider.id.length + 1)]))
    const current = new Set(updates.map(update => update.to))
    for (const model of provider.models) {
      const key = provider.id + "/" + model.id
      if (routeExcluded(key, config.providers) || excludedModel(model)) continue
      const external = provider.harness || model.appOnly
      const row = { label: model.label ?? model.id, maxContext: model.maxContext,
        status: provider.status, appOnly: model.appOnly }
      if (!external && scope !== "other" && (scope !== "local" || provider.local)) {
        const value = CLANKER_MODEL_PREFIX + key
        const update = newer.get(key)
        const version = update ? "Newer · " + update : current.has(key) ? "Latest installed" : undefined
        rows.push({ ...row, value, group: "Clanker-Code · " + provider.name, version, upgraded: latest.get(value) })
      }
      if (scope === "local" || scope === CLANKER_ENGINE) continue
      if (external || (hosted && (scope === "other" || saved.has(key)))) {
        const name = provider.id === "opencode" && model.id.startsWith("ollama/") ? "Ollama (via opencode)" : provider.name
        rows.push({ ...row, value: key, group: external ? name : "Claude Code · " + name, upgraded: latest.get(key) })
      }
    }
  }
  return rows
}
