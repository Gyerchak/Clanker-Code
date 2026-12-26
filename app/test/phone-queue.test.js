import test from "node:test"
import assert from "node:assert/strict"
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
