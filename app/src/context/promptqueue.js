// Scheduling uses the user's local wall clock. Reject normalized dates and
// skipped DST times rather than delivering at a different hour.
export function queueTime(input, now = Date.now()) {
  const match = /^(?:(\d{4})-(\d\d)-(\d\d)[ T])?(\d{1,2}):(\d\d)$/.exec(input.trim())
  if (!match) return
  const [,y,m,d,h,minute] = match.map(Number)
  const base = new Date(now)
  const date = new Date(y || base.getFullYear(), y ? m - 1 : base.getMonth(), y ? d : base.getDate(), h, minute)
  if (date.getTime() <= now && !y) date.setDate(date.getDate() + 1)
  if (date.getHours() !== h || date.getMinutes() !== minute || date.getTime() <= now ||
      (match[1] && (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d))) return
  return date.getTime()
}

export const queueDate = time => new Date(time).toLocaleString(undefined, {
  day:"numeric", month:"short", hour:"2-digit", minute:"2-digit", hour12:false,
})
export const waitingPrompt = m => m.type === "user" && !m.fromChain &&
  (m.queued || (m.unsent && (!m.followup || ["hold","scheduled"].includes(m.followup))))

export function mergeRows(rows, choices, all, isCommand) {
  if (!Array.isArray(choices) || choices.length < 2 || choices.length > rows.length ||
      (all && choices.length !== rows.length)) return
  const revisions = new Map(choices.map(choice => [choice?.id, choice?.revision]))
  if (revisions.size !== choices.length || revisions.has(undefined)) return
  const selected = rows.filter(row => revisions.has(row.id))
  if (selected.length !== choices.length || selected.some(row => (row.queueRevision ?? 0) !== revisions.get(row.id))) return
  const start = rows.indexOf(selected[0]), end = rows.indexOf(selected.at(-1))
  if (rows.slice(start, end + 1).some(row => isCommand(row.text.trim()))) return
  return selected
}

export function moveWaiting(items, from, to) {
  const a = items.findIndex(x => x.id === from), b = items.findIndex(x => x.id === to)
  if (a < 0 || b < 0 || a === b) return false
  items.splice(b, 0, items.splice(a, 1)[0])
  return true
}

export function editWaiting(item, text, before, isCommand) {
  if (!item || typeof text !== "string" || !text.trim() || before !== item.text) return false
  // Editing text must not convert an ordinary note into an executable command.
  if (isCommand(text.trim()) !== isCommand(item.text.trim()) || (text.trim() === "/compact") !== (item.text.trim() === "/compact")) return false
  item.text = text
  return true
}
