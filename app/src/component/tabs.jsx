import { commandHelp, helpRef } from "./hover-help"
import { TextAttributes } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { createMemo, createSignal, For, Show } from "solid-js"
import { runCommand, shortcut, shortcutHints } from "../context/keymap"
import { active, canReopenTab, closeTab, focusTab, moveTabTo, tabCloseWarning, tabs } from "../context/tabs"
import { dialog, DialogConfirm } from "../ui/dialog"
import { toast } from "../ui/toast"
import { tabOffset } from "../context/windows"
import { theme, agentColor } from "../context/theme"
import { agentIndex } from "../context/session"
import { sidebarShown, toggleSidebarSide } from "../context/app"
import { Spinner } from "./spinner"
import { MAX_TITLE, tabLayout } from "./tab-layout.js"

function label(session         ) {
  const title = session.store.title?.replace(/\s+/g, " ").trim() || (session.store.messages.length ? "Session" : "New session")
  return title.length > MAX_TITLE ? title.slice(0, MAX_TITLE - 1) + "…" : title
}

export const tabBarVisible = () => true

export function requestTabClose(session) {
  const message = tabCloseWarning(session)
  if (!message) return closeTab(session)
  dialog.replace(() => (
    <DialogConfirm defaultCancel title={"Close tab · " + label(session)} message={message} onConfirm={() => {
      dialog.clear()
      const reopenable = canReopenTab(session)
      if (closeTab(session, { confirmed: true }) && reopenable) {
        toast.show({ variant: "info", message: "Tab closed. Restore this chat with /reopen" + (shortcutHints() ? " (" + shortcut("tab.reopen") + ")." : "."), duration: 6000 })
      }
    }}/>
  ))
}

function TabOverflow(props) {
  let pressed = false
  return (
    <box flexShrink={0} paddingLeft={props.side === "left" ? 1 : 0} paddingRight={props.side === "right" ? 1 : 0}
      ref={helpRef(() => `${props.count} hidden ${props.count === 1 ? "tab" : "tabs"} to the ${props.side}`, () => `Click to switch to the nearest hidden tab on the ${props.side}.`)}
      onMouseDown={event => { pressed = event.button === 0 }}
      onMouseOut={() => { pressed = false }}
      onMouseUp={event => {
        const click = pressed && event.button === 0
        pressed = false
        const tab = props.tab
        if (click && tab) focusTab(tab)
      }}>
      <text selectable={false} fg={theme.textMuted} wrapMode="none">
        {props.side === "left" ? `<+${props.count}` : `+${props.count}>`}
      </text>
    </box>
  )
}

