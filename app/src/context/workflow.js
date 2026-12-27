import { packedTree } from "../../phone/tree.js"
import { prepareHistory } from "../../phone/workflowtime.js"
import { isWorker, workCounts } from "./tasklist.js"

export function workflowHistory(entries, workers, now) {
  return prepareHistory(workers.nodes, entries.filter(entry => !isWorker(entry)), now)
}

// Pure projection of events already collected by the tab. No polling, model
// requests, log reads or generated explanations belong in this view.
export function workflowSnapshot(entries, now = Date.now()) {
  const counts = workCounts(entries)
  const workers = new Map()
  const mainShells = { running: 0, total: 0 }
  for (const entry of entries) {
    if (!isWorker(entry)) continue
    const { key, kind, running, failed, harness, model, variant, tools, tokens, activity, detail } = entry
    const start = entry.start > 0 ? entry.start : undefined
    const end = !running && entry.end > 0 ? entry.end : undefined
    workers.set(key, {
      ...(entry.role && { role: entry.role }), ...(entry.mode && { mode: entry.mode }), ...(entry.profile && { profile: entry.profile }),
      key, kind, title: entry.title.replace(/^↳ /, "").replace(/ Subagent(?= — |$)/, ""), parent: entry.parent ?? null, cumulative: entry.cumulative,
      start, end, running, failed, saved: !!entry.indexed && !end && !running,
      harness, model, variant, tools, tokens, activity, detail, shells: { running: 0, total: 0 }, order: entry.order,
    })
  }
  for (const entry of entries) {
    if (entry.kind !== "shell" && entry.kind !== "terminal") continue
    const group = workers.get(entry.owner)?.shells ?? mainShells
    group.total++
    if (entry.running) group.running++
  }
  const children = new Map()
  const changes = []
  let startedAt, last
  for (const node of workers.values()) {
    if (!workers.has(node.parent) || node.parent === node.key) node.parent = null
    if (!children.has(node.parent)) children.set(node.parent, [])
    children.get(node.parent).push(node)
    if (!node.start) continue
    const until = node.running ? now : node.end
    startedAt = Math.min(startedAt ?? node.start, node.start)
    last = Math.max(last ?? 0, until || node.start)
    if (until > node.start) changes.push([node.start, 1], [until, -1])
  }
  for (const group of children.values()) group.sort((a,b) => (a.start ?? Infinity) - (b.start ?? Infinity) || a.order - b.order)
  const nodes = [], seen = new Set()
  function append(root) {
    const stack = [[root, 0]]
    while (stack.length) {
      const [node, depth] = stack.pop()
      if (seen.has(node.key)) continue
      seen.add(node.key)
      if (!depth) node.parent = null
      node.depth = depth
      nodes.push(node)
      const group = children.get(node.key) ?? []
      for (let i = group.length - 1; i >= 0; i--) stack.push([group[i], depth + 1])
    }
  }
  for (const root of children.get(null) ?? []) append(root)
  // Corrupt parent cycles should neither hang the UI nor hide a worker.
  for (const node of workers.values()) if (!seen.has(node.key)) append(node)
  for (const node of nodes) node.last = children.get(node.parent)?.at(-1) === node
  let current = 0, peak = counts.workers.running
  for (const [, delta] of changes.sort((a,b) => a[0] - b[0] || a[1] - b[1])) {
    current += delta
    peak = Math.max(current, peak)
  }
  return { nodes, counts, mainShells, startedAt, active: counts.workers.running, peak,
    elapsedMs: startedAt ? Math.max(0, last - startedAt) : 0 }
}

export function timelineSegment(node, snapshot, width) {
  if (!node.start || !snapshot.startedAt || !width) return
  const span = Math.max(1, snapshot.elapsedMs)
  const start = Math.min(width - 1, Math.max(0, Math.floor((node.start - snapshot.startedAt) * width / span)))
  const end = node.running ? width : node.end ? Math.ceil((node.end - snapshot.startedAt) * width / span) : start + 1
  return { start, length: Math.max(1, Math.min(width, end) - start) }
}

