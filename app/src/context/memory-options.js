const bounded = (value, fallback, min, max) => Number.isSafeInteger(value)
  ? Math.min(max, Math.max(min, value)) : fallback

export function memoryOptions(config = {}) {
  const values = config.memoryOptions ?? {}
  return {
    relevance:values.relevance !== false,
    recent:values.recent !== false,
    chunks:values.chunks !== false,
    budgetEnabled:values.budgetEnabled !== false,
    budgetTokens:bounded(values.budgetTokens, 4096, 256, 64000),
    conflicts:values.conflicts !== false,
    archive:values.archive !== false,
    archiveAfter:bounded(values.archiveAfter, 9, 1, 1000),
    checkArchive:values.checkArchive !== false,
    autoForget:values.autoForget === true,
    forgetAfter:bounded(values.forgetAfter, 6, 1, 1000),
  }
}
