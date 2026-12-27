// Shared geometry for the terminal, browser and phone. Workers arrive in
// parent-first order. Active mode retains the ancestry of running work.
export function liveTree(workers, tasks, { all = false } = {}) {
  const root = { title: "Main session", level: 0, children: [], key: null }
  const parents = new Map([[null, root]])
  const nodes = [root]
  function add(item, owner, worker) {
    const parent = parents.get(owner) ?? root
    const node = { ...item, worker, level: parent.level + 1, children: [], from: parent.key }
    if (owner && !parents.has(owner)) node.unlinked = true
    if (worker) parents.set(item.key, node)
    parent.children.push(node)
    nodes.push(node)
  }
  for (const worker of workers) add(worker, worker.parent, true)
  for (const task of tasks) if ((all || task.running) && !task.worker) add(task, task.owner, false)
  // Reserve one lane per leaf, then centre each parent over its children.
  // Both passes are iterative so a long chain can't exhaust the call stack.
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i]
    // A completed parent can still have a running descendant. Only paths
    // to running work carry a pulse, even when every branch is visible.
    node.live = !!node.running || node.children.some(child => child.live)
    node.children = node.children.filter(child => child.lanes)
    node.lanes = node.children.reduce((sum, child) => sum + child.lanes, 0) || Number(all || node.live || node.seat || node === root)
  }
  const visible = [], stack = [[root, 0]]
  let levels = 1
  while (stack.length) {
    const [node, first] = stack.pop()
    visible.push(node)
    levels = Math.max(levels, node.level + 1)
    node.lane = first + (node.lanes - 1) / 2
    let end = first + node.lanes
    for (let i = node.children.length - 1; i >= 0; i--) {
      const child = node.children[i]
      end -= child.lanes
      stack.push([child, end])
    }
  }
  return { nodes: visible, lanes: root.lanes, levels }
}

export function workerTitleParts(title) {
  const split = title.indexOf(" — ")
  return split < 0 ? [title, ""] : [title.slice(0, split), title.slice(split + 3)]
}

// Keep the main session separate from its workers. The parent's current
// settings are never evidence of what a child (or a past turn) actually used.
const text = value => typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]+/g," ").trim().slice(0,256) : ""

export function agentIdentity(node, tab = {}) {
  const main = node?.level === 0
  if (!main && !node?.worker && node?.kind !== "subagent" && node?.kind !== "remote") return null
  const data = main ? tab : node
  const harness = text(data.harness)
  const selection = text(data.modelValue)
  let model = text(data.model) || selection
  // A short harness alias such as "Sol" leaves out the version. Keep the
  // exact Codex id on the map, as shown for a worker on the same model.
  if (main && /^codex\/(?:gpt-|o\d)/i.test(selection)) model = selection
  model = model.replace(/^(?:codex|opencode|dsh)\//i, "")
  if (model.startsWith("[")) {
    try {
      const pair = JSON.parse(model)
      if (Array.isArray(pair)) model = text(pair.at(-1))
    } catch {}
  }
  const split = model.lastIndexOf("#")
  const forced = split > 0 ? text(model.slice(split + 1)) : ""
  if (split > 0) model = model.slice(0,split)
  if (/^(inherit|same|<synthetic>)$/i.test(model)) model = ""
  if (model === "default") model = "Default model"
  if (!model) model = "Unknown model"
  let variant = text(data.variant) || forced || text(data.effort)
  if (!variant) variant = main ? "Default" : "Unknown"
  else if (variant === "default") variant = "Default"
  const context = [text(data.mode), text(data.profile)].filter(Boolean).join(" · ")
  return { harness, model, variant, ...(context && { context }), label: [harness, model, variant, context].filter(Boolean).join(" · ") }
}

// Prefer an identifiable model over a clipped provider prefix. The complete
// name stays in the focused row and in each web card's accessible label.
export function compactAgentModel(model, cells) {
  if (model.length <= cells) return model
  const bare = model.slice(model.lastIndexOf("/") + 1)
  if (bare.length <= cells) return bare
  const family = bare.match(/^claude[- ]([a-z]+)[- ](\d+)(?:[-.](\d{1,2})\b)?(?:-\d{8})?$/i)
  if (!family) return bare || model
  const name = family[1][0].toUpperCase()+family[1].slice(1)
  return name+" "+family[2]+(family[3] ? "."+family[3] : "")
}

// Pack sibling subtrees onto shelves. Each wrapped group reserves a gutter
// for its own connector, so a later row never links through an earlier card.
// Coordinates are in card pitches. Input order, ownership and keys stay intact.
export function packedTree(tree, aspect) {
  function arrange(outer, inner = outer) {
    const boxes = new Map()
    for (let i = tree.nodes.length - 1; i >= 0; i--) {
      const node = tree.nodes[i]
      const limit = node.level && node.children.every(child => !child.children.length) ? inner : outer
      let width = 1, height = 1, used = 0, top = 1
      for (const child of node.children) {
        const box = boxes.get(child)
        if (used && used + box.width > limit) {
          top = height
          used = 0
        }
        box.left = used
        box.top = top
        used += box.width
        width = Math.max(width, used)
        height = Math.max(height, top + box.height)
      }
      const gutter = top > 1 ? .2 : 0
      boxes.set(node, { left: 0, top: 0, width: width + gutter, height, gutter })
    }
    const { width, height } = boxes.get(tree.nodes[0])
    return { boxes, width, height, cost: Math.max(width / aspect, height) }
  }
  // Search for a wrap width that maximizes the scale in the target viewport.
  let low = 1, high = tree.lanes, best = arrange(high)
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    const candidate = arrange(mid)
    if (candidate.cost < best.cost) best = candidate
    if (candidate.width < candidate.height * aspect) low = mid + 1
    else high = mid
  }
  // A wide group of tools can otherwise reserve almost the entire row
  // for one worker. Try narrower tool rows while leaving room for siblings.
  if (tree.levels >= 3 && tree.nodes.length >= 16) {
    const target = Math.sqrt(tree.nodes.length * aspect)
    for (let columns = 2; columns <= 6; columns++) {
      const base = Math.max(1, Math.floor(target / columns))
      for (const inner of [base, base + 1]) {
        const candidate = arrange(columns * (inner + .2) + .001, inner)
        if (candidate.cost < best.cost) best = candidate
      }
    }
  }
  for (const node of tree.nodes) {
    const box = best.boxes.get(node)
    box.x = box.left + (box.width + box.gutter) / 2
    box.y = box.top
    // Centre each shelf independently, including a short last row.
    for (let first = 0; first < node.children.length;) {
      const row = best.boxes.get(node.children[first]).top
      let end = first + 1
      while (end < node.children.length && best.boxes.get(node.children[end]).top === row) end++
      const last = best.boxes.get(node.children[end - 1])
      const offset = (box.width - box.gutter - last.left - last.width) / 2
      for (let j = first; j < end; j++) {
        const next = best.boxes.get(node.children[j])
        next.left += box.left + box.gutter + offset
        next.top += box.top
      }
      first = end
    }
  }
  return best
}
