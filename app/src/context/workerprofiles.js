import { CLANKER_ENGINE, canonicalEngine } from "./identity.js"
import { availableSetups, localChoice } from "./setupchoices.js"

export function currentMix(settings, id) {
  const local = !settings.agentMixFile || settings.agentMixFile === "prompt"
  return (local && id && settings.sessionAgentMix?.[id]) || settings.agentMix || {}
}

// A label contains only setup names and character IDs. Never compose the
// instructions (or inspect handwritten text) when rendering the map.
function label(name, mix) {
  const character = Array.isArray(mix.character) && mix.character.filter(x => typeof x === "string").join(", ")
  return [name, character].filter(Boolean).join(" · ")
}

export function mainProfile(settings, id) {
  const mix = currentMix(settings, id)
  const name = mix.setupId ? availableSetups(settings).find(r => r.id === mix.setupId)?.name ?? "Custom" : "Live"
  return label(name + (mix.setupDirty ? " *" : ""), mix)
}

export function workerChoice(settings, role) {
  const policy = settings.workerProfiles
  if (role && Object.hasOwn(policy?.roles ?? {}, role)) return policy.roles[role]
  return policy?.choice ?? "off"
}

export function workerProfilesEnabled(settings) {
  return settings.subagents !== false && !!(workerChoice(settings) !== "off" ||
    workerOptions(settings).mode || workerOptions(settings).instructions || workerOptions(settings).name ||
    Object.keys(settings.workerProfiles?.advanced ?? {}).some(role => {
      const options = workerOptions(settings, role)
      return options.mode || options.instructions || options.name
    }))
}

export function updateWorkerPolicy(policy = {}, role, value) {
  if (!role) return { ...policy, choice:value }
  const roles = { ...policy.roles, [role]:value }
  if (value === "reset") delete roles[role]
  let choice = policy.choice ?? "off"
  if (choice === "off" && value !== "reset" && value !== "off") choice = "roles"
  if (choice === "roles" && !Object.values(roles).some(v => v !== "off")) choice = "off"
  return { ...policy, choice, roles }
}

const workerFields = ["name", "model", "effort", "max", "seat", "mode", "instructions"]
const roleKey = value => String(value ?? "").trim().replace(/[\p{Cc}\p{Cf}]/gu, "").slice(0, 128)
const plain = (value, limit) => typeof value === "string" ? value.trim().replace(/[\p{Cc}\p{Cf}]/gu, "").slice(0, limit) : ""

export function workerOptions(settings, role, engine) {
  const policy = settings.workerProfiles ?? {}
  const key = roleKey(role)
  const own = key && Object.hasOwn(policy.advanced ?? {}, key) && policy.advanced[key]
  const data = { ...policy.defaults, ...own }
  const harness = engine ?? "claude"
  const model = plain(own?.models?.[harness] ?? policy.defaults?.models?.[harness] ?? data.model, 240)
  return {
    name: plain(data.name, 80),
    model: engine && model && model !== "same" && !model.startsWith(engine + "/") ||
      !engine && model.includes("/") ? "" : model,
    effort: plain(data.effort, 40),
    max: Number.isSafeInteger(data.max) && data.max > 0 ? Math.min(data.max, 1000) : 0,
    seat: data.seat === true,
    mode: plain(data.mode, 128),
    instructions: typeof data.instructions === "string" ? data.instructions.trim().slice(0, 32_000) : "",
  }
}

export function updateWorkerOption(policy = {}, role, field, value, engine) {
  if (!workerFields.includes(field)) return policy
  const key = roleKey(role)
  const own = { ...(key ? Object.hasOwn(policy.advanced ?? {}, key) && policy.advanced[key] : policy.defaults) }
  if (field === "model") {
    const harness = engine ?? "claude"
    const models = { ...own.models }
    if (value === undefined) delete models[harness]
    else models[harness] = plain(value, 240)
    if (Object.keys(models).length) own.models = models
    else delete own.models
  } else if (value === undefined) delete own[field]
  else own[field] = field === "max" ? Math.max(0, Math.min(1000, Math.floor(Number(value) || 0))) :
    field === "seat" ? value === true : field === "instructions" ? String(value).trim().slice(0, 32_000) : plain(value, field === "model" ? 240 : 128)
  if (!key) return { ...policy, defaults: own }
  const advanced = { ...policy.advanced, [key]: own }
  if (!Object.keys(own).length) delete advanced[key]
  return { ...policy, advanced }
}

export function configuredWorkerRoles(settings) {
  const policy = settings.workerProfiles ?? {}
  return [...new Set([...Object.keys(policy.advanced ?? {}), ...Object.keys(policy.parents ?? {}),
    ...Object.values(policy.parents ?? {})].map(roleKey).filter(Boolean))]
}

