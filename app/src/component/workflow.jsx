import { agentIdentity, compactAgentModel, liveTree } from "../../phone/tree.js"
import { isWorker } from "../context/tasklist"
import { TextAttributes } from "@opentui/core"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js"
import { actions } from "../context/app"
import { config } from "../context/config"
import { runCommand, useLayer } from "../context/keymap"
import { theme } from "../context/theme"
import { processMap, timelineSegment, workflowSnapshot } from "../context/workflow"
import { dialog, truncate } from "../ui/dialog"

function duration(ms) {
  if (!Number.isFinite(ms) || ms < 0) return "—"
  const seconds = Math.floor(ms / 1000)
  if (seconds < 60) return seconds === 0 && ms > 0 ? "<1s" : seconds + "s"
  const minutes = Math.floor(seconds / 60)
  return minutes < 60 ? minutes + "m " + seconds % 60 + "s" : Math.floor(minutes / 60) + "h " + minutes % 60 + "m"
}

const state = node => node.running ? "Running" : node.failed ? "Failed" : node.saved ? "Saved" : "Done"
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
  const width = () => Math.min(dimensions().width - 2, 116) - 6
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
        <text fg={theme.primary} attributes={TextAttributes.BOLD} flexGrow={1} wrapMode="none" truncate>⑂  {workersOnly() ? "Subagent workflow" : "Workflow history"}</text>
        <text fg={theme.secondary} onMouseUp={props.map}>Live map</text>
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
                onMouseUp={e => { if (e.button === 0) inspect(node) }}>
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
        <text fg={theme.textMuted} wrapMode="none" truncate flexShrink={1}>↑↓ select   enter open   tab map   l {live() ? "all" : "live"}   w {workersOnly() ? "history" : "workers"}</text>
        <text fg={theme.primary} onMouseUp={() => runCommand("tasks.all")}>t  All work</text>
      </box>
    </box>
  )
}

export function Workflow(props) {
  const [view, setView] = createSignal("map")
  const main = createMemo(() => agentIdentity({ level: 0 }, props.main))
  return <Show when={view() === "map"} fallback={
    <History entries={props.entries} identity={main()} workers={view() === "workers"} map={() => setView("map")} />
  }>
    <LiveMap entries={props.entries} identity={main()} view={setView} />
  </Show>
}

const clamp = (n, max) => Math.max(0, Math.min(n, max))

