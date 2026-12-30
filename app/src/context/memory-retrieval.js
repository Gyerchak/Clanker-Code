// Match distinct terms, so repeating a word or appending the same log entry
// does not increase relevance. Recency only breaks ties between similar hits.
const ignored = new Set(`the and for are was were has have had can could would should will how
  what which where when why who did does this that there these those with from into about
  you your our please help tell show find get use using make want need like update check
  remember recall memory memories notes note project latest recent current previously
  previous before earlier old older history historical archive archived`.split(/\s+/))
const historical = /\b(?:previous(?:ly)?|before|earlier|old(?:er)?|histor(?:y|ical)|archive[ds]?|used to|last time)\b/i

function terms(text) {
  return new Set((text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter(word => !ignored.has(word) && (word.length >= 3 || /\d|[^a-z]/.test(word) || /^(ui|db|ci|go|js|ts|ai)$/.test(word))))
}

function hits(text, words) {
  return terms(text).intersection(words).size
}

function redact(text) {
  return text.replace(/(^|[\s"'(=:`])(?:[a-z]:[\\/]|\\\\|\/(?!\/))[^\s"'`)]+/gim, "$1[…]")
}

function label(value) {
  return redact(String(value ?? "")).replace(/\s+/g, " ").trim().slice(0, 100)
}

// Keep line boundaries where possible. A date heading applies until the next
// dated entry, including continuation lines and oversized unbroken lines.
function passages(body, words, recent) {
  const parts = []
  let date = "", text = ""
  function flush() {
    if (text.trim()) parts.push({ text: text.trim(), score: hits(text, words), date, index: parts.length })
    text = ""
  }
  for (const line of body.split("\n")) {
    const stamp = line.match(/^[#>*\s\[-]*(\d{4}-\d{2}-\d{2})(?=T|\b)/)?.[1]
    if (stamp || text.length + line.length > 700) flush()
    if (stamp) date = stamp
    let start = 0
    while (line.length - start > 700) {
      const space = line.slice(start, start + 700).lastIndexOf(" ")
      const end = start + (space > 400 ? space : 700)
      text = line.slice(start, end)
      flush()
      start = end
    }
    text += line.slice(start) + "\n"
  }
  flush()
  const newest = (a, b) => b.date.localeCompare(a.date) || b.index - a.index
  const latest = recent && parts.reduce((best, part) => newest(best, part) > 0 ? part : best, parts[0])
  const first = parts[0]
  parts.sort((a, b) => b.score - a.score || (recent ? newest(a, b) : 0))
  return [...new Set([parts[0], latest, first, ...parts].filter(Boolean))]
}

// Compare narrow, explicit assignments only. A changed value is evidence
// to check, never proof that one of the two statements is authoritative.
function markConflicts(rows) {
  const facts = new Map()
  for (const row of rows) {
    for (const line of row.body.split("\n")) {
      const match = line.match(/^\s*(?:[-*]\s+)?(?:\[?\d{4}-\d{2}-\d{2}\]?\s+(?:[·–-]\s*)?)?([\p{L}][\p{L}\d _.-]{1,39}?)\s*[:=]\s*([\w./+-]{1,48})\s*$/u)
      if (!match) continue
      const [, key, value] = match
      if (/^(date|time|name|id|type|version|status|author|description)$/i.test(key)) continue
      const scope = (row.note.project ?? "") + "\n" + key.toLowerCase()
      const other = facts.get(scope)
      if (!other) facts.set(scope, { row, value })
      else if (other.value !== value) {
        const warning = `Possible conflict for ${key} (${other.value} vs ${value}). Verify which applies.\n`
        row.warning ||= warning
        other.row.warning ||= warning
      }
    }
  }
}

function excerpt(row, limit, words, chunks) {
  if (row.body.length <= limit) return row.body
  if (!chunks) {
    const suffix = "\n[Truncated]"
    return limit > suffix.length ? row.body.slice(0, limit - suffix.length) + suffix : ""
  }
  const marker = "[Extractive summary]\n"
  let result = marker
  for (const part of row.parts) {
    const date = part.date && !part.text.includes(part.date) ? `[${part.date}] ` : ""
    const prefix = (result === marker ? "" : "\n…\n") + date
    const room = limit - result.length - prefix.length
    if (room < 12) break
    let text = part.text
    if (text.length > room) {
      const match = Array.from(text.matchAll(/[\p{L}\p{N}]+/gu)).find(m => words.has(m[0].toLowerCase()))
      const offset = match ? match.index - Math.floor(room / 3) : text.length - room
      text = text.slice(Math.max(0, offset), Math.max(0, offset) + room)
    }
    result += prefix + text
  }
  return result === marker ? "" : result
}

/**
 * Select reference text from already authorized notes in the current scope.
 * open holds note IDs. matched signals lexical evidence in the delivered
 * note, never proof of use. No query or storage metadata is added to text.
 * The approximate token budget includes headings and blank-line separators.
 */
export function selectMemory({ notes, open = [], query = "", settings = {} }) {
  const { relevance = true, recent = true, chunks = true, budgetEnabled = true,
    budgetTokens = 4096, conflicts = true, checkArchive = true } = settings
  const words = terms(redact(query))
  const pinned = new Set(open)
  const rows = []
  function consider(note) {
    const manual = !note.archived && pinned.has(note.id)
    if (!manual && !words.size) return
    const name = label(note.name)
    let body = (manual ? note.body : redact(note.body)).trim()
    if (!manual && note.protected) {
      // Shared Box logs may contain unrelated projects on adjacent dates.
      body = body.split("\n").filter(line => hits(line, words)).join("\n")
    }
    if (!body) return
    const parts = passages(body, words, recent)
    if (!parts.length) return
    const score = hits(name, words) * 2 + parts[0].score
    if (!manual && !score) return
    rows.push({ note, name, manual, body, parts, score, warning: "" })
  }
  for (const note of notes) {
    if (!note.archived && (relevance || pinned.has(note.id))) consider(note)
  }
  if (checkArchive && words.size && (historical.test(query) || (relevance && !rows.some(row => row.score)))) {
    for (const note of notes) if (note.archived) consider(note)
  }
  rows.sort((a, b) => b.manual - a.manual || !!a.note.archived - !!b.note.archived ||
    !!b.note.project - !!a.note.project || b.score - a.score ||
    (recent ? (b.note.time || 0) - (a.note.time || 0) : 0))
  if (conflicts) markConflicts(rows)

  let remaining = budgetEnabled ? Math.floor(budgetTokens * 3.5) : 96000
  const manualCount = rows.filter(row => row.manual).length
  const reserve = relevance || checkArchive ? 0.25 : 0
  // Keep the share stable between prompts so unrelated searches don't
  // invalidate the digest of every open note.
  const share = chunks && budgetEnabled && manualCount
    ? Math.max(160, Math.floor(remaining * (1 - reserve) / manualCount)) : Infinity
  const output = []
  for (const row of rows) {
    const { note, name, manual } = row
    const heading = `### ${name} (${label(note.type) || "project"}${note.archived ? ", archived" : ""})\n${row.warning}`
    const limit = Math.min(remaining - heading.length, manual ? share - heading.length - 2 : Infinity, chunks ? (manual ? 4200 : 2100) : 24000)
    const body = excerpt(row, limit, words, chunks)
    if (!body) continue
    const evidence = body.replace(/^\[Extractive summary\]\n|\n\[Truncated\]$/g, "")
    const matched = row.score > 0 && hits(row.name + "\n" + evidence, words) > 0
    if (!manual && !matched) continue
    const text = heading + body
    output.push({ id: note.id, text, matched })
    remaining -= text.length + 2
    if (remaining <= 0) break
  }
  return output
}
