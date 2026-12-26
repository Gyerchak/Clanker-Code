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
    node.lanes = node.children.reduce((sum, child) => sum + child.lanes, 0) || Number(all || node.live || node === root)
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
