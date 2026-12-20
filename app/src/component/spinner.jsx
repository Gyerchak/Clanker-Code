
import { RGBA } from "@opentui/core"
import { createMemo, Index, Show } from "solid-js"
import { sharedTicker } from "../context/ticker"
import { config } from "../context/config"
import { theme } from "../context/theme"
import { createColors, createFrames } from "../ui/scanner"

export const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"]

const useSecond = sharedTicker(1000)
const useSpinner = sharedTicker(80)
const useScanner = sharedTicker(40)

// Mount only for visible, active work. A restored step may have no start time.
export function Elapsed(props) {
  const now = useSecond()
  const mounted = Date.now()
  const seconds = () => props.start ? Math.floor((Math.max(mounted, now()) - props.start) / 1000) : 0
  return (
    <Show when={seconds() > 0}>
      <text selectable={false} flexShrink={0} fg={theme.textMuted}>
        {seconds() >= 60 ? Math.floor(seconds() / 60) + "m " : ""}{seconds() % 60}s
      </text>
    </Show>
  )
}

/** Braille spinner with optional label (opencode component/spinner.tsx). */
export function Spinner(props                                          ) {
  const color = () => props.color ?? theme.textMuted
  if (config.animations === false)
    return <text selectable={false} fg={color()}>{props.children ? <>⋯ {props.children}</> : "⋯"}</text>
  const tick = useSpinner()
  return (
    <box flexDirection="row" gap={1} flexShrink={props.children ? 1 : 0}>
      <text selectable={false} flexShrink={0} fg={color()}>
        {SPINNER_FRAMES[Math.floor(tick() / 80) % SPINNER_FRAMES.length]}
      </text>
      <Show when={props.children}>
        <text selectable={false} fg={color()}>{props.children}</text>
      </Show>
    </box>
  )
}

/** Knight-rider "blocks" scanner shown in the prompt footer while a session runs. */
export function Scanner(props                 ) {
  if (config.animations === false) return <text selectable={false} fg={theme.textMuted}>[⋯]</text>
  const def = createMemo(() => {
    const options = { color: props.color, style: "blocks"         , inactiveFactor: 0.6, minAlpha: 0.3 }
    const frames = createFrames(options)
    const color = createColors(options)
    // The generator reuses one mutable RGBA for all faded cells.
    return frames.map((frame, i) => Array.from(frame, (char, j) => ({
      char, style: { fg: RGBA.clone(color(i, j, frames.length, frame.length)) },
    })))
  })
  const tick = useScanner()
  const frame = createMemo(() => def()[Math.floor(tick() / 40) % def().length])
  return (
    <text selectable={false}>
      <Index each={frame()}>{cell => <span style={cell().style}>{cell().char}</span>}</Index>
    </text>
  )
}
