import { launchStudio } from "../context/nativegame.js"
import { toast } from "../ui/toast"
import { GameOffice } from "./game-office"
import { agentIdentity, compactAgentModel, liveTree } from "../../phone/tree.js"
import { defaultHistoryMinutes, historyBar, historyMinutes, historyRanges, historyRows, historyWindow } from "../../phone/workflowtime.js"
import { isWorker } from "../context/tasklist"
import { TextAttributes } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js"
import { actions } from "../context/app"
import { config, configRevision } from "../context/config"
import { idleWorkerSeats } from "../context/workerprofiles.js"
import { isRemoteLinkInput } from "../context/filelinks.js"
import { runCommand, useLayer } from "../context/keymap"
import { theme } from "../context/theme"
import { active } from "../context/tabs"
import { overview, processMap, timelineSegment, workflowHistory, workflowSnapshot } from "../context/workflow"
import { dialog, dialogWidth, truncate } from "../ui/dialog"

function duration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "—"
  const seconds = Math.floor(ms / 1000)
  if (seconds < 60) return seconds === 0 && ms > 0 ? "<1s" : seconds + "s"
  const minutes = Math.floor(seconds / 60)
  return minutes < 60 ? minutes + "m " + seconds % 60 + "s" : Math.floor(minutes / 60) + "h " + minutes % 60 + "m"
}

const state = node => node.seat ? "Idle seat" : node.running ? "Running" : node.failed ? "Failed" : node.saved ? "Saved" : "Done"
const color = node => node.kind === "history" ? theme.primary : node.running ? theme.secondary : node.failed ? theme.error : node.saved ? theme.textMuted : theme.success

function Timeline(props) {
  const segment = () => timelineSegment(props.node, props.snapshot, props.width)
  return (
    <text wrapMode="none" width={props.width} flexShrink={0} fg={theme.border}>
      <Show when={segment()} fallback={"·".repeat(props.width)}>
        {bar => <>
          {"─".repeat(bar().start)}
          <span style={{ fg: color(props.node) }}>{"━".repeat(bar().length - 1)}{props.node.running ? "▶" : "●"}</span>
          {"─".repeat(props.width - bar().start - bar().length)}
        </>}
      </Show>
    </text>
  )
}

const labels = { shell: "Shell", tool: "Tool", terminal: "Terminal", monitor: "Monitor", workflow: "Workflow", other: "Task" }

