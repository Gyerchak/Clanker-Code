import test from "node:test"
import assert from "node:assert/strict"
import { taskEntries, taskOutput, workCounts } from "../src/context/tasklist.js"
import { liveTree, packedTree } from "../phone/tree.js"
import { overview, processMap, timelineSegment, workflowSnapshot } from "../src/context/workflow.js"

const tool = (id, name, fields) => ({ id, type: "tool", name, status: "running", ...fields })
const message = (...parts) => ({ type: "assistant", parts })
const worker = (key, start, end, parent) => ({ kind: "subagent", key, title: key, start, end, running: !end, parent })

test("worker timeline orders parents first, measures overlap and leaves missing times unknown", () => {
  const snapshot = workflowSnapshot([
    worker("child", 20, 40, "p"), worker("p", 10), worker("other", 40, 60),
    { key: "unknown", kind: "remote", title: "Unknown", indexed: true, running: false },
  ], 90)
  assert.deepEqual(snapshot.nodes.map(n => [n.key, n.depth]), [["p",0],["child",1],["other",0],["unknown",0]])
  assert.equal(snapshot.peak, 2)
  assert.equal(snapshot.elapsedMs, 80)
  assert.deepEqual(timelineSegment(snapshot.nodes[1], snapshot, 16), { start: 2, length: 4 })
  assert.equal(timelineSegment(snapshot.nodes[3], snapshot, 16), undefined)
})

test("orphaned records and parent cycles appear once without trapping navigation", () => {
  const { nodes } = workflowSnapshot([worker("x", 1, 2, "gone"), worker("y", 2, 4, "z"), worker("z", 3, 5, "y")])
  assert.equal(nodes.length, 3)
  assert.equal(nodes[0].parent, null)
  for (const [i,node] of nodes.entries()) if (node.parent) assert(nodes.slice(0,i).some(n => n.key === node.parent))
})

for (const engine of [undefined, "codex", "dsh", "opencode"]) {
  test((engine || "claude") + " counts foreground, background and worker shells once and ignores terminal polling", () => {
    const child = engine ? "acp:worker" : "worker"
    const active = tool("c", "Read", { shell: true, input: { cmd: "cat README" }, output: "contents" })
    const store = {
      engine, sessionID: "root", children: { [child]: [message(active)] },
      messages: [message(tool("a", "Bash", { input: { command: "true" }, status: "completed" }),
        tool("b", "Bash", { background: true }), tool(child, "Agent", { input: { description: "Explore" } }),
        tool("poll", "Bash", { terminalInteraction: true }), tool("read", "Read"))],
      tasks: { bg: { toolUseId: "b" } },
    }
    const indexed = engine === "codex" ? [{ id: "worker", parent: "root", running: true, shells: [tool("c", "exec_command")] }] : []
    const entries = taskEntries(store, indexed)
    assert.deepEqual(workCounts(entries), { workers: { total: 1, running: 1 }, tasks: { total: 4, running: 3 } })
    assert.equal(entries.find(e => e.key === "tool:read").kind, "tool")
    const view = workflowSnapshot(entries)
    assert.deepEqual(view.mainShells, { running: 1, total: 2 })
    assert.deepEqual(view.nodes[0].shells, { running: 1, total: 1 })
    assert.deepEqual(taskOutput(store, entries.find(e => e.owner)), { command: "cat README", output: "contents" })
    assert(!JSON.stringify(view).includes("contents"))
  })
}

test("the map includes local commands without any subagents and folds old work per owner", () => {
  const calls = Array.from({ length: 10 }, (_, n) => ({
    key: "call" + n, title: "Command " + n, kind: "shell", order: n,
    start: n + 1, end: n + 2, running: false,
  }))
  const flow = workflowSnapshot(calls, 20)
  const folded = processMap(calls, flow, { now: 20 })
  assert.equal(folded.nodes.length, 7)
  assert.equal(folded.nodes[0].key, "call9")
  assert.equal(folded.nodes.at(-1).title, "Show 4 earlier calls")
  assert.equal(folded.startedAt, 5)
  const all = processMap(calls, flow, { now: 20, expanded: new Set([null]) })
  assert.equal(all.nodes.filter(n => n.kind === "shell").length, 10)
  assert.equal(all.elapsedMs, 10)
  assert.equal(processMap(calls, flow, { live: true }).nodes.length, 0)
})

test("live map preserves the chain to an active command under an idle worker", () => {
  const entries = [
    worker("parent", 1, 2), worker("child", 2, 3, "parent"),
    { key: "tool:x", title: "Read", kind: "tool", owner: "child", running: true, start: 5 },
    { key: "tool:y", title: "Write", kind: "tool", owner: "child", running: false, start: 3, end: 4 },
    worker("other", 1, 4),
  ]
  const map = processMap(entries, workflowSnapshot(entries, 10), { live: true, now: 10 })
  assert.deepEqual(map.nodes.map(n => [n.key, n.depth]), [["parent",0],["child",1],["tool:x",2]])
  assert.equal(map.elapsedMs, 9)
  assert.equal(map.counts.tasks.running, 1)
  assert.equal(map.nodes.at(-1).worker, false)
  assert.equal(map.nodes.at(-1).branch, "    └─")
  assert.equal(entries[0].branch, undefined)
})

