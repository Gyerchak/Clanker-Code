import { nativeOptionSetter, optionRequest } from "./nativeoptions.js"

// Only known Codex presets can become a cross-thread default. Custom profiles
// belong to the thread that advertised them.
export const codexPresets = [
  { value: "read-only", name: "Read-only" },
  { value: "workspace-write", name: "Workspace access" },
  { value: "agent", name: "Auto review" },
  { value: "agent-full-access", name: "Full access" },
]

export function codexApprovalOption(items) {
  const modes = items.filter(item => item?.id === "mode")
  const mode = modes[0]
  if (modes.length !== 1 || mode.disabled || mode.readOnly || !Array.isArray(mode.options)) return
  const options = mode.options.flatMap(group => group?.disabled ? [] :
    Array.isArray(group?.options) ? group.options : [group])
    .filter(item => typeof item?.value === "string" && item.value && !item.disabled)
  if (!options.length || new Set(options.map(item => item.value)).size !== options.length) return
  return { id: "mode", name: "Native permissions", currentValue: mode.currentValue, options }
}

export function openingPermission(settings, harness, resume, id) {
  if (harness !== "codex" || !id) return
  // Never apply a failed resume's one-time request to a replacement thread.
  if (resume) return resume === id ? settings.sessionCodexPermissionQueue?.[id] : undefined
  return codexPresets.find(item => item.value === settings.codexNativeDefault)?.value
}

export function nativeLabel(store, option) {
  if (!option) return
  const name = value => option.options.find(item => item.value === value)?.name ?? String(value)
  const queued = store.nativeQueued?.find(change => change.id === option.id)
  if (queued) return name(option.currentValue) + " → " + name(queued.value) + " · queued"
  return store.nativeOptionPending === option.id ? "saving…" : name(option.currentValue)
}

// Settings never go through the conversation's prompt queue. Serialize config
// writes because each reply replaces the entire set of advertised options.
export function nativeChanges({ store, session, busy, pending, publish, learn, warn, notice, remember, permissionResult = () => {} }) {
  const fresh = () => ({ waiting: new Map(), writing: undefined })
  let state = fresh()
  function option(kind, id) {
    if (kind === "approval") return session()?.harness === "codex" ? store.approvalOption : undefined
    if (kind === "speed") return store.speedOption
    return store.nativeOptions.find(row => row.id === id)
  }
  const update = () => publish([...state.waiting.values()].map(({ id, value }) => ({ id, value })))
  const current = (group, owner, thread) =>
    group === state && owner === session() && owner.id === thread && thread === store.sessionID

  function flush() {
    const group = state
    if (group.writing) return group.writing
    if (!group.waiting.size) return Promise.resolve(true)
    const owner = session()
    // Install the barrier before the first write or any reactive callbacks.
    group.writing = Promise.resolve().then(async () => {
      let ok = true
      for (const [id, change] of group.waiting) {
        const { thread, kind, value, label, deferred } = change
        if (owner !== change.owner || !current(group, owner, thread)) return false
        group.waiting.delete(id)
        update()
        // A crash or failed confirmation must not release scheduled work on restart.
        // False is a hold marker, never an adapter option or a retry request.
        if (kind === "approval") remember(thread, false)
        const find = () => {
          const row = option(kind, id)
          return row?.id === id ? row : undefined
        }
        const set = nativeOptionSetter({ store, session, pending, learn, warn, find, rootRequest: true })
        const accepted = await set(id, value, thread)
        if (owner !== change.owner || !current(group, owner, thread)) return false
        if (kind === "approval") {
          if (accepted) remember(thread, undefined)
          permissionResult(accepted)
        }
        if (!accepted) {
          ok = false
          if (deferred) warn("Queued change not confirmed · " + label)
        } else if (deferred) notice("Applied · " + label)
      }
      return ok
    }).finally(() => { group.writing = undefined })
    return group.writing
  }

  function set(kind, id, value, thread = store.sessionID) {
    const owner = session()
    const row = option(kind, id)
    if (!owner?.id || owner.id !== thread || store.sessionID !== thread || !store.ready || store.child ||
        !row || row.id !== id || !optionRequest(thread, row, value) || store.nativeOptionPending === id) return false
    if (row.currentValue === value) {
      if (!state.waiting.delete(id)) return true
      if (kind === "approval") remember(thread, undefined)
      update()
      return "cancelled"
    }
    const deferred = busy() || !!state.writing
    const label = row.name + " · " + (row.options.find(item => item.value === value)?.name ?? value)
    state.waiting.set(id, { owner, id, thread, kind, value, label, deferred })
    if (deferred && kind === "approval") remember(thread, value)
    update()
    return deferred ? "queued" : flush()
  }
  return {
    set, flush, pending: () => !!state.writing || !!state.waiting.size,
    reset() { state = fresh(); update() },
  }
}