export function updateWorkerParent(policy = {}, role, parent) {
  const key = roleKey(role), target = roleKey(parent)
  const parents = { ...policy.parents }
  const seen = new Set([key])
  for (let next = target; next; next = roleKey(Object.hasOwn(parents, next) && parents[next] || "")) {
    if (seen.has(next)) return policy
    seen.add(next)
  }
  return key ? { ...policy, parents: { ...parents, [key]: target } } : policy
}

// Parent preferences are a plan. Normalize loaded plans independently
// of the reported workflow, including configs written by older clients.
export function plannedWorkerTree(settings, available = []) {
  const policy = settings.workerProfiles?.parents ?? {}
  const roles = [...new Set([...configuredWorkerRoles(settings), ...Object.keys(settings.workerProfiles?.roles ?? {}),
    ...available].map(roleKey).filter(Boolean))].sort((a, b) => a.localeCompare(b))
  const parents = new Map(roles.map(role => [role, roleKey(Object.hasOwn(policy, role) && policy[role] || "")]))
  const visited = new Set()
  for (const role of roles) {
    const chain = new Set()
    let node = role
    while (node && !visited.has(node)) {
      if (chain.has(node)) { parents.set(node, ""); break }
      chain.add(node)
      node = parents.get(node)
    }
    for (const seen of chain) visited.add(seen)
  }
  const branches = new Map()
  for (const role of roles) {
    const parent = parents.get(role)
    if (!branches.has(parent)) branches.set(parent, [])
    branches.get(parent).push(role)
  }
  const rows = [], pending = []
  function push(parent, prefix, depth) {
    const children = branches.get(parent) ?? []
    for (let i = children.length - 1; i >= 0; i--)
      pending.push({ role: children[i], parent, prefix, depth, last: i === children.length - 1 })
  }
  push("", "", 0)
  while (pending.length) {
    const { role, parent, prefix, depth, last } = pending.pop()
    rows.push({ role, parent, depth, branch: prefix + (last ? "└─" : "├─") })
    push(role, prefix + (last ? "  " : "│ "), depth + 1)
  }
  return rows
}

// Browser snapshots may show configured display fields, never instruction
// text, local file references, or saved profile contents.
export function workerDisplayPolicy(settings, engine) {
  const display = role => {
    const { name, model, effort, max, seat, mode } = workerOptions(settings, role, engine)
    if (!name && !model && !effort && !max && !seat && !mode) return undefined
    return { name, model, effort, max, seat, mode }
  }
  const defaults = display("")
  const roles = Object.fromEntries(configuredWorkerRoles(settings).flatMap(role => {
    const value = display(role)
    return value ? [[role, value]] : []
  }))
  return defaults || Object.keys(roles).length ? { defaults, roles, native: !!engine } : undefined
}

export function configuredRole(settings, requested, effective) {
  requested = roleKey(requested)
  effective = roleKey(effective)
  const policy = settings.workerProfiles ?? {}
  return Object.hasOwn(policy.roles ?? {}, requested) || Object.hasOwn(policy.advanced ?? {}, requested)
    ? requested : effective || requested
}

export function nativeRoleGuidance(settings, engine, resolve, modeFor) {
  if (settings.subagents === false || !engine || canonicalEngine(engine) === CLANKER_ENGINE) return []
  const parents = new Map(plannedWorkerTree(settings).map(row => [row.role, row.parent]))
  return ["", ...configuredWorkerRoles(settings)].flatMap(role => {
    const options = workerOptions(settings, role, engine)
    const route = resolve(options)
    const requested = []
    if (options.name) requested.push("display name " + JSON.stringify(options.name))
    if (options.model) requested.push(route.model ? "use model " + JSON.stringify(route.model.id) :
      "the configured model is unavailable for this role; handle its work directly or ask the user")
    if (options.effort && route.effort) requested.push("reasoning " + route.effort)
    if (options.max) requested.push("at most " + options.max + " at once")
    const mode = options.mode && modeFor?.(options.mode)
    if (mode) requested.push("mode " + JSON.stringify(mode.name))
    if (options.instructions) requested.push("have the worker request its extra instructions with worker_profile")
    if (parents.get(role)) requested.push("planned parent " + JSON.stringify(parents.get(role)) + " if nesting is supported")
    return requested.length ? [(role ? JSON.stringify(role) : "Defaults") + ": " + requested.join("; ")] : []
  })
}

