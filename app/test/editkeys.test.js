import test from "node:test"
import assert from "node:assert/strict"
import { currentSelection, editKey, insertEditText, selectionKey } from "../src/context/editkeys.js"

const ctrl = name => ({ name, ctrl: true })

test("Ctrl+C and Escape handle a transcript selection before prompt clear or exit", () => {
  const row = { getSelectedText: () => "東京" }
  let cleared = false
  const renderer = {
    currentFocusedEditor: { hasSelection: () => false },
    getSelection: () => ({ ...row, selectedRenderables: [row] }),
    clearSelection: () => { cleared = true },
  }
  let copied
  assert.ok(selectionKey(ctrl("c"), renderer, selection => { copied = selection.text }))
  assert.equal(copied, "東京")
  assert.equal(cleared, false)
  assert.ok(selectionKey({name:"escape"}, renderer))
  assert.equal(cleared, true)
})

test("cut requires an editor selection and a successful copy, otherwise the draft stays intact", () => {
  let text = "draft"
  const editor = {
    getSelectedText: () => text, hasSelection: () => !!text,
    deleteChar: () => { text = "" },
  }
  const renderer = { currentFocusedEditor:editor, getSelection: () => undefined }
  assert.equal(currentSelection(renderer).editor, editor)
  assert.ok(selectionKey(ctrl("x"), renderer, () => false))
  assert.equal(text, "draft")
  assert.ok(selectionKey(ctrl("x"), renderer, () => true))
  assert.equal(text, "")
  assert.equal(selectionKey(ctrl("x"), renderer), false, "leader key")
  assert.equal(selectionKey(ctrl("c"), renderer), false, "clear/exit")
})

test("replacement is one undo point and respects editor display columns and input limits", () => {
  const changes = []
  const editor = {
    plainText:"東京old🍐", maxLength:7, getSelection: () => ({ start:7, end:4 }),
    getSelectedText: () => "old", getTextRange: (start,end) => {
      assert.deepEqual([start,end], [0,4])
      return "東京"
    },
    clearSelection() {},
    replaceText(text) { changes.push(text); this.plainText = text },
    emit(type,value) { assert.deepEqual([type,value], ["input","東京é🍐"]) },
    editBuffer: { measureText(prefix) { assert.equal(prefix,"東京é"); return 5 } },
  }
  insertEditText(editor, "é\r\n🌱")
  assert.deepEqual(changes, ["東京é🍐"])
  assert.equal(editor.cursorOffset,5)
})

test("editing shortcuts leave prompt paste, terminal suspension and masked inputs to their owners", () => {
  const calls = []
  const editor = {
    selectable:true, plainText:"", editBuffer:{canUndo:()=>false},
    selectAll:()=>calls.push("all"), undo:()=>calls.push("undo"), redo:()=>calls.push("redo"),
  }
  const run = (name, composer = false) => editKey(ctrl(name), editor, composer, () => calls.push("paste"))
  for (const key of ["a","v","z"]) assert.equal(run(key,true),false)
  for (const key of ["a","v","z","y"]) assert.ok(run(key))
  editor.selectable = false
  for (const key of ["a","v","z","y"]) assert.equal(run(key),false)
  assert.deepEqual(calls, ["all","paste","undo","redo"])
})
