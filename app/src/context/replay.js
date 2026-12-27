import { appendCompaction } from "./compaction.js"

// session/load replays a stream of historical events. Build the transcript
// outside the reactive store so a tool delta never repaints prior turns.
export class TranscriptReplay {
  messages = []
  tools = new Map()
  turn = undefined
  children = new Map()

  child(key) {
    if (!this.children.has(key)) this.children.set(key, new TranscriptReplay())
    return this.children.get(key)
  }

  childMessages() {
    return Object.fromEntries([...this.children].map(([key, child]) => [key, child.messages]))
  }

  user(id, text) {
    this.closeTurn()
    const previous = this.messages.at(-1)
    if (previous?.type === "user" && previous.id === id) previous.text += text
    else this.messages.push({ type: "user", id, text, files: [] })
  }

  update(create, apply) {
    if (!this.turn) {
      this.turn = create()
      this.messages.push(this.turn)
    }
    const parts = this.turn.parts
    const start = parts.length
    apply(this.turn)
    for (let i = start; i < parts.length; i++) {
      const part = parts[i]
      if (part.type === "tool") this.tools.set(part.id, part)
    }
  }

  compact(notice) {
    if (this.turn) appendCompaction(this.turn, notice, 0)
    else if (this.messages.at(-1)?.id !== notice.id) this.messages.push(notice)
  }

  closeTurn() {
    if (!this.turn) return
    this.turn.start = this.turn.end = 0
    for (const part of this.turn.parts) {
      if (part.type === "text") part.done = true
      if (part.type === "reasoning") part.start = part.end = 0
    }
    this.turn = undefined
  }

  finish(clean) {
    this.closeTurn()
    for (const message of this.messages) {
      if (message.type === "user" && /^\[(Clanker-Code|Agent Code|Mode )/.test(message.text))
        message.text = clean(message.text)
    }
    return this.messages
  }
}
