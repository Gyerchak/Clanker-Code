import assert from "node:assert/strict"
import {test} from "node:test"
import {waitingSteerReason, combineQueued} from "../src/context/followups.js"
import {mergeRows} from "../src/context/promptqueue.js"
import {sendNowButton} from "../phone/transcript.js"

test("steering eligibility distinguishes blocked, idle and file-bearing prompts", () => {
  const active = {engine:"codex", supported:true, active:true, text:"Please check the result."}
  assert.equal(waitingSteerReason(active), undefined)
  assert.match(waitingSteerReason({...active, engine:"claude"}), /adapter/)
  assert.match(waitingSteerReason({...active, admitting:true}), /no active turn/)
  assert.match(waitingSteerReason({...active, attachments:[{}]}), /text only/)
  assert.match(waitingSteerReason({...active, pending:true}), /confirm/)
  assert.match(waitingSteerReason({...active, busy:true}), /session change/)
  assert.match(waitingSteerReason({...active, text:"/compact"}), /separate turn/)
})

test("merge choices are atomic, use queue order and respect command boundaries", () => {
  const rows = [
    {id:"a", text:"first", attachments:[{path:"a"}], queueRevision:2},
    {id:"b", text:"unrelated"},
    {id:"c", text:"third", voiceNotes:[{file:"example.wav"}]},
    {id:"d", text:"fourth", pastes:["paste"]},
    {id:"beyond", text:"/compact"},
    {id:"later", text:"different turn"}
  ]
  const ref = id => ({id,revision:id==="a"?2:0})
  const command = text => text.startsWith("/")
  const selected = mergeRows(rows, [ref("d"),ref("a"),ref("c")], false, command)
  assert.deepEqual(selected.map(row=>row.id), ["a","c","d"])
  const merged = combineQueued(selected)
  assert.equal(merged.text, "first\n\nthird\n\nfourth")
  assert.deepEqual(merged.attachments, [{path:"a"}])
  assert.deepEqual(merged.voiceNotes, [{file:"example.wav"}])
  assert.deepEqual(merged.pastes, ["paste"])
  assert.equal(mergeRows(rows, [ref("a"),ref("c")], true, command), undefined)
  assert.equal(mergeRows(rows, [ref("a"),ref("later")], false, command), undefined)
  assert.equal(mergeRows(rows, [ref("a"),{id:"c",revision:1}], false, command), undefined)
  assert.equal(mergeRows(rows, [ref("a"),ref("a")], false, command), undefined)
  assert.equal(mergeRows(rows.slice(0,4), rows.slice(0,4).map(row=>ref(row.id)), true, command).length, 4)
})

test("retry uses the displayed revision once and explains when unavailable", async t => {
  globalThis.document = {createElement:()=>({})}
  t.after(()=>delete globalThis.document)
  const requests = []
  const send = body => requests.push(body)
  const retry = sendNowButton({id:"a",retryRevision:6,retryAvailable:true}, "thread", send)
  const click = {stopPropagation(){}}
  await Promise.all([retry.onclick(click), retry.onclick(click)])
  assert.equal(retry.textContent, "Retry current turn")
  assert.deepEqual(requests,[{action:"retryCurrent",id:"a",revision:6,sessionId:"thread"}])
  const blocked = sendNowButton({id:"a",retryRevision:7,retryAvailable:false,queueReason:"Session paused"}, "thread", send)
  await blocked.onclick(click)
  assert.ok(blocked.disabled)
  assert.equal(blocked.title, "Session paused")
  assert.equal(requests.length, 1)
})
