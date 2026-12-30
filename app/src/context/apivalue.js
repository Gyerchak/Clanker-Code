import { createMemo, createRoot } from "solid-js"
import { providerKey, providerLabel } from "./cumulative"
import { attachTiming, splitUsage, thinkingText, timingText } from "./usagebreakdown.js"

// One view for the terminal, /spend and web. Context occupancy is a different
// metric: summing context sizes double counts earlier turns after compaction.
const empty = () => ({ tokens: 0, input: 0, cached: 0, write: 0, output: 0, total: 0, sub: 0, subTokens: 0, missing: 0, subMissing: 0 })
const fields = Object.keys(empty())
function row(base) {
  const view = empty()
  for (const key of fields) view[key] = base?.[key] ?? 0
  view.partial = !!base?.partial || view.missing > 0
  view.mainPartial = base?.mainPartial ?? (view.partial && !base?.subPartial)
  view.subPartial = !!base?.subPartial
  view.fallback = !!base?.fallback
  view.streaming = false
  view.estimated = true
  return view
}

function add(target, item) {
  for (const key of fields) target[key] += item[key] ?? 0
  target.streaming = true
  target[item.subTokens ? "subStreaming" : "mainStreaming"] = true
  target.partial ||= !!item.missing
}

// Own this memo with the session, since the prompt and sidebars can remount.
// Solid tracks the nested fields changed by ledger reconciliation. An open
// clock needs the caller's current timestamp, including background workers.
export function createSessionUsage(store) {
  const live = Symbol("live")
  let cached, release, disposed = false
  function read(now = Date.now()) {
    if (disposed) return sessionUsage(store, now)
    cached ??= createRoot(dispose => {
      release = dispose
      return createMemo(() => {
        if (store.thinkingSince != null || store.subThinkingOpen?.length ||
            store.elapsedOpen || store.workerElapsedOpen?.length) return live
        return sessionUsage(store)
      })
    }, null)
    const result = cached()
    return result === live ? sessionUsage(store, now) : result
  }
  function dispose() {
    disposed = true
    release?.()
    cached = release = undefined
  }
  return { read, dispose }
}

export function sessionUsage(store, now = Date.now()) {
  if (!store?.sessionID) return
  const saved = store.ledger?.id === store.sessionID ? store.ledger : undefined
  const key = providerKey(store.engine, store.model)
  const total = row(saved?.total)
  const providers = new Map()
  const provider = (id, value) => {
    if (!providers.has(id)) providers.set(id, { ...row(value), provider: id, label: providerLabel(id) })
    return providers.get(id)
  }
  for (const item of saved?.providers ?? []) provider(item.provider, item)
  const current = provider(key)
  // Codex's provisional stream estimates input but has no cache split. Keep
  // the last measured ratio until the corresponding usage record arrives.
  const recordedInput = current.input
  const pending = (id, input, cached, write, output, cost, sub) => {
    const tokens = input + output
    if (!tokens) return
    const item = { tokens, input, cached, write, output, total: cost ?? 0,
      missing: cost == null ? tokens : 0, subMissing: sub && cost == null ? tokens : 0,
      subTokens: sub ? tokens : 0, sub: sub ? cost ?? 0 : 0 }
    add(total, item)
    add(provider(id), item)
  }

  if (store.engine === "codex") {
    const stream = store.codexStream
    if (stream && stream.since > (saved?.active?.latest ?? 0))
      pending(key, stream.input, 0, 0, stream.output, stream.dollars, false)
  } else if (!store.engine && store.pendingUsage?.length) {
    const recorded = new Set(saved?.countedIds)
    for (const item of store.pendingUsage) {
      if (recorded.has(item.id)) continue
      const u = item.usage
      const cached = u.cache_read_input_tokens ?? 0
      const write = u.cache_creation_input_tokens ?? 0
      pending(item.provider || key, (u.input_tokens ?? 0) + cached + write, cached, write,
        u.output_tokens ?? 0, item.priced ? item.cost : undefined, item.sub)
    }
  }

  // A reported dollar amount covers the active thread. Never apply Claude
  // proxy pricing to a different provider or repeat it across handovers.
  const reported = store.engine === "codex"
    ? (store.codexCharge?.id === store.sessionID ? store.codexCharge.amount : undefined)
    : store.engine ? store.nativeCharge?.id === store.sessionID ? store.nativeCharge.amount : undefined
    : key === "anthropic" && saved?.segments === 1 && providers.size === 1 && store.cost > 0 && store.status === "idle" &&
      !Object.keys(store.tasks ?? {}).length && !(store.liveCost > 0)
      ? (store.historyCost ?? 0) + store.cost : undefined
  if (reported > 0 && !total.streaming && (!saved?.active?.providers?.length ||
      saved.active.providers.every((p) => p.provider === key))) {
    // Replace only the active segment, leaving older providers intact.
    // Claude's result may precede the last background worker's bill.
    const delta = Math.max(reported, saved?.active?.sub ?? 0) - (saved?.active?.total ?? 0)
    if (store.engine || delta >= 0 || !saved?.active?.subTokens) {
      current.total = Math.max(0, current.total + delta)
      total.total = Math.max(0, total.total + delta)
      if (store.engine && (saved?.segments ?? 1) === 1 && !total.subTokens) {
        current.estimated = total.estimated = false
        current.missing = total.missing = current.subMissing = total.subMissing = 0
        current.partial = total.partial = current.mainPartial = total.mainPartial = false
      }
    }
  }
  splitUsage(total)
  for (const item of providers.values()) splitUsage(item)
  const unattributed = attachTiming(store, saved?.codexTiming, total, providers, provider, now)
  const visible = item => item.tokens || item.total || [item.mainUsage, item.subUsage].some(
    role => role.thinkingMs != null || role.elapsedMs != null)
  if (!visible(total)) return
  const others = [...providers.values()].filter(item => item !== current && item !== unattributed && visible(item))
  const input = store.engine === "codex" ? recordedInput : current.input
  const cachePercent = Number.isFinite(input) && input > 0 && Number.isFinite(current.cached) && current.cached >= 0 && current.cached <= input
    ? Math.round(100 * current.cached / input) : undefined
  return { current, total, others, unattributed, cachePercent, segments: saved?.segments ?? 1, models: saved?.models ?? [] }
}

