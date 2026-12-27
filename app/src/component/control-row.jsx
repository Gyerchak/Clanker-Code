import { useTerminalDimensions } from "@opentui/solid"
import { createMemo, createSignal } from "solid-js"
import { commandHelp } from "./hover-help"
import { sidebarLayout } from "../context/app"
import { runCommand } from "../context/keymap"
import { theme } from "../context/theme"

/** The sidebar uses the same click, right click and Ctrl+click commands as the web controls. */
export function PlanRow(props) {
  const dimensions = useTerminalDimensions()
  const [hover, setHover] = createSignal(false)
  const width = () => sidebarLayout(dimensions().width).content - 4
  const label = createMemo(() => {
    const full = props.label + (props.extra ?? "")
    if (full.length <= width()) return full
    if (props.shortLabel) return props.shortLabel
    return props.label
  })
  return (
    <box
      flexShrink={0}
      paddingLeft={1}
      backgroundColor={hover() || props.highlight ? theme.backgroundElement : theme.backgroundPanel}
      ref={commandHelp(() => props.click ?? props.right, () => props.action ?? props.label,
        () => props.hint && props.hint !== props.action ? props.hint : undefined)}
      onMouseOver={() => setHover(true)}
      onMouseOut={() => setHover(false)}
      onMouseUp={(event) => {
        if (event.button !== 0 && event.button !== 2) return
        const command = event.button === 2 ? props.right : event.modifiers?.ctrl && props.ctrl ? props.ctrl : props.click
        if (command) runCommand(command)
      }}
    >
      <text fg={props.on || hover() ? theme.text : theme.textMuted} wrapMode="none" truncate>
        <span style={{ fg: props.on ? (props.color ?? theme.warning) : hover() || props.accent ? theme.primary : theme.textMuted }}>{props.icon}</span>
        {"  " + label()}
      </text>
    </box>
  )
}
