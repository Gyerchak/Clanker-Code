import test from "node:test"
import assert from "node:assert/strict"
import { latestPlan, recordPlan, removePlan } from "../src/context/current-plan.js"

const assistant = (...parts) => ({ type: "assistant", parts })
const text = text => ({ type: "text", text })
const user = { type: "user", text: "Plan:\n1. User input" }
const todo = (name, todos) => ({ type: "tool", name, input: { todos } })

test("current plan ignores workers, examples, scratch text and unrelated numbered answers", () => {
  const turn = assistant(
    { type: "reasoning", text: "Plan:\n1. Thought" },
    { type: "tool", name: "Agent", output: "Plan:\n1. Child" },
    text("Here are the results\n1. First\n2. Last\n```md\nPlan:\n- [x] Example\n```"))
  assert.equal(latestPlan([user, turn]), undefined)
})

test("explicit English and Polish Markdown plans preserve order and use the latest section", () => {
  const reply = text("## Plan\n1. Old\n**Plan działania:**\n1) [X] Przeczytaj\n2. [~] Zmień\n- [ ] Sprawdź\n## Notes\n1. Ignore")
  const turn = assistant(reply)
  const plan = latestPlan([turn])
  assert.deepEqual(plan, { done: 1, items: [
    { content: "Przeczytaj", status: "completed" }, { content: "Zmień", status: "in_progress" }, { content: "Sprawdź", status: "pending" },
  ] })
  reply.text = "### Implementation plan\n1. Read\n2. Build"
  assert.deepEqual(latestPlan([turn]).items.map(item => item.content), ["Read", "Build"])
  reply.text = "<proposed_plan>\n# Changes\nSome context\n- Build\n</proposed_plan>"
  assert.equal(latestPlan([turn]).markdown, "# Changes\nSome context\n- Build")
  reply.text = "- [x] Test\n- [ ] Deploy"
  assert.equal(latestPlan([turn]).done, 1)
})

test("only a delivered user turn retires the plan, even when the new reply has no plan", () => {
  const messages = [user, assistant({ type: "text", plan: true, text: "Current proposal" })]
  for (const waiting of [{ queued: true }, { unsent: true }, { followup: "hold" }, { followup: "scheduled" }])
    messages.push({ ...user, ...waiting })
  assert.equal(latestPlan(messages).markdown, "Current proposal")
  messages.push(user, assistant(text("Done")))
  assert.equal(latestPlan(messages), undefined)
  assert.equal(latestPlan([{ get type() { throw Error("scanned history") } }, user]), undefined)
})

test("checklist snapshots supersede proposals and removal never revives older plans", () => {
  const turn = assistant({ type: "tool", name: "ExitPlanMode", input: { plan: "Earlier" }, status: "completed" })
  const read = () => latestPlan([user, turn])
  assert.equal(read().approval, "Approved")
  recordPlan(turn, { planId: "a", type: "markdown", content: "Current" })
  assert.equal(read().markdown, "Current")
  recordPlan(turn, { planId: "b", entries: [{ content: "Build", status: "in_progress" }] })
  removePlan(turn, "a")
  assert.equal(read().items[0].status, "in_progress")
  removePlan(turn, "b")
  assert.equal(read(), undefined)
  for (const name of ["TodoWrite", "mcp__clanker__todowrite", "mcp__acode__todowrite", "todowrite"]) {
    turn.parts.push(todo(name, [{ content: "Fix", status: "completed" }]))
    assert.equal(read().done, 1)
    turn.parts.push(todo(name, []))
    assert.equal(read(), undefined)
  }
  recordPlan(turn, { entries: [] })
  assert.equal(read(), undefined)
})

test("a delayed removal for an older ACP plan leaves the newer tool checklist intact", () => {
  const turn = assistant()
  recordPlan(turn, { planId: "old", type: "markdown", content: "Obsolete" })
  turn.parts.push(todo("TodoWrite", [{ content: "New" }]))
  removePlan(turn, "old")
  assert.equal(latestPlan([turn]).items[0].content, "New")
})

test("native update_plan steps keep their order and the latest explicit clear wins",()=>{
  const plan=steps=>({type:"tool", name:"update_plan", status:"completed", input:{plan:steps}})
  const turn=assistant(plan([{step:"Understand",status:"completed"},{step:"Implement",status:"in_progress"},{step:"Verify",status:"pending"}]))
  const current=latestPlan([turn])
  assert.equal(current.done,1)
  assert.deepEqual(current.items.map(item=>item.content),["Understand","Implement","Verify"])
  turn.parts.push(plan([]))
  assert.equal(latestPlan([turn]),undefined)
})