// Only the visible durations and timeline need to tick. Rebuild the tree
// when activity changes, keeping navigation stable by entry id.
function History(props) {
  const dimensions = useTerminalDimensions()
  const [now, setNow] = createSignal(Date.now())
  const [selected, select] = createSignal()
  const [live, setLive] = createSignal(false)
  const [workersOnly, setWorkersOnly] = createSignal(props.workers)
  const [expanded, setExpanded] = createSignal(new Set())
  const entries = createMemo(() => props.entries)
  const workers = createMemo(() => workflowSnapshot(entries()))
  const snapshot = createMemo(() => workersOnly() ? workers() :
    processMap(entries(), workers(), { live: live(), expanded: expanded() }))
  const rows = createMemo(() => workersOnly() && live() ? snapshot().nodes.filter(n => n.running) : snapshot().nodes)
  const tracking = createMemo(() => rows().some(node => node.running))
  createEffect(() => {
    if (!tracking()) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    onCleanup(() => clearInterval(timer))
  })
  const scale = createMemo(() => {
    const data = snapshot()
    const active = data.active || (!workersOnly() && data.counts.tasks.running)
    return active && data.startedAt ? { startedAt: data.startedAt, elapsedMs: Math.max(data.elapsedMs, now() - data.startedAt) } : data
  })
  const switchView = () => {
    setWorkersOnly(value => !value)
    select(undefined)
  }
  const current = () => rows().find(n => n.key === selected()) ?? rows().find(n => n.running) ?? rows()[0]
  const index = () => rows().indexOf(current())
  const width = () => Math.min(dimensions().width - 2, dialogWidth("xlarge")) - 6
  const modelColumn = () => width() >= 70 && workers().nodes.length ? Math.min(31, Math.floor(width() * .31)) : 0
  const chart = () => width() < 43 ? 0 : Math.min(39, Math.floor(width() * (modelColumn() ? .20 : .32)))
  const modelCell = (identity) => {
    const variant = identity && truncate(identity.variant, Math.floor(modelColumn() / 2))
    return <text width={modelColumn()} flexShrink={0} wrapMode="none" truncate fg={theme.textMuted}>
      <Show when={identity}>
        {info => <>{truncate(compactAgentModel(info().model, modelColumn() - variant.length - 3), modelColumn() - variant.length - 3)}
          <span style={{ fg: theme.accent }}>{" · " + variant}</span></>}
      </Show>
    </text>
  }
  const rowTitle = node => {
    const indent = node.branch?.length ?? Math.min(node.depth, 5) * 2 + 2
    const cells = width() - chart() - (modelColumn() ? modelColumn() + 2 : 0) - (chart() ? 12 : 10) - indent - (node.worker ? 7 : 5)
    return truncate(node.title, Math.max(6, cells))
  }
  const capacity = () => Math.max(2, Math.floor(dimensions().height * .75) - 13)
  const start = () => Math.max(0, Math.min(index() - Math.floor(capacity() / 2), rows().length - capacity()))
  const move = delta => select(rows()[Math.max(0, Math.min(rows().length - 1, index() + delta))]?.key)
  const inspect = node => {
    if (node?.kind === "history") {
      const open = new Set(expanded())
      const next = open.has(node.parent) ? node.key : rows().indexOf(node)
      if (!open.delete(node.parent)) open.add(node.parent)
      setExpanded(open)
      select(typeof next === "number" ? rows()[next]?.key : next)
      return
    }
    const entry = entries().find(e => e.key === node?.key)
    if (entry) actions.task(entry)
  }
  const elapsed = node => node?.start && (node.running || node.end) ? duration((node.running ? now() : node.end) - node.start) : "—"
  const details = () => {
    const n = current()
    if (!n) return ""
    if (n.kind === "history") return "Click or press Enter to change this branch"
    if (labels[n.kind]) {
      const owner = n.owner && workers().nodes.find(w => w.key === n.owner)
      return [labels[n.kind], owner?.title || "Main session", elapsed(n)].join("  ·  ")
    }
    return [agentIdentity(n)?.label, n.tools && n.tools + (n.tools === 1 ? " tool" : " tools"), n.shells.total + (n.shells.total === 1 ? " shell call" : " shell calls"),
      n.tokens ? n.tokens.toLocaleString() + (n.cumulative ? " tokens" : " context tokens") : "", elapsed(n)]
      .filter(Boolean).join("  ·  ")
  }
  const toggle = () => setLive(on => !on)
  useLayer({
    priority: 101, commands: () => [],
    handler: event => {
      if (event.ctrl || event.meta) return false
      if (event.name === "down" || event.name === "j") move(1)
      else if (event.name === "up" || event.name === "k") move(-1)
      else if (event.name === "pageup") move(-capacity())
      else if (event.name === "pagedown") move(capacity())
      else if (event.name === "return" || event.name === "enter") inspect(current())
      else if (event.name === "tab") props.map()
      else if (event.name === "y") props.timeline()
      else if (event.name === "l") toggle()
      else if (event.name === "w") switchView()
      else if (event.name === "t") runCommand("tasks.all")
      else return false
      return true
    },
  })
  return (
    <box paddingLeft={3} paddingRight={3} paddingBottom={1} gap={1}
      onMouseScroll={e => move(e.scroll?.direction === "up" ? -1 : 1)}>
      <box flexDirection="row" gap={2}>
        <text fg={theme.primary} attributes={TextAttributes.BOLD} flexGrow={1} wrapMode="none" truncate>⑂  {width() < 56 ? workersOnly() ? "Workers" : "History" : workersOnly() ? "Subagent workflow" : "Workflow history"}</text>
        <text fg={theme.secondary} onMouseUp={props.map}>{width() < 56 ? "Map" : props.all ? "All work map" : "Live map"}</text>
        <Show when={width() >= 51}><text fg={theme.primary} onMouseUp={props.timeline}>Timeline</text></Show>
        <text fg={theme.primary} onMouseUp={switchView}>{workersOnly() ? "History" : "Workers"}</text>
        <text fg={theme.secondary} onMouseUp={toggle}>{live() ? "● Live" : "All"}</text>
        <text fg={theme.textMuted} onMouseUp={() => dialog.pop()}>esc</text>
      </box>
      <box flexDirection="row" gap={2}>
        <text fg={theme.text} flexShrink={1} truncate wrapMode="none">
          <span style={{ fg: theme.secondary }}>Workers {snapshot().active}/{snapshot().counts.workers.total}</span>
          {"  ·  "}Peak {snapshot().peak}
          <Show when={width() >= 60 && snapshot().startedAt}>{"  ·  "}{duration(scale().elapsedMs)} span</Show>
        </text>
        <text fg={theme.primary} flexShrink={0} onMouseUp={() => runCommand("tasks.other")}>
          Tasks {snapshot().counts.tasks.running}/{snapshot().counts.tasks.total}
        </text>
      </box>
      <Show when={rows().length} fallback={
        <box padding={1} backgroundColor={theme.backgroundElement}>
          <text fg={theme.text}>{live() ? "Nothing running. Press Tab to show history." : workersOnly() ? "No subagents recorded in this session." : "No recorded work yet."}</text>
          <text fg={theme.textMuted}>Tools, processes and workers appear as they run.</text>
        </box>
      }>
        <box>
          <box flexDirection="row" gap={2}>
            <text fg={theme.textMuted} flexGrow={1} flexShrink={1} wrapMode="none" truncate>
              Main session<Show when={!modelColumn()}><span style={{ fg: theme.text }}>{"  " + props.identity.label}</span></Show>
            </text>
            <Show when={modelColumn()}>{modelCell(props.identity)}</Show>
            <Show when={chart()}><text width={chart()} fg={theme.textMuted} wrapMode="none" truncate>Start{" ".repeat(Math.max(1, chart() - 11))}Latest</text></Show>
            <text width={8} fg={theme.textMuted}>Elapsed</text>
          </box>
          <For each={rows().slice(start(), start() + capacity())}>
            {node => (
              <box flexDirection="row" gap={2} backgroundColor={current()?.key === node.key ? theme.backgroundElement : undefined}
                onMouseUp={e => { if (e.button === 0) inspect(node); else if (e.button === 2) props.preview?.(node) }}>
                <text fg={current()?.key === node.key ? theme.text : theme.textMuted} flexGrow={1} flexShrink={1} truncate wrapMode="none">
                  <span style={{ fg: theme.primary }}>{current()?.key === node.key ? "› " : "  "}</span>
                  <span style={{ fg: theme.textMuted }}>{node.branch ?? "  ".repeat(Math.min(node.depth, 5)) + (node.last ? "└─" : "├─")} </span>
                  <span style={{ fg: color(node) }}>{node.kind === "history" ? "…" : node.running ? "●" : node.failed ? "×" : node.saved ? "◇" : "✓"}</span>
                  <span style={{ fg: node.worker ? theme.primary : theme.text }}>{node.worker ? " ◆ " : " "}</span>{rowTitle(node)}
                </text>
                <Show when={modelColumn()}>{modelCell(agentIdentity(node))}</Show>
                <Show when={chart()}><Timeline node={node} snapshot={scale()} width={chart()} /></Show>
                <text width={8} fg={color(node)} truncate wrapMode="none">{elapsed(node)}</text>
              </box>
            )}
          </For>
        </box>
        <box backgroundColor={theme.backgroundElement} paddingLeft={1} paddingRight={1} onMouseUp={() => inspect(current())}>
          <text fg={theme.text} wrapMode="none" truncate>{index() + 1}/{rows().length}  {current()?.title}</text>
          <text fg={theme.textMuted} wrapMode="none" truncate>{details()}</text>
          <text fg={theme.secondary} wrapMode="none" truncate>{current() && (current().kind === "history" ? "History" : current().activity || current().detail || state(current()))}  ›</text>
        </box>
      </Show>
      <box flexDirection="row" gap={2}>
        <text fg={theme.textMuted} wrapMode="none" truncate flexShrink={1}>↑↓ select   enter open   y timeline   tab map   l {live() ? "all" : "live"}</text>
        <text fg={theme.primary} onMouseUp={() => runCommand("tasks.all")}>t  All work</text>
      </box>
    </box>
  )
}