// Columns are generations, rows are leaf lanes. Pin the selected node in
// view as branches finish or appear, and only paint the visible region.
function LiveMap(props) {
  const screen = useTerminalDimensions()
  const [selected, select] = createSignal()
  const [hover, setHover] = createSignal()
  const [frame, tick] = createSignal(0)
  const tree = createMemo(() => {
    const workers = [], tasks = []
    for (const entry of props.entries) {
      if (isWorker(entry)) workers.push(entry)
      else if (entry.running) tasks.push(entry)
    }
    return liveTree(workflowSnapshot(workers).nodes, tasks)
  })
  const nodes = () => tree().nodes
  const active = createMemo(() => nodes().filter(n => n.running))
  const idle = createMemo(() => !active().length)
  createEffect(() => {
    if (idle()) return
    const step = config.animations === false ? 5 : 1
    const clock = setInterval(() => tick(n => n + step), 200 * step)
    onCleanup(() => clearInterval(clock))
  })
  const current = createMemo(() => nodes().find(node => node.key === selected()) ?? active()[0] ?? nodes()[0])
  const index = () => nodes().indexOf(current())
  const move = delta => select(nodes()[clamp(index() + delta, nodes().length - 1)].key)
  const inspect = node => {
    if (!node.level) return props.view("history")
    const entry = props.entries.find(e => e.key === node.key)
    if (entry) actions.task(entry)
  }
  useLayer({
    priority: 101, commands: () => [],
    handler: event => {
      if (event.ctrl || event.meta) return false
      if (event.name === "down" || event.name === "j") move(1)
      else if (event.name === "up" || event.name === "k") move(-1)
      else if (event.name === "left") select(current().from ?? null)
      else if (event.name === "right") select(current().children[0]?.key ?? current().key)
      else if (event.name === "return" || event.name === "enter") inspect(current())
      else if (event.name === "tab" || event.name === "h") props.view("history")
      else if (event.name === "w") props.view("workers")
      else if (event.name === "t") runCommand("tasks.all")
      else return false
      return true
    },
  })
  const width = () => Math.max(12, Math.min(screen().width - 2, 116) - 6)
  const height = () => Math.max(4, Math.floor(screen().height * .75) - 9)
  const cardHeight = n => !n.level || n.worker ? 4 : 3
  const identity = n => n.level ? agentIdentity(n) : props.identity
  const shown = createMemo(() => nodes().find(node => node.key === hover()) ?? current())
  const geometry = createMemo(() => {
    const { levels, lanes } = tree()
    const cols = Math.max(1, Math.min(levels, Math.floor((width() + 7) / 23)))
    const card = Math.min(32, Math.floor((width() + 7) / cols) - 7)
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
      const lines = new Set(n.children.map(c => y(c) + 1))
      const low = Math.min(root, y(n.children[0]) + 1)
      const high = Math.max(root, y(n.children.at(-1)) + 1)
      for (let row = Math.max(0, low); row <= Math.min(height() - 1, high); row++) {
        const input = row === root, output = lines.has(row)
        const joint = input && output ? low === high ? "─" : row === low ? "┬" : row === high ? "┴" : "┼"
          : input ? row === low ? "╮" : row === high ? "╯" : "┤"
          : !output ? "│" : row === low ? "╭" : row === high ? "╰" : "├"
        links.push({ row, left: x(n) + card, input, output, joint })
      }
    }
    return { card, cards, x, y, links }
  })
  const label = n => !n.level ? "Main session" : n.worker ? n.title.split(" — ")[0] : n.title
  const type = n => !n.level ? "Main session" : n.worker ? "Agent" : labels[n.kind] || "Task"
  const subtitle = n => {
    seconds()
    const text = !n.level ? "View history" : !n.running ? "Idle parent" : [type(n), n.start && duration(Date.now() - n.start)].filter(Boolean).join(" · ")
    return "╰ " + (truncate(text, geometry().card - 4) + " ").padEnd(geometry().card - 3, "─") + "╯"
  }
  const seconds = createMemo(() => Math.floor(frame() / 5))
  const phase = () => config.animations === false ? 0 : frame() % 6
  const workers = () => active().filter(n => n.worker).length
  return <box paddingLeft={3} paddingRight={3} gap={1} paddingBottom={1}
    onMouseScroll={e => move(e.scroll?.direction === "up" ? -1 : 1)}>
    <box flexDirection="row" gap={2}>
      <text fg={theme.primary} attributes={TextAttributes.BOLD} flexGrow={1} wrapMode="none" truncate>⑂  Live map</text>
      <text fg={theme.secondary} onMouseUp={() => props.view("history")}>History</text>
      <Show when={width() >= 36}><text fg={theme.primary} onMouseUp={() => props.view("workers")}>Workers</text></Show>
      <text fg={theme.textMuted} onMouseUp={() => dialog.pop()}>esc</text>
    </box>
    <Show when={!idle()} fallback={
      <box padding={1} backgroundColor={theme.backgroundElement} onMouseUp={() => props.view("history")}>
        <text fg={theme.primary}>◇ Main session</text>
        <text fg={theme.text} wrapMode="none" truncate>{props.identity.model} <span style={{ fg: theme.accent }}>· {props.identity.variant}</span></text>
        <text fg={theme.text}>No active agents or tasks. New work appears here automatically.</text>
        <text fg={theme.secondary}>View history ›</text>
      </box>
    }>
      <box width={width()} height={height()} backgroundColor={theme.background}>
        <For each={geometry().links}>{line =>
          <text position="absolute" left={line.left} top={line.row} fg={theme.secondary} wrapMode="none" width={7}>
            {line.input ? ["●──","─●─","──●","───","───","───"][phase()] : "   "}{line.joint}{line.output ? ["──›","──›","──›","●─›","─●›","──▶"][phase()] : "   "}
          </text>
        }</For>
        <For each={geometry().cards}>{node => {
          const focus = () => node === current() || hover() === node.key
          const color = () => focus() ? theme.primary : !node.level ? theme.accent : node.running ? theme.secondary : theme.textMuted
          const info = createMemo(() => identity(node))
          const variant = () => truncate(info()?.variant ?? "", Math.max(1, geometry().card - 6))
          return <box position="absolute" top={geometry().y(node)} left={geometry().x(node)} width={geometry().card} height={cardHeight(node)}
            backgroundColor={focus() ? theme.backgroundElement : theme.backgroundPanel}
            onMouseOver={() => setHover(node.key)} onMouseOut={() => setHover(undefined)} onMouseUp={e => { if (!e.button) inspect(node) }}>
            <text fg={color()} wrapMode="none">
              ╭{"─".repeat(geometry().card - 2 - (info() ? variant().length + 3 : 0))}
              <Show when={info()}><span style={{ fg: theme.accent, attributes: TextAttributes.BOLD }}>{" " + variant() + " "}</span>─</Show>╮
            </text>
            <box flexDirection="row">
              <text fg={color()}>{node.level ? "┤" : "│"}{!node.level ? " ◆ " : !node.running ? " ◇ " : node.worker ? " ● " : " ▸ "}</text>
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
      </box>
      <box onMouseUp={() => inspect(current())}>
        <text fg={theme.text} wrapMode="none" truncate><span style={{ fg: theme.primary }}>{nodes().indexOf(shown()) + 1}/{nodes().length}  </span>{shown().title}</text>
        <text fg={theme.textMuted} wrapMode="none" truncate>
          <Show when={identity(shown())}>{agent => <span style={{ fg: theme.accent }}>{agent().label}{"  "}</span>}</Show>
          {shown().unlinked ? "Owner unavailable" : shown().activity || (shown().worker ? state(shown()) : shown().detail) || (shown().level ? "Open details" : "View history")}  ›
        </text>
      </box>
    </Show>
    <box flexDirection="row" gap={2}>
      <text fg={theme.secondary} onMouseUp={() => runCommand("tasks.all")}>{workers()} agent{workers() === 1 ? "" : "s"} · {active().length - workers()} task{active().length - workers() === 1 ? "" : "s"}</text>
      <text flexShrink={1} fg={theme.textMuted} wrapMode="none" truncate>↑↓ select   ←→ branch   enter open   tab history</text>
    </box>
  </box>
}
