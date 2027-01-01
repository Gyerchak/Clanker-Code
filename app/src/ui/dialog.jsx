import { moveChoice, orderedChoices } from "../context/choice-order.js"
import { WorkerCells } from "./worker-cells"
import { workerColumns, workerPreview } from "../context/worker-columns.js"
import { RGBA, TextAttributes,                                                } from "@opentui/core"
import { useRenderer, useTerminalDimensions } from "@opentui/solid"
import { batch, createEffect, createMemo, createSignal, For, on, onCleanup, Show } from "solid-js"
import { createStore } from "solid-js/store"
import { theme } from "../context/theme"
import { readClipboardText } from "../context/clipboard"
import { matchesId, shortcut, shortcutHints, useLayer,              } from "../context/keymap"



const [dialogStore, setDialogStore] = createStore({
  stack: []                                                          ,
  size: "medium"              ,
})

let refocus
export function setDialogRefocus(fn            ) {
  refocus = fn
}

const rememberedRows = new Map()

// The open dialog as data, for the web app: it draws the same dialog natively and acts on it through `mirrorAct`, so
// every option the terminal has is there too. Only the dialog on top is drawn, and mirrored.
const [mirrorState, setMirrorState] = createSignal()
export const dialogMirror = mirrorState
let mirrorHandlers
let mirrorOwner
// Counts the dialogs that took the mirror, so the page can tell its op was meant for an older one.
let mirrorSeq = 0
/** Runs an op on the mirrored dialog: true when done, "stale" when `args.seq` names an older dialog, "unknown" when its option is gone, false when there is no dialog. */
export function mirrorAct(op, args = {}) {
  const handler = mirrorHandlers?.[op]
  if (!handler) return false
  if (args.seq !== undefined && Number(args.seq) !== mirrorSeq) return "stale"
  const result = handler(args)
  const status = done => done === false ? "unknown" : true
  return result?.then ? result.then(status) : status(result)
}
function mirror(owner, state, handlers) {
  if (mirrorOwner !== owner) mirrorSeq++
  mirrorOwner = owner
  mirrorHandlers = handlers
  setMirrorState({ ...state, seq: mirrorSeq })
}
function unmirror(owner) {
  if (mirrorOwner !== owner) return
  mirrorOwner = undefined
  mirrorHandlers = undefined
  setMirrorState(undefined)
}
/** Reactive panels keep selection and actions in the owning terminal. */
export function mirrorPanel(read, actions) {
  const owner = {}
  createEffect(() => mirror(owner,read(),actions))
  onCleanup(() => unmirror(owner))
}

/** Read-only Clanker-Code profile previews in the web dialog stack. */
export function mirrorPreview(title, text, footer, formatted = false) {
  const owner = {}
  mirror(owner, { kind: "preview", title, text, footer, formatted }, { close: () => dialog.pop() })
  onCleanup(() => unmirror(owner))
}

/** Plain text of a label, a footer or a gutter (a string, or a drawn text element). */
function plain(value) {
  if (value === undefined || value === null || value === false) return ""
  if (typeof value === "string" || typeof value === "number") return String(value)
  // A drawn <text>: its chunks once laid out, else its text nodes (strings, or nodes with children).
  const fromNode = (node) => (typeof node === "string" ? node : Array.isArray(node?.children) ? node.children.map(fromNode).join("") : String(node?.text ?? ""))
  try {
    return (
      value.chunks?.map?.((chunk) => chunk.text).join("") ||
      (value.textNode ? fromNode(value.textNode) : "") ||
      (value.getTextChildren?.() ?? []).map(fromNode).join("") ||
      String(value.plainText ?? "")
    )
  } catch {
    return ""
  }
}

export const dialog = {
  get open() {
    return dialogStore.stack.length > 0
  },
  get depth() {
    return dialogStore.stack.length
  },
  /** The dialog on top (a new object whenever the top one changes): lets the web server notice dialogs the mirror can't read. */
  get top() {
    return dialogStore.stack.at(-1)
  },
  replace(element                   , onClose             , size             = "medium") {
    for (const item of dialogStore.stack) item.onClose?.()
    batch(() => {
      setDialogStore("size", size)
      setDialogStore("stack", [{ element, onClose }])
    })
  },
  /** On top of the open dialog; with none open, `size` sets the width (else the last dialog's width stayed). */
  push(element                   , onClose             , size             ) {
    if (!dialogStore.stack.length) setDialogStore("size", size ?? "medium")
    setDialogStore("stack", (stack) => [...stack, { element, onClose }])
  },
  pop() {
    const top = dialogStore.stack.at(-1)
    top?.onClose?.()
    setDialogStore("stack", (stack) => stack.slice(0, -1))
    if (dialogStore.stack.length === 0) {
      setDialogStore("size", "medium")
      setTimeout(() => refocus?.(), 1)
    }
  },
  clear() {
    for (const item of dialogStore.stack) item.onClose?.()
    batch(() => {
      setDialogStore("size", "medium")
      setDialogStore("stack", [])
    })
    setTimeout(() => refocus?.(), 1)
  },
  setFullscreen(value) {
    if (dialog.open) setDialogStore("stack", dialog.depth - 1, "fullscreen", value)
  },
  setSize(size            ) {
    setDialogStore("size", size)
  },
}

