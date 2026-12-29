import { createComputed, createContext, createMemo, createRoot, on } from "solid-js"
import { createTaskFeed } from "./taskfeed.js"
import { recentWork, workCounts } from "./tasklist.js"

export const TabView = createContext()

// One cache per terminal renderer. Keep completed Markdown, never a live
// prompt, selection, permission dialog or scroll listener from another tab.
export function createTabViews(indexed, limit = 4) {
  const views = new Map()
  function forget(tab) {
    const view = views.get(tab)
    if (!view) return
    views.delete(tab)
    view.dispose()
  }
  function visit(tab) {
    let view = views.get(tab)
    if (view) views.delete(tab)
    else {
      if (views.size >= limit) forget(views.keys().next().value)
      view = createRoot(dispose => {
        const feed = createTaskFeed(tab.store, indexed)
        const work = createMemo(() => feed.entries().length ? workCounts(feed.entries()) : undefined)
        // The short and expanded work lists are only sorted if actually shown.
        const recent = createMemo(() => {
          const entries = feed.entries()
          let short, full
          return expanded => expanded ? (full ??= recentWork(entries,40)) : (short ??= recentWork(entries,4))
        })
        const paused = createMemo(() => tab.waitingItems().filter(m => m.followup === "paused"))
        const replies = replyCache()
        const entry = { feed, work, recent, paused, replies, position:undefined,
          dispose() {
            dispose()
            replies.clear()
            this.position = undefined
          },
        }
        // A tab can adopt a new thread or switch to a child without closing.
        createComputed(on([() => tab.store.sessionID, () => tab.store.engine, () => tab.store.child], () => {
          entry.position = undefined
          replies.clear()
        }, {defer:true}))
        return entry
      }, null)
    }
    views.set(tab,view)
    return view
  }
  return { visit, forget, dispose() { for (const tab of views.keys()) forget(tab) } }
}

// A wall of tiny paragraphs can cost more native nodes than a single large
// message. Bound both, and destroy unused renderables before leaving the scene.
export function replyCache() {
  const replies = new Map()
  let chars = 0, blocks = 0
  function take(part, host, style) {
    const saved = replies.get(part)
    if (!saved) return
    replies.delete(part)
    chars -= saved.chars
    blocks -= saved.blocks
    const node = saved.node
    if (node.isDestroyed) return
    if (part.done && node.ctx === host.ctx && node.syntaxStyle === style && node.content === part.text.trim()) return node
    node.destroyRecursively()
  }
  function keep(part, host, node) {
    if (!part.done || node.isDestroyed || node.streaming || node.parent !== host || replies.has(part)) return
    const count = node.getChildrenCount()
    if (replies.size >= 80 || chars + node.content.length > 256 * 1024 || blocks + count > 1500) return
    host.remove(node)
    replies.set(part, {node, chars:node.content.length, blocks:count})
    chars += node.content.length
    blocks += count
  }
  function clear() {
    for (const {node} of replies.values()) if (!node.isDestroyed) node.destroyRecursively()
    replies.clear()
    chars = blocks = 0
  }
  return { take, keep, clear }
}
