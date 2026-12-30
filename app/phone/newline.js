// Both editors replace only the local command immediately before the caret.
// The terminal converts UTF-16 indices back to display cells after replacement.
export function newlineRange(prefix) {
  const match=/(?:^|[\t ]+|(?<=\n))\/newline[\t ]*$/i.exec(prefix)
  return match && match.index+match[0].length===prefix.length ? [match.index,prefix.length] : undefined
}
