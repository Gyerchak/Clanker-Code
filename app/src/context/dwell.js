export const HELP_DWELL_MS = 9000

const help = new WeakMap()

export function registerHoverHelp(node, read) {
  if (node) help.set(node, read)
}

export function hoverTarget(node) {
  for (let target = node; target; target = target.parent) {
    if (help.has(target)) return target
  }
}

/** One pending timeout for the whole application. Pointer travel restarts it. */
export function createDwell({ show, current, schedule = setTimeout, cancel = clearTimeout }) {
  let point
  let timer
  let visible = false

  function clear() {
    if (timer !== undefined) cancel(timer)
    timer = point = undefined
    if (visible) show(undefined)
    visible = false
  }

  return {
    clear,
    move(x, y, node) {
      const owner = hoverTarget(node)
      if (point && point.x === x && point.y === y && point.owner === owner) return
      clear()
      if (!owner) return
      const next = point = { x, y, owner }
      timer = schedule(() => {
        if (point !== next) return
        timer = undefined
        if (!current(next)) { clear(); return }
        const hint = help.get(owner)?.()
        if (!hint?.short || !hint.detail) return
        visible = true
        show({ x, y, short: hint.short, detail: hint.detail })
      }, HELP_DWELL_MS)
    },
  }
}

export function wrapHelp(text, width) {
  width = Math.max(1, Math.floor(width) || 1)
  const lines = []
  let current = ""
  for (const word of text.trim().split(/\s+/)) {
    if (current && current.length + word.length + 1 > width) {
      lines.push(current)
      current = ""
    }
    if (word.length > width) {
      for (let start = 0; start < word.length; start += width) {
        const part = word.slice(start, start + width)
        if (part.length === width) lines.push(part)
        else current = part
      }
    } else current += (current ? " " : "") + word
  }
  if (current) lines.push(current)
  return lines
}