const historyStamp = (value, date = false) => Number.isFinite(value)
  ? new Date(value).toLocaleString(undefined, { ...(date && { month: "short", day: "numeric" }), hour: "2-digit", minute: "2-digit", second: "2-digit" })
  : "—"
const columnAt = (fraction, width) => Math.min(width - 1, Math.max(0, Math.round(fraction * (width - 1))))

function HistoryBar(props) {
  const bar = createMemo(() => historyBar(props.row, props.window))
  const left = () => bar() ? columnAt(bar().start, props.width) : 0
  const right = () => bar() ? columnAt(bar().end, props.width) : -1
  const cursor = () => props.window ? columnAt((props.window.at - props.window.start) / props.window.span, props.width) : -1
  return <text width={props.width} flexShrink={0} wrapMode="none" fg={bar()?.active ? theme.secondary : color(props.row)}>
    {Array.from({ length: props.width }, (_, i) =>
      i === cursor() ? i >= left() && i <= right() ? "◆" : "│" : i >= left() && i <= right() ? "━" : "·").join("")}
  </text>
}

function WorkflowTimeline(props) {
  const screen = useTerminalDimensions()
  const saved = props.saved
  const [selected, setSelected] = createSignal(saved.selected)
  const [minutes, setMinutes] = createSignal(saved.minutes ?? defaultHistoryMinutes)
  const [cursor, setCursor] = createSignal(saved.cursor)
  const [filter, setFilter] = createSignal(saved.filter ?? "all")
  const [collapsed, setCollapsed] = createSignal(saved.collapsed ?? new Set())
  const [clock, setClock] = createSignal(Date.now())
  const [custom, setCustom] = createSignal(false)
  const [draft, setDraft] = createSignal("")
  const [invalid, setInvalid] = createSignal(false)
  createEffect(() => Object.assign(saved, { selected: selected(), minutes: minutes(), cursor: cursor(), filter: filter(), collapsed: collapsed() }))
  const entries = createMemo(() => props.entries)
  const workers = createMemo(() => workflowSnapshot(entries()))
  const hasLive = createMemo(() => entries().some(row => row.running && row.start > 0))
  createEffect(() => {
    if (!hasLive()) return
    const timer = setInterval(() => setClock(Date.now()), 1000)
    onCleanup(() => clearInterval(timer))
  })
  const history = createMemo(() => workflowHistory(entries(), workers()))
  const window = createMemo(() => historyWindow(history(), minutes(), cursor(), hasLive() ? Math.max(clock(), history().now) : history().now))
  const rows = createMemo(() => historyRows(history(), window(), filter(), collapsed()))
  const width = () => Math.max(16, Math.min(screen().width - 2, dialogWidth("xlarge")) - 4)
  const chart = () => Math.max(9, Math.min(58, Math.floor(width() * .47)))
  const capacity = () => Math.max(2, Math.floor(screen().height * .85) - (custom() ? 13 : 11))
  const current = () => rows().find(row => row.key === selected()) ?? rows()[0]
  const index = () => rows().indexOf(current())
  const offset = () => Math.max(0, Math.min(index() - Math.floor(capacity() / 2), rows().length - capacity()))
  const move = delta => setSelected(rows()[Math.max(0, Math.min(rows().length - 1, index() + delta))]?.key)
  const seek = at => {
    const range = window()
    if (!range) return
    setCursor(at >= range.latest ? undefined : Math.max(range.first, at))
  }
  const step = direction => {
    const range = window()
    if (range) seek(range.at + direction * Math.max(1000, range.span / 10))
  }
  const changeFilter = value => { setFilter(value); setSelected(undefined) }
  const cycleFilter = () => changeFilter({ all: "workers", workers: "tasks", tasks: "all" }[filter()])
  const chooseRange = value => { setMinutes(value); setCustom(false); setInvalid(false) }
  const editRange = () => { setDraft(String(minutes())); setInvalid(false); setCustom(true) }
  const submitRange = () => {
    const value = historyMinutes(draft())
    if (value) chooseRange(value)
    else setInvalid(true)
  }
  const inspect = row => {
    const entry = entries().find(item => item.key === row?.key)
    if (!entry) return
    setSelected(row.key)
    saved.selected = row.key
    actions.task(entry)
  }
  const toggleBranch = row => {
    if (!row?.hasChildren) return
    const next = new Set(collapsed())
    if (!next.delete(row.key)) next.add(row.key)
    setSelected(row.key)
    setCollapsed(next)
  }
  const dateLabels = () => window()?.latest - window()?.first >= 86_400_000
  const stamp = at => historyStamp(at, dateLabels())
  const axis = () => chart() < 16 ? "Old → New" : chart() < 30 ? "Earlier → Later" : stamp(window()?.start) + " → " + stamp(window()?.end)
  let slider, dragging = false
  const scrub = event => {
    const range = window()
    if (!range || !slider) return
    const fraction = Math.max(0, Math.min(1, (event.x - slider.screenX) / Math.max(1, slider.width - 1)))
    seek(Math.round(range.first + fraction * (range.latest - range.first)))
  }
  const thumb = () => window() ? columnAt((window().at - window().first) /
    Math.max(1, window().latest - window().first), width()) : width() - 1
  useLayer({ priority: 101, commands: () => [], handler(event) {
    if (custom()) {
      if (event.name === "return" || event.name === "enter") { submitRange(); return true }
      if (event.name === "escape") { setCustom(false); return true }
      return false
    }
    if (event.ctrl || event.meta || event.alt) return false
    switch (event.name) {
      case "down": case "j": move(1); break
      case "up": case "k": move(-1); break
      case "pageup": move(-capacity()); break
      case "pagedown": move(capacity()); break
      case "left": step(-1); break
      case "right": step(1); break
      case "home": seek(window()?.first); break
      case "end": setCursor(undefined); break
      case "return": case "enter": inspect(current()); break
      case "space": toggleBranch(current()); break
      case "1": chooseRange(10); break
      case "2": chooseRange(30); break
      case "3": chooseRange(60); break
      case "c": editRange(); break
      case "w": cycleFilter(); break
      case "tab": props.map(); break
      default: return false
    }
    return true
  } })
  return <box paddingLeft={2} paddingRight={2} paddingBottom={1} gap={1}
    onMouseScroll={event => move(event.scroll?.direction === "up" ? -1 : 1)}>
    <box flexDirection="row" gap={2}>
      <text fg={theme.primary} attributes={TextAttributes.BOLD} wrapMode="none" truncate flexGrow={1}>⑂ Workflow timeline</text>
      <text fg={theme.secondary} onMouseUp={props.map}>Map</text>
      <text fg={theme.secondary} onMouseUp={props.history}>History</text>
      <text fg={theme.textMuted} onMouseUp={() => dialog.pop()}>esc</text>
    </box>
    <box flexDirection="row" flexWrap="wrap" columnGap={2}>
      <For each={historyRanges}>{value =>
        <text fg={minutes() === value ? theme.secondary : theme.primary} onMouseUp={() => chooseRange(value)}>{value}m</text>
      }</For>
      <text fg={theme.primary} onMouseUp={editRange}>{historyRanges.includes(minutes()) ? "Custom" : minutes() + "m · Custom"}</text>
      <text fg={theme.accent} onMouseUp={cycleFilter}>{{ all: "All work", workers: "Workers", tasks: "Tasks" }[filter()]}</text>
    </box>
    <Show when={custom()}>
      <box flexDirection="row" gap={1}>
        <text fg={invalid() ? theme.error : theme.textMuted}>Minutes</text>
        <input width={10} value={draft()} onInput={setDraft} ref={ref => setTimeout(() => !ref.isDestroyed && ref.focus(), 0)} />
        <text fg={theme.primary} onMouseUp={submitRange}>Apply</text>
        <Show when={invalid()}><text fg={theme.error} wrapMode="none" truncate>Enter whole minutes</text></Show>
      </box>
    </Show>
    <box height={capacity() + 2} flexShrink={0}>
      <box flexDirection="row" gap={1}>
        <text fg={theme.textMuted} wrapMode="none" truncate flexGrow={1}>Main session · {props.identity?.label}</text>
        <text fg={theme.textMuted} width={chart()} flexShrink={0} wrapMode="none" truncate>{axis()}</text>
      </box>
      <Show when={rows().length} fallback={<text fg={theme.textMuted}>{window() ? "No matching work in this interval." : "No recorded work yet."}</text>}>
        <For each={rows().slice(offset(), offset() + capacity())}>{row => (
          <box flexDirection="row" gap={1} backgroundColor={row.key === current()?.key ? theme.backgroundElement : undefined}
            onMouseUp={event => { if (!event.button) inspect(row); else if (event.button === 2) props.preview?.(row) }}>
            <text fg={theme.accent} flexShrink={0} onMouseUp={event => {
              if (!event.button && row.hasChildren) { event.stopPropagation(); toggleBranch(row) }
            }}>{row.hasChildren ? row.collapsed ? "▸" : "▾" : " "}</text>
            <text fg={row.context ? theme.textMuted : theme.text} wrapMode="none" truncate flexGrow={1} flexShrink={1}>
              {row.branch} {row.worker ? "◆ " : ""}{row.title}
            </text>
            <HistoryBar row={row} window={window()} width={chart()} />
          </box>
        )}</For>
        <text fg={theme.textMuted} wrapMode="none" truncate>
          {index() + 1}/{rows().length} · {current()?.title}
          {current()?.unlinked ? " · Owner unavailable" : current()?.start ? " · " + stamp(current().start) : " · Time unavailable"}
        </text>
      </Show>
    </box>
    <Show when={window()}>
      <box gap={0}>
        <box flexDirection="row" gap={1}>
          <text fg={theme.textMuted} wrapMode="none" truncate flexGrow={1}>Scrub · {stamp(window().at)}</text>
          <text fg={theme.accent} onMouseUp={() => setCursor(undefined)}>{cursor() === undefined ? "● Latest" : "Latest ›"}</text>
        </box>
        <text width={width()} fg={theme.border} wrapMode="none" ref={ref => slider = ref}
          onMouseDown={event => { if (!event.button) { dragging = true; scrub(event) } }}
          onMouseDrag={event => { if (dragging) scrub(event) }}
          onMouseUp={event => { if (!event.button) { dragging = false; scrub(event) } }}>
          {"━".repeat(thumb())}<span style={{ fg: theme.secondary }}>●</span>{"─".repeat(width() - thumb() - 1)}
        </text>
      </box>
    </Show>
    <text fg={theme.textMuted} wrapMode="none" truncate>←→ scrub · ↑↓ select · enter open · space branch · c custom</text>
  </box>
}

