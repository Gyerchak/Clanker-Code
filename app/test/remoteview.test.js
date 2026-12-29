import test from "node:test"
import assert from "node:assert/strict"
import { createStore } from "solid-js/store"
import { createMemo, createSignal } from "solid-js"
import { createRemoteView, followupSnapshot, transcriptWindow, screenReader, taskSnapshot, workflowTasks } from "../src/context/remoteview.js"
import { taskEntries } from "../src/context/tasklist.js"
import { workflowSnapshot } from "../src/context/workflow.js"

// Node's default Solid entry is SSR. npm test selects the TUI's reactive runtime.
const [probe, toggle] = createSignal(false)
const reactive = createMemo(probe)
toggle(true)
const live = { skip: !reactive() }
const shell = id => ({ id, type: "tool", name: "Bash", status: "running", start: 120, input: { command: "echo " + id } })
const assistant = (...parts) => ({ type: "assistant", parts })
test("remote snapshots reuse unchanged task data and follow live edits, child tasks and rewind", live, t => {
  const agent = { type: "tool", name: "Agent", id: "worker", start: 100, status: "running", input: { description: "Test" } }
  const [s, set] = createStore({ messages: [assistant(shell("s"), agent, {type:"text", text:"Hi"})],
    tasks: {}, children: {worker: [assistant(shell("child"))]} })
  const [indexed, update] = createSignal([])
  let scans = 0
  const view = createRemoteView(s, () => { scans++; return indexed() })
  t.after(view.dispose)
  const first = view.activity(150)
  assert.deepEqual(first.workflow, workflowSnapshot(taskEntries(s), 150))
  set("messages",0,"parts",2,"text","Ho")
  set("messages",0,"parts",0,"output","updating")
  const second = view.activity(350)
  assert.equal(first.tasks, second.tasks)
  assert.equal(scans, 1)
  assert.equal(second.workflow.elapsedMs,250)
  assert.deepEqual(second.workflow, workflowSnapshot(taskEntries(s), 350))
  set("messages",0,"parts",0,"status","completed")
  set("children","worker",0,"parts",0,"status","completed")
  set("messages",0,"parts",0,"input","command","changed")
  assert.equal(scans, 1)
  const next = view.activity(450)
  assert.equal(scans, 2)
  assert.equal(next.counts.tasks.running,0)
  assert.ok(next.tasks.some(row => row.title.includes("changed")))
  update([])
  view.activity()
  assert.equal(scans,3)
  set("messages",[])
  assert.equal(view.activity().tasks.length,0)
})

test("remote follow-up status accounts for earlier edits even with unchanged length", live, t => {
  const [s,set] = createStore({messages:[{ id:"a", type:"user", unsent:true, followup:"hold" }, assistant()]})
  const view=createRemoteView(s,()=>[])
  t.after(view.dispose)
  const prev=view.queue()
  assert.equal(prev.heldCount,1)
  set("messages",0,{queued:true,unsent:false,followup:undefined})
  assert.notEqual(prev.signature,view.queue().signature)
  assert.equal(view.queue().heldCount,0)
  assert.equal(view.queue().queuedCount,1)
  const queued = view.queue()
  set("messages",0,"queueRevision",1)
  assert.notEqual(queued.signature,view.queue().signature)
  const edited = view.queue()
  set("messages",0,"solo",true)
  assert.notEqual(edited.signature,view.queue().signature)
  set("messages",0,"id","b")
  assert.match(view.queue().signature,/b/)
})

test("remote summaries bound recent completed tasks but preserve all active work and total counts", () => {
  const entries = Array.from({length:4000},(_,i)=>({key:String(i), order:i, kind:"shell", running:i===0}))
  const {tasks,workflow}=taskSnapshot(entries)
  assert.equal(tasks.length,32)
  assert.equal(tasks[0].key,"0")
  assert.equal(tasks[1].key,"3999")
  assert.deepEqual(workflow.mainShells,{total:4000,running:1})
})