// A process map extends the worker tree with the actual tools owned by each
// session. Keep all running work and fold older calls separately per branch.
export function processMap(entries, flow, { live = false, expanded = new Set(), now = Date.now() } = {}) {
  const parentOf = new Map(flow.nodes.map(node => [node.key, node.parent]))
  const visible = new Set()
  const byOwner = new Map()
  for (const entry of entries) {
    if (isWorker(entry) || (live && !entry.running)) continue
    const owner = parentOf.has(entry.owner) ? entry.owner : null
    if (!byOwner.has(owner)) byOwner.set(owner, [])
    byOwner.get(owner).push(entry)
    if (owner) visible.add(owner)
  }
  // An idle parent is still needed to explain a running child's position.
  for (let i = flow.nodes.length - 1; i >= 0; i--) {
    const node = flow.nodes[i]
    if (live && !node.running && !visible.has(node.key)) continue
    visible.add(node.key)
    if (node.parent) visible.add(node.parent)
  }
  const children = new Map()
  for (const node of flow.nodes) {
    if (!visible.has(node.key)) continue
    if (!children.has(node.parent)) children.set(node.parent, [])
    children.get(node.parent).push(node)
  }
  function branch(owner) {
    const tasks = byOwner.get(owner) ?? []
    const active = tasks.filter(task => task.running)
    const done = tasks.filter(task => !task.running).sort((a, b) =>
      (b.end || b.start || 0) - (a.end || a.start || 0) || b.order - a.order)
    const limit = owner || visible.size ? 2 : 6
    const open = expanded.has(owner)
    const calls = open ? done : done.slice(0, limit)
    const group = done.length > limit ? [{
      key: "history:" + (owner ?? "main"), parent: owner, kind: "history",
      title: open ? "Collapse earlier calls" : "Show " + (done.length - limit) + " earlier calls",
    }] : []
    return [...active, ...(children.get(owner) ?? []), ...calls, ...group]
  }
  const nodes = []
  const stack = []
  function push(owner, prefix, depth) {
    const items = branch(owner)
    for (let i = items.length - 1; i >= 0; --i)
      stack.push({ item: items[i], prefix, depth, last: i === items.length - 1 })
  }
  push(null, "", 0)
  let startedAt, lastTime
  while (stack.length) {
    const { item, prefix, depth, last } = stack.pop()
    const worker = isWorker(item)
    const node = { ...item, depth, last, worker, branch: prefix + (last ? "└─" : "├─") }
    nodes.push(node)
    if (node.start > 0) {
      startedAt = Math.min(startedAt ?? node.start, node.start)
      lastTime = Math.max(lastTime ?? 0, node.running ? now : node.end || node.start)
    }
    if (worker) push(node.key, (prefix + (last ? "  " : "│ ")).slice(-10), depth + 1)
  }
  return { ...flow, nodes, startedAt, elapsedMs: startedAt ? Math.max(0, lastTime - startedAt) : 0 }
}

// Terminal overview. At very high density multiple nodes can occupy the
// same cell. Preserve the selected member and navigate the original tree.
export function overview(tree, width, height, selected) {
  const { boxes, width: cols, height: rows } = packedTree(tree, width / height / 4)
  const pitch = width / cols
  const stride = (height - 1) / Math.max(1, rows - 1)
  const card = Math.max(1, Math.min(32, Math.floor(pitch) - 2))
  // Combine adjoining segments before choosing a line glyph. A junction
  // shared by siblings must not erase the previous child's vertical edge.
  const grid = Array.from({ length: height }, () => new Uint8Array(width))
  const glyphs = " ╵╶└╷│┌├╴┘─┴┐┤┬┼"
  const cells = new Map()
  const x = box => Math.min(width - 1, Math.floor(box.x * pitch))
  const y = box => Math.round(box.y * stride)
  const horizontal = (left, right, row) => {
    for (let i = Math.min(left, right); i < Math.max(left, right); ++i) {
      grid[row][i] |= 2
      grid[row][i + 1] |= 8
    }
  }
  const vertical = (col, start, end) => {
    for (let i = start; i < end; i++) {
      grid[i][col] |= 4
      grid[i + 1][col] |= 1
    }
  }
  for (const node of tree.nodes) {
    const box = boxes.get(node)
    const col = x(box), row = y(box)
    const key = row * width + col
    const cell = cells.get(key)
    if (!cell) cells.set(key, { node, left: Math.max(0, col - Math.floor(card / 2)), top: row, count: 1 })
    else {
      cell.count++
      if (node === selected || (node.running && cell.node !== selected)) cell.node = node
    }
    if (!node.children.length) continue
    const rail = Math.floor((box.left + box.gutter / 2) * pitch)
    const joint = Math.round((box.y + .5) * stride)
    vertical(col, row, joint)
    if (box.gutter) {
      horizontal(rail, col, joint)
      vertical(rail, joint, Math.round((boxes.get(node.children.at(-1)).y - .5) * stride))
    }
    for (const child of node.children) {
      const next = boxes.get(child)
      const branch = Math.round((next.y - .5) * stride)
      horizontal(next.y === box.y + 1 ? col : rail, x(next), branch)
      vertical(x(next), branch, y(next))
    }
  }
  const cards = Array.from(cells.values())
  for (const cell of cards) grid[cell.top].fill(0, cell.left, cell.left + card)
  return { cards, wires: grid.map(line => Array.from(line, bits => glyphs[bits]).join("")), card }
}