export function dialogWidth(size            ) {
  if (size === "xlarge") return 134
  if (size === "large") return 106
  return 60
}

export function DialogHost() {
  const dimensions = useTerminalDimensions()
  const renderer = useRenderer()
  useLayer({
    modal: true,
    priority: 100,
    enabled: () => dialog.open,
    commands: () => [
      {
        id: "dialog.close",
        title: "Close dialog",
        keybind: "dialog.close",
        palette: false,
        run: () => {
          if (renderer.getSelection()) {
            renderer.clearSelection()
            return
          }
          dialog.pop()
        },
      },
    ],
    handler: (event) => {
      if (event.name === "escape" || (event.ctrl && event.name === "c")) {
        if (renderer.getSelection()?.getSelectedText()) {
          renderer.clearSelection()
          return true
        }
        dialog.pop()
        return true
      }
      return false
    },
  })
  const full = () => dialog.top?.fullscreen
  let dismiss = false
  return (
    <Show when={dialogStore.stack.length > 0}>
      <box
        onMouseDown={() => {
          dismiss = !!renderer.getSelection()
        }}
        onMouseUp={() => {
          if (dismiss || renderer.getSelection()?.getSelectedText()) {
            dismiss = false
            return
          }
          dialog.clear()
        }}
        width={dimensions().width}
        height={dimensions().height}
        alignItems="center"
        position="absolute"
        zIndex={3000}
        paddingTop={full() ? 0 : Math.floor(dimensions().height / (dialogStore.size==="medium" ? 4 : 9))}
        left={0}
        top={0}
        backgroundColor={RGBA.fromInts(0, 0, 0, 150)}
      >
        <box
          onMouseUp={(e                             ) => {
            if (renderer.getSelection()?.getSelectedText()) return
            dismiss = false
            e.stopPropagation()
          }}
          width={full() ? dimensions().width : dialogWidth(dialogStore.size)}
          height={full() ? dimensions().height : "auto"}
          maxWidth={dimensions().width - (full() ? 0 : 2)}
          backgroundColor={theme.backgroundPanel}
          paddingTop={1}
        >
          {dialogStore.stack.at(-1) .element()}
        </box>
      </box>
    </Show>
  )
}

// ---------------------------------------------------------------------------
// DialogSelect (port of opencode's ui/dialog-select.tsx)
// ---------------------------------------------------------------------------


















function fuzzy(needle        , haystack        ) {
  const n = needle.toLowerCase()
  const h = haystack.toLowerCase()
  if (h.includes(n)) return 1000 - h.indexOf(n)
  let score = 0
  let index = 0
  for (const char of n) {
    const found = h.indexOf(char, index)
    if (found < 0) return -1
    score += found === index ? 2 : 1
    index = found + 1
  }
  return score
}

