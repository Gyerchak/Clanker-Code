// Inputs are immutable JSON snapshots. Comparing fields directly avoids
// serializing the whole chat, including long tool outputs, on every update.
export function sameSnapshot(a, b) {
  if (a === b) return true
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!sameSnapshot(a[i], b[i])) return false
    return true
  }
  if (Array.isArray(b)) return false
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  return keys.every(key => Object.hasOwn(b, key) && sameSnapshot(a[key], b[key]))
}

const views = new WeakMap()

// Maintain DOM identity across a rolling history window and updates to a
// queued prompt above a streaming answer. A tab change starts at the end.
// Renderers return one element per message. The container owns no other UI.
export function patchTranscript(box, scroller, owner, mode, messages, render, threshold = 40) {
  const prior = views.get(box)
  const switched = !prior || owner !== prior.owner
  const reusable = !switched && mode === prior.mode
  if (reusable && messages === prior.messages) return false
  const old = reusable ? new Map(prior.rows.map(row => [row.key, row])) : new Map()
  const seen = new Set()
  const rows = messages.map((message, index) => {
    // Older adapters sometimes omit IDs or replay an ID more than once.
    const id = message.id == null ? null : String(message.id)
    const key = id == null || seen.has(id) ? index : id
    seen.add(id)
    const previous = old.get(key)
    if (previous && sameSnapshot(previous.message, message)) {
      old.delete(key)
      return previous
    }
    return { key, message, element: render(message) }
  })
  if (reusable && rows.length === prior.rows.length && rows.every((row, i) => row === prior.rows[i])) {
    prior.messages = messages
    return false
  }
  const follow = switched || !prior.rows.length ||
    scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <= threshold
  if (!reusable) box.replaceChildren(...rows.map(row => row.element))
  else {
    for (const row of old.values()) row.element.remove()
    let cursor = box.firstElementChild
    for (const { element } of rows) {
      if (cursor === element) cursor = cursor.nextElementSibling
      else box.insertBefore(element, cursor)
    }
  }
  views.set(box, { owner, mode, messages, rows })
  if (follow) scroller.scrollTop = scroller.scrollHeight
  return true
}
