import test from "node:test"
import assert from "node:assert/strict"
import { completeMention, pasteMarks } from "../src/context/transcriptedit.js"

test("mention replacement respects cell offsets, the unedited suffix and the new caret", () => {
  for (const [prefix, cells] of [["東京 ", 5], ["e\u0301e\u0301 ", 3], ["🌱\n京都 ", 8]]) {
    const input = {
      cursorOffset: cells + 3,
      plainText: prefix + "@ta suffix",
      getTextRange(start, end) {
        assert.deepEqual([start, end], [0, cells + 3])
        return prefix + "@ta"
      },
      setText(next) { this.plainText = next },
      editBuffer: {
        measureText(text) {
          assert.equal(text, prefix + "@target.js ")
          return cells + 11
        },
      },
    }
    assert.equal(completeMention(input, prefix.length, "stale", "@wrong"), false)
    assert.equal(input.plainText, prefix + "@ta suffix")
    assert.equal(completeMention(input, prefix.length, "ta", "@target.js"), true)
    assert.equal(input.plainText, prefix + "@target.js suffix")
    assert.equal(input.cursorOffset, cells + 11)
  }
})

test("paste highlights use editor cells even across wide and combining glyphs", () => {
  const token = "[Pasted ~3 lines]"
  const text = "東京 " + token + "\ne\u0301e\u0301 " + token
  const offsets = new Map([["東京 ", 5], ["東京 " + token + "\ne\u0301e\u0301 ", 26]])
  const input = { editBuffer: { measureText: value => offsets.get(value) } }
  assert.deepEqual(pasteMarks(input, text, [token]), [{start: 5, end: 22}, {start: 26, end: 43}])
})

test("the /newline command preserves Unicode drafts, attachments and text after the caret",async()=>{
  const { newlineRange }=await import("../phone/newline.js")
  for(const [text,expected] of [["/newline","\n"],["東京 /newline","東京\n"],["🌱\n/newline","🌱\n\n"],
      ["[Image 1] /NEWLINE ","[Image 1]\n"],["a   /newline","a\n"]]){
    const [start,end]=newlineRange(text)
    assert.equal(text.slice(0,start)+"\n"+text.slice(end)+"tail",expected+"tail")
  }
  for(const value of ["text","/newline argument","folder/newline","/newlines","/newline\n"])
    assert.equal(newlineRange(value),undefined)
})