test("mirrors distinguish cursor movement, visibility and dimensions, skip duplicate captures and retry busy frames", () => {
  const read = screenReader()
  let calls=0, revision=1, busy=false
  const frame={cols:80,rows:24,cursor:[1,2],lines:[{spans:[{text:"ok",fg:[255,3,14,255]}]}]}
  const source={revision:()=>revision,capture:()=>{ calls++; if(busy)throw Error("OutputBusy"); return frame }}
  const one=read(source,0)
  assert.equal(one.lines[0][0][1],"ff030e")
  assert.equal(read(source,20),one)
  assert.equal(calls,1)
  revision++
  frame.cursor=[2,2]
  assert.equal(read(source,30).id,2)
  revision++
  frame.cursorVisible=false
  assert.equal(read(source,40).id,3)
  revision++
  frame.cols=102
  busy=true
  assert.equal(read(source,50).id,3)
  busy=false
  assert.equal(read(source,65).id,4)
  assert.equal(read(source,400).id,4)
  assert.equal(calls,6)
  assert.equal(read({...source},450).id,5)
})

test("the full map requests every task summary on demand without copying tool output or duplicating workers", () => {
  const entries = [{ key: "owner", kind: "subagent", title: "Reader", running: false }]
  for (let i = 0; i < 4000; i++) entries.push({
    key: "read-" + i, owner: "owner", kind: "tool", order: i, running: i === 3999, failed: i === 0,
    title: "Read " + i, output: "private output", raw: "private arguments",
  })
  const summary = taskSnapshot(entries)
  const tasks = workflowTasks(entries)
  assert.equal(summary.tasks.length, 33)
  assert.equal(summary.workflow.nodes.length, 1)
  assert.equal(tasks.length, summary.workflow.counts.tasks.total)
  assert.equal(new Set(tasks.map(task => task.key)).size, 4000)
  assert.equal(tasks[0].failed, true)
  assert.equal(tasks[0].owner, "owner")
  assert.equal(tasks.at(-1).running, true)
  assert.equal(tasks.some(task => task.worker), false)
  assert.doesNotMatch(JSON.stringify(tasks), /private/)
})

test("remote transcript keeps old waiting rows and includes recent ones once", () => {
  const messages = ["scheduled","unknown","hold"].map(followup => ({type:"user", id:followup, unsent:true, followup}))
  const {waiting} = followupSnapshot(messages)
  assert.deepEqual(transcriptWindow(messages, 1, waiting).map(row=>row.id), ["scheduled","hold"])
})

test("web transcript validators follow edited history, tab scope and the queue", live, t => {
  const [s, set] = createStore({ messages: [assistant({ type: "text", text: "Hi" }), { type: "user", text: "next" }] })
  const view = createRemoteView(s, () => [])
  t.after(view.dispose)
  let builds = 0
  const read = (stamp, scope = "local") => view.transcript(scope, stamp, () => {
    builds++
    view.queue()
    return [{ text: s.messages[0].parts[0].text }, { text: s.messages.at(-1).text }]
  })
  const first = read()
  assert.ok(first.messagesRevision)
  assert.deepEqual(read(first.messagesRevision), { messagesRevision: first.messagesRevision })
  assert.equal(builds, 1)
  set("messages", 0, "parts", 0, "text", "Ho")
  assert.equal(view.transcriptRevision(), 1)
  const edited = read(first.messagesRevision)
  assert.equal(edited.messages[0].text, "Ho")
  assert.notEqual(edited.messagesRevision, first.messagesRevision)
  set("messages", 2, {type:"user", text:"new"})
  const added = read(edited.messagesRevision)
  assert.equal(added.messages.at(-1).text, "new")
  set("messages", 1, "queued", true)
  const queued = read(added.messagesRevision)
  assert.ok(queued.messages)
  const remote = read(queued.messagesRevision, "remote")
  assert.ok(remote.messages)
  for (const row of [{ queued:true }, { attachments:[{}] }, { voiceNotes:[{}] }, { variant:"local-record" },
    {text:"a".repeat(512 * 1024 + 1)}, {parts:Array(2001).fill({type:"text",text:"x"})}])
    assert.deepEqual(view.transcript("remote", "", () => [row]), { messages:[row] })
})
