// Display projections only. All token amounts include cached input. Reasoning
// tokens are already part of output. Wall times are separate from billing.
export function splitUsage(item) {
  function role(sub) {
    const tokens = sub ? item.subTokens : item.tokens - item.subTokens
    const total = sub ? item.sub : item.total - item.sub
    const missing = sub ? item.subMissing : item.missing - item.subMissing
    const streaming = sub ? item.subStreaming : item.mainStreaming
    return {
      tokens: Math.max(0, tokens), total: Math.max(0, total), missing,
      estimated: !!(tokens || total) && (item.estimated || !!item.subTokens),
      partial: !!(missing || (sub ? item.subPartial : item.mainPartial)),
      streaming: !!streaming, thinkingMs: null, thinkingNow: false, thinkingEstimated: false,
      elapsedMs: null, elapsedNow: false, elapsedEstimated: false,
    }
  }
  item.mainUsage = role(false)
  item.subUsage = role(true)
  return item
}

// A logical conversation can span several native threads. Compare native and
// observed clocks only within a segment, since they may cover the same work.
export function attachTiming(store, nativeTiming, total, providers, provider, now) {
  const unknown = splitUsage({ tokens: 0, subTokens: 0, total: 0, sub: 0, missing: 0, subMissing: 0 })
  const add = (id, role, kind, ms, active, estimated) => {
    if (!Number.isFinite(ms) || ms < 0) return
    const item = !id || id === "unattributed" ? unknown : provider(id === ":codex" ? "openai" : id)
    if (!item.mainUsage) splitUsage(item)
    const key = role === "main" ? "mainUsage" : "subUsage"
    for (const row of [item[key], total[key]]) {
      row[kind + "Ms"] = (row[kind + "Ms"] ?? 0) + ms
      row[kind + "Now"] ||= active
      row[kind + "Estimated"] ||= estimated
    }
  }
  const current = store.sessionID ?? ""
  const native = nativeTiming?.main != null || nativeTiming?.sub != null
    ? { [current]: { thinking: nativeTiming } } : nativeTiming ?? {}
  const segments = new Map((store.timingHistory ?? []).map(row => [row.id, row]))
  segments.set(current, { providers: store.thinkingByProvider, main: store.thinkingMs, sub: store.subThinkingMs,
    elapsed: store.elapsedByProvider, legacy: store.timingLegacy })
  for (const id of Object.keys(native)) if (!segments.has(id)) segments.set(id, {})
  // Older config moved the entire timing snapshot forward at a model change.
  // Native Codex durations may overlap those legacy snapshots on any segment.
  const legacyNative = { main: 0, sub: 0 }
  for (const item of Object.values(native)) {
    for (const role of ["main", "sub"]) legacyNative[role] += item.thinking?.[role] ?? 0
  }
  const legacyCodex = { main: 0, sub: 0 }
  for (const [id, snapshot] of segments) for (const role of ["main", "sub"]) {
    for (const kind of ["thinking", "elapsed"]) {
      const byProvider = (kind === "thinking" ? snapshot.providers : snapshot.elapsed) ?? {}
      const nativeMs = native[id]?.[kind]?.[role]
      let measured = 0
      for (const [key, info] of Object.entries(byProvider)) {
        const ms = info?.[role]
        if (!Number.isFinite(ms) || ms < 0) continue
        measured += ms
        if (key === ":codex" && kind === "thinking" && snapshot.legacy && legacyNative[role]) {
          legacyCodex[role] += ms
        } else if (key !== ":codex" || nativeMs == null) {
          add(key, role, kind, ms, false, !!info[role + "Estimated"])
        } else if (native[id]?.[kind + "Partial"]?.[role] && ms > nativeMs) {
          // A subset of workers has durable timestamps. Never add overlapping
          // stream totals: keep the larger observed coverage as an estimate.
          add(key, role, kind, ms - nativeMs, false, true)
        }
      }
      if (kind === "thinking") {
        const legacy = Math.max(0, (snapshot[role] ?? 0) - measured)
        if (legacy) {
          const options = [...providers.values()].filter(item => item[role === "main" ? "mainUsage" : "subUsage"].tokens)
          const key = options.length === 1 ? options[0].provider : "unattributed"
          if (key !== "openai" || !legacyNative[role]) add(key, role, kind, legacy, false, true)
          else legacyCodex[role] += legacy
        }
      }
      if (nativeMs != null) add("openai", role, kind, nativeMs, false, false)
    }
  }
  for (const role of ["main", "sub"]) {
    if (legacyCodex[role] > legacyNative[role])
      add("openai", role, "thinking", legacyCodex[role] - legacyNative[role], false, true)
  }
  const elapsed = (at) => Math.max(0, now - at)
  if (store.thinkingSince != null) add(store.thinkingProvider, "main", "thinking", elapsed(store.thinkingSince), true, !!store.thinkingEstimated)
  for (const [i, start] of (store.subThinkingOpen ?? []).entries())
    add(store.subThinkingProviders?.[i], "sub", "thinking", elapsed(start), true, !!store.thinkingEstimated)
  if (store.elapsedOpen) add(store.elapsedOpen.provider, "main", "elapsed", elapsed(store.elapsedOpen.at), true, true)
  for (const item of store.workerElapsedOpen ?? [])
    add(item.provider, "sub", "elapsed", elapsed(item.at), true, true)
  // Keep the existing logical bucket for callers inspecting the map. The UI
  // presents it as timing, independently of provider tokens and prices.
  if (["mainUsage", "subUsage"].some(role => unknown[role].thinkingMs != null || unknown[role].elapsedMs != null)) {
    const row = provider("unattributed")
    Object.assign(row, unknown)
    return row
  }
}

export function timingText(usage, kind) {
  if (usage[kind + "Ms"] == null) return "—"
  const seconds = Math.floor(usage[kind + "Ms"] / 1000)
  const minutes = Math.floor(seconds / 60)
  const text = seconds < 1 ? "<1s" : seconds < 60 ? seconds + "s" :
    minutes < 60 ? minutes + "m " + String(seconds % 60).padStart(2, "0") + "s" :
      Math.floor(minutes / 60) + "h " + String(minutes % 60).padStart(2, "0") + "m"
  return (usage[kind + "Estimated"] ? "~" : "") + text + (usage[kind + "Now"] ? " •" : "")
}

export const thinkingText = (usage) => timingText(usage, "thinking")
