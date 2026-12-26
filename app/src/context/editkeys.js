// OpenTUI keeps direct editor selections separately from screen selections.
// A selection spanning multiple widgets can be copied, never cut.
export function currentSelection(renderer) {
  const editor = renderer.currentFocusedEditor
  const screen = renderer.getSelection()
  const text = screen?.getSelectedText()
  if (text && (!editor || screen.selectedRenderables.some(r => r !== editor && !r.isDestroyed && r.getSelectedText())))
    return { text }
  if (editor?.hasSelection()) {
    const local = editor.getSelectedText()
    if (local) return { text: local, editor }
  }
  if (text) return { text }
}

export function selectionKey(event, renderer, copy) {
  const escape = event.name === "escape"
  if (!escape && (!event.ctrl || event.meta || event.option || event.super ||
      !(event.name === "c" || (event.name === "x" && !event.shift)))) return false
  const selected = currentSelection(renderer)
  if (!selected) return false
  if (escape) {
    if (selected.editor) selected.editor.clearSelection()
    else renderer.clearSelection()
    return true
  }
  const cut = event.name === "x"
  if (cut && !selected.editor) return false
  // InputRenderable.deleteChar emits the input event used by live filters.
  if (copy(selected) && cut && selected.editor.hasSelection()) selected.editor.deleteChar()
  return true
}

// OpenTUI's default selection replacement records delete and insert as two
// undo steps. One replaceText keeps a single undo point, including for paste.
export function insertEditText(editor, text) {
  const range = editor.getSelection()
  if (!range || range.start === range.end) return editor.insertText(text)
  const before = editor.getTextRange(0, Math.min(range.start, range.end))
  const after = editor.plainText.slice(before.length + editor.getSelectedText().length)
  const singleLine = typeof editor.maxLength === "number"
  if (singleLine) {
    const room = Math.max(0, editor.maxLength - before.length - after.length)
    text = text.replace(/[\r\n]/g, "").slice(0, room).replace(/[\uD800-\uDBFF]$/, "")
  }
  if (!text) return
  const prefix = before + text
  editor.clearSelection()
  editor.replaceText(prefix + after)
  editor.cursorOffset = editor.editBuffer.measureText(prefix)
  if (singleLine) editor.emit("input", editor.plainText)
}

// Let explicit dialog actions and the composer's own paste handler go first.
export function editKey(event, editor, composer, paste) {
  if (!editor || event.meta || event.option || event.super || event.hyper || !editor.selectable) return false
  if (!event.ctrl) {
    if (!event.sequence || /[\x00-\x1f\x7f]/.test(event.sequence) || !editor.hasSelection()) return false
    insertEditText(editor, event.sequence)
    return true
  }
  const {name, shift} = event
  if (name === "z" || (name === "y" && !shift)) {
    if (name === "y" || shift) editor.redo()
    else {
      if (composer && !editor.plainText && !editor.editBuffer.canUndo()) return false
      editor.undo()
    }
    return true
  }
  if (shift && (name === "left" || name === "right")) {
    if (name === "left") editor.moveWordBackward({select:true})
    else editor.moveWordForward({select:true})
    return true
  }
  if (composer || shift) return false
  if (name === "a") editor.selectAll()
  else if (name === "v") paste(editor)
  else if (name !== "c") return false
  return true
}