/** One-row tab strip: open sessions, plus buttons for a new tab and the session list. */
export function TabBar() {
  const dimensions = useTerminalDimensions()
  const [hover, setHover] = createSignal        ()
  let events = 0
  let lastOver = 0
  // Dragging a tab works like grabbing a browser tab: the grabbed cell stays under the pointer (the tab floats along
  // the strip, its place shown as an empty slot), neighbours give way once its middle passes theirs, and moving off
  // the strip vertically doesn't drop it.
  const boxes = new Map()
  let bar
  const [dragging, setDragging] = createSignal()
  const [floatX, setFloatX] = createSignal()
  let dragged = false
  let pressedClose
  let grabOffset = 0
  let downX = 0
  const floatLeft = (session, x) => {
    const box = boxes.get(session)
    const width = box?.width ?? MAX_TITLE
    // It slides within the tabs, as in a browser: from the first tab's start to the last one's end.
    const places = visible().map((item) => boxes.get(item)).filter((place) => place && !place.isDestroyed)
    const min = places.length ? Math.min(...places.map((place) => place.x)) : (bar?.x ?? 0) + 1
    const max = places.length ? Math.max(...places.map((place) => place.x + place.width)) - width : (bar?.x ?? 0) + (bar?.width ?? dimensions().width) - width - 1
    return Math.max(min, Math.min(Math.max(min, max), x - grabOffset))
  }
  const dragOver = (session, event) => {
    if (dragging() !== session) return
    if (!dragged && event.x === downX) return
    dragged = true
    setFloatX(event.x)
    const box = boxes.get(session)
    if (!box || box.isDestroyed) return
    const middle = floatLeft(session, event.x) + box.width / 2
    const from = tabs().indexOf(session)
    // The farthest neighbour whose middle the floating tab has passed: take its place.
    let target = from
    for (const other of visible()) {
      const place = boxes.get(other)
      if (other === session || !place || place.isDestroyed) continue
      const to = tabs().indexOf(other)
      if (to < 0) continue
      const center = place.x + place.width / 2
      if (to > from && middle > center && to > target) target = to
      if (to < from && middle < center && (target === from || to < target)) target = to
    }
    if (target !== from) moveTabTo(session, target)
  }
  // A tab dragged well below the strip and let go there leaves for a window of its own (as in a browser).
  let pulled
  const drop = (event) => {
    const held = dragging()
    if (held && dragged && typeof event?.y === "number" && event.y - (bar?.y ?? 0) >= 4) pulled = held
    setDragging(undefined)
    setFloatX(undefined)
  }
  // Budget the row padding and the three action buttons, including a wide Sessions icon.
  const showNames = () => dimensions().width >= 70
  const actionsWidth = () => showNames() ? 30 : 12
  const nextHint = () => hover() === "sidebars" ? "Left click · Session   Right click · Workspace  " : ""
  const layout = createMemo(() => {
    const list = tabs()
    const held = floatX() !== undefined ? list.indexOf(dragging()) : -1
    return tabLayout(list.length, list.indexOf(active()), dimensions().width - actionsWidth(), tabOffset(), held)
  })
  const visible = createMemo(() => tabs().slice(layout().start, layout().end))
  const hiddenRight = () => tabs().length - layout().end
  return (
    <box ref={(r) => (bar = r)} height={1} flexShrink={0} flexDirection="row" backgroundColor={theme.backgroundPanel} paddingLeft={1} paddingRight={1}>
      <Show when={layout().start > 0}>
        <TabOverflow side="left" count={layout().start} tab={tabs()[layout().start - 1]} />
      </Show>
      <For each={visible()}>
        {(session) => {
          // Numbers go on from the windows opened before this one (1 2 there, 3 4 5 here).
          const index = () => tabs().indexOf(session) + 1 + tabOffset()
          const focused = () => active() === session
          const modeInk = createMemo(() => focused() ? agentColor(agentIndex(session.currentAgent().id)) : theme.textMuted)
          const running = () => session.store.status === "running" || session.store.booting
          const hovered = () => hover() === session.key
          // Children report "over" too: leaving the tab box for its own ✕ must not count as leaving the tab.
          const over = () => {
            lastOver = ++events
            setHover(session.key)
          }
          const attention = () => session.store.permissions.length > 0 || session.store.questions.length > 0 || session.store.unseen === "attention"
          // While it floats, the tab's own place in the strip is an empty slot of the same width.
          const slot = () => dragging() === session && floatX() !== undefined
          const ink = (color) => (slot() ? theme.background : color)
          return (
            <box
              flexDirection="row"
              flexShrink={0}
              paddingLeft={1}
              paddingRight={1}
              gap={1}
              backgroundColor={slot() ? theme.background : dragging() === session ? theme.backgroundElement : focused() ? theme.backgroundElement : undefined}
              ref={(r) => {
                boxes.set(session, r)
                helpRef(() => "Session tab " + index(), "Click to switch to this conversation. Drag to reorder the tabs.")(r)
              }}
              onMouseDown={(event) => {
                pressedClose = undefined
                dragged = false
                setFloatX(undefined)
                downX = event.x
                grabOffset = event.x - (boxes.get(session)?.x ?? event.x)
                setDragging(session)
              }}
              onMouseDrag={(event) => dragOver(session, event)}
              onMouseDragEnd={drop}
              onMouseOver={over}
              onMouseOut={() => {
                // Out of the box then over one of its children arrives as out → over: wait a tick before collapsing.
                const seq = ++events
                setTimeout(() => lastOver < seq && hover() === session.key && setHover(undefined), 40)
              }}
              onMouseUp={() => {
                if (pulled) {
                  const tab = pulled
                  pulled = undefined
                  dragged = false
                  if (!tab.disposed) {
                    focusTab(tab)
                    runCommand("tab.detach")
                  }
                  return
                }
                const held = dragging()
                drop()
                // Released on another tab: the held tab goes there (and stays the one in front).
                if (held && held !== session && !held.disposed) {
                  moveTabTo(held, tabs().indexOf(session))
                  focusTab(held)
                  return
                }
                focusTab(held && dragged ? held : session)
              }}
            >
              <text selectable={false} fg={ink(modeInk())}>{index()}</text>
              <Show
                when={running()}
                fallback={
                  <Show when={attention() || session.store.unseen === "done"}>
                    <text selectable={false} fg={ink(attention() ? theme.warning : theme.success)}>●</text>
                  </Show>
                }
              >
                <Spinner color={ink(attention() ? theme.warning : theme.textMuted)} />
              </Show>
              <Show when={layout().titleWidth > 0}>
                <text selectable={false} fg={ink(modeInk())} attributes={focused() ? TextAttributes.BOLD : undefined} maxWidth={layout().titleWidth} wrapMode="none" truncate>
                  {label(session)}
                </text>
              </Show>
              {/* The ✕ cell always exists, so moving onto it never collapses the tab under the pointer. */}
              <text
                ref={helpRef("Close tab", "Close this tab and keep its conversation in the session list. Running work or a draft may need confirmation.")}
                fg={ink(hovered() ? theme.error : theme.textMuted)}
                onMouseOver={over}
                onMouseDown={(event) => {
                  event.stopPropagation()
                  pressedClose = event.button === 0 ? session : undefined
                }}
                onMouseOut={() => { pressedClose = undefined }}
                onMouseUp={(event                             ) => {
                  event.stopPropagation()
                  const click = pressedClose === session && event.button === 0
                  pressedClose = undefined
                  dragged = false
                  drop()
                  if (click) requestTabClose(session)
                }}
              >
                {hovered() || focused() ? "✕" : " "}
              </text>
            </box>
          )
        }}
      </For>
      {/* The grabbed tab, drawn where the pointer holds it. */}
      <Show when={dragging() && floatX() !== undefined && visible().includes(dragging())}>
        <box
          position="absolute"
          zIndex={20}
          top={0}
          left={floatLeft(dragging(), floatX()) - (bar?.x ?? 0)}
          width={boxes.get(dragging())?.width}
          height={1}
          flexDirection="row"
          paddingLeft={1}
          paddingRight={1}
          gap={1}
          backgroundColor={theme.backgroundElement}
        >
          <text selectable={false} fg={theme.primary}>{tabs().indexOf(dragging()) + 1 + tabOffset() <= 9 ? tabs().indexOf(dragging()) + 1 + tabOffset() : "·"}</text>
          <text selectable={false} fg={theme.text} attributes={TextAttributes.BOLD} wrapMode="none" truncate>
            {label(dragging())}
          </text>
          <text selectable={false} fg={theme.textMuted}>{" "}</text>
        </box>
      </Show>
      <Show when={hiddenRight() > 0}>
        <TabOverflow side="right" count={hiddenRight()} tab={tabs()[layout().end]} />
      </Show>
      <box
        ref={helpRef("New tab", "Start a new conversation in this workspace without closing the current one.")}
        paddingLeft={1}
        paddingRight={1}
        backgroundColor={hover() === "+" ? theme.backgroundElement : undefined}
        onMouseOver={() => setHover("+")}
        onMouseOut={() => setHover(undefined)}
        onMouseUp={() => runCommand("tab.new")}
      >
        <text selectable={false} fg={theme.textMuted}>+</text>
      </box>
      <box flexGrow={1} />
      <Show when={nextHint() && dimensions().width >= 110 && layout().remaining >= nextHint().length}>
        <text selectable={false} fg={theme.textMuted}>{nextHint()}</text>
      </Show>
      <box
        ref={helpRef("Sidebars", "Click to toggle the left sidebar, or right-click to toggle the right sidebar.")}
        flexShrink={0}
        paddingLeft={1}
        paddingRight={1}
        backgroundColor={hover() === "sidebars" ? theme.backgroundElement : undefined}
        onMouseOver={() => setHover("sidebars")}
        onMouseOut={() => setHover(undefined)}
        onMouseUp={event => {
          if (event.button === 0 || event.button === 2) toggleSidebarSide(dimensions().width, event.button === 0 ? "left" : "right")
        }}
      >
        <text selectable={false} fg={sidebarShown(dimensions().width) ? theme.primary : theme.textMuted}>
          {showNames() ? "◫ Sidebars" : "◫"}
        </text>
      </box>
      <box
        ref={commandHelp("session.list", "Sessions")}
        paddingLeft={1}
        paddingRight={1}
        backgroundColor={hover() === "sessions" ? theme.backgroundElement : undefined}
        onMouseOver={() => setHover("sessions")}
        onMouseOut={() => setHover(undefined)}
        onMouseUp={() => runCommand("session.list")}
      >
        <text selectable={false} fg={theme.text}>
          {showNames() ? "≡ Sessions" : "≡"}
        </text>
      </box>
    </box>
  )
}
