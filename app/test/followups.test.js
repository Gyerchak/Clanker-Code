import assert from "node:assert/strict"
import test from "node:test"
import { batchTogether, combineQueued, followupMode, nextPromptBatch, steerText } from "../src/context/followups.js"

const isCommand = text => text === "/compact"
function drain(queue, engine = "codex") {
  const batches = []
  while (queue.length) {
    const { native, count } = nextPromptBatch(queue, engine, isCommand)
    assert.ok(count > 0 && count <= queue.length)
    const texts = queue.splice(0, count).map(item => item.text)
    if (native) assert.deepEqual(texts, ["/compact"])
    batches.push(texts)
  }
  return batches
}

test("Codex follow-ups default to one turn per message in order", () => {
  assert.equal(followupMode().value, "queue")
  assert.equal(followupMode("unknown").value, "queue")
  assert.equal(followupMode("hold").value, "hold")
  assert.equal(followupMode("steer").value, "steer")
  const queue = ["A", "B", "/compact", "C", "D"].map(text => ({ text }))
  assert.deepEqual(drain([...queue]), [["A"], ["B"], ["/compact"], ["C"], ["D"]])
  assert.deepEqual(drain([...queue], "dsh"), [["A", "B"], ["/compact"], ["C", "D"]])
})

test("held notes join only the next manual turn, never a native command", () => {
  const notes = [{ text: "note1", merged: true }, { text: "note2", merged: true }]
  assert.deepEqual(drain([...notes, { text: "A" }, { text: "B" }]), [["note1", "note2", "A"], ["B"]])
  assert.deepEqual(drain([...notes, { text: "/compact" }]), [["note1", "note2"], ["/compact"]])
})

test("a missing steering acknowledgement is never a confirmed rejection", async () => {
  const send = async request => steerText({ id: "s", harness: "codex", steering: true, client: { request } }, "note")
  assert.equal(await send(async () => { throw new Error("offline") }), "unknown")
  assert.equal(await send(async () => ({ outcome: "promptRequired" })), "queue")
  assert.equal(await send(async () => { throw Object.assign(new Error("not supported"), { code: -32601 }) }), "queue")
  assert.equal(await steerText({ steering: false, harness: "codex" }, "note"), "queue")
  assert.equal(await send(async (method, body) => {
    assert.equal(method, "_session/steering")
    assert.equal(body._meta.steering.idleBehavior, "promptRequired")
    return { outcome: "injected" }
  }), "steered")
})

test("the switch and dispatch agree for each harness, preserving command boundaries", () => {
  const queue = ["A","B","/compact","C"].map(text => ({text}))
  for (const engine of ["codex","claude",undefined,"opencode","vibe"]) {
    for (const policy of ["all","one","default"]) {
      const together = batchTogether(engine, policy)
      assert.equal(together, policy === "all" || (policy === "default" && ["opencode","vibe"].includes(engine)))
      assert.equal(nextPromptBatch(queue, engine, isCommand, policy).count, together ? 2 : 1)
      assert.deepEqual(nextPromptBatch(queue.slice(2), engine, isCommand, policy), {native:true,count:1})
    }
  }
})

test("combined prompts preserve original text, files, images and paste order", () => {
  const a = {text:"First\nline", images:["pic"], attachments:["one"], pastes:["a"]}
  const b = {text:"Second", attachments:["two"], pastes:["b"]}
  assert.deepEqual(combineQueued([a,b]), {
    text:"First\nline\n\nSecond", images:["pic"], attachments:["one","two"], pastes:["a","b"],
  })
})

test("organized batches number only grouped text and keep native commands separate", () => {
  const items = [{text:"First\nline", images:["pic"], attachments:["one"], pastes:["a"]},
    {text:"Second", attachments:["two"], pastes:["b"]}, {text:"/compact"}]
  const { count } = nextPromptBatch(items, "codex", isCommand, "organized")
  assert.equal(count, 2)
  assert.deepEqual(combineQueued(items.slice(0,count), "organized"), {
    text:"1. First\nline\n\n2. Second", images:["pic"], attachments:["one","two"], pastes:["a","b"],
  })
  assert.equal(combineQueued(items.slice(count), "organized").text, "/compact")
})

test("Send now keeps a separate turn even if the user reorders it", () => {
  for (const policy of ["all", "organized", "one"]) {
    const queue = [{text:"held", merged:true}, {text:"forced", solo:true}, {text:"last"}]
    assert.equal(nextPromptBatch(queue, "claude", isCommand, policy).count, 1)
    assert.equal(nextPromptBatch(queue.slice(1), "codex", isCommand, policy).count, 1)
  }
})