const workflowPanels = new WeakMap()

function WorkflowInstructions(props) {
  const screen = useTerminalDimensions()
  const key = dialog.top
  createEffect(() => { if (!props.allowed() && dialog.top === key) dialog.pop() })
  return <box paddingLeft={3} paddingRight={3} paddingBottom={1} gap={1}>
    <box flexDirection="row" gap={2}>
      <text fg={theme.primary} attributes={TextAttributes.BOLD} wrapMode="none" truncate flexGrow={1}>{props.title}</text>
      <Show when={props.role}><text fg={theme.secondary} onMouseUp={event => {
        if (!event.button && !isRemoteLinkInput()) props.profiles(props.role)
      }}>Worker settings</text></Show>
      <text fg={theme.textMuted} onMouseUp={() => dialog.pop()}>esc</text>
    </box>
    <Show when={props.allowed()}>
      <scrollbox height={Math.max(3, Math.floor(screen().height * .73) - 5)} scrollbarOptions={{ visible: true }} focused>
        <text fg={theme.text} wrapMode="word">{props.text}</text>
      </scrollbox>
    </Show>
  </box>
}

export function openStudio(fallback, factory=false) {
  if(isRemoteLinkInput())return fallback()
  const owner=active(), opened=dialog.top
  const alternate=()=>{if(owner===active() && dialog.top===opened)fallback()}
  void launchStudio(factory).then(shown=>{ if(!shown)alternate() }).catch(error=>{
    toast.show({variant:"warning",message:"Vulkan window unavailable · "+error.message,duration:7500})
    alternate()
  })
}