test("live tree lays out active branches, retaining only necessary idle ancestors", () => {
  const agents = [worker("owner", 1, 2), worker("reader", 1, 2, "owner"), worker("done", 2, 4), worker("tester", 2)]
  const tree = liveTree(workflowSnapshot(agents, 10).nodes, [
    { key: "t1", running: true, owner: "reader" }, { key: "t2", running: true, owner: "reader" },
    { key: "t3", running: false, owner: "tester" }, { key: "t4", running: true },
  ])
  assert.equal(tree.lanes, 4)
  assert.equal(tree.levels, 4)
  assert.deepEqual(tree.nodes.map(n => [n.key, n.level, n.lane]), [
    [null, 0, 1.5], ["owner", 1, .5], ["reader", 2, .5], ["t1", 3, 0], ["t2", 3, 1], ["tester", 1, 2], ["t4", 1, 3],
  ])
  assert.deepEqual(tree.nodes[2].children.map(n => n.key), ["t1", "t2"])
  assert.equal(liveTree(agents.map(n => ({ ...n, running: false })), []).nodes.length, 1)
})

test("live tree exposes active tasks without a worker and never guesses a missing owner", () => {
  const input = [{ key: "job", owner: "missing", running: true }]
  const tree = liveTree([], input)
  assert.equal(tree.nodes[1].unlinked, true)
  assert.equal(tree.nodes[1].from, null)
  assert.equal(input[0].level, undefined)
})

test("Show all keeps completed branches in the graph and only marks paths to live work", () => {
  const workers = workflowSnapshot([
    worker("parent", 1, 2),
    { ...worker("reader", 1, 2, "parent"), model: "test", variant: "low" },
    { ...worker("review", 3, 5), failed: true },
    { ...worker("saved"), running: false, indexed: true },
  ], 10).nodes
  const calls = [
    { key: "old", owner: "reader", running: false, failed: true },
    { key: "active", owner: "reader", running: true },
    { key: "shell", kind: "terminal", running: false },
    { key: "orphan", owner: "missing", running: false },
    { key: "parent", worker: true, running: false },
  ]
  const all = liveTree(workers, calls, { all: true })
  assert.deepEqual(all.nodes.map(node => node.key), [null, "parent", "reader", "old", "active", "review", "saved", "shell", "orphan"])
  assert.deepEqual(all.nodes.filter(node => node.live).map(node => node.key), [null, "parent", "reader", "active"])
  assert.equal(all.nodes[2].variant, "low")
  assert.equal(all.nodes[3].from, "reader")
  assert.equal(all.nodes[3].failed, true)
  assert.equal(all.nodes[5].failed, true)
  assert.equal(all.nodes[6].saved, true)
  assert.equal(all.nodes[8].unlinked, true)
  assert.equal(all.lanes, 6)
  assert.equal(all.nodes[0].lane, 2.5)
  assert.equal(calls[0].live, undefined)
  assert.deepEqual(liveTree(workers, calls).nodes.map(node => node.key), [null, "parent", "reader", "active"])
  calls[1].running = false
  const finished = liveTree(workers, calls, { all: true })
  assert.equal(finished.nodes.length, all.nodes.length)
  assert.equal(finished.nodes.some(node => node.live), false)
  assert.equal(liveTree(workers, calls).nodes.length, 1)
  assert.equal(liveTree([], [], { all: true }).lanes, 1)
})

test("packing a busy workflow wraps connected subtrees and adapts to portrait and landscape", () => {
  const agents = Array.from({ length: 10 }, (_, n) => worker("a" + n, 1, 2, n === 1 ? "a0" : null))
  const tasks = Array.from({ length: 180 }, (_, n) => ({ key: "t" + n, owner: "a" + (n % 10), running: n % 5 === 0 }))
  const tree = liveTree(agents, tasks, { all: true })
  const portrait = packedTree(tree, .3)
  const landscape = packedTree(tree, 1.5)
  assert(portrait.width < landscape.width)
  assert(landscape.height < portrait.height)
  for (const { boxes, width, height } of [portrait, landscape]) {
    assert(width < tree.lanes / 4)
    assert.equal(boxes.size, 191)
    const rows = new Map()
    for (const n of tree.nodes) {
      const { x, y } = boxes.get(n)
      assert(x >= .5 && x <= width - .499 && y >= 0 && y < height)
      for (const child of n.children) assert(boxes.get(child).y > y)
      if (!rows.has(y)) rows.set(y, [])
      for (const other of rows.get(y)) assert(Math.abs(x - other) >= .999)
      rows.get(y).push(x)
    }
  }
})

test("terminal overview preserves selection when there are more processes than screen cells", () => {
  const tasks = Array.from({ length: 1500 }, (_, n) => ({ key: "t" + n, running: n % 3 === 0 }))
  const tree = liveTree([], tasks, { all: true })
  const selected = tree.nodes.at(-1)
  for (const [width, height] of [[48, 9], [128, 24], [170, 55]]) {
    const { card, cards, wires } = overview(tree, width, height, selected)
    assert.equal(cards.reduce((sum, cell) => sum + cell.count, 0), tree.nodes.length)
    assert(cards.some(cell => cell.node === selected))
    assert(cards.every(({ left, top }) => left >= 0 && left + card <= width && top >= 0 && top < height))
    assert.equal(wires.length, height)
    assert(wires.every(row => row.length === width))
  }
})

test("parallel workers can wrap their tool rows separately to fill a wide viewport",()=>{
  const workers=Array.from({length:12},(_,i)=>worker("a"+i,1,2))
  const tasks=Array.from({length:140},(_,i)=>({key:"s"+i,owner:"a"+(i%12),kind:"shell",running:true}))
  const tree=liveTree(workers,tasks,{all:true})
  const scene=packedTree(tree,1.14)
  assert.equal(scene.boxes.size,153)
  assert.ok(scene.width<=18 && scene.height<=16)
  const rows=new Map()
  for (const {x,y} of scene.boxes.values()){
    const occupied=rows.get(y)??[]
    for(const existing of occupied) assert.ok(Math.abs(existing-x)>.99)
    occupied.push(x)
    rows.set(y,occupied)
  }
})
