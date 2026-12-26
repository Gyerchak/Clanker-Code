import test from "node:test"
import assert from "node:assert/strict"
import { createMemo, createRoot, createSignal } from "solid-js"
import { createStore } from "solid-js/store"
import { agentIdentity, compactAgentModel, liveTree } from "../phone/tree.js"
import { acpWorkerSettings, displayedWorker, mergeWorkerSettings, routedSettings } from "../src/context/workeridentity.js"
import { createTaskFeed } from "../src/context/taskfeed.js"
import { createRemoteView, taskSnapshot } from "../src/context/remoteview.js"
import { taskEntries } from "../src/context/tasklist.js"
import { workflowSnapshot } from "../src/context/workflow.js"

const main = {model:"Sol", modelValue:"codex/gpt-6.2-sol", variant:"xhigh"}
const agent = (id, fields={}) => ({type:"tool", name:"Agent", status:"running", id, input:{}, ...fields})

test("only agents carry identities and unknown workers never borrow the main variant", () => {
  const snapshot = workflowSnapshot([
    {kind:"subagent",key:"p",title:"Planner",model:"gpt-6.3-astra",variant:"high",running:false},
    {kind:"remote",key:"c",title:"Reviewer",parent:"p",running:true},
  ])
  const { nodes } = liveTree(snapshot.nodes, [{kind:"tool",key:"t",owner:"c",model:"ignore",running:true}])
  const [root,parent,child,tool] = nodes.map(n=>agentIdentity(n,main))
  assert.equal(root.label,"gpt-6.2-sol · xhigh")
  assert.equal(parent.label,"gpt-6.3-astra · high")
  assert.equal(child.label,"Unknown model · Unknown")
  assert.equal(tool,null)
  assert.equal(agentIdentity({level:0},{model:"Claude Sonnet 5.5"}).variant,"Default")
  assert.equal(agentIdentity({kind:"subagent",model:"x",variant:"none"}).variant,"none")
  assert.equal(agentIdentity({kind:"subagent",model:"x",variant:"default"}).variant,"Default")
})

test("provider selectors and small cards preserve model and variant", () => {
  const node={kind:"subagent",model:"gateway/claude-sonnet-5-5#high"}
  const item=agentIdentity(node,main)
  assert.equal(item.label,"gateway/claude-sonnet-5-5 · high")
  assert.equal(compactAgentModel(item.model,14),"Sonnet 5.5")
  assert.equal(compactAgentModel(item.model,45),item.model)
  assert.equal(agentIdentity({worker:true,model:'dsh/["provider","model-x"]',effort:"low"}).label,"model-x · low")
  assert.equal(agentIdentity({level:0},{model:"Claude Opus 5.5",modelValue:"opus",effort:"max"}).label,"Claude Opus 5.5 · max")
})

test("ACP combines sparse config notifications and drops stale effort on a model change", () => {
  const config = (...configOptions) => acpWorkerSettings({configOptions})
  const first=config({category:"model",currentValue:"astra"}, {category:"thought_level",currentValue:"high"})
  const updated=mergeWorkerSettings(first,config({id:"reasoning_effort",currentValue:"max"}))
  assert.deepEqual(updated,{model:"astra",variant:"max"})
  assert.equal(mergeWorkerSettings(updated,config({id:"mode",currentValue:"plan"})),updated)
  assert.deepEqual(mergeWorkerSettings(updated,config({id:"model",currentValue:"sol"})),{model:"sol",variant:undefined})
  assert.deepEqual(acpWorkerSettings({modelId:"provider/Fast",reasoningEffort:"low"}),{model:"provider/Fast",variant:"low"})
})

test("live settings take precedence and historical workers prefer their own saved thread", () => {
  const row={model:"indexed",variant:"xhigh"}
  const part=agent("id",{workerSettings:{model:"served",variant:"medium"}})
  assert.deepEqual(displayedWorker(part,row),part.workerSettings)
  assert.deepEqual(displayedWorker({...part,workerUnknown:true},row),row)
  assert.deepEqual(displayedWorker(agent("id",{input:{model:"x",reasoning_effort:"low"}})),{model:"x",variant:"low"})
  assert.deepEqual(displayedWorker(null,null,{model:"launch",effort:"high"}),{model:"launch",variant:"high"})
})

test("explicit routes are resolved at launch and compatible aliases retain the chosen level", () => {
  const self = {model:"sonnet",variant:"medium"}
  const same=routedSettings({},{model:"inherit"},self)
  self.variant="max"
  assert.equal(same.variant,"medium")
  const actual=displayedWorker({workerRoute:same,workerSettings:{model:"claude-sonnet-5-5"}})
  assert.equal(actual.variant,"medium")
  assert.equal(displayedWorker({workerRoute:same,workerSettings:{model:"claude-opus-5-5"}}).variant,undefined)
  const forced=routedSettings({},{model:"gateway/one#low"},self,()=>"high")
  assert.deepEqual(forced,{model:"gateway/one",variant:"low"})
  assert.deepEqual(displayedWorker({workerRoute:forced,workerSettings:{model:"one"}}),{model:"one",variant:"low"})
  assert.equal(routedSettings({},{model:"gateway/two"},self,()=>"high").variant,"high")
})

