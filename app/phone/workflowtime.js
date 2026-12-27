export const historyRanges = [10, 30, 60]
export const defaultHistoryMinutes = 30
const minute = 60_000
const validTime = value => Number.isFinite(value) && value > 0
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

export function historyMinutes(value) {
  const input = String(value).trim()
  if (!/^\d+$/.test(input)) return
  const minutes = Number(input)
  if (minutes > 0 && Number.isSafeInteger(minutes * minute)) return minutes
}

export function prepareHistory(workers, tasks, now = Date.now()) {
  const agents = new Map(workers.map(node => [node.key, node]))
  const items = new Map()
  const byParent = new Map()
  let first = Infinity, latest = 0, running = false
  for (const [rows, worker] of [[workers, true], [tasks, false]]) {
    for (const node of rows) {
      if (items.has(node.key)) continue
      const owner = worker ? node.parent : node.owner
      const parent = owner !== node.key && agents.has(owner) ? owner : null
      const start = validTime(node.start) ? node.start : validTime(node.end) ? node.end : undefined
      const end = start && (node.running ? Math.max(start, now) : validTime(node.end) ? Math.max(start, node.end) : start)
      const row = { ...node, parent, worker, start, end, unlinked: !!owner && !agents.has(owner) }
      if (!byParent.has(parent)) byParent.set(parent, [])
      byParent.get(parent).push(row)
      items.set(node.key, row)
      if (start) {
        running ||= !!row.running
        first = Math.min(first, start)
        latest = Math.max(latest, end)
      }
    }
  }
  for (const group of byParent.values()) group.sort((a, b) =>
    (a.start ?? Infinity) - (b.start ?? Infinity) || (a.order ?? 0) - (b.order ?? 0))
  return { items, byParent, first: latest ? first : undefined, latest: latest || undefined, now, running }
}

export function historyWindow(history, minutes, cursor, now = history.now) {
  if (!history.latest) return
  const { first } = history
  const latest = history.running ? Math.max(history.latest, now) : history.latest
  const at = Number.isFinite(cursor) ? clamp(cursor, first, latest) : latest
  const span = Math.max(1, Math.min(latest - first, (historyMinutes(minutes) ?? defaultHistoryMinutes) * minute))
  const start = clamp(at - span / 2, first, Math.max(first, latest - span))
  return { first, latest, at, start, end: start + span, span, now }
}

export function historyBar(row, window) {
  if (!window || !row.start || row.start > window.end) return
  const stop = row.running ? Math.max(row.end, window.now) : row.end
  if (stop < window.start) return
  const start = clamp((row.start - window.start) / window.span, 0, 1)
  const end = clamp((stop - window.start) / window.span, 0, 1)
  return { start, end, active: row.start <= window.at &&
    (window.at < stop || row.running && window.at === stop) }
}

export function historyRows(history, window, filter = "all", collapsed = new Set()) {
  const matching = new Set()
  const visible = new Set()
  for (const row of history.items.values()) {
    if (filter === "workers" && !row.worker || filter === "tasks" && row.worker) continue
    // Untimed records remain selectable, without inventing timestamps.
    if (row.start && !historyBar(row, window)) continue
    matching.add(row.key)
    let parent = row
    while (parent && !visible.has(parent.key)) {
      visible.add(parent.key)
      parent = history.items.get(parent.parent)
    }
  }
  const rows = [], pending = [], seen = new Set()
  const append = (parent, depth, prefix) => {
    const children = (history.byParent.get(parent) ?? []).filter(row => visible.has(row.key))
    for (let i = children.length - 1; i >= 0; i--) {
      pending.push({ row: children[i], depth, prefix, last: i === children.length - 1 })
    }
  }
  append(null, 0, "")
  while (pending.length) {
    const { row, depth, prefix, last } = pending.pop()
    if (seen.has(row.key)) continue
    seen.add(row.key)
    const hasChildren = (history.byParent.get(row.key) ?? []).some(child => visible.has(child.key))
    rows.push({ ...row, depth, last, branch: prefix + (last ? "└─" : "├─"),
      context: !matching.has(row.key), hasChildren, collapsed: hasChildren && collapsed.has(row.key),
    })
    if (hasChildren && !collapsed.has(row.key)) append(row.key, depth + 1, (prefix + (last ? "  " : "│ ")).slice(-10))
  }
  return rows
}
