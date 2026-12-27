import test from "node:test"
import assert from "node:assert/strict"
import { sendNowButton } from "../phone/transcript.js"
import { changeQueuedPrompt } from "../src/context/promptqueue.js"
import { createQueue } from "../phone/workflow.js"

test("phone switches queued delivery independently of held messages and mode", async () => {
  const steer = {}
  const select = { querySelector: () => steer }
  const together = {}, organized = {}, button = {}, small = {}
  const controls = { select, '[name="together"]': together, '[name="organized"]': organized, button, small }
  const element = { querySelector: selector => controls[selector] }
  const requests = []
  const tab = { engine: "codex", followupMode: "hold", heldCount: 2, queueTogether: false }
  const update = createQueue(element, body => {
    requests.push(body)
    if ("organized" in body) update({ ...tab, queueTogether:true, queueOrganized:body.organized })
    if ("together" in body) update({ ...tab, queueTogether: body.together })
  })
  update(tab)
  assert.equal(steer.disabled, true)
  assert.equal(together.value, "no")
  for (const value of ["yes", "no"]) {
    together.value = value
    together.onchange()
    assert.equal(button.disabled, true)
    await Promise.resolve()
    assert.equal(together.value, value)
    assert.equal(select.value, "hold")
    assert.equal(button.hidden, false)
    assert.equal(button.disabled, false)
  }
  assert.deepEqual(requests, [{ together: true }, { together: false }])
  organized.value = "yes"
  organized.onchange()
  await Promise.resolve()
  assert.deepEqual(requests.at(-1), { organized:true })
  assert.equal(organized.value,"yes")
  assert.equal(together.value,"yes")
  assert.equal(select.value,"hold")
  button.onclick()
  assert.deepEqual(requests.at(-1), { action: "release" })
  update({ engine: "claude" })
  assert.equal(element.hidden, true)
})

test("Send now targets the displayed revision once while the request is pending", async t => {
  globalThis.document = { createElement: () => ({}) }
  t.after(() => { delete globalThis.document })
  const requests = []
  const button = sendNowButton({ id:"first", sendRevision:3 }, "thread", body => requests.push(body))
  const event = { stopPropagation() {} }
  await Promise.all([button.onclick(event), button.onclick(event)])
  assert.deepEqual(requests, [{ action:"sendNow", id:"first", revision:3, sessionId:"thread" }])
  assert.equal(button.disabled,false)
})

test("direct queue actions reject stale revisions, changed sessions and unavailable prompts", () => {
  const calls = []
  const rows = [{id:"a",text:"first",queueRevision:3}, {id:"b",text:"second",followup:"hold"}]
  const session = {
    store:{sessionID:"thread"}, waitingItems:()=>rows, waitingDelivery:()=>({}),
    changeWaiting:(...args)=>calls.push(args)
  }
  const act = fields => changeQueuedPrompt(session, {sessionId:"thread", id:"a", revision:3, action:"remove", ...fields})
  for (const fields of [{revision:2}, {sessionId:"old"}, {id:"missing"}, {action:"edit",text:" "},
    {action:"schedule",at:0}, {action:"releasePrompt"}, {action:"move",direction:"first"}])
    assert.equal(act(fields), false)
  session.store.child = true
  assert.equal(act({}),false)
  session.store.child = false
  assert.equal(calls.length, 0)
  act({action:"edit",text:"edited"})
  act({action:"move",direction:"down"})
  act({action:"releasePrompt",id:"b",revision:0})
  act({})
  assert.deepEqual(calls, [
    ["a","edit","edited","first"], ["a","move","b","first"],
    ["b","release",undefined,"second"], ["a","remove",undefined,"first"]
  ])
})
