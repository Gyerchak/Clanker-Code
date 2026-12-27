import { TextAttributes } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { For } from "solid-js"
import { theme } from "../context/theme"
import { APP_NAME } from "../context/version"

// Four terminal rows, two text runs per row. Keep the wordmark centered
// inside the space left by the two sidebars.
import { dockedSidebarWidth } from "../context/app"

const glyphs = {
  C:["▄▀▀▀","█   ","█   ","▀▄▄▄"],
  L:["█   ","█   ","█   ","▀▄▄▄"],
  A:["▄▀▀▄","█  █","█▀▀█","█  █"],
  N:["█  █","█▄ █","█ ▀█","█  █"],
  K:["█  █","█▄▀ ","█▀▄ ","█  █"],
  E:["█▀▀▀","█▄▄ ","█   ","▀▄▄▄"],
  R:["█▀▀▄","█▄▄▀","█ ▀▄","█  █"],
  O:["▄▀▀▄","█  █","█  █","▀▄▄▀"],
  D:["█▀▀▄","█  █","█  █","█▄▄▀"],
  "-":["   ","   ","▀▀▀","   "],
}
const word = (label,row) => Array.from(label,c=>glyphs[c][row]).join(" ")
const rows = Array.from({length:4},(_,i)=>[word("CLANKER-",i),word("CODE",i)])
const compact = [" ▄▀▀▀ ▄▀▀▀", " █    █   ", " ▀▄▄▄ ▀▄▄▄"]

export function Logo() {
  const size = useTerminalDimensions()
  const space = () => size().width - dockedSidebarWidth(size().width) - 6
  return <box alignItems="center">
    {size().height < 14 || space() < 18 ?
      <text fg={theme.primary} attributes={TextAttributes.BOLD}>{APP_NAME}</text>
    : space() < 60 ?
      <>
        <For each={compact}>{row=><text fg={theme.primary} selectable={false}>{row}</text>}</For>
        <text fg={theme.text} attributes={TextAttributes.BOLD} selectable={false}>{APP_NAME}</text>
      </>
    : <For each={rows}>{row=>
        <box flexDirection="row" gap={1} height={1}>
          <text fg={theme.primary} selectable={false}>{row[0]}</text>
          <text fg={theme.text} attributes={TextAttributes.BOLD} selectable={false}>{row[1]}</text>
        </box>
      }</For>}
  </box>
}