const [probe, toggle] = createSignal(false)
const reactive = createMemo(probe)
toggle(true)
test("variant-only changes refresh both terminal and remote projections without streaming output", {skip:!reactive()}, () => {
  const {s,set,feed,view,rows,publish,dispose}=createRoot(dispose=>{
    const [s,set]=createStore({sessionID:"root",engine:"codex",tasks:{},children:{},
      messages:[{type:"assistant",parts:[agent("acp:w",{workerSettings:{model:"astra",variant:"low"}})]}]})
    const [rows,publish]=createSignal([])
    const feed=createTaskFeed(s,rows)
    const view=createRemoteView(s,rows)
    return {s,set,feed,view,rows,publish,dispose}
  })
  try{
    const initial=view.activity()
    const before=view.workRevision()
    assert.equal(initial.workflow.nodes[0].variant,"low")
    assert.equal(feed.entries()[0].variant,"low")
    set("messages",0,"parts",0,"output","streaming")
    assert.equal(view.workRevision(),before)
    set("messages",0,"parts",0,"workerSettings","variant","high")
    assert.ok(view.workRevision()>before)
    assert.equal(feed.entries()[0].variant,"high")
    assert.equal(view.activity().tasks[0].variant,"high")
    publish([{id:"w2",parent:"w",model:"other",variant:"none",running:true}])
    const snapshot=taskSnapshot(taskEntries(s,rows()))
    assert.equal(view.activity().workflow.nodes[1].variant,"none")
    assert.equal(snapshot.workflow.nodes[1].parent,"agent:acp:w")
    assert.equal(feed.entries().find(x=>x.key==="agent:acp:w2").variant,"none")
  }finally{view.dispose();dispose()}
})

test("linked and indexed workers keep their own harness and concise details in every projection", () => {
  const turn = (part, chainEngine) => ({type:"assistant", parts:[part], chainEngine})
  const store = {
    engine:"opencode", sessionID:"root", model:"parent", effort:"max",
    messages:[
      turn(agent("old",{status:"completed", input:{subagent_type:"review", description:"Test model-x"},
        workerSettings:{model:"model-x", variant:"high"}, children:2, childTokens:42}), "claude"),
      turn(agent("current",{childTitle:"Reading tests"})),
      turn({type:"tool", name:"Read", id:"read"}),
    ],
    tasks:{remote:{type:"remote", description:"Remote review", model:"provider/own#low"}},
  }
  const indexed = [{id:"saved", parent:"root", agent_nickname:"Kepler", model:"astra", variant:"medium", tokens_used:55}]
  const entries = taskEntries(store, indexed)
  const {tasks, workflow} = taskSnapshot(entries)
  for (const list of [entries, tasks, workflow.nodes]) {
    const find = key => list.find(item => item.key === key)
    const old = find("agent:old")
    assert.equal(old.harness, "Claude Code")
    assert.equal(old.detail, "2 tools · 42 ctx")
    assert.match(old.title, /Test model-x$/)
    const current = find("agent:current")
    assert.equal(current.harness, "OpenCode")
    assert.equal(current.detail, "Reading tests")
    assert.equal(current.model, undefined)
    assert.equal(current.variant, undefined)
    const saved = find("agent:acp:saved")
    assert.equal(saved.harness, "Codex")
    assert.equal(saved.title, "Kepler")
    assert.equal(saved.detail, "55 tokens")
    const remote = find("task:remote")
    assert.equal(remote.harness, "OpenCode")
    assert.equal(remote.model, "provider/own")
    assert.equal(remote.variant, "low")
    if (find("tool:read")) assert.ok(!("harness" in find("tool:read")))
  }
  createRoot(dispose => {
    try {
      const feed = createTaskFeed(store, () => indexed)
      assert.deepEqual(feed.entries(), entries)
    } finally { dispose() }
  })
})

test("worker settings repeated as the entire description do not take up title space", () => {
  for (const description of ["astra", "astra#high", "astra · high"]) {
    const part = agent("review",{status:"completed", input:{subagent_type:"review", description, model:"astra#high"}})
    const [entry] = taskEntries({messages:[{type:"assistant",parts:[part]}]})
    assert.equal(entry.title, "Review Subagent")
    assert.equal(entry.harness, "Claude Code")
    assert.equal(entry.model, "astra")
    assert.equal(entry.variant, "high")
    assert.equal(entry.detail, "")
  }
})
