import { createMemo, mapArray } from "solid-js"
import { taskEntries, taskPart } from "./tasklist.js"

// A streamed shell command can keep growing long after its visible title
// has stopped changing. Only propagate changes to the task projection.
function sameTask(a, b) {
  if (a === b) return true
  if (!a || !b) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key => a[key] === b[key])
}
const sameList = (a, b) => a === b || (a?.length === b.length && b.every((value, i) => value === a[i]))
const sameTurn = (a, b) => a === b || (a?.type === "assistant" && b?.type === "assistant" && a.chainEngine === b.chainEngine && sameList(a.parts, b.parts))

// Every tool owns its own dependencies. mapArray retains them by identity on
// append/reorder and disposes them on session changes, rewind or compaction.
function projectMessages(messages) {
  const turns = createMemo(mapArray(messages, message => {
    const parts = createMemo(mapArray(() => message.parts, part =>
      createMemo(() => part.type === "tool" ? taskPart(part) : undefined, undefined, { equals: sameTask })))
    return createMemo(() => {
      if (message.type === "shell") return message
      if (!message.parts) return
      const calls = []
      for (const read of parts()) {
        const part = read()
        if (part) calls.push(part)
      }
      if (calls.length) return { type: message.type, chainEngine: message.chainEngine, parts: calls }
    }, undefined, { equals: sameTurn })
  }))
  return createMemo(() => turns().map(read => read()).filter(Boolean), undefined, { equals: sameList })
}

export function createTaskFeed(store, indexed) {
  const messages = projectMessages(() => store.messages)
  const branches = mapArray(() => Object.keys(store.children ?? {}), id =>
    [id, projectMessages(() => store.children?.[id])])
  const children = createMemo(() => new Map(branches().map(([id, read]) => [id, read()])))
  const entries = createMemo(() => taskEntries(store, indexed(store), { messages: messages(), children: children() }))
  const plan = createMemo(() => {
    const turns = messages()
    for (let i = turns.length - 1; i >= 0; i--) {
      if (turns[i].type !== "assistant") continue
      const part = turns[i].parts.findLast(item => typeof item.plan?.input?.plan === "string")
      if (part) return part.plan
    }
  })
  return { entries, plan }
}
