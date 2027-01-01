import { CLANKER_ENGINE, canonicalEngine } from "./identity.js"
import { mkdirSync, statSync, readFileSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { createSignal } from "solid-js"
import { eligibleModels, excludedModel, modelChoices, routeExcluded } from "./modelpolicy.js"
import { AcpClient } from "./acp"
import { acpClients } from "./acpclients"
import { config } from "./config"
import { codexLaunchConfig } from "./codexdefaults"
import { forgetHarnessSession, harnessHome, prepareHarnessHome } from "./harnesshome"
import { log } from "./log"
import { dataDir, stateDir } from "./paths"
import { findBinary } from "./platform"
import { effectiveLimit, limitChoice } from "./contextlimit"

// ---------------------------------------------------------------------------
// Other agent harnesses, run as engines next to Claude Code. Each speaks the Agent Client Protocol (ACP,
// JSON-RPC over stdio); Clanker-Code starts it, sends the prompts and draws its replies, tools and permission asks
// in the same transcript, as it does for Claude Code. A model from one is stored as "<harness>/<model>".
// ---------------------------------------------------------------------------

/** Keys for the env variables a harness reads, by the Clanker-Code provider whose key they take (/connect). */
// This adapter is part of the application. It needs no external executable,
// login session or model-discovery process of its own.
export const CLANKER_HARNESS = { id: CLANKER_ENGINE, name: "Clanker-Code", builtin: true }
export const HARNESSES = [
  CLANKER_HARNESS,
  {
    id: "opencode",
    name: "opencode",
    bin: "opencode",
    args: ["acp"],
    install: "npm i -g opencode-ai   (or: curl -fsSL https://opencode.ai/install | bash)",
    env: {},
  },
  {
    id: "dsh",
    name: "DeepSeek Harness",
    bin: "dsh",
    args: ["--profile", "acp"],
    install: "npm i -g @deepseek-ai/dsh",
    env: { DEEPSEEK_API_KEY: "deepseek" },
    // Telemetry hard off (dsh's own switch); Clanker-Code's instructions and MCP servers go to it too.
    fixedEnv: { DSH_TELEMETRY_DISABLED: "1" },
    instructions: true,
    mcp: true,
  },
  {
    id: "codex",
    name: "Codex (OpenAI)",
    bin: "codex-acp",
    args: [],
    // @agentclientprotocol/codex-acp is the maintained adapter (@zed-industries/codex-acp is deprecated in its favour).
    install: "npm i -g @openai/codex @agentclientprotocol/codex-acp   (then /login → Codex, or an OpenAI key in /connect)",
    env: { OPENAI_API_KEY: "openai", CODEX_API_KEY: "openai" },
  },
  ...acpClients,
]

export const harnessById = (id) => HARNESSES.find((harness) => harness.id === canonicalEngine(id))

export function harnessSetup(harness) {
  const command = harness.setup && findBinary(harness.bin)
  if (!command) return
  const home = prepareHarnessHome(harness.id)
  return { command, args: [...harness.setup, ...home.args], env: home.env }
}

/**
 * How to start a harness, or undefined while it isn't installed. Its sessions go to Clanker-Code's own store for it
 * (harnesshome.js: the main window's, or the box's).
 */
export function harnessLaunch(harness, keyFor, model, sessionID) {
  if (excludedModel(harness.id, harness.name) || routeExcluded(model, config.providers))
    throw new Error("This model or provider is excluded from Clanker-Code.")
  if (harness.builtin) return { builtin: true, model }
  const command = findBinary(harness.bin)
  if (!command) return undefined
  const home = prepareHarnessHome(harness.id)
  const env = { ...(harness.fixedEnv ?? {}), ...home.env }
  for (const [name, provider] of Object.entries(harness.env ?? {})) {
    const key = keyFor?.(provider)
    if (key) env[name] = key
  }
  let contextWindow
  if (harness.id === "codex" && model) {
    const catalogue = codexModels()
    const limits = model === "@current"
      ? [...(catalogue?.values() ?? [])].filter((m) => !m.hidden).map((m) => m.maxContext)
      : [catalogue?.get(model)?.maxContext]
    // Resuming an unknown model is safe only when the catalogue agrees on one limit.
    const max = limits[0]
    if (Number.isSafeInteger(max) && max > 0 && limits.every((limit) => limit === max)) {
      contextWindow = effectiveLimit("window", limitChoice("codex/" + model, sessionID).value, max)
    }
    const overrides = codexLaunchConfig(process.env.CODEX_CONFIG, config.codexDefaults, contextWindow)
    if (overrides !== undefined) env.CODEX_CONFIG = overrides
  }
  return { command, args: [...harness.args, ...home.args], env, contextWindow }
}

// ---------------------------------------------------------------------------
// What each harness offers: its models (and reasoning levels), read from a throwaway ACP session and kept a
// day in state/harnesses.json, so the model picker lists them without starting anything.
// ---------------------------------------------------------------------------

const cacheFile = path.join(stateDir, "harnesses.json")
let cache
/** Bumped when a harness's models and levels are (re)discovered, so the variant picker updates. */
const [harnessTick, setHarnessTick] = createSignal(0)
export { harnessTick }
function load() {
  if (cache) return cache
  try {
    cache = JSON.parse(readFileSync(cacheFile, "utf8"))
    for (const entry of Object.values(cache)) if (Array.isArray(entry?.models)) entry.models = eligibleModels(entry.models)
  } catch {
    cache = {}
  }
  return cache
}
function save() {
  try {
    mkdirSync(stateDir, { recursive: true })
    writeFileSync(cacheFile, JSON.stringify(cache))
    setHarnessTick((n) => n + 1)
  } catch {}
}

/** The model option of an ACP session (`configOptions` with category/id model, or the `models` block). */
export function acpModels(result, previous) {
  const option = (result?.configOptions ?? []).find((item) => item.id === "model" || item.category === "model")
  if (option?.options?.length) {
    const rows = flatOptions(option.options).map(item => ({ ...item, id:item.value }))
    const choices = modelChoices(rows, option.currentValue)
    return { via:"config", configId:option.id, ...choices, list:choices.list.map(item => ({ id:item.id, name:item.name ?? item.id })) }
  }
  const models = result?.models
  if (models?.availableModels?.length) {
    const choices = modelChoices(models.availableModels.map(item => ({ ...item, id:item.modelId })), models.currentModelId)
    return { via:"set_model", ...choices, list:choices.list.map(item => ({ id:item.id, name:item.name ?? item.id })) }
  }
  const current = option?.currentValue ?? models?.currentModelId
  if (current) return { ...(previous ?? { via:option ? "config" : "set_model", configId:option?.id, list:[] }), current }
  return undefined
}

/** A select option's choices, flat: ACP allows groups ({ group, name, options }), as DeepSeek Harness uses per provider. */
function flatOptions(options) {
  return options.flatMap((item) =>
    Array.isArray(item?.options) ? item.options.map((inner) => ({ ...inner, group:item.group, name: item.name ? `${item.name} · ${inner.name ?? inner.value}` : inner.name })) : [item],
  )
}

/** The reasoning-level option of an ACP session, if the harness has one. */
export function acpEffort(result) {
  const option = (result?.configOptions ?? []).find((item) => item.id === "effort" || item.category === "thought_level" || /reasoning|effort|thinking/i.test(item.id ?? ""))
  return option?.options?.length ? { configId: option.id, current: option.currentValue, values: flatOptions(option.options).map((item) => item.value) } : undefined
}

/**
 * The mode option (build/plan, read-only, …) of an ACP session. An option with a real "plan" value comes first: Codex
 * has both an approval mode (read-only … full access) and a collaboration mode (default/plan).
 */
export function acpModes(result, harness) {
  const all = result?.configOptions ?? []
  const planning = all.find((item) => /mode/.test(`${item.id} ${item.category ?? ""}`) && flatOptions(item.options ?? []).some((choice) => choice?.value === "plan"))
  if (harness === "codex" && !planning) return undefined
  const option = planning ?? all.find((item) => item.id === "mode" || item.category === "mode")
  if (option?.options?.length) return { via: "config", configId: option.id, values: flatOptions(option.options).map((item) => item.value) }
  const modes = result?.modes?.availableModes
  return modes?.length ? { via: "set_mode", values: modes.map((item) => item.id) } : undefined
}

/** Cached facts about a harness: `{ models, efforts, error, time }`. */
export function harnessInfo(id) {
  return load()[id]
}

/**
 * The name a harness lists for one of its model ids, or undefined: a harness's model id is its own business
 * (DeepSeek Harness's are opaque selectors such as `["deepseek-official","deepseek-v4-flash"]`), the name is
 * what the picker shows and what a tab should read.
 */
export function harnessModelName(id, engine) {
  for (const harness of HARNESSES) {
    if (engine && harness.id !== engine) continue
    const model = harnessInfo(harness.id)?.models?.find((item) => item.id === id)
    if (model?.name) return model.name
  }
  return undefined
}

// An active session can report a newer catalogue than the daily discovery pass.
export function rememberHarnessModels(id, models) {
  if (!models?.list?.length && !models?.denied?.length) return
  const previous = load()[id]
  if (JSON.stringify(previous?.models) === JSON.stringify(models.list)) return
  cache[id] = { ...previous, models: models.list, error: undefined, time: Date.now() }
  save()
  return true
}

const inflight = new Map()

/** Ask a harness for its models (once a day unless forced); resolves to the cached entry. */
export function discoverHarness(harness, keyFor, force = false) {
  if (harness.builtin) return Promise.resolve(undefined)
  const entry = load()[harness.id]
  if (!force && entry && Date.now() - entry.time < 86_400_000 && !entry.error) return Promise.resolve(entry)
  const pending = inflight.get(harness.id)
  if (pending) return force ? pending.then(() => discoverHarness(harness, keyFor, true)) : pending
  let launch
  try {
    launch = harnessLaunch(harness, keyFor)
  } catch (error) {
    return Promise.resolve({ ...entry, error: error.message })
  }
  if (!launch) return Promise.resolve(undefined)
  // Its own folder inside the harness's isolated home: no throwaway session lands in a real project (or in ~).
  const cwd = path.join(harnessHome(harness.id), "discovery")
  try {
    mkdirSync(cwd, { recursive: true })
  } catch {}
  const job = new Promise((resolve) => {
    let done = false
    let throwaway
    const finish = (value) => {
      if (done) return
      done = true
      clearTimeout(timer)
      client.close()
      // Its files go once the harness has ended (it may still write them while closing).
      if (throwaway) setTimeout(() => forgetHarnessSession(harness.id, throwaway), 6000).unref?.()
      cache = { ...load(), [harness.id]: { ...value, time: Date.now() } }
      save()
      resolve(cache[harness.id])
    }
    const client = new AcpClient(
      cwd,
      { update: () => {}, request: async () => ({ outcome: { outcome: "cancelled" } }), exit: (error) => finish({ models: entry?.models ?? [], efforts: entry?.efforts, error: error ?? "exited" }) },
      launch,
      harness.name,
    )
    const timer = setTimeout(() => finish({ models: entry?.models ?? [], efforts: entry?.efforts, error: "no answer within 45 s" }), 45_000)
    ;(async () => {
      try {
        const hello = await client.request("initialize", { protocolVersion: 1, clientCapabilities: {} })
        const caps = hello?.agentCapabilities?.sessionCapabilities ?? {}
        let result
        // session/options (Codex) previews the options without a session, and without a login.
        if (caps.options) result = await client.request("session/options", { cwd }).catch(() => undefined)
        const preview = acpModels(result)
        if (!preview?.list.length && !preview?.denied?.length) {
          result = await client.request("session/new", { cwd, mcpServers: [] })
          // The throwaway session goes again: deleted where the harness can, else closed and its files removed.
          const sessionId = result?.sessionId
          if (sessionId) {
            if (caps.delete) await client.request("session/delete", { sessionId }).catch(() => {})
            else if (caps.close) await client.request("session/close", { sessionId }).catch(() => {})
            throwaway = sessionId
          }
        }
        const models = acpModels(result)
        finish({ models: models?.list ?? [], efforts: acpEffort(result)?.values, error: models ? undefined : "lists no models" })
      } catch (error) {
        log("harness discovery failed", harness.id, String(error))
        finish({ models: entry?.models ?? [], efforts: entry?.efforts, error: String(error?.message ?? error) })
      }
    })()
  }).finally(() => inflight.delete(harness.id))
  inflight.set(harness.id, job)
  return job
}

// Codex's own cache includes hidden upgrade targets, per-model reasoning and context.
// Keep just these fields in memory, never the prompt templates from models_cache.json.
let codexStamp
let codexCatalog
let codexChecked = 0
export function codexModels() {
  // One render can ask for metadata dozens of times.
  if (Date.now() - codexChecked < 500) return codexCatalog
  codexChecked = Date.now()
  try {
    // The CLI, Clanker-Code and its boxes share a Codex login. Compare the embedded
    // fetch dates so copying an older cache cannot roll the picker back.
    const homes = new Set([harnessHome("codex"), path.join(dataDir, "harnesses", "codex"),
      process.env.CODEX_HOME || path.join(os.homedir(), ".codex")])
    const files = [...homes].map((dir) => path.join(dir, "models_cache.json"))
    const stamp = files.map((file) => file + ":" + statSync(file, { throwIfNoEntry: false })?.mtimeMs).join("|")
    if (stamp === codexStamp) return codexCatalog
    let entries
    let fetchedAt = -1
    for (const file of files) {
      try {
        const data = JSON.parse(readFileSync(file, "utf8"))
        const at = Date.parse(data.fetched_at) || 0
        if (at <= fetchedAt || !Array.isArray(data.models) || !data.models.some((m) => m?.slug)) continue
        entries = data.models
        fetchedAt = at
      } catch {}
    }
    if (!entries) return codexCatalog
    const models = new Map()
    for (const m of entries) {
      if (!m?.slug || excludedModel(m.slug, m.display_name)) continue
      models.set(m.slug, {
        hidden: !!m.visibility && m.visibility !== "list",
        name: m.display_name || m.slug,
        priority: m.priority,
        context: m.context_window,
        maxContext: m.max_context_window ?? m.context_window,
        effectiveContextPercent: m.effective_context_window_percent,
        efforts: m.supported_reasoning_levels?.map((e) => e.effort).filter(Boolean),
        defaultEffort: m.default_reasoning_level,
      })
    }
    models.fetchedAt = fetchedAt
    codexStamp = stamp
    codexCatalog = models
    return models
  } catch {
    return undefined
  }
}
