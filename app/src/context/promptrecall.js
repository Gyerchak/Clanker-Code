// History stores the text of attachment placeholders, while the payload belongs
// to the original draft. Reusing the token could pick up a different attachment.
const placeholder = /\[(?:Image|PDF|File|Folder|Pasted) [^\]]*\]/
const slash = /^\/[\w-]+(?:\s|$)/

export function promptRecallOptions(messages, revertId) {
  const end = revertId ? messages.findIndex(message => message.id === revertId) : -1
  const options = []
  const seen = new Set()
  for (let index = (end < 0 ? messages.length : end) - 1; index >= 0; index--) {
    const {type, text, queued, unsent, repeat, attachments, pastes} = messages[index]
    if (type !== "user" || queued || unsent || repeat || attachments?.length || pastes?.length) continue
    if (typeof text !== "string" || seen.has(text) || placeholder.test(text) || slash.test(text.trimStart())) continue
    const preview = text.replace(/[\s\p{Cc}\p{Cf}]+/gu, " ").trim()
    if (!preview) continue
    seen.add(text)
    const characters = Array.from(preview)
    const title = characters.length > 100 ? characters.slice(0, 100).join("") + "…" : preview
    options.push({ title, keywords: preview, value: text })
  }
  return options
}

export function appendPastPrompt(draft, text) {
  return draft ? draft + "\n\n" + text : text
}
