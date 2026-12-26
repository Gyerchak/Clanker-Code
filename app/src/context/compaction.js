import { randomUUID } from "node:crypto"

// Compaction is a display boundary, never assistant text or a new turn.
export function compactionNotice(id, meta) {
  const count = Number(meta?.pre_tokens ?? meta?.preTokens)
  const text = "Session compacted" + (meta?.trigger === "auto" ? " automatically" : "") +
    (count > 0 && Number.isFinite(count) ? " · " + count.toLocaleString() + " tokens summarized" : "")
  return { type: "notice", variant: "compaction", id: "compaction:" + (id || randomUUID()), text }
}

export function hasCompaction(message) {
  return message.type === "notice" && message.variant === "compaction" ||
    message.type === "assistant" && message.parts?.some(part => part.type === "compaction")
}

// Keep the original turn and tool IDs alive. The next delta must start a
// fresh block, even if the provider reuses the message ID across the cut.
export function appendCompaction(turn, notice, time) {
  const last = turn.parts.at(-1)
  if (last?.type === "compaction" && last.id === notice.id) return
  if (last?.type === "text") last.done = true
  if (last?.type === "reasoning" && last.end === undefined) last.end = time
  turn.parts.push({ type: "compaction", id: notice.id, text: notice.text })
}

// Queued and held inputs are future turns, even if they already have a row.
export function insertCompaction(messages, notice) {
  let index = messages.length
  while (index && messages[index - 1].type === "user" && (messages[index - 1].queued || messages[index - 1].unsent)) index--
  if (messages[index - 1]?.id === notice.id) return messages
  return [...messages.slice(0, index), notice, ...messages.slice(index)]
}
