// Shared geometry for the terminal, browser and phone. Workers arrive in
// parent-first order. Idle workers survive only as links to running children.
export function liveTree(workers, tasks) {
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
  for (const task of tasks) if (task.running && !task.worker) add(task, task.owner, false)
  // Reserve one lane per leaf, then centre each parent over its children.
  // Both passes are iterative so a long chain can't exhaust the call stack.
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i]
    node.children = node.children.filter(child => child.lanes)
    node.lanes = node.children.reduce((sum, child) => sum + child.lanes, 0) || Number(node.running || node === root)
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