export function Workflow(props) {
  const owner = active()
  const dialogKey = dialog.top
  const saved = (dialogKey && workflowPanels.get(dialogKey)) ?? {
    owner, sessionId: owner?.store.sessionID, factory: props.factory, view: props.initial ?? "map", all: false, timeline: {},
  }
  if (dialogKey) workflowPanels.set(dialogKey, saved)
  const [view, setView] = createSignal(saved.view)
  const [all, setAll] = createSignal(saved.all)
  const show = next => {
    const choose=()=>{saved.factory=next==="factory";saved.view=saved.factory?"game":next;setView(saved.view)}
    if(next==="game"||next==="factory")openStudio(choose,next==="factory")
    else choose()
  }
  const toggle = () => { saved.all = !all(); setAll(saved.all) }
  const sameSession = () => active() === saved.owner && saved.owner?.store.sessionID === saved.sessionId
  createEffect(() => { if (!sameSession() && dialog.top === dialogKey) dialog.pop() })
  const main = createMemo(() => agentIdentity({ level: 0 }, props.main))
  const preview = node => {
    if (node?.kind === "history" || isRemoteLinkInput() || !props.privateAllowed?.()) return
    const entry = node?.seat ? node : props.entries.find(item => item.key === node?.key)
    if (node?.key && !entry) return
    const text = props.preview?.(entry)
    if (!text) return
    const role = entry && (entry.seat || isWorker(entry)) ? entry.role : undefined
    dialog.push(() => <WorkflowInstructions title={entry?.title ?? "Main agent · instructions"}
      text={text} allowed={() => sameSession() && props.privateAllowed()} role={role} profiles={props.profiles} />, undefined, "xlarge")
  }
  return <Show when={sameSession()}>
    <Show when={view() !== "game"} fallback={<GameOffice saved={saved} local={props.privateAllowed} map={()=>show("map")}/>}>
    <Show when={view() === "map"} fallback={
      <Show when={view() === "timeline"} fallback={
        <History all={all()} entries={props.entries} identity={main()} workers={view() === "workers"} map={() => show("map")} timeline={() => show("timeline")} preview={preview} />
      }>
        <WorkflowTimeline entries={props.entries} identity={main()} saved={saved.timeline} map={() => show("map")} history={() => show("history")} preview={preview} />
      </Show>
    }>
      <LiveMap entries={props.entries} identity={main()} profiles={props.profiles} view={show} all={all()} toggle={toggle}
        engine={props.engine} preview={preview} />
    </Show>
    </Show>
  </Show>
}

