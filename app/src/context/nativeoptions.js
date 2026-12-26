// ACP v1 session config options. An advertisement is a complete snapshot,
// not a patch. Only copy fields the picker needs, never arbitrary _meta.
const text = value => typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").trim() : ""
const id = value => typeof value === "string" && value.length > 0 && text(value) === value
const key = value => text(value).replace(/([a-z])([A-Z])/g, "$1_$2").toLowerCase().replace(/[^a-z0-9]+/g, "_")

// Keep permission, identity, execution and data-sharing controls out of the
// generic picker even when an adapter puts them in a custom category.
const sensitive = [
  /(?:^|_)(?:access|admin|approval|approve|authorization|authorize|autonomous|autonomy|brave|bypass|confirm|confirmation|dangerous|dangerously|elevated|escalation|permission|permissions|policy|privilege|sandbox|security|sudo|trust|trusted|unrestricted|unsafe|yolo)(?:_|$)/,
  /(?:^|_)(?:authentication|auth|credential|credentials|login|password|privacy|secret|secrets|telemetry|command|commands|execute|execution|filesystem|mcp|network|remote|shell|terminal)(?:_|$)/,
  /(?:^|_)(?:allow_all|api_key|auto_accept|auto_edit|auto_run|file_write|full_auto|token_key|tool_use|web_search|workspace_write)(?:_|$)/,
]
const protectedControl = item => [item.id, item.category, item.name, item.description, item.value, item.group]
  .some(value => {
    const label = key(value)
    return sensitive.some(pattern => pattern.test(label))
  })

const reserved = new Set(["model", "mode", "agent_mode", "collaboration_mode", "thought_level", "effort", "reasoning", "thinking", "reasoning_effort"])
function normalize(option) {
  if (!id(option.id) || !text(option.name) || option.disabled || option.readOnly || protectedControl(option)) return
  const { type, currentValue } = option
  const row = {
    id: option.id, type, currentValue, name: text(option.name), options: [],
    description: text(option.description) || undefined, category: text(option.category) || undefined,
  }
  if (type === "boolean" && typeof currentValue === "boolean") {
    row.options = [{ value: false, name: "Off" }, { value: true, name: "On" }]
    return row
  }
  if (type !== "select" || typeof currentValue !== "string" || !Array.isArray(option.options)) return
  const seen = new Set()
  const grouped = Array.isArray(option.options[0]?.options)
  for (const entry of option.options) {
    if (!entry || grouped !== Array.isArray(entry.options) || protectedControl(entry)) return
    const group = grouped ? text(entry.name) || text(entry.group) : undefined
    if (grouped && !group) return
    for (const choice of grouped ? entry.options : [entry]) {
      if (!choice || !id(choice.value) || !text(choice.name) || seen.has(choice.value) || protectedControl(choice)) return
      seen.add(choice.value)
      if (!choice.disabled) row.options.push({ value: choice.value, name: text(choice.name),
        description: text(choice.description) || undefined, group })
    }
  }
  if (row.options.length && seen.has(currentValue)) return row
}

export function nativeOptions(items, handled = []) {
  const options = []
  let speed
  const counts = new Map()
  for (const item of items) if (item) counts.set(item.id, (counts.get(item.id) ?? 0) + 1)
  for (const item of items) {
    if (!item || counts.get(item.id) !== 1 || handled.includes(item.id) ||
        reserved.has(key(item.category)) || reserved.has(key(item.id))) continue
    const isSpeed = key(item.category) === "speed" || ["speed", "fast_mode"].includes(key(item.id))
    // Some older adapters omit display labels or the discriminator on
    // their existing speed selector. Keep this fallback specific to speed.
    const row = isSpeed && Array.isArray(item.options)
      ? normalize({ ...item, type: item.type ?? "select", name: item.name ?? "Speed",
          options: item.options.map(o => o && { ...o, name: o.name ?? o.value }) })
      : normalize(item)
    if (!row) continue
    if (isSpeed) speed ??= row
    else options.push(row)
  }
  return { options, speed }
}

export function optionRequest(sessionId, option, value) {
  if (!sessionId || !option?.options?.some(choice => choice.value === value)) return
  const request = { sessionId, configId: option.id, value }
  // ACP v1 requires the discriminator only for newly negotiated booleans.
  if (option.type === "boolean") request.type = "boolean"
  return request
}

// A response from a closed process must never update its replacement, even
// when that replacement resumed the very same native thread ID.
export function nativeOptionSetter({ store, session, pending, learn, warn, rootRequest = false, find = id => store.nativeOptions.find(row => row.id === id) }) {
  return async (id, value, thread = store.sessionID) => {
    const owner = session()
    if (!owner?.id || owner.id !== thread || store.sessionID !== thread || !store.ready ||
        (store.child && !rootRequest) || store.nativeOptionPending != null) return false
    const option = find(id)
    const request = optionRequest(thread, option, value)
    if (!request) return false
    if (option.currentValue === value) return true
    const current = () => owner === session() && owner.id === thread && store.sessionID === thread
    pending(id)
    try {
      const result = await owner.client.request("session/set_config_option", request, 15_000)
      if (!current()) return false
      if (Array.isArray(result?.configOptions)) learn(result)
      if (find(id)?.currentValue === value) return true
      warn("The harness did not confirm the requested setting.")
      return false
    } catch (error) {
      if (current()) warn("Setting not confirmed. " + (text(error?.message).slice(0, 250) || "The harness did not respond."))
      return false
    } finally {
      if (current()) pending(undefined)
    }
  }
}
