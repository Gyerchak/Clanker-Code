// Recognition only. Never synthesize a model ID, infer a subscription,
// or send a display label in place of the adapter's actual wire value.
export const isSolInstant = value => /^codex\/(?:gpt-\d+(?:\.\d+)?-)?sol-instant$/i.test(value)

export function instantEffort(values) {
  const levels = [...new Set((values ?? []).filter(level => typeof level === "string" && level))]
  return levels.find(level => level.toLowerCase() === "instant") ?? (levels.length === 1 ? levels[0] : undefined)
}

export function effortChoices(value, levels) {
  if (!isSolInstant(value)) return levels
  const effort = instantEffort(levels)
  return effort ? [effort] : []
}