const clamp = (n, max) => Math.max(0, Math.min(n, max))

// Columns are generations, rows are leaf lanes. Pin the selected node in
// view as branches finish or appear, and only paint the visible region.
function LiveMap(props) {
  const screen = useTerminalDimensions()
  const [selected, select] = createSignal()
  const [zoom, setZoom] = createSignal()
  const full = () => dialog.top?.fullscreen
  const fullscreen = () => dialog.setFullscreen(!full())
  const close = () => full() ? fullscreen() : dialog.pop()
  const view = next => {
    dialog.setFullscreen(false)
    props.view(next)
  }
  const [hover, setHover] = createSignal()
  const [frame, tick] = createSignal(0)
  const tree = createMemo(() => {
    configRevision()
    const workers = [], tasks = []
    for (const entry of props.entries) {
      if (isWorker(entry)) workers.push(entry)
      else tasks.push(entry)
    }
    return liveTree([...workflowSnapshot(workers).nodes, ...idleWorkerSeats(config, workers, props.engine)], tasks, { all: props.all })
  })
  const nodes = () => tree().nodes
  const active = createMemo(() => nodes().filter(n => n.running))
  const empty = () => nodes().length === 1
  createEffect(() => {
    if (!nodes()[0].live) return
    const step = config.animations === false ? 5 : 1
    const clock = setInterval(() => tick(n => n + step), 200 * step)
    onCleanup(() => clearInterval(clock))
  })
  const current = createMemo(() => nodes().find(node => node.key === selected()) ?? active()[0] ?? nodes()[0])
  const index = () => nodes().indexOf(current())
  const move = delta => select(nodes()[clamp(index() + delta, nodes().length - 1)].key)
  const toggle = () => {
    setHover(undefined)
    props.toggle()
  }
  const inspect = node => {
    if (!node.level) return view("history")
    if (node.seat) return props.profiles(node.role)
    const entry = props.entries.find(e => e.key === node.key)
    if (entry) actions.task(entry)
  }
  useLayer({
    priority: 101, commands: () => [],
    handler: event => {
      if (event.ctrl || event.meta) return false
      if (event.name === "down" || event.name === "j") move(1)
      else if (event.name === "up" || event.name === "k") move(-1)
      else if (event.name === "g") view("game")
      else if (event.name === "y") view("factory")
      else if (event.name === "a") toggle()
      else if (event.name === "f" || (event.name === "escape" && full())) fullscreen()
      else if (event.name === "0") zoomTo(0)
      else if (["+", "=", "plus", "equal"].includes(event.name)) zoomTo(level() + 1)
      else if (["-", "minus"].includes(event.name)) zoomTo(level() - 1)
      else if (event.name === "p") props.profiles(current().role)
      else if (event.name === "i") props.preview(current())
      else if (event.name === "home") select(null)
      else if (event.name === "end") select(nodes().at(-1).key)
      else if (event.name === "pageup") move(-Math.max(1, Math.floor(height() / 4)))
      else if (event.name === "pagedown") move(Math.max(1, Math.floor(height() / 4)))
      else if (event.name === "left") select(current().from ?? null)
      else if (event.name === "right") select(current().children[0]?.key ?? current().key)
      else if (event.name === "return" || event.name === "enter") inspect(current())
      else if (event.name === "tab" || event.name === "h") view("history")
      else if (event.name === "y") view("timeline")
      else if (event.name === "w") view("workers")
      else if (event.name === "t") runCommand("tasks.all")
      else return false
      return true
    },
  })
  const width = () => Math.max(12, full() ? screen().width - 2 : Math.min(screen().width - 2, dialogWidth("xlarge")) - 6)
  const height = () => Math.max(4, (full() ? screen().height : Math.floor(screen().height * .75)) - 11)
  const level = () => zoom() ?? (tree().lanes * 4 > height() || tree().levels * 23 > width() + 7 ? 0 : 1)
  const zoomTo = next => {
    setHover(undefined)
    setZoom(clamp(next, 2))
  }
  const fit = createMemo(() => !empty() && level() === 0 && overview(tree(), width(), height(), current()))
  const cardHeight = n => !n.level || n.worker ? 4 : 3
  const identity = n => n.level ? agentIdentity(n) : props.identity
  const shown = createMemo(() => nodes().find(node => node.key === hover()) ?? current())
  const geometry = createMemo(() => {
    const { levels, lanes } = tree()
    const cols = Math.max(1, Math.min(levels, Math.floor((width() + 7) / (level() === 2 ? 40 : 23))))
    const card = Math.min(level() === 2 ? 54 : 32, Math.floor((width() + 7) / cols) - 7)
    const stride = height() >= lanes * 6 - 2 ? 6 : height() >= lanes * 5 - 1 ? 5 : 4
    const step = card + 7
    const left = Math.floor((width() - cols * step + 7) / 2)
    const range = (lanes - 1) * stride + 4
    const first = clamp(current().level - Math.floor(cols / 2), levels - cols)
    const offset = range <= height() ? Math.floor((height() - range) / 2)
      : -clamp(Math.round(current().lane * stride - (height() - 4) / 2), range - height())
    const x = n => left + (n.level - first) * step
    const y = n => Math.round(n.lane * stride) + offset
    const cards = nodes().filter(n => n.level >= first && n.level < first + cols && y(n) >= 0 && y(n) + cardHeight(n) <= height())
    const links = []
    for (const n of nodes()) {
      if (!n.children.length || n.level < first || n.level >= first + cols - 1) continue
      const root = y(n) + 1
      const lines = new Map(n.children.map(c => [y(c) + 1, c.live]))
      const liveBranch = n.children.some(c => c.live)
      const low = Math.min(root, y(n.children[0]) + 1)
      const high = Math.max(root, y(n.children.at(-1)) + 1)
      for (let row = Math.max(0, low); row <= Math.min(height() - 1, high); row++) {
        const input = row === root, output = lines.has(row)
        const joint = input && output ? low === high ? "─" : row === low ? "┬" : row === high ? "┴" : "┼"
          : input ? row === low ? "╮" : row === high ? "╯" : "┤"
          : !output ? "│" : row === low ? "╭" : row === high ? "╰" : "├"
        links.push({ row, left: x(n) + card, input, output, joint, liveIn: input && liveBranch, liveOut: lines.get(row) })
      }
    }
    return { card, cards, x, y, links }
  })
  const label = n => !n.level ? "Main session" : n.worker ? n.title.split(" — ")[0] : n.title
  const type = n => !n.level ? "Main session" : n.worker ? "Agent" : labels[n.kind] || "Task"
  const subtitle = n => {
    if (n.running) seconds()
    const elapsed = n.start && (n.running || n.end) ? duration((n.running ? Date.now() : n.end) - n.start) : undefined
    const text = n.seat ? "Idle seat" : identity(n)?.context || (!n.level ? "View history" : !props.all && !n.running ? "Idle parent" :
      [n.running ? type(n) : state(n), !n.running && type(n), elapsed].filter(Boolean).join(" · "))
    return "╰ " + (truncate(text, geometry().card - 4) + " ").padEnd(geometry().card - 3, "─") + "╯"
  }
  const seconds = createMemo(() => Math.floor(frame() / 5))
  const phase = () => config.animations === false ? 0 : frame() % 6
  const counts = createMemo(() => {
    const visible = props.all ? nodes().slice(1).filter(node => !node.seat) : active()
    const workers = visible.filter(node => node.worker).length
    const tasks = visible.length - workers
    const label = workers + " agent" + (workers === 1 ? "" : "s") + " · " + tasks + " task" + (tasks === 1 ? "" : "s")
    return props.all ? label + " · " + active().length + " running" : label
  })
  const hints = () => [
    "↑↓ select   enter open   right-click instructions   tab history",
    "↑↓ select   ←→ branch   enter open   tab history",
    "↑↓ select  ←→ branch  enter open",
    "↑↓ move  enter open", "↑↓ move", "↑↓",
  ].find(text => text.length + counts().length + 2 <= width())
  return <box paddingLeft={full() ? 1 : 3} paddingRight={full() ? 1 : 3} gap={1} paddingBottom={1}
    onMouseScroll={e => move(e.scroll?.direction === "up" ? -1 : 1)}>
    <box flexDirection="row" gap={2}>
      <text fg={theme.success} onMouseUp={() => view("game")}>{width()>=70?"g Game":"Game"}</text>
      <text fg={theme.primary} onMouseUp={()=>view("factory")}>{width()>=70?"y Factory":"Factory"}</text>
      <text fg={theme.primary} attributes={TextAttributes.BOLD} flexGrow={1} wrapMode="none" truncate>⑂  {props.all ? "All work map" : "Live map"}</text>
      <box paddingLeft={1} paddingRight={1} backgroundColor={theme.backgroundElement} onMouseUp={toggle}>
        <text fg={theme.primary} attributes={TextAttributes.BOLD}>
          <Show when={width() >= 48}><span style={{ fg: theme.textMuted }}>a  </span></Show>
          {props.all ? "Active only" : "Show all"}
        </text>
      </box>
      <text fg={theme.primary} onMouseUp={() => props.profiles()}>{width() >= 55 ? "p  Profiles" : "Profiles"}</text>
      <Show when={width() >= 52}><text fg={theme.secondary} onMouseUp={() => view("history")}>History</text></Show>
      <text fg={theme.secondary} onMouseUp={() => view("timeline")}>{width() >= 48 ? "Timeline" : "Time"}</text>
      <Show when={width() >= 66}><text fg={theme.primary} onMouseUp={() => view("workers")}>Workers</text></Show>
      <text fg={theme.textMuted} onMouseUp={close}>esc</text>
    </box>
    <box flexDirection="row" gap={1}>
      <text fg={theme.primary} backgroundColor={theme.backgroundElement} onMouseUp={fullscreen}>{full() ? " f Exit full screen " : " f Full screen "}</text>
      <Show when={!empty()}>
        <text fg={theme.primary} backgroundColor={theme.backgroundElement} onMouseUp={() => zoomTo(level() - 1)}>{" − "}</text>
        <text fg={level() === 0 ? theme.secondary : theme.primary} backgroundColor={theme.backgroundElement} onMouseUp={() => zoomTo(0)}>{" 0 Fit all "}</text>
        <text fg={theme.primary} backgroundColor={theme.backgroundElement} onMouseUp={() => zoomTo(level() + 1)}>{" + "}</text>
        <Show when={width() >= 58}><text fg={theme.textMuted}>{["Overview", "Details", "Large"][level()]}</text></Show>
      </Show>
    </box>
    <Show when={!empty()} fallback={
      <box padding={1} backgroundColor={theme.backgroundElement} onMouseUp={() => view("history")}>
        <text fg={theme.primary} wrapMode="none" truncate>◇ Main session · {props.identity.context}</text>
        <text fg={theme.text} wrapMode="none" truncate>{props.identity.model} <span style={{ fg: theme.accent }}>· {props.identity.variant}</span></text>
        <text fg={theme.text}>{props.all ? "No work recorded yet." : props.entries.length
          ? "No active agents or tasks. Press A to see finished work." : "No active agents or tasks. New work appears here automatically."}</text>
        <text fg={theme.secondary}>View history ›</text>
        <text fg={theme.secondary} onMouseUp={event => { if (!event.button) { event.stopPropagation(); view("timeline") } }}>Timeline ›</text>
      </box>
    }>
      <box width={width()} height={height()} backgroundColor={theme.background}>
        <Show when={fit()} fallback={<>
        <For each={geometry().links}>{line =>
          <text position="absolute" left={line.left} top={line.row} fg={line.liveIn || line.liveOut ? theme.secondary : theme.textMuted} wrapMode="none" width={7}>
            {line.liveIn ? ["●──","─●─","──●","───","───","───"][phase()] : line.input ? "───" : "   "}{line.joint}{line.liveOut ? ["──›","──›","──›","●─›","─●›","──▶"][phase()] : line.output ? "──›" : "   "}
          </text>
        }</For>
        <For each={geometry().cards}>{node => {
          const focus = () => node === current() || hover() === node.key
          const color = () => focus() ? theme.primary : !node.level ? theme.accent : node.running ? theme.secondary : node.failed ? theme.error : theme.textMuted
          const info = createMemo(() => identity(node))
          const variant = () => truncate(info()?.variant ?? "", Math.max(1, geometry().card - 6))
          return <box position="absolute" top={geometry().y(node)} left={geometry().x(node)} width={geometry().card} height={cardHeight(node)}
            backgroundColor={focus() ? theme.backgroundElement : theme.backgroundPanel}
            onMouseOver={() => setHover(node.key)} onMouseOut={() => setHover(undefined)}
            onMouseUp={e => { if (!e.button) inspect(node); else if (e.button === 2) props.preview(node) }}>
            <text fg={color()} wrapMode="none">
              ╭{"─".repeat(geometry().card - 2 - (info() ? variant().length + 3 : 0))}
              <Show when={info()}><span style={{ fg: theme.accent, attributes: TextAttributes.BOLD }}>{" " + variant() + " "}</span>─</Show>╮
            </text>
            <box flexDirection="row">
              <text fg={color()}>{node.level ? "┤" : "│"}{!node.level ? " ◆ " : node.running ? node.worker ? " ● " : " ▸ " : node.failed ? " × " : props.all && !node.saved ? " ✓ " : " ◇ "}</text>
              <text fg={theme.text} width={geometry().card - 5} wrapMode="none" truncate>{label(node)}</text>
              <text fg={color()}>{node.children.length ? "├" : "│"}</text>
            </box>
            <Show when={info()}>{agent => (
              <box flexDirection="row">
                <text fg={color()}>{"│   "}</text>
                <text fg={theme.text} width={geometry().card - 5} wrapMode="none" truncate>{compactAgentModel(agent().model, geometry().card - 5)}</text>
                <text fg={color()}>│</text>
              </box>
            )}</Show>
            <text fg={color()} wrapMode="none" truncate>{subtitle(node)}</text>
          </box>
        }}</For>
        </>}>
          {layout => <>
            <For each={layout().wires}>{(line, i) =>
              <text position="absolute" left={0} top={i()} width={width()} fg={theme.border} wrapMode="none">{line}</text>
            }</For>
            <For each={layout().cards}>{cell => {
              const node = cell.node
              const focus = () => node === current() || hover() === node.key
              const symbol = !node.level ? "◆" : node.failed ? "×" : node.worker ? "◇" : node.running ? "▶" : "▪"
              return <text position="absolute" left={cell.left} top={cell.top} width={layout().card} wrapMode="none" truncate
                fg={focus() ? theme.primary : node.failed ? theme.error : node.running ? theme.secondary : node.worker ? theme.accent : theme.textMuted}
                backgroundColor={focus() ? theme.backgroundElement : theme.backgroundPanel}
                onMouseOver={() => setHover(node.key)} onMouseOut={() => setHover(undefined)}
                onMouseUp={e => { if (!e.button) inspect(node); else if (e.button === 2) props.preview(node) }}>
                {layout().card < 4 ? symbol : symbol + " " + (cell.count > 1 ? cell.count + " items" : label(node))}
              </text>
            }}</For>
          </>}
        </Show>
      </box>
      <box onMouseUp={e => { if (!e.button) inspect(current()); else if (e.button === 2) props.preview(shown()) }}>
        <text fg={theme.text} wrapMode="none" truncate><span style={{ fg: theme.primary }}>{nodes().indexOf(shown()) + 1}/{nodes().length}  </span>{shown().title}</text>
        <text fg={theme.textMuted} wrapMode="none" truncate>
          <Show when={identity(shown())}>{agent => <span style={{ fg: theme.accent }}>{agent().label}{"  "}</span>}</Show>
          {shown().unlinked ? "Owner unavailable" : shown().activity || (shown().worker ? state(shown()) : shown().detail) || (shown().level ? "Open details" : "View history")}  ›
        </text>
      </box>
    </Show>
    <box flexDirection="row" gap={2}>
      <text fg={theme.secondary} onMouseUp={() => runCommand("tasks.all")} wrapMode="none" truncate>{counts()}</text>
      <Show when={hints()}>{text => <text fg={theme.textMuted} wrapMode="none">{text()}</text>}</Show>
    </box>
  </box>
}
