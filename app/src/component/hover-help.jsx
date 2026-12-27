import { Renderable, TextAttributes } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js"
import { allCommands } from "../context/keymap"
import { featureNote } from "../context/featureguide"
import { createDwell, hoverTarget, registerHoverHelp, wrapHelp } from "../context/dwell.js"
import { theme } from "../context/theme"
import { dialog } from "../ui/dialog"

export function helpRef(short, detail) {
  return node => registerHoverHelp(node, () => ({
    short: typeof short === "function" ? short() : short,
    detail: typeof detail === "function" ? detail() : detail,
  }))
}

export function commandHelp(id, short, detail) {
  return node => registerHoverHelp(node, () => {
    const key = typeof id === "function" ? id() : id
    const command = allCommands().find(item => item.id === key)
    return {
      short: (typeof short === "function" ? short() : short) ?? command?.title,
      detail: (typeof detail === "function" ? detail() : detail) ?? featureNote(command?.slash) ?? command?.description ??
        (command?.slash ? "Click here, or type /" + command.slash + " in the prompt." : undefined),
    }
  })
}

export function useHoverHelp(renderer, context) {
  const [hint, show] = createSignal()
  const tracker = createDwell({
    show,
    current: ({ x, y, owner }) => !dialog.open && !owner.isDestroyed &&
      hoverTarget(Renderable.renderablesByNumber.get(renderer.hitTest(x, y))) === owner,
  })
  createEffect(() => {
    context()
    dialog.open
    tracker.clear()
  })
  renderer.on("blur", tracker.clear)
  renderer.on("resize", tracker.clear)
  onCleanup(() => {
    tracker.clear()
    renderer.off("blur", tracker.clear)
    renderer.off("resize", tracker.clear)
  })
  const pointer = event => {
    if (dialog.open || !(event.type === "move" || event.type === "over")) tracker.clear()
    else tracker.move(event.x, event.y, event.target)
  }
  return { hint, pointer, clear: tracker.clear }
}

export function HoverHelp(props) {
  const size = useTerminalDimensions()
  const layout = createMemo(() => {
    const hint = props.hint
    const width = Math.min(58, size().width - 2)
    if (!hint || width < 18 || size().height < 5) return
    const lines = wrapHelp(hint.detail, width - 2)
    const available = Math.max(size().height - hint.y - 1, hint.y) - 1
    if (available < 1) return
    const shown = lines.slice(0, available)
    if (shown.length < lines.length) shown[shown.length - 1] = shown.at(-1).slice(0, width - 3) + "…"
    const height = shown.length + 1
    return {
      ...hint, width, lines: shown,
      left: Math.max(0, Math.min(hint.x, size().width - width)),
      top: hint.y + height < size().height ? hint.y + 1 : hint.y - height,
    }
  })
  return <Show when={layout()}>{(item) =>
    <box position="absolute" left={item().left} top={item().top} width={item().width}
      backgroundColor={theme.backgroundElement} paddingLeft={1} paddingRight={1} zIndex={2000}>
      <text fg={theme.primary} attributes={TextAttributes.BOLD} wrapMode="none" truncate>{item().short}</text>
      <For each={item().lines}>{line => <text fg={theme.text} wrapMode="none" truncate>{line}</text>}</For>
    </box>
  }</Show>
}
