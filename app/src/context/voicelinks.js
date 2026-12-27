import { createHash } from "node:crypto"

// Some adapters create new IDs for every replay. Match identical prompts by
// occurrence only when both histories contain the same number of copies.
function fingerprint(text) {
  return createHash("sha256").update(text.trim().replaceAll("\r\n","\n")).digest("hex")
}
function sent(row) {
  return (row.type === "user" || row.type === "assistant" && row.end !== undefined) &&
    !row.fromChain && !row.unsent && !row.queued && !row.repeat
}

function spokenAnchor(row) {
  const text = row.type === "assistant" ? (row.parts ?? []).filter(part => part.type === "text" && !part.plan)
    .map(part => part.text ?? "").join("\n\n").replace(/\s+/gu, " ") : row.text ?? ""
  return fingerprint(text)
}

export function voiceLinks(messages) {
  const links = []
  const counts = new Map()
  for (const row of messages) {
    if (!sent(row)) continue
    const hash = spokenAnchor(row)
    const key = row.type + ":" + hash
    const occurrence = counts.get(key) ?? 0
    counts.set(key, occurrence + 1)
    if (row.voiceNotes?.length) links.push({ id: row.id, hash, key, occurrence, notes: row.voiceNotes,
      ...(row.type === "assistant" && { role: "assistant" }) })
  }
  return links.map(({ key, ...link }) => ({ ...link, count: counts.get(key) }))
}

export function applyVoiceLinks(messages, links, validate) {
  if (!links?.length) return messages
  const byId = new Map(), byText = new Map()
  for (const row of messages) {
    if (!sent(row)) continue
    if (row.id) byId.set(row.type + ":" + row.id, row)
    const key = row.type + ":" + spokenAnchor(row)
    if (!byText.has(key)) byText.set(key, [])
    byText.get(key).push(row)
  }
  for (const link of links) {
    const role = link.role ?? "user"
    const matches = byText.get(role + ":" + link.hash)
    const target = byId.get(role + ":" + link.id)
    const exact = role === "assistant" && target && spokenAnchor(target) !== link.hash ? undefined : target
    const row = exact ?? (matches?.length === link.count && matches?.[link.occurrence])
    if (!row || row.voiceNotes?.length || !Array.isArray(link.notes)) continue
    const notes = []
    for (const note of link.notes) {
      const valid = validate(note?.file)
      if (!valid) continue
      const peaks = Array.isArray(note.peaks) ? note.peaks.slice(0,512).map(n => Number.isFinite(n) ? Math.min(1,Math.max(0,n)) : 0) : []
      notes.push({...valid, peaks})
    }
    if (notes.length) row.voiceNotes = notes
  }
  return messages
}