export function DialogSelect   (props











 ) {
  const dimensions = useTerminalDimensions()
  const [store, setStore] = createStore({ filter: props.initialFilter ?? "", selected: 0 })
  let input
  let scroll

  const matches = createMemo(() => {
    const needle = store.filter.trim()
    const options = props.options.filter((option) => !option.disabled)
    // With `search` the caller finds the options for the typed text itself (e.g. full-text search).
    if (!needle || props.search) return options
    return options
      .map((option) => ({ option, score: fuzzy(needle, `${option.title} ${option.description ?? ""} ${option.category ?? ""} ${option.keywords ?? ""}`) }))
      .filter((item) => item.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.option)
  })

  const filtered = createMemo(() => orderedChoices(matches(), props.order))
  const grouped = createMemo(() => {
    if (store.filter.trim() || props.flatten) return [["", filtered()]]
    const groups = new Map                           ()
    for (const option of filtered()) {
      const key = option.category ?? ""
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key) .push(option)
    }
    return [...groups.entries()]
  })
  const flat = createMemo(() => grouped().flatMap(([, options]) => options))
  const [stableRow, setStableRow] = createSignal()
  const selectedIndex = createMemo(() => {
    if (!props.stableSelection) return store.selected
    const list = flat(), key = stableRow()
    if (!key) return 0
    const exact = list.findIndex(row => row.value === key.value && row.category === key.category)
    if (exact >= 0) return exact
    const sameValue = list.findIndex(row => row.value === key.value)
    return sameValue >= 0 ? sameValue : Math.min(store.selected, Math.max(0, list.length - 1))
  })
  const selected = createMemo(() => flat()[selectedIndex()])
  function chooseIndex(index, reset = false) {
    batch(() => {
      setStore("selected", index)
      if (props.stableSelection) {
        const row = !reset && flat()[index]
        setStableRow(row ? { value: row.value, category: row.category } : undefined)
      }
    })
  }
  createEffect(() => {
    if (props.stableSelection && !stableRow() && flat().length) chooseIndex(0)
  })
  // One shared grid for running and completed workers. The status glyph and
  // its gap take two cells after the scrollbox and row padding.
  const workerGrid = createMemo(() => props.workList && workerColumns(
    Math.min(dimensions().width - 2, dialogWidth(dialogStore.size)) - 10, flat()))
  const height = createMemo(() => {
    const cap = Math.max(3, Math.floor(dimensions().height * (dialogStore.size === "medium" ? 0.53 : 0.72)) - 6)
    if (!props.workList) return cap
    // Keep the selected task preview directly under short result lists.
    let lines = 0
    const stacked = workerGrid()?.stacked
    for (const [heading, rows] of grouped()) {
      if (heading) lines += lines ? 2 : 1
      for (const row of rows) lines += stacked && row.worker ? (row.footer ? 3 : 2) : 1
    }
    return Math.max(1, Math.min(cap, lines))
  })

  createEffect(
    on(
      () => store.filter,
      () => chooseIndex(0, true),
      { defer: true },
    ),
  )
  // Rows that come or go (a switch flipped, a row hidden) don't move the cursor to another row: it stays on the same
  // value. (It used to stay on the same index, where the next row then was — a second Enter hit that one.)
  let cursorValue
  createEffect(() => {
    if (!props.stableSelection) cursorValue = flat()[store.selected]?.value ?? cursorValue
  })
  createEffect(
    on(
      flat,
      (list) => {
        if (props.stableSelection) {
          scroll?.afterLayout(scrollToSelected)
          return
        }
        if (store.filter.trim() || cursorValue === undefined) return
        const index = list.findIndex((option) => option.value === cursorValue)
        if (index >= 0 && index !== store.selected) setStore("selected", index)
        else if (index < 0 && store.selected >= list.length) setStore("selected", Math.max(0, list.length - 1))
      },
      { defer: true },
    ),
  )
  // `tabs` / `tab` / `onTab`: pages of one dialog (tab and shift+tab, or a click on a name); a new page starts at its top.
  createEffect(
    on(
      () => props.tab,
      () => {
        chooseIndex(0, true)
        scroll?.scrollTo?.(0)
      },
      { defer: true },
    ),
  )
  const switchTab = (delta) => {
    const list = props.tabs ?? []
    const index = list.findIndex((item) => item.key === props.tab)
    const next = list[(index + delta + list.length) % list.length]
    if (next) props.onTab?.(next.key)
  }

  // Group headings occupy rows too. Let the scrollbox lay them out before
  // measuring the restored cursor, including when a nested dialog closes.
  function restoreSelection(value) {
    const index = flat().findIndex(option => option.value === value)
    if (index < 0) return
    chooseIndex(index)
    scroll?.afterLayout(scrollToSelected)
  }

  // `memoryKey`: come back to the row that was selected when this dialog was last left (a dialog under a pushed one
  // is drawn again when that one closes).
  if (props.memoryKey) {
    const remembered = rememberedRows.get(props.memoryKey)
    if (remembered !== undefined)
      queueMicrotask(() => restoreSelection(remembered))
    createEffect(() => {
      const value = selected()?.value
      if (value !== undefined) rememberedRows.set(props.memoryKey, value)
    })
  }

  // A filterable sub-dialog may have a local cursor even if the global
  // selection is empty. Restore by value after its rows are mounted.
  if (props.initialSelection !== undefined) queueMicrotask(() => restoreSelection(props.initialSelection))

  // Start on the current value.
  createEffect(
    on(
      () => props.current,
      () => {
        // `startAtTop`: the current row is marked, but the list opens at its first row (opencode 2.3's session list).
        if (props.current === undefined || props.startAtTop) return
        restoreSelection(props.current)
      },
    ),
  )

  // Ordered selections share queue-style dragging. Only visible selected rows
  // are valid endpoints, including for mirrored actions and filtered lists.
  const movable = createMemo(() => props.onOrder ? flat().filter(row => row.position).map(row => row.value) : [])
  const reorder = (from, to) => {
    if (!props.onOrder) return props.onReorder?.(from, to)
    if (from === to || !movable().includes(from) || !movable().includes(to)) return false
    const next = moveChoice(props.order, from, to)
    props.onOrder(next)
    restoreSelection(from)
    return true
  }
  const actions = createMemo(() => {
    const list = props.actions ?? []
    if (!props.onOrder || movable().length < 2) return list
    const shift = (row, delta) => reorder(row.value, movable()[movable().indexOf(row.value) + delta])
    return [
      { keybind: "ctrl+up", label: "up", orderOnly: true, run: row => shift(row, -1) },
      { keybind: "ctrl+down", label: "down", orderOnly: true, run: row => shift(row, 1) },
      ...list,
    ]
  })
  const mirrorKey = {}
  createEffect(() => {
    if (props.terminalOnly) {
      unmirror(mirrorKey)
      return
    }
    const options = flat().filter(option => !option.terminalOnly)
    const mirroredSelection = selected()?.terminalOnly ? options[0] : selected()
    const byValue = (value) => options.find((option) => String(option.value) === String(value))
    mirror(
      mirrorKey,
      {
        kind: "select",
        localOnly: !!props.localOnly,
        filterable: props.filter !== false,
        placeholder: props.placeholder,
        workList: !!props.workList,
        profilePicker: !!props.profilePicker,
        modelPicker: !!props.modelPicker,
        title: plain(props.title),
        filter: store.filter,
        tabs: props.tabs,
        tab: props.tab,
        selected: mirroredSelection?.value !== undefined ? String(mirroredSelection.value) : undefined,
        selectedCategory: props.modelPicker ? mirroredSelection?.category : undefined,
        options: options.map((option) => ({
          value: String(option.value),
          title: plain(option.title),
          worker: props.workList ? option.worker : undefined,
          family: !!option.family,
          promptInsert: option.promptInsert,
          reviewDraft: option.reviewDraft || undefined,
          description: plain(option.description),
          modelDetails: props.modelPicker ? plain(option.modelDetails) : undefined,
          explanation: props.guide ? option.explanation : undefined,
          category: option.category ?? "",
          footer: plain(option.footer),
          mark: option.position ? "≡ " + option.position : plain(option.gutter),
          draggable: props.onOrder ? !!option.position && movable().length > 1 : undefined,
          side: props.side && option.side !== false ? props.side.label : undefined,
        })),
        actions: actions().filter((action) => action.label).map((action) => ({ keybind: action.keybind, label: action.label, orderOnly: action.orderOnly, requiresSelection: action.requiresSelection })),
        rightClick: !!props.onRightClick, reorder: !!props.onReorder || !!props.onOrder,
        footer: plain(props.footer),
      },
      {
        select: ({ value, ctrl, text }) => {
          const option = byValue(value)
          if (!option) return false
          if (option.reviewDraft) {
            if (typeof text !== "string") return false
            return props.onSelect({ ...option, text })
          }
          if (ctrl && props.onCtrlClick) return props.onCtrlClick(option)
          if (option.promptInsert) dialog.clear()
          else choose(option)
        },
        reorder: ({ value, target }) => {
          if ((!props.onReorder && !props.onOrder) || !byValue(value) || !byValue(target)) return false
          return reorder(value, target)
        },
        right: ({ value }) => {
          const option = byValue(value)
          if (!option) return false
          props.onRightClick?.(option)
        },
        side: ({ value }) => {
          const option = byValue(value)
          if (!option) return false
          props.side?.run(option)
        },
        action: ({ value, keybind }) => {
          const option = byValue(value)
          const action = actions().find((item) => item.keybind === keybind)
          if (!action || (!option && action.requiresSelection !== false)) return false
          action.run(option)
        },
        tab: ({ key }) => props.onTab?.(key),
        filter: ({ text }) => {
          const value = String(text ?? "")
          // Show it in the terminal's own input too (setting it fires onInput, which does the rest).
          if (input && !input.isDestroyed) input.value = value
          if (store.filter === value) return
          setStore("filter", value)
          props.search?.(value)
          props.onFilter?.(value)
        },
        close: () => props.onDismiss ? props.onDismiss() : dialog.pop(),
      },
    )
  })
  onCleanup(() => unmirror(mirrorKey))

  function move(delta        ) {
    const count = flat().length
    if (!count) return
    const next = (selectedIndex() + delta + count) % count
    chooseIndex(next)
    const option = flat()[next]
    if (option) props.onMove?.(option)
    scrollToSelected()
  }

  function scrollToSelected() {
    if (!scroll) return
    const option = selected()
    if (!option) return
    const target = scroll.getChildren().find((child) => child.id === optionId(option))
    if (!target) return
    const top = target.y - scroll.y
    if (top < 0) scroll.scrollBy(top)
    else if (top + target.height > scroll.height) scroll.scrollBy(top + target.height - scroll.height)
  }

  const optionId = (option                 ) => `dialog-option-${flat().indexOf(option)}`

  // Dragging a row onto another (`onReorder`): rows are one line each, so the pointer's line names the row.
  let dragValue
  let dragMoved = false
  let sidePressed
  const rowAt = (y) => {
    const child = scroll?.getChildren().find((item) => item.id?.startsWith("dialog-option-") && item.y === y)
    return child ? flat()[Number(child.id.slice(14))] : undefined
  }
  const dragTo = (event) => {
    if (!props.onReorder || dragValue === undefined) return
    const over = rowAt(event.y)
    if (!over || over.value === dragValue) return
    if (props.onReorder(dragValue, over.value) !== false) dragMoved = true
  }

  function choose(option                  ) {
    if (!option) return
    if (dragMoved) return void (dragMoved = false)
    option.onSelect?.()
    props.onSelect?.(option)
  }

  useLayer({
    priority: 101,
    commands: () => [],
    handler: (event) => {
      // Actions first: one may use a modified arrow key (ctrl+up moves a favourite).
      const tried = new Set()
      for (const action of actions()) {
        if (action.keybind.includes("+") && keyMatches(event, action.keybind)) {
          tried.add(action)
          const option = selected()
          // An action with nothing to do here (it returns false) lets the key through: ctrl+v still pastes.
          if ((option || action.requiresSelection === false) && action.run(option) !== false) return true
        }
      }
      if (props.tabs?.length && event.name === "tab") {
        switchTab(event.shift ? -1 : 1)
        return true
      }
      if (matchesId(event, "dialog.select.prev")) {
        move(-1)
        return true
      }
      if (matchesId(event, "dialog.select.next")) {
        move(1)
        return true
      }
      if (matchesId(event, "dialog.select.page_up")) {
        move(-10)
        return true
      }
      if (matchesId(event, "dialog.select.page_down")) {
        move(10)
        return true
      }
      if (event.name === "return") {
        choose(selected())
        return true
      }
      for (const action of actions()) {
        // Already run (or skipped) in the first loop: not twice for one key.
        if (tried.has(action)) continue
        if (matchesId(event, action.keybind) || keyMatches(event, action.keybind)) {
          const option = selected()
          if ((option || action.requiresSelection === false) && action.run(option) !== false) return true
        }
      }
      return false
    },
  })

  return (
    <box gap={1} paddingBottom={1}>
      <box paddingLeft={4} paddingRight={4}>
        <box flexDirection={props.modelPicker && dimensions().width < 72 ? "column" : "row"} justifyContent="space-between">
          <text fg={theme.text} attributes={TextAttributes.BOLD}>
            {props.title}
          </text>
          <box flexDirection="row" flexWrap={props.modelPicker ? "wrap" : undefined} gap={2}>
            <For each={actions().filter(action => action.header)}>
              {action => <text fg={theme.primary} onMouseUp={() => action.run(selected())}>
                {action.label}<Show when={shortcutHints()}><span style={{ fg: theme.textMuted }}> {action.keybind}</span></Show>
              </text>}
            </For>
            <text fg={theme.textMuted} onMouseUp={() => props.onDismiss ? props.onDismiss() : dialog.pop()}>{shortcutHints() ? "esc" : "×"}</text>
          </box>
        </box>
        <Show when={props.tabs?.length}>
          {/* Many tabs (Access: every provider and harness) wrap onto more lines instead of running into each other. */}
          <box flexDirection="row" flexWrap="wrap" columnGap={3} paddingTop={1}>
            <For each={props.tabs}>
              {(item) => (
                <text
                  wrapMode="none"
                  flexShrink={0}
                  fg={item.key === props.tab ? theme.primary : theme.textMuted}
                  attributes={item.key === props.tab ? TextAttributes.BOLD | TextAttributes.UNDERLINE : 0}
                  onMouseUp={() => props.onTab?.(item.key)}
                >
                  {item.title}
                </text>
              )}
            </For>
            <text fg={theme.textMuted} wrapMode="none" truncate flexShrink={1}>
              tab: switch
            </text>
          </box>
        </Show>
        <Show when={props.filter !== false}>
          <box paddingTop={1}>
            <input
              onInput={(value        ) => {
                batch(() => {
                  setStore("filter", value)
                  props.search?.(value)
                  props.onFilter?.(value)
                })
              }}
              focusedBackgroundColor={theme.backgroundPanel}
              cursorColor={theme.primary}
              focusedTextColor={theme.primary}
              textColor={theme.text}
              ref={(r                 ) => {
                input = r
                if (props.initialFilter) input.value = props.initialFilter
                setTimeout(() => {
                  if (input && !input.isDestroyed) input.focus()
                }, 1)
              }}
              placeholder={props.placeholder ?? "Search"}
              placeholderColor={theme.textMuted}
            />
          </box>
        </Show>
      </box>
      <Show
        when={flat().length > 0}
        fallback={
          <box paddingLeft={4} paddingRight={4}>
            <text fg={theme.textMuted}>{store.filter ? "No results found" : (props.emptyText ?? "No items available")}</text>
          </box>
        }
      >
        <scrollbox
          paddingLeft={1}
          paddingRight={1}
          scrollbarOptions={{ visible: false }}
          ref={(r                     ) => (scroll = r)}
          maxHeight={height()}
        >
          <For each={grouped()}>
            {([category, options], index) => (
              <>
                <Show when={category}>
                  <box paddingTop={index() > 0 ? 1 : 0} paddingLeft={3}>
                    <Show when={options[0]?.worker && workerGrid() && !workerGrid().stacked}
                      fallback={<text fg={theme.accent} attributes={TextAttributes.BOLD}>{category}</text>}>
                      <WorkerCells category={category} grid={workerGrid()} />
                    </Show>
                  </box>
                </Show>
                <For each={options}>
                  {(option) => {
                    const active = createMemo(() => selected() === option)
                    const current = createMemo(() => props.current !== undefined && option.value === props.current)
                    const fg = createMemo(() =>
                      active() ? theme.selectedListItemText : current() ? theme.primary : theme.text,
                    )
                    return (
                      <box
                        id={optionId(option)}
                        flexDirection="row"
                        paddingLeft={current() ? 1 : 3}
                        paddingRight={3}
                        gap={1}
                        backgroundColor={active() ? theme.primary : RGBA.fromInts(0, 0, 0, 0)}
                        onMouseMove={() => {
                          const i = flat().indexOf(option)
                          if (i >= 0 && i !== selectedIndex()) chooseIndex(i)
                        }}
                        onMouseDown={event => {
                          dragMoved = false
                          dragValue = event.button === 0 && (props.onReorder || props.onOrder) ? option.value : undefined
                        }}
                        onMouseDrag={dragTo}
                        onMouseDragEnd={event => {
                          // Commit once on release. Rebuilding the list mid-drag destroys
                          // the captured row, and OpenTUI sends mouse-up to both endpoints.
                          if (props.onOrder && dragValue !== undefined) {
                            const from = dragValue
                            dragValue = undefined
                            dragMoved = true
                            queueMicrotask(() => { dragMoved = false })
                            reorder(from, rowAt(event.y)?.value)
                          }
                          dragValue = undefined
                        }}
                        onMouseUp={(event) => {
                          if (props.onOrder && dragMoved) return
                          if (props.onOrder && dragValue !== undefined && dragValue !== option.value) {
                            const from = dragValue
                            dragValue = undefined
                            return reorder(from, option.value)
                          }
                          // Right-click: the row's own settings, where the dialog has them (or its `side` choice).
                          if (event?.button === 2 && (props.onRightClick || (props.side && option.side !== false))) {
                            dragValue = undefined
                            const i = flat().indexOf(option)
                            if (i >= 0) chooseIndex(i)
                            if (props.onRightClick) props.onRightClick(option)
                            else props.side.run(option)
                            return
                          }
                          if (event.button === 0 && event.modifiers?.ctrl && props.onCtrlClick) {
                            dragValue = undefined
                            return props.onCtrlClick(option)
                          }
                          // Released on another row: the held row moves there (drag events don't reach the rows).
                          if (props.onReorder && dragValue !== undefined && dragValue !== option.value) {
                            if (props.onReorder(dragValue, option.value) !== false) {
                              dragValue = undefined
                              return
                            }
                          }
                          dragValue = undefined
                          choose(option)
                        }}
                      >
                        <Show when={current()}>
                          <text flexShrink={0} fg={fg()}>
                            ●
                          </text>
                        </Show>
                        <Show when={option.position} fallback={<Show when={option.gutter}><box flexShrink={0}>{option.gutter}</box></Show>}>
                          <text flexShrink={0} fg={active() ? fg() : theme.primary}>≡ {option.position}</text>
                        </Show>
                        <Show when={!props.guide} fallback={
                          <box flexGrow={1} flexShrink={1} minWidth={0}>
                            <text fg={fg()} wrapMode="word"><b>{option.title}</b><span style={{fg:active()?fg():theme.textMuted}}>{option.description ? "  "+option.description : ""}</span></text>
                            <Show when={option.explanation}>
                              <text fg={active()?fg():theme.text} wrapMode="word" paddingLeft={2} paddingBottom={1}>{option.explanation}</text>
                            </Show>
                          </box>
                        }>
                        <Show when={option.worker && workerGrid()} fallback={
                          <>
                            <text
                              flexGrow={1}
                              fg={fg()}
                              attributes={active() ? TextAttributes.BOLD : undefined}
                              wrapMode="none"
                              overflow="hidden"
                            >
                              {truncate(option.title, 61)}
                              <Show when={option.description}>
                                <span style={{ fg: active() ? fg() : theme.textMuted }}>{" " + option.description}</span>
                              </Show>
                            </text>
                            <Show when={option.footer}>
                              <text flexShrink={0} fg={active() ? fg() : theme.textMuted}>
                                {option.footer}
                              </text>
                            </Show>
                          </>
                        }>
                          <WorkerCells option={option} grid={workerGrid()} active={active()} />
                        </Show>
                        {/* `side`: the same choice for something wider (e.g. every tab), clickable at the row's right. */}
                        </Show>
                        <Show when={props.side && option.side !== false}>
                          <text
                            flexShrink={0}
                            fg={active() ? fg() : theme.primary}
                            onMouseDown={event => { sidePressed = event.button === 0 && !event.modifiers?.ctrl ? option : undefined }}
                            onMouseDrag={() => { sidePressed = undefined }}
                            onMouseUp={(event) => {
                              if (props.onReorder && (event.button !== 0 || dragMoved || sidePressed !== option)) return
                              sidePressed = undefined
                              event?.stopPropagation?.()
                              dragValue = undefined
                              props.side.run(option)
                            }}
                          >
                            {`│ ${props.side.label}`}
                          </text>
                        </Show>
                      </box>
                    )
                  }}
                </For>
              </>
            )}
          </For>
        </scrollbox>
      </Show>
      <Show when={props.workList && workerPreview(selected(), workerGrid())}>
        {detail => <box paddingLeft={4} paddingRight={4} flexShrink={0}>
          <text fg={theme.text} wrapMode="word" maxHeight={2} truncate>{detail()}</text>
        </box>}
      </Show>
      <Show when={movable().length > 1}>
        <box paddingLeft={4} flexShrink={0}>
          <text fg={theme.textMuted}>Drag selected rows or use Ctrl+↑ / Ctrl+↓</text>
        </box>
      </Show>
      <Show when={props.footer || actions().length}>
        <Show when={props.modelPicker && (props.footer || selected()?.modelDetails)}>
          <box paddingRight={2} paddingLeft={4} flexShrink={0}>
            <Show when={selected()?.modelDetails}><text fg={theme.text} wrapMode="none" truncate>{selected().modelDetails}</text></Show>
            {props.footer}
          </box>
        </Show>
        <box paddingRight={2} paddingLeft={4} flexDirection="row" flexWrap={props.onOrder || props.guide || props.modelPicker ? "wrap" : undefined} columnGap={2} flexShrink={0}>
          <Show when={!props.modelPicker}>{props.footer}</Show>
          <For each={actions().filter(action => !action.header && !action.orderOnly && (!props.modelPicker || action.label))}>
            {(action) => (
              <text fg={theme.text} wrapMode={props.modelPicker ? "none" : undefined} flexShrink={props.modelPicker ? 0 : undefined} onMouseUp={event => {
                if (event.button === 0 && (selected() || action.requiresSelection === false)) action.run(selected())
              }}>
                <Show when={shortcutHints()}>{(shortcut(action.keybind) || action.keybind)+" "}</Show><span style={{ fg: theme.textMuted }}>{action.label}</span>
              </text>
            )}
          </For>
        </box>
      </Show>
    </box>
  )
}

