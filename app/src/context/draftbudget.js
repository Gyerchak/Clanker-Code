// The same approximate four characters per token used by Session Token Costs.
// Measure linked text by length. Do not copy large pastes on each keystroke.
export function draftTokens(text, pastes, attachments) {
  if (!text || text.trimStart().startsWith("/")) return 0
  let chars = text.length
  for (const [chip, content] of pastes)
    if (text.includes(chip)) chars += content.length - chip.length
  for (const [chip, file] of attachments)
    if (text.includes(chip) && file?.text) chars += file.text.length + 2
  return Math.max(0, Math.ceil(chars / 4))
}

// This is a forecast, never a provider reading, a price, or a request to compact.
export function draftWarning(used, added, max, threshold) {
  if (!(added > 0) || !Number.isFinite(used) || used < 0) return
  const projected = used + added
  if (Number.isFinite(max) && max > 0 && used < max && projected >= max * .9) {
    const full = projected >= max
    if (full || used < max * .9) {
      const percent = full ? Math.ceil(projected * 100 / max) : Math.floor(projected * 100 / max)
      return {text:"next ≈" + percent + "%", full}
    }
  }
  if (Number.isFinite(threshold) && used < threshold && projected >= threshold)
    return {text:"next ≈limit", full:false}
}
