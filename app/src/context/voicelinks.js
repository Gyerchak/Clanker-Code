import { createHash } from "node:crypto"

// Some adapters create new IDs for every replay. Match identical prompts by
// occurrence only when both histories contain the same number of copies.
function fingerprint(text) {
  return createHash("sha256").update(text.trim().replaceAll("\r\n","\n")).digest("hex")
}
function sent(row) {
  return row.type === "user" && !row.fromChain && !row.unsent && !row.queued && !row.repeat
}

export function voiceLinks(messages) {
  const links = []
  const counts = new Map()
  for (const row of messages) {
    if (!sent(row)) continue
    const text = row.text.trim().replaceAll("\r\n","\n")
    const occurrence = counts.get(text) ?? 0
    counts.set(text, occurrence + 1)
    if (row.voiceNotes?.length) links.push({id:row.id, text, occurrence, notes:row.voiceNotes})
  }
  return links.map(({text, ...link}) => ({...link, hash:fingerprint(text), count:counts.get(text)}))
}

export function applyVoiceLinks(messages, links, validate) {
  if (!links?.length) return messages
  const byId = new Map(), byText = new Map()
  for (const row of messages) {
    if (!sent(row)) continue
    if (row.id) byId.set(row.id, row)
    const hash = fingerprint(row.text)
    if (!byText.has(hash)) byText.set(hash, [])
    byText.get(hash).push(row)
  }
  for (const link of links) {
    const matches = byText.get(link.hash)
    const row = byId.get(link.id) ?? (matches?.length === link.count && matches?.[link.occurrence])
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
