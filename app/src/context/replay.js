import { appendCompaction } from "./compaction.js"
import { recordedTime } from "./transcript-time.js"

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
    for (const child of this.children.values()) child.closeTurn()
    return Object.fromEntries([...this.children].map(([key, child]) => [key, child.messages]))
  }

  user(id, text, time) {
    this.closeTurn()
    const previous = this.messages.at(-1)
    if (previous?.type === "user" && previous.id === id) {
      previous.text += text
      previous.time ??= recordedTime(time)
    } else this.messages.push({ type: "user", id, time: recordedTime(time), text, files: [] })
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
    this.turn.start ??= 0
    this.turn.end ??= this.turn.start
    for (const part of this.turn.parts) {
      if (part.type === "text") part.done = true
      if (part.type === "reasoning") {
        part.start ??= 0
        part.end ??= part.start
      }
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