function keyMatches(event                                                   , key        ) {
  const parts = key.split("+")
  const name = parts.pop()
  return event.name === name && !!event.ctrl === parts.includes("ctrl") && !!event.shift === parts.includes("shift")
}

export function truncate(text        , width        ) {
  if (text.length <= width) return text
  return text.slice(0, Math.max(0, width - 1)) + "…"
}

// ---------------------------------------------------------------------------
// Simple prompt & confirm dialogs
// ---------------------------------------------------------------------------

export function DialogPrompt(props                                                                                             ) {
  let input
  // Keep secrets out of the renderable, its undo history and the web snapshot.
  let secret = ""
  const mask = (value) => {
    secret = value
    input.value = "•".repeat(secret.length)
  }
  const confirm = () => props.onConfirm(props.secret ? secret : input?.value ?? "")
  const initial = props.secret ? "" : props.value ?? ""
  const mirrorKey = {}
  if (!props.terminalOnly) {
    mirror(mirrorKey, { kind: "prompt", localOnly: !!props.localOnly, title: plain(props.title), placeholder: props.placeholder ?? "", value: initial, secret: props.secret }, {
      confirm: ({ text }) => void props.onConfirm(String(text ?? "")),
      close: () => void (props.onCancel ? props.onCancel() : dialog.pop()),
    })
    onCleanup(() => unmirror(mirrorKey))
  }
  useLayer({
    priority: 101,
    commands: () => [],
    handler: (event) => {
      if (event.name === "return") {
        confirm()
        return true
      }
      if (props.secret && event.name !== "escape" && input) {
        if (event.ctrl && event.name === "v") mask(secret + (readClipboardText()?.trim() ?? ""))
        else if (event.ctrl && event.name === "u") mask("")
        else if (event.name === "backspace") mask(secret.slice(0, -1))
        else if (!event.ctrl && !event.meta && !event.super && /^[ -~]+$/.test(event.sequence ?? "")) mask(secret + event.sequence)
        return true
      }
      return false
    },
  })
  return (
    <box gap={1} paddingBottom={1} paddingLeft={4} paddingRight={4}>
      <box flexDirection="row" justifyContent="space-between">
        <text fg={theme.text} attributes={TextAttributes.BOLD}>
          {props.title}
        </text>
        <text fg={theme.textMuted} onMouseUp={() => dialog.pop()}>
          esc
        </text>
      </box>
      <input
        value={initial}
        selectable={!props.secret}
        onPaste={(event) => {
          if (!props.secret) return
          event.preventDefault()
          mask(secret + new TextDecoder().decode(event.bytes).trim())
        }}
        placeholder={props.placeholder}
        placeholderColor={theme.textMuted}
        focusedBackgroundColor={theme.backgroundPanel}
        cursorColor={theme.primary}
        focusedTextColor={theme.primary}
        textColor={theme.text}
        ref={(r                 ) => {
          input = r
          setTimeout(() => !r.isDestroyed && r.focus(), 1)
        }}
      />
      {/* opencode 2.4's prompt dialogs end with a Submit button: on the hint's own row, so nothing moves. */}
      <box flexDirection="row" justifyContent="space-between">
        <text fg={theme.text}>
          enter <span style={{ fg: theme.textMuted }}>confirm</span>
        </text>
        <box paddingLeft={1} paddingRight={1} backgroundColor={theme.primary} onMouseUp={confirm}>
          <text fg={theme.selectedListItemText}>Submit</text>
        </box>
      </box>
    </box>
  )
}

