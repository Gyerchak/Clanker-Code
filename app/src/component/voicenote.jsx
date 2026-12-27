import {isRemoteLinkInput} from "../context/filelinks.js"
import {TextAttributes} from "@opentui/core"
import {createEffect, createMemo, createSignal, on, onCleanup, Show} from "solid-js"
import {theme} from "../context/theme"
import {playVoiceNote} from "../context/voicenote.js"
import {voiceNotePlayback, voiceTime, voiceWaveform} from "../context/voicenote-player.js"

export function VoiceNotePlayer(props) {
  const [state, setState] = createSignal({elapsed: 0, playing: false, failed: false})
  const [columns, setColumns] = createSignal(0)
  let track
  const player = voiceNotePlayback((file,offset,done)=>playVoiceNote(file,offset,done,props.reply), setState)
  const total = () => props.note.duration
  createEffect(on(() => [props.note.file, total()], ([file, duration]) => player.load(file, duration)))
  createEffect(on(() => state().playing, playing => {
    if (!playing) return
    const timer = setInterval(player.tick, 120)
    onCleanup(() => clearInterval(timer))
  }))
  onCleanup(player.dispose)

  const waveform = createMemo(() => voiceWaveform(props.note.peaks, columns()))
  const progress = () => Math.min(columns(), Math.floor(state().elapsed / (total() || 1) * columns()))
  const time = () => voiceTime(state().elapsed) + "/" + voiceTime(total())
  const click = action => event => {
    if (event.button !== 0 || isRemoteLinkInput()) return
    event.stopPropagation()
    action(event)
  }

  return (
    <box width="100%" maxWidth={46} height={1} flexShrink={0} flexDirection="row" gap={1} overflow="hidden">
      <text flexShrink={0} attributes={TextAttributes.BOLD} bg={theme.backgroundElement}
        fg={state().playing ? theme.secondary : theme.primary} onMouseUp={click(player.toggle)}>
        {state().playing ? " Ⅱ " : " ▶ "}
      </text>
      <Show when={state().failed} fallback={
        <box flexBasis={0} flexGrow={1} flexShrink={1} minWidth={0} height={1} ref={ref => { track = ref }}
          onSizeChange={() => setColumns(track?.width ?? 0)}
          onMouseUp={click(event => {
            if (!track?.width) return
            const column = event.x - track.screenX
            if (column >= 0 && column < track.width) player.seek((column + 0.5) / track.width * total())
          })}>
          <text width="100%" wrapMode="none" truncate>
            <span style={{fg: theme.primary}}>{waveform().slice(0, progress())}</span>
            <span style={{fg: theme.textMuted}}>{waveform().slice(progress())}</span>
          </text>
        </box>
      }>
        <text fg={theme.error} flexBasis={0} flexGrow={1} flexShrink={1} minWidth={0} wrapMode="none" truncate>Playback failed</text>
      </Show>
      <Show when={!state().failed}>
        <text fg={theme.textMuted} flexShrink={1} minWidth={0} wrapMode="none" truncate>{time()}</text>
      </Show>
      <Show when={props.onRemove}>
        <text fg={theme.error} flexShrink={0} onMouseUp={click(() => {
          player.dispose()
          props.onRemove?.()
        })}>×</text>
      </Show>
    </box>
  )
}
