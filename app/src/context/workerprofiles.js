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
  return settings.subagents !== false && workerChoice(settings) !== "off"
}

export function updateWorkerPolicy(policy = {}, role, value) {
  if (!role) return { ...policy, choice:value }
  const roles = { ...policy.roles, [role]:value }
  if (value === "reset") delete roles[role]
  let choice = policy.choice ?? "off"
  if (choice === "off" && value !== "reset" && value !== "off") choice = "roles"
  if (choice === "roles" && !Object.values(roles).some(v => v !== "off")) choice = "off"
  return { choice, roles }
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

export function workerInstructions(settings, id, role, task, compose) {
  const selected = resolveWorkerProfile(settings, id, role, task)
  if (!selected) return
  const text = compose(selected.mix)?.trim()
  if (text) return { profile: selected.name, text }
}

// The native bridge supplies only the chosen instructions. No catalog, file
// access, model selection or changes to the host's permissions are exposed.
export function workerProfileTool(settings, session, make, z, compose) {
  if (!workerProfilesEnabled(settings)) return
  return make("worker_profile", "Delegated workers only. Get your working instructions for this assignment.",
    { role: z.string().max(128), task: z.string().max(1024).describe("Short task description") },
    async ({ role, task }) => {
      const result = workerInstructions(settings, session.store.sessionID, role, task, compose)
      return {
        content: [{ type: "text", text: result?.text || "No additional instructions." }],
        ...(result && { _meta:{ workerProfile:result.profile, workerRole:role } }),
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