export function DialogConfirm(props                                                                                  ) {
  const [state, setState] = createStore({ selected: props.defaultCancel ? "cancel" : "confirm" })
  let pressed
  const decide = (value                      ) => {
    if (value === "confirm") props.onConfirm()
    else if (props.onCancel) props.onCancel()
    else dialog.pop()
  }
  const mirrorKey = {}
  mirror(mirrorKey, { kind: "confirm", defaultCancel: props.defaultCancel, title: plain(props.title), message: plain(props.message) }, { confirm: () => decide("confirm"), close: () => decide("cancel") })
  onCleanup(() => unmirror(mirrorKey))
  useLayer({
    priority: 101,
    commands: () => [],
    handler: (event) => {
      if (event.name === "left" || event.name === "right" || event.name === "tab") {
        setState("selected", state.selected === "confirm" ? "cancel" : "confirm")
        return true
      }
      if (event.name === "return") {
        decide(state.selected)
        return true
      }
      if (event.name === "y") {
        if (props.defaultCancel && (event.ctrl || event.meta || event.option || event.super || event.repeated)) return true
        decide("confirm")
        return true
      }
      if (event.name === "n") {
        decide("cancel")
        return true
      }
      return false
    },
  })
  return (
    <box gap={1} paddingBottom={1} paddingLeft={4} paddingRight={4}>
      <box flexDirection="row" justifyContent="space-between">
        <text fg={theme.text} attributes={TextAttributes.BOLD}>
          {props.title}
        </text>
        <text fg={theme.textMuted} onMouseUp={() => dialog.pop()}>
          esc
        </text>
      </box>
      <text fg={theme.textMuted} wrapMode="word">
        {props.message}
      </text>
      <box flexDirection="row" gap={1} justifyContent="flex-end">
        <For each={["cancel", "confirm"]         }>
          {(key) => (
            <box
              paddingLeft={1}
              paddingRight={1}
              backgroundColor={state.selected === key ? theme.primary : undefined}
              onMouseDown={event => { pressed = event.button === 0 ? key : undefined }}
              onMouseOut={() => { pressed = undefined }}
              onMouseUp={event => {
                const clicked = pressed === key && event.button === 0
                pressed = undefined
                if (!props.defaultCancel || clicked) decide(key)
              }}
            >
              <text fg={state.selected === key ? theme.selectedListItemText : theme.textMuted}>
                {key === "confirm" ? "Confirm" : "Cancel"}
              </text>
            </box>
          )}
        </For>
      </box>
    </box>
  )
}