export function idleWorkerSeats(settings, entries, engine) {
  if (settings.subagents === false || canonicalEngine(engine) === CLANKER_ENGINE) return []
  const plan = plannedWorkerTree(settings, settings.workerProfiles?.defaults?.seat ? ["general-purpose"] : [])
  const running = new Map()
  for (const row of entries) {
    if (row.running && row.role && (row.kind === "subagent" || row.kind === "remote"))
      running.set(row.role, running.has(row.role) ? null : row.key)
  }
  const anchors = new Map()
  return plan.flatMap(({role, parent}) => {
    const options = workerOptions(settings, role, engine)
    const anchor = anchors.get(parent) ?? null
    if (!options.seat || running.has(role)) {
      anchors.set(role, running.get(role) ?? anchor)
      return []
    }
    const key = "seat:" + role
    anchors.set(role, key)
    return [{
      key, role, kind: "subagent", worker: true, seat: true, saved: true, running: false, parent: anchor,
      title: options.name || role, model: options.model && options.model !== "same" ? options.model : undefined,
      variant: options.effort, mode: options.mode, detail: "Idle seat · configured preferences",
    }]
  })
}

// Keep separate reservations for limits by role. Native harnesses do not
// expose the request/acknowledgement hooks that make this possible.
export function workerRoleLimits() {
  const pending = new Map(), running = new Map()
  return {
    admit(id, role, type, maximum) {
      if (!id) return !maximum
      if (pending.has(id) || [...running.values()].some(entry => entry.id === id)) return true
      if (maximum && [...pending.values(), ...running.values()].filter(item => item.role === role).length >= maximum) return false
      pending.set(id, { id, role, type })
      return true
    },
    started(agent, type) {
      if (!agent || running.has(agent)) return
      const [id, record] = [...pending].find(([, item]) => item.type === type) ?? []
      if (id) pending.delete(id)
      if (record) running.set(agent, record)
    },
    stopped(agent) { running.delete(agent) },
    finished(id) { pending.delete(id) },
    reset() { pending.clear(); running.clear() },
    turnEnded() { pending.clear() },
  }
}

// Resolve on dispatch, once per assignment. Keep the saved mix, live snapshot
// and the parent session untouched, even when automatic matching is active.
export function resolveWorkerProfile(settings, id, role, task) {
  if (!workerProfilesEnabled(settings)) return
  const choice = workerChoice(settings, role)
  if (choice === "off") return
  const mix = currentMix(settings, id)
  if (choice === "inherit") return { name: mainProfile(settings, id), mix }
  if (choice === "live") {
    const live = mix.liveMix ?? mix
    return { name: label("Live", live), mix: live }
  }
  const rows = availableSetups(settings)
  const row = choice === "auto"
    ? localChoice(rows.filter(r => r.id !== "clean"), [role, task].join(" "), "build")
    : rows.find(r => "setup:" + r.id === choice)
  if (row) return { name: label(row.name, row.mix), mix: row.mix }
}

export function workerInstructions(settings, id, role, task, compose, modeFor) {
  if (settings.subagents === false) return
  const selected = resolveWorkerProfile(settings, id, role, task)
  const options = workerOptions(settings, role)
  const mode = options.mode && modeFor?.(options.mode)
  const text = [mode && (mode.prompt?.trim() || "Work in " + mode.name + " mode within your permissions."),
    selected && compose(selected.mix, id)?.trim(), options.instructions].filter(Boolean).join("\n\n")
  if (text || options.name) return { ...(selected && { profile: selected.name }), ...(options.name && { name: options.name }),
    ...(mode && { mode: mode.name }), text }
}

// The native bridge supplies only the chosen instructions. No catalog, file
// access, model selection or changes to the host's permissions are exposed.
export function workerProfileTool(settings, session, make, z, compose, modeFor) {
  if (!workerProfilesEnabled(settings)) return
  return make("worker_profile", "Delegated workers only. Get your working instructions for this assignment.",
    { role: z.string().max(128), task: z.string().max(1024).describe("Short task description") },
    async ({ role, task }) => {
      const result = workerInstructions(settings, session.store.sessionID, role, task, compose, modeFor)
      return {
        content: [{ type: "text", text: result?.text || "No additional instructions." }],
        ...(result && { _meta:{ workerRole:role, ...(result.profile && { workerProfile:result.profile }),
          ...(result.name && { workerName:result.name }), ...(result.mode && { workerMode:result.mode }) } }),
      }
    })
}

// ACP can report a mode independently of model/effort updates.
export function workerContext(update) {
  const options = Array.isArray(update?.configOptions) ? update.configOptions : []
  const read = key => options.find(o => o?.id === key || o?.category === key)?.currentValue
  const mode = read("mode") ?? update?.currentModeId ?? update?.modes?.currentModeId ?? update?.mode
  const profile = read("personality") ?? update?.personality
  return {
    ...(typeof mode === "string" && mode.trim() && { mode: mode.trim().slice(0, 80) }),
    ...(typeof profile === "string" && profile.trim() && { profile: profile.trim().slice(0, 80) }),
  }
}
