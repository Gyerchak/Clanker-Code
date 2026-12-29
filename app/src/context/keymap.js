
import { createSignal, onCleanup } from "solid-js"
import { config, configRevision } from "./config"
import { log } from "./log"

// Default bindings mirror opencode's (packages/tui/src/config/keybind.ts).
export const DEFAULT_KEYBINDS                         = {
  leader: "ctrl+x",
  "app.exit": "ctrl+c,ctrl+d,<leader>q",
  "command.palette.show": "ctrl+p",
  "help.show": "none",
  "prompt.editor": "<leader>e",
  "theme.switch": "<leader>t",
  "session.sidebar.toggle": "<leader>b",
  "status.show": "<leader>s",
  "session.export": "<leader>x",
  "session.new": "<leader>n",
  "session.list": "<leader>l",
  "session.timeline": "<leader>g",
  "session.find": "<leader>f,ctrl+f",
  "session.find.next": "f3",
  "session.find.previous": "shift+f3",
  "session.rename": "ctrl+r",
  "session.interrupt": "escape",
  "session.background": "ctrl+b",
  "session.compact": "<leader>c",
  "session.page.up": "pageup,ctrl+alt+b",
  "session.page.down": "pagedown,ctrl+alt+f",
  "session.line.up": "ctrl+alt+y",
  "session.line.down": "ctrl+alt+e",
  "session.half.page.up": "ctrl+alt+u",
  "session.half.page.down": "ctrl+alt+d",
  "session.first": "ctrl+g,home",
  "session.last": "ctrl+alt+g,end",
  "messages.copy": "<leader>y",
  "session.undo": "<leader>u",
  "session.redo": "<leader>r",
  "session.pause": "<leader>p",
  "session.toggle.thinking": "none",
  "session.toggle.details": "none",
  "model.list": "<leader>m",
  "model.cycle_recent": "f2",
  "model.cycle_recent_reverse": "shift+f2",
  "mcp.list": "none",
  "agent.list": "<leader>a,ctrl+tab",
  "agent.cycle": "tab",
  "setup.cycle": "shift+tab",
  "setup.reload": "alt+r",
  "agent.cycle.reverse": "none",
  "variant.cycle": "ctrl+t",
  "variant.list": "none",
  "permission.mode.list": "none",
  "prompt.select_all": "ctrl+a",
  "prompt.clear": "ctrl+c",
  "prompt.paste": "ctrl+v",
  "prompt.history.previous": "up",
  "prompt.history.next": "down",
  "prompt.history.search": "<leader>h",
  "dialog.select.prev": "up,ctrl+p",
  "dialog.select.next": "down,ctrl+n",
  "dialog.select.page_up": "pageup",
  "dialog.select.page_down": "pagedown",
  "session.toggle.scrollbar": "none",
  "session.child.first": "<leader>down",
  "session.child.next": "right",
  "session.child.prev": "left",
  "session.parent": "up",
  "tasks.list": "<leader>k",
  "model.dialog.favorite": "ctrl+f",
  "model.dialog.forget": "ctrl+d",
  "model.cycle_favorite": "none",
  "model.cycle_favorite_reverse": "none",
  "tab.next": "ctrl+right,<leader>right,ctrl+pagedown",
  "tab.prev": "ctrl+left,<leader>left,ctrl+pageup",
  "tab.close": "<leader>w",
  "tab.reopen": "ctrl+shift+t",
  "chat.select_all": "ctrl+shift+a",
  "fable.fallback.toggle": "none",
  "fable.fallback.settings": "none",
  "fable.upgrade.toggle": "none",
  "fable.upgrade.settings": "none",
  "worktree.list": "ctrl+alt+o",
  "worktree.new": "ctrl+alt+b",
  "terminal.open": "ctrl+alt+t",
  "prompt.shell.toggle": "ctrl+shift+x",
  "tab.close.right": "none",
  "tab.unread": "none",
  "tab.goto.1": "ctrl+shift+1,<leader>1,ctrl+1,alt+1",
  "tab.goto.2": "ctrl+shift+2,<leader>2,ctrl+2,alt+2",
  "tab.goto.3": "ctrl+shift+3,<leader>3,ctrl+3,alt+3",
  "tab.goto.4": "ctrl+shift+4,<leader>4,ctrl+4,alt+4",
  "tab.goto.5": "ctrl+shift+5,<leader>5,ctrl+5,alt+5",
  "tab.goto.6": "ctrl+shift+6,<leader>6,ctrl+6,alt+6",
  "tab.goto.7": "ctrl+shift+7,<leader>7,ctrl+7,alt+7",
  "tab.goto.8": "ctrl+shift+8,<leader>8,ctrl+8,alt+8",
  "tab.goto.9": "ctrl+shift+9,<leader>9,ctrl+9,alt+9",
  "settings.show": "none",
  "plugins.list": "none",
  "terminal.suspend": "ctrl+z",
  "session.copy": "none",
  "prompt.stash": "none",
  "prompt.stash.pop": "none",
  "prompt.stash.list": "none",
  "prompt.skills": "none",
  "provider.connect": "none",
}

