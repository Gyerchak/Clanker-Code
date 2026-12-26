import { TextAttributes } from "@opentui/core"
import { createMemo, Show } from "solid-js"
import { workerTitleParts } from "../../phone/tree.js"
import { workerFields, workerHeading, workerName } from "../context/worker-columns.js"
import { theme } from "../context/theme"

// The parent row owns selection, mouse handling and the status glyph. Keep
// the same cell positions on highlight, resize and sparse status updates.
export function WorkerCells(props) {
  const grid = () => props.grid
  const header = !!props.category
  const option = props.option
  const selected = () => props.active ? theme.selectedListItemText : undefined
  const field = createMemo(() => header ? { harness:"Harness", model:"Model", variant:"Variant" } :
    workerFields(option.worker, grid()))
  const description = header ? "" : workerTitleParts(option.title)[1]
  const showDescription = () => description && (!option.footer || grid().detail > option.footer.length + Math.min(description.length, 11))
  function Cell(cell) {
    return <text width={cell.width} flexShrink={0} wrapMode="none" truncate
      fg={selected() ?? (header ? theme.accent : cell.color ?? theme.text)}
      attributes={header || (props.active && cell.bold) ? TextAttributes.BOLD : undefined}>{cell.value}</text>
  }
  return (
    <Show when={!grid().stacked} fallback={
      <box flexGrow={1} flexShrink={1} minWidth={0}>
        <text fg={selected() ?? theme.text} wrapMode="none" truncate>{option?.title}</text>
        <text fg={selected() ?? theme.secondary} wrapMode="none" truncate>{option?.worker.label}</text>
        <Show when={option?.footer}>
          <text fg={selected() ?? theme.textMuted} wrapMode="none" truncate>{option.footer}</text>
        </Show>
      </box>
    }>
      <box flexDirection="row" flexShrink={0} gap={grid().gap}>
        <Cell bold width={grid().name + (header ? 2 : 0)} value={header ? workerHeading(props.category,grid()) : workerName(option.title)} />
        <Cell width={grid().harness} value={field().harness} color={theme.textMuted} />
        <Cell width={grid().model} value={field().model} color={theme.secondary} />
        <Cell width={grid().variant} value={field().variant} color={theme.accent} />
        <Show when={!header} fallback={<Cell value="Task / activity" width={grid().detail} />}>
          <box flexDirection="row" gap={1} width={grid().detail} flexShrink={0}>
            <Show when={showDescription()}>
              <text flexGrow={1} flexShrink={1} minWidth={0} fg={selected() ?? theme.text} wrapMode="none" truncate>{description}</text>
            </Show>
            <Show when={option.footer}>
              <text flexShrink={0} maxWidth={grid().detail} fg={selected() ?? theme.textMuted} wrapMode="none" truncate>{option.footer}</text>
            </Show>
          </box>
        </Show>
      </box>
    </Show>
  )
}
