import { CLANKER_ENGINE, canonicalEngine, canonicalModel } from "./identity.js"
import { acpClient } from "./acpclients.js"

// Engine IDs describe the host, even when a worker uses a third-party model.
export function workerHarness(engine) {
  if (!engine || engine === "claude") return "Claude Code"
  if (canonicalEngine(engine) === CLANKER_ENGINE) return "Clanker-Code"
  if (engine === "codex") return "Codex"
  if (engine === "opencode") return "OpenCode"
  if (engine === "dsh") return "DeepSeek Harness"
  return acpClient(engine)?.name ?? engine
}

// Display metadata is independent of tool input. A hook may route a call to a
// different agent or the engine may send a sparse setting change much later.
const value = raw => typeof raw === "string" && raw.trim() ? raw.trim().slice(0,256) : undefined

export function workerSettings(record) {
  const name = canonicalModel(value(record?.model) ?? value(record?.modelId))
  const hash = name?.lastIndexOf("#")
  const model = hash > 0 ? name.slice(0,hash) : name
  const variant = (hash > 0 && value(name.slice(hash+1))) || value(record?.variant) ||
    value(record?.effort) || value(record?.reasoning_effort) || value(record?.reasoningEffort)
  return { model: model === "<synthetic>" ? undefined : model, variant }
}

export function acpWorkerSettings(update) {
  const options = Array.isArray(update?.configOptions) ? update.configOptions : []
  const model = options.find(o => o?.id === "model" || o?.category === "model")
  const effort = options.find(o => o?.category === "thought_level" ||
    /^(?:(?:model[-_]?)?reasoning[-_]?(?:effort|level)|effort|variant|thinking(?:[-_]?level)?)$/i.test(o?.id))
  return workerSettings({
    model: model?.currentValue ?? update?.models?.currentModelId ?? update?.model ?? update?.modelId,
    variant: effort?.currentValue ?? update?.variant ?? update?.effort ?? update?.reasoningEffort ?? update?.reasoning_effort,
  })
}

export function mergeWorkerSettings(previous, next) {
  if (!next?.model && !next?.variant) return previous
  const model = next.model ?? previous?.model
  const changed = previous?.model && model !== previous.model
  const variant = next.variant ?? (changed ? undefined : previous?.variant)
  return previous?.model === model && previous?.variant === variant ? previous : { model, variant }
}

// Snapshot an explicit SDK route when the call starts. Never look up today's
// preferences to label a worker launched in an older conversation.
export function routedSettings(input, definition, main, providerVariant) {
  const route = workerSettings({model: input.model ?? definition?.model, effort: input.effort ?? definition?.effort})
  if (route.model === "inherit" || route.model === "same") {
    route.model = main.model
    route.variant ??= main.variant ?? "default"
  }
  if (route.model?.includes("/") && !route.variant) route.variant = providerVariant(route.model) ?? "default"
  return route
}

export function displayedWorker(part, row, task) {
  const launch = part?.workerRoute ?? workerSettings(part?.input)
  const indexed = workerSettings(row)
  const live = part?.workerSettings ?? workerSettings(task)
  // Prefer a live worker's own config over a lagging DB snapshot. Replayed
  // workers can have a newer completed turn in their own saved transcript.
  const newer = part?.workerUnknown ? indexed : live
  const older = part?.workerUnknown ? live : indexed
  const facts = mergeWorkerSettings(older,newer)
  const model = facts.model ?? launch.model
  // The SDK may expand "sonnet" to "claude-sonnet-…" or remove
  // a provider prefix in the response. Both still refer to the same route.
  const same = !facts.model || launch.model === facts.model || launch.model?.endsWith("/"+facts.model) ||
    !row && (!launch.model || (/^(haiku|sonnet|opus|fable)$/.test(launch.model) && facts.model.startsWith("claude-"+launch.model+"-")))
  const variant = facts.variant ?? (same ? launch.variant : undefined)
  return { model, variant }
}