/** Defaults contributed by plugins; user config and built-in defaults win over them. */
const pluginDefaults = new Map                                ()

export function registerDefaultKeybinds(map                        ) {
  const key = Symbol()
  pluginDefaults.set(key, map)
  return () => {
    pluginDefaults.delete(key)
  }
}

function pluginDefault(id        ) {
  for (const map of pluginDefaults.values()) if (map[id]) return map[id]
  return undefined
}



export function parseBinding(value        )            {
  if (!value || value === "none") return []
  // "none" inside a list ("ctrl+f,none") drops that entry instead of becoming a key named "none" (opencode 2.4.3).
  const items = value.split(",").filter((item) => item.trim() && item.trim() !== "none")
  return items.map((item) => {
    let text = item.trim()
    let leader = false
    if (text.startsWith("<leader>")) {
      leader = true
      text = text.slice("<leader>".length)
    }
    const parts = text.split("+")
    const name = parts.pop() ?? ""
    return {
      name: name === "enter" ? "return" : name === "esc" ? "escape" : name,
      ctrl: parts.includes("ctrl"),
      shift: parts.includes("shift"),
      meta: parts.includes("alt") || parts.includes("meta") || parts.includes("option"),
      leader,
    }
  })
}

export function keybind(id        ) {
  return config.keybinds?.[id] ?? DEFAULT_KEYBINDS[id] ?? pluginDefault(id) ?? "none"
}

// Resolve the current binding each time so reloads and plugin changes take
// effect immediately, but do not parse every shortcut on every keystroke.
const parsedBindings = new Map()
export function bindings(id        ) {
  const value = keybind(id)
  const cached = parsedBindings.get(id)
  if (cached?.value === value) return cached.bindings
  const bindings = parseBinding(value)
  parsedBindings.set(id, { value, bindings })
  return bindings
}

export function matches(event          , binding         , leader         ) {
  if (binding.leader !== leader) return false
  const name = event.name === "enter" ? "return" : event.name
  // Kitty and browser bridges can report shifted digits as punctuation.
  if (name !== binding.name && !(event.ctrl && event.shift && name?.length === 1 &&
      "!@#$%^&*(".includes(name) && String("!@#$%^&*(".indexOf(name) + 1) === binding.name)) return false
  if (!!event.ctrl !== binding.ctrl) return false
  if (!!(event.meta || event.option) !== binding.meta) return false
  if (binding.shift !== !!event.shift) {
    // Terminals report shift+tab as name "tab" with shift, and some as "backtab".
    return false
  }
  return true
}

export function matchesId(event          , id        , leader = false) {
  return bindings(id).some((binding) => matches(event, binding, leader))
}

/** Human readable shortcut, the way opencode prints it ("ctrl+x n"). */
const formatKey = b => [b.ctrl && "ctrl",b.meta && "alt",b.shift && "shift",
  b.name==="return"?"enter":b.name==="escape"?"esc":b.name].filter(Boolean).join("+")

export function shortcutLabels(id) {
  const prefix=bindings("leader")[0]
  return bindings(id).filter(b=>!b.leader || prefix).map(b=>
    b.leader ? formatKey(prefix)+" → "+formatKey(b) : formatKey(b))
}
export function shortcut(id) {
  const first=bindings(id)[0]
  if (!first) return ""
  const prefix=bindings("leader")[0]
  return first.leader && prefix ? formatKey(prefix)+" "+formatKey(first) : formatKey(first)
}
export function shortcutHints() {
  configRevision()
  return config.promptHints !== false
}
export function leaderHints(columns) {
  const output = []
  const prefix = formatKey(bindings("leader")[0] ?? {name:"…"})
  let room=columns-prefix.length-10
  for (const [id,label] of [["tab.next","next tab"],["tab.prev","previous"],["session.list","sessions"],["model.list","models"],["session.find","find"],["tasks.list","tasks"]]) {
    const key=bindings(id).find(b=>b.leader)
    if (!key) continue
    const hint=formatKey(key).replace("right","→").replace("left","←")+" "+label
    if (hint.length+3<=room) {output.push(hint);room-=hint.length+3}
  }
  return output.join("   ")
}

