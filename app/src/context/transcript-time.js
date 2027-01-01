// Historical adapters use zero for an unknown time. Do not turn a replay
// into an active timer or use the wall clock while parsing a saved event.
export function recordedTime(value) {
  if (typeof value === "string") {
    const s = value.trim()
    if (/^\d+(?:\.\d+)?$/.test(s)) value = Number(s)
    else if (/^\d{4}-\d{2}-\d{2}(?:T|\s|$)/.test(s)) value = Date.parse(s)
    else return
  }
  // Old native imports used end=1 when no date was available.
  if (!Number.isFinite(value) || value <= 1) return
  // Modern Unix seconds, milliseconds, microseconds and nanoseconds.
  if (value >= 1e17) value /= 1e6
  else if (value >= 1e14) value /= 1e3
  else if (value >= 1e9 && value < 1e10) value *= 1000
  if (value >= 1 && value <= 8640000000000000) return Math.round(value)
}

export function recordedDuration(row) {
  if (Number.isFinite(row?.durationMs) && row.durationMs >= 0) return row.durationMs
  const start = recordedTime(row?.start), end = recordedTime(row?.end)
  if (start && end && end > start) return end - start
}