export function DialogAlert(props                                    ) {
  return (
    <box gap={1} paddingBottom={1} paddingLeft={4} paddingRight={4}>
      <box flexDirection="row" justifyContent="space-between">
        <text fg={theme.text} attributes={TextAttributes.BOLD}>
          {props.title}
        </text>
        <text fg={theme.textMuted} onMouseUp={() => dialog.pop()}>
          esc
        </text>
      </box>
      <text fg={theme.textMuted}>{props.message}</text>
    </box>
  )
}



// An editor is local to the dialog. Saving never submits a conversation prompt.
export function DialogText(props) {
  const size = useTerminalDimensions()
  let input
  const owner = {}
  const save = () => props.onConfirm(input?.plainText ?? "")
  mirror(owner, { kind:"prompt", multiline:true, localOnly:!!props.localOnly, confirmLabel:props.confirmLabel, title:plain(props.title), placeholder:props.placeholder, value:props.value ?? "" },
    { confirm:({text}) => props.onConfirm(String(text ?? "")), close:() => dialog.pop() })
  onCleanup(() => unmirror(owner))
  useLayer({ priority:101, commands:()=>[], handler:event => {
    if (event.ctrl && (event.name==="s" || event.name==="return")) { save(); return true }
    return false
  } })
  return <box paddingLeft={3} paddingRight={3} paddingBottom={1} gap={1}>
    <text fg={theme.text}><b>{props.title}</b></text>
    <textarea initialValue={props.value ?? ""} placeholder={props.placeholder ?? "Write here…"}
      height={Math.max(3,Math.min(18,Math.floor(size().height/2)))} wrapMode="word"
      textColor={theme.text} focusedTextColor={theme.text} focusedBackgroundColor={theme.backgroundElement}
      cursorColor={theme.primary} ref={r=>{input=r;setTimeout(()=>{if(!r.isDestroyed)r.focus()},1)}} />
    <box flexDirection="row" justifyContent="space-between">
      <text fg={theme.textMuted}>Ctrl+S {props.confirmLabel ?? "save"} · Esc cancel</text>
      <box onMouseUp={save} backgroundColor={theme.primary} paddingLeft={2} paddingRight={2}>
        <text fg={theme.selectedListItemText}>{props.confirmLabel ?? "Save"}</text>
      </box>
    </box>
  </box>
}
