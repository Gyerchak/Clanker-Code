import assert from "node:assert/strict"
import {test} from "node:test"
import {appendPastPrompt, promptRecallOptions} from "../src/context/promptrecall.js"

test("prompt recall finds unique, visible submitted text in newest-first order", () => {
  const long = "x".repeat(110) + "\nsearch me"
  const multiline = "Review\n  the edge case"
  const user = (text, extra) => ({type:"user", text, ...extra})
  const messages = [user(long), user(multiline), user(long), user(" [Image 1] "), user("Check [Pasted ~3 lines]"),
    user(" /resume "), user("queued", {queued:true}), user("unsent", {unsent:true}), user("repeat", {repeat:true}),
    user("an attachment", {attachments:[{}]}), user("a paste", {pastes:[{}]}),
    {type:"assistant", text:"assistant reply"}, user(""), user(123), user("rolled back", {id:"revert"})]
  const options = promptRecallOptions(messages, "revert")
  assert.deepEqual(options.map(row => row.value), [long, multiline])
  assert.equal(options[0].title, "x".repeat(100) + "…")
  assert.match(options[0].keywords, /search me$/)
  assert.equal(options[1].title, "Review the edge case")
})

test("recall appends to a draft without editing its attachment token", () => {
  const draft = "Keep this\n[File 1]"
  assert.equal(appendPastPrompt(draft, "  then inspect this"), draft + "\n\n  then inspect this")
  assert.equal(appendPastPrompt("", "Keep newline\n"), "Keep newline\n")
})