// ---------------------------------------------------------------------------
// Commands & layered dispatch
// ---------------------------------------------------------------------------


























const layers          = []
const [leaderActive, setLeaderActive] = createSignal(false)
export { leaderActive }
let leaderTimer

/** Register a key layer outside a component (plugins); returns the disposer. */
export function addLayer(layer       ) {
  layers.push(layer)
  return () => {
    const index = layers.indexOf(layer)
    if (index >= 0) layers.splice(index, 1)
  }
}

export function useLayer(layer       ) {
  onCleanup(addLayer(layer))
}

export function allCommands() {
  const seen = new Set        ()
  const out            = []
  for (const layer of ordered()) {
    if (layer.modal) continue
    if (layer.enabled && !layer.enabled()) continue
    for (const command of layer.commands()) {
      if (seen.has(command.id)) continue
      seen.add(command.id)
      out.push(command)
    }
  }
  return out
}

export function runCommand(id        ) {
  const command = allCommands().find((item) => item.id === id && (!item.enabled || item.enabled()))
  if (!command) return false
  safeRun(command)
  return true
}

let commandErrorHandler
export function onCommandError(fn                                            ) {
  commandErrorHandler = fn
}

function safeRun(command         , event           ) {
  try {
    const result = command.run(event)
    if (result instanceof Promise) result.catch((error) => commandErrorHandler?.(command, error))
    return result
  } catch (error) {
    commandErrorHandler?.(command, error)
    return undefined
  }
}

function ordered() {
  return layers
    .map((layer, index) => ({ layer, index }))
    .sort((a, b) => (b.layer.priority ?? 0) - (a.layer.priority ?? 0) || b.index - a.index)
    .map((item) => item.layer)
}

function activeLayers() {
  const out          = []
  for (const layer of ordered()) {
    if (layer.enabled && !layer.enabled()) continue
    out.push(layer)
    if (layer.modal) break
  }
  return out
}

// A view that wants the keys for itself (Code Mode's terminal): it returns true when it handled a key as Clanker-Code's,
// "terminal" when the key is its own (Clanker-Code stays out), false to let Clanker-Code have it.
let keyCapture
export function setKeyCapture(fn) {
  keyCapture = fn
}

export function dispatchKey(event          ) {
  if (keyCapture) {
    const claimed = keyCapture(event)
    if (claimed === true) {
      event.preventDefault()
      return
    }
    if (claimed === "terminal") return
  }
  // Escape handling differs between terminals; keep a trace to diagnose double-fires.
  if (event.name === "escape")
    log("key escape", JSON.stringify({ seq: event.sequence, raw: (event       ).raw, type: (event       ).eventType, repeated: (event       ).repeated, source: (event       ).source }))
  const leader = leaderActive()
  if (leader) {
    clearTimeout(leaderTimer)
    setLeaderActive(false)
  }
  for (const layer of activeLayers()) {
    if (layer.handler && !leader) {
      const handled = layer.handler(event)
      if (handled) {
        event.preventDefault()
        return
      }
    }
    for (const command of layer.commands()) {
      if (command.keybind === false) continue
      const id = command.keybind ?? command.id
      if (!matchesId(event, id, leader)) continue
      // Some predicates scan the whole transcript or read other windows
      // from disk. Only ask them about shortcuts this key can actually run.
      if (command.enabled && !command.enabled()) continue
      const result = safeRun(command, event)
      if (result === false) continue
      event.preventDefault()
      return
    }
  }
  // A leader sequence that names no command doesn't type its last key into the prompt (opencode 2.4.3).
  if (leader) {
    event.preventDefault()
    return
  }
  if (!leader && matchesId(event, "leader")) {
    event.preventDefault()
    setLeaderActive(true)
    leaderTimer = setTimeout(() => setLeaderActive(false), 3000)
  }
}
