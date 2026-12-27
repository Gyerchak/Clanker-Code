import { TextAttributes } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { createMemo, For, Show } from "solid-js"
import { theme, tint } from "../context/theme"
import { dockedSidebarWidth } from "../context/app"
import { compactWordmark, markWidth, wordmark } from "../../web/wordmark.js"

function Lettering(props) {
  const ink = () => props.bright ? theme.text : theme.textMuted
  const shade = createMemo(() => tint(theme.background, ink(), .25))
  // Keep each uninterrupted run in one span so resizing costs a few text
  // nodes per row instead of a separate layout box for every character.
  const runs = () => props.line.match(/_+|\^+|~+|[^_^~]+/g)
  return <text fg={ink()} attributes={props.bright ? TextAttributes.BOLD : undefined} selectable={false} wrapMode="none">
    <For each={runs()}>{run => {
      if (run[0] === "~") return <span style={{fg:shade()}}>{"▀".repeat(run.length)}</span>
      if (run[0] === "_" || run[0] === "^")
        return <span style={{bg:shade()}}>{(run[0] === "_" ? " " : "▀").repeat(run.length)}</span>
      return run
    }}</For>
  </text>
}

export function Logo() {
  const size = useTerminalDimensions()
  const space = () => size().width - dockedSidebarWidth(size().width) - (size().width < 44 ? 2 : 4)
  const rows = createMemo(() => space() >= markWidth(wordmark) ? wordmark : compactWordmark)
  const fits = () => space() >= markWidth(rows())
  const split = () => !fits() && space() >= rows()[0][0].length && size().height >= 23
  return <Show when={size().height >= 17 && (fits() || split())} fallback={
    <text attributes={TextAttributes.BOLD} fg={theme.text} selectable={false} wrapMode="none">
      <span style={{fg:theme.textMuted}}>Clanker</span>Code
    </text>
  }>
    <box alignItems="center">
      <Show when={split()} fallback={
        <For each={rows()}>{row =>
          <box flexDirection="row" gap={1} height={1}>
            <Lettering line={row[0]} />
            <Lettering line={row[1]} bright />
          </box>
        }</For>
      }>
        <For each={rows()}>{row => <Lettering line={row[0]} />}</For>
        <For each={rows()}>{row => <Lettering line={row[1]} bright />}</For>
      </Show>
    </box>
  </Show>
}
