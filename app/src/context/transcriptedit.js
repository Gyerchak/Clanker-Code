// OpenTUI offsets count terminal cells and line breaks. JavaScript string
// indices count UTF-16 code units. Use the editor's width and tab settings
// to cross that boundary for wide characters and combining sequences.
export function beforeCursor(input) {
  return input.getTextRange(0, input.cursorOffset)
}

export function replacePromptRange(input, text, start, end, replacement) {
  const prefix = text.slice(0, start) + replacement
  input.setText(prefix + text.slice(end))
  input.cursorOffset = input.editBuffer.measureText(prefix)
}

export function completeMention(input, start, query, value) {
  const text = input.plainText
  const end = beforeCursor(input).length
  // Ignore a stale result if the caret or query changed during lookup.
  if (text.slice(start, end) !== "@" + query) return false
  replacePromptRange(input, text, start, end + (text[end] === " " ? 1 : 0), value + " ")
  return true
}

export function pasteMarks(input, text, tokens) {
  const marks = []
  for (const token of tokens) {
    if (!token) continue
    for (let at = text.indexOf(token); at >= 0; at = text.indexOf(token, at + token.length)) {
      const start = input.editBuffer.measureText(text.slice(0, at))
      marks.push({ start, end: start + token.length }) // Generated placeholders are ASCII.
    }
  }
  return marks
}