export function apiAmount(value, estimated = true) {
  const amount = value > 0 && value < 0.0001 ? "<$0.0001" : "$" + value.toFixed(value < 1 ? 4 : 2)
  return (estimated ? "~" : "") + amount
}

export function amountText(view) {
  if (!view) return ""
  if (!view.total && (view.partial || view.missing)) return "—"
  return apiAmount(view.total, view.estimated) + (view.partial ? "*" : "")
}

export function tokenText(view) {
  return (view.streaming ? "~" : "") + view.tokens.toLocaleString()
}

export function spendDetails(view, add) {
  if (!view) return
  const { current, total, others, models, unattributed } = view
  const summary = (item) => tokenText(item) + " tokens · " + amountText(item)
  const section = "Whole session · " + view.segments + (view.segments === 1 ? " thread" : " linked threads")
  const timing = (item, group) => {
    add("Thinking", "Main " + thinkingText(item.mainUsage) + " · Subagents " + thinkingText(item.subUsage), group)
    add("Elapsed", "Main " + timingText(item.mainUsage, "elapsed") + " · Subagents " + timingText(item.subUsage, "elapsed"), group)
  }
  const breakdown = (item, group) => {
    add("Main chat", summary(item.mainUsage), group)
    add("Subagents", summary(item.subUsage), group)
    timing(item, group)
  }
  breakdown(total, section)
  add("Total API value", summary(total), section)
  for (const item of [current, ...others]) {
    if (item === unattributed) continue
    const group = item.label + (item === current ? " · current provider" : "")
    breakdown(item, group)
    for (const model of models) if (model.provider === item.provider && model.model)
      add(model.model, summary(row(model)), group)
  }
  if (unattributed) timing(unattributed, "Timing · provider unknown")
  const details = "Token details · all providers"
  add("Timing", "— unavailable · ~ estimate · • active · overlapping worker times are summed", details)
  add("Uncached input", Math.max(0, total.input - total.cached - total.write).toLocaleString(), details)
  add("Cache reads", total.cached.toLocaleString(), details)
  if (total.write) add("Cache writes", total.write.toLocaleString(), details)
  add("Output", total.output.toLocaleString(), details)
  if (total.partial) add("* Partial estimate", total.missing ? total.missing.toLocaleString() + " tokens without rates or detail" : "Some usage records are unavailable", section)
  if (total.fallback) add("Estimated rates", "Some requests use a fallback model or price.", section)
}
