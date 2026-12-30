import { agentIdentity } from "../../phone/tree.js"
import { setupName } from "../component/setups"
import { shownContext } from "../context/meter-motion"
import { isSolInstant } from "../context/solinstant"
import { botControl } from "../context/botstatus"
import { quotaNote, quotaReset } from "../../phone/quota.js"
import { thinkingText } from "../context/usagebreakdown.js"
import { recentWork, workCounts } from "../context/tasklist"
import { TabView } from "../context/tabview.js"
import { PlanRow } from "../component/control-row"
import { connectionRevision, providerConnections } from "../context/provider-login"
import { mcpSidebar } from "../context/mcp-sidebar.js"
import { repoControl } from "../context/repo-control.js"
import { commandHelp, helpRef } from "../component/hover-help"
import { RGBA, TextAttributes } from "@opentui/core"
import { accessControl, harnessControl, followupControl, scheduleControls, showFableControls } from "../context/controls"
import os from "node:os"
import { useTerminalDimensions } from "@opentui/solid"
import { createMemo, createResource, createSignal, For, Index, Match, onCleanup, Show, Switch, useContext } from "solid-js"
import { catalog, planTitle } from "../context/catalog"
import { providerKind } from "../context/providers"
import { fableFallback, fableUpgrade, limits, liveWindow, orchestrator, subagentRouting } from "../context/session"
import { active, store } from "../context/tabs"
import { theme, syntax } from "../context/theme"
import { runCommand, useLayer } from "../context/keymap"
import { config, configRevision } from "../context/config"
import { APP_NAME, appVersion } from "../context/version"
import { headlessWindow, remoteState } from "../context/remote"
import { harnessById } from "../context/harnesses"
import {
  actions, clock, chooseSidebars, dismissSidebars, showThinking, sidebarLayout,
  sidebarPlacement, sidebarShown, showDetails, thinkingOpen,
} from "../context/app"
import { dialog, DialogSelect, truncate } from "../ui/dialog"
import { Spinner } from "../component/spinner"
import { SidebarServers } from "../component/servers.jsx"
import { servers } from "../context/servers.js"
import { UsageHistory } from "../component/usage-history"
import { historyId } from "../context/usagehistory"
import { UsageBar } from "../component/prompt"
import { displayQuota } from "../context/codexusage"
import { amountText, tokenText } from "../context/apivalue"
import { FileTreeSection } from "../component/filetree"
import { TASK_KINDS, currentPlan, taskEntries } from "./session"
import { Slot } from "../plugin/slots"
import { pluginStatus } from "../plugin/runtime"

export function Section(props                                                                                      ) {
  const [open, setOpen] = createSignal(true)
  return (
    <box>
      <box flexDirection="row" gap={1} onMouseUp={() => props.collapsible && setOpen((value) => !value)}>
        <Show when={props.collapsible}>
          <text fg={theme.text}>{open() ? "▼" : "▶"}</text>
        </Show>
        <text fg={theme.text} flexGrow={1}>
          <b>{props.title}</b>
        </text>
        {props.right}
      </box>
      <Show when={open()}>{props.children}</Show>
    </box>
  )
}

// ---------------------------------------------------------------------------
// Built-in sections (registered as built-in plugins in src/feature-plugins)
// ---------------------------------------------------------------------------

const abbreviated = new Intl.NumberFormat("en-US", { notation: "compact", maximumSignificantDigits: 3 })

// Keep costs, tokens and time on the same pair of columns. A click opens
// the full numbers for both roles on every provider.
function UsageTable(props) {
  const dimensions = useTerminalDimensions()
  const room = () => sidebarLayout(dimensions().width).content - 10
  const width = () => Math.floor(room() / 2)
  const subWidth = () => room() - width()
  const tokens = item => {
    const full = tokenText(item)
    return full.length <= width() ? full : "~" + abbreviated.format(item.tokens)
  }
  const amount = item => {
    const full = amountText(item)
    return full.length <= width() ? full : (item.estimated ? "~" : "") + "$" + abbreviated.format(item.total) + (item.partial ? "*" : "")
  }
  const time = item => {
    const full = thinkingText(item)
    return full.length <= width() ? full : full.replaceAll(" ", "")
  }
  function Row(p) {
    return (
      <box flexDirection="row" gap={1} flexShrink={0}>
        <text fg={theme.textMuted} width={8}>{p.title}</text>
        <text fg={p.mainActive ? theme.warning : p.color ?? theme.textMuted} wrapMode="none">{p.main.padStart(width())}</text>
        <text fg={p.subActive ? theme.warning : p.color ?? theme.textMuted} wrapMode="none">{p.sub.padStart(subWidth())}</text>
      </box>
    )
  }
  const main = () => props.item.mainUsage
  const sub = () => props.item.subUsage
  return (
    <box flexShrink={0}>
      <text fg={props.current ? theme.secondary : theme.text} wrapMode="none" truncate><b>{props.title}</b></text>
      <Show when={!props.current}>
        <Row title="" main="Main" sub={subWidth() < 9 ? "Agents" : "Subagents"} color={theme.text} />
      </Show>
      <Row title="Tokens" main={tokens(main())} sub={tokens(sub())} />
      <Row title="API" main={amount(main())} sub={amount(sub())} />
      <Row title="Thinking" main={time(main())} sub={time(sub())} mainActive={main().thinkingNow} subActive={sub().thinkingNow} />
    </box>
  )
}

export function ContextSection() {
  const [now, setNow] = createSignal(Date.now())
  const timer = setInterval(() => (store.thinkingSince != null || store.subThinkingOpen?.length || store.elapsedOpen || store.workerElapsedOpen?.length) && setNow(Date.now()), 1000)
  onCleanup(() => clearInterval(timer))
  const view = createMemo(() => active().usage(now()))
  return (
    <Show when={view()}>
      {data => (
        <box ref={commandHelp("session.spend", "Session totals")} onMouseUp={(event) => { if (event.button === 0) runCommand("session.spend") }}>
          <UsageTable item={data().total} title={"Session total" + (data().others.length ? "" : " · " + data().current.label) + " ›"} />
          <Show when={data().others.length}>
            <UsageTable current item={data().current} title={data().current.label + " · current"} />
          </Show>
          <Show when={data().total.partial}><text fg={theme.warning}>* Partial estimate</text></Show>
        </box>
      )}
    </Show>
  )
}

function HistoryButton() {
  return <text fg={theme.primary} ref={commandHelp("usage.history", "Usage history")} onMouseUp={() => runCommand("usage.history")}>History ›</text>
}

function Meter(props                                             ) {
  const dimensions = useTerminalDimensions()
  // Two separators and the widest reading (~99.99%) must fit on one row.
  const available = () => Math.min(26, sidebarLayout(dimensions().width).content - 9)
  const label = () => truncate(props.label, Math.max(1, available() - 4))
  const sinceHit = window => {
    const count = (window.sinceHitTokens?.toLocaleString() ?? "—") + " tokens"
    const width = sidebarLayout(dimensions().width).content
    const full = count + " since last limit hit"
    if (full.length <= width) return full
    const short = count + " since last hit"
    return short.length <= width ? short : count + "\nsince last limit hit"
  }
  return (
    <Show when={props.window}>
      {(w                       ) => (
        <box ref={helpRef(label, "Open usage history for this quota window and review recorded changes.")} onMouseUp={event => {
          if (event.button !== 0) return
          const tab = active()
          const meter = historyId(props.engine ?? store.engine, w(), props.slot)
          dialog.replace(() => <UsageHistory tab={tab} meter={meter} />, undefined, "xlarge")
        }}>
          <UsageBar label={label()} window={w()} width={Math.max(4, Math.min(18, available() - label().length))} reset={false} />
          <Show when={quotaReset(w().resetsAt, clock(), sidebarLayout(dimensions().width).content)?.sidebar}>
            {reset => <text fg={theme.text}>{reset()}</text>}
          </Show>
          <Show when={quotaNote(w(), clock())}>
            {note => <text fg={theme.textMuted}>{note()}</text>}
          </Show>
          <Show when={w().sinceHitTokens != null || w().primary}>
            <text fg={theme.textMuted}>{sinceHit(w())}</text>
          </Show>
        </box>
      )}
    </Show>
  )
}

const extraMoney = (minor        , exponent        , currency        ) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency }).format(minor / 10 ** exponent)

/** The meters of whoever pays for this tab's model: the Claude plan, the OpenCode Go plan, or nobody. */
export function UsageSection() {
  const kind = createMemo(() => providerKind(store.model))
  return (
    <Switch fallback={<Section title="Usage" right={<HistoryButton />} />}>
      <Match when={!store.engine && kind() === "anthropic" && limits.available && (limits.fiveHour || limits.week)}>
        <Section title="Usage" right={<text fg={theme.textMuted} ref={commandHelp("usage.history", "Usage history")} onMouseUp={() => runCommand("usage.history")}>{catalog.plan ? planTitle() + " ›" : "History ›"}</text>}>
          <Show when={limits.rolling !== false}>
            <Meter engine="claude" slot="fiveHour" label="5-hour " window={liveWindow(limits.fiveHour, "fiveHour")} />
          </Show>
          <Meter engine="claude" slot="week" label="Weekly " window={liveWindow(limits.week, "week")} />
          {/* Per-model weekly limits (Fable on Max and up: at most a share of the weekly limit). */}
          <For each={limits.scoped ?? []}>
            {(w) => (
              <box>
                <Meter engine="claude" slot={"model/" + w.name} label={`${w.name} `.padEnd(7).slice(0, Math.max(7, w.name.length + 1))} window={w} />
                <Show when={w.allowance}>
                  <text fg={theme.textMuted}>up to {w.allowance}% of the weekly limit</text>
                </Show>
              </box>
            )}
          </For>
          <Show when={limits.offer && limits.rolling !== false}>
            <text fg={theme.warning} ref={commandHelp("usage.reset", "Quota reset")} onMouseUp={() => runCommand("usage.reset")}>
              ↻ {limits.offer.label} available{limits.offer.weekly ? " (counts toward weekly)" : ""}
            </text>
          </Show>
          <Show when={limits.extra}>
            {(extra                                        ) => (
              <text fg={theme.textMuted} ref={commandHelp("usage.extra", "Extra usage")} onMouseUp={() => runCommand("usage.extra")}>
                Extra usage{" "}
                <span style={{ fg: extra().enabled ? theme.warning : theme.textMuted }}>{extra().enabled ? "on" : "off"}</span>
                <Show when={extra().used > 0 || extra().enabled}>
                  {" · "}
                  {extraMoney(extra().used, extra().exponent, extra().currency)}
                  {extra().limit ? ` of ${extraMoney(extra().limit , extra().exponent, extra().currency)}` : ""} spent
                </Show>
              </text>
            )}
          </Show>
        </Section>
      </Match>
      <Match when={store.engine && store.quota?.length}>
        <Section title={store.engine === "codex" ? "Codex usage" : "Usage"} right={<HistoryButton />}>
          <For each={displayQuota(store)}>{(item) => <Meter label={item.name + " "} window={item} />}</For>
        </Section>
      </Match>
      <Match when={kind() === "go" && catalog.go}>
        <Section title="OpenCode Go" right={<HistoryButton />}>
          <Meter engine="go" slot="rolling" label="Rolling " window={catalog.go?.rolling} />
          <Meter engine="go" slot="weekly" label="Weekly  " window={catalog.go?.weekly} />
          <Meter engine="go" slot="monthly" label="Monthly " window={catalog.go?.monthly} />
        </Section>
      </Match>
      <Match when={kind() === "local"}>
        <Section title="Usage" right={<HistoryButton />}>
          <text fg={theme.textMuted} ref={commandHelp("usage.history", "Usage history")} onMouseUp={() => runCommand("usage.history")}>Local model · free, no limits</text>
        </Section>
      </Match>
    </Switch>
  )
}

function LoginSection() {
  const [open, setOpen] = createSignal(false)
  const privateScreen = createMemo(() => !headlessWindow() && !!process.stdin.isTTY && !remoteState().running)
  const [connections] = createResource(
    () => ({ revision: connectionRevision(), localProfile: open() && privateScreen() }),
    options => providerConnections(options).catch(() => undefined),
  )
  const count = createMemo(() => {
    const rows = connections()
    return rows && { active: rows.filter(row => row.active).length, total: rows.length }
  })
  const login = event => {
    if (event.button === 0 || event.button === 2) runCommand("auth.login")
  }
  return <box flexShrink={0}>
    <box flexDirection="row" height={1} gap={1}>
      <box flexGrow={1} minWidth={0}
        ref={helpRef(() => open() ? "Collapse connections" : "Expand connections", "Right-click to sign in or change provider settings.")}
        onMouseUp={event => {
          if (event.button === 0) setOpen(value => !value)
          if (event.button === 2) login(event)
        }}>
        <text selectable={false} fg={theme.text} wrapMode="none" truncate><b>{open() ? "▾" : "▸"} Connections</b></text>
      </box>
      <text selectable={false} flexShrink={0} wrapMode="none" fg={count()?.active ? theme.success : theme.textMuted}
        ref={commandHelp("auth.login", "Active connections", "Active / total · Click to log in or switch accounts.")}
        onMouseUp={login}>{count() ? `${count().active}/${count().total}` : connections.loading ? "…" : "—"} ›</text>
    </box>
    <Show when={open()}>
      <Switch>
        <Match when={connections.loading}><text fg={theme.textMuted}>  Checking connections…</text></Match>
        <Match when={!connections()}><text fg={theme.textMuted}>  Status unavailable</text></Match>
        <Match when={true}>
          <For each={connections()} fallback={<text fg={theme.textMuted}>  No connections</text>}>{row =>
            <box flexDirection="row" height={1} gap={1} paddingLeft={2} onMouseUp={login}
              ref={helpRef(row.name, row.status + " · Click to manage logins.")}>
              <text selectable={false} flexShrink={0} fg={row.active ? theme.success : theme.textMuted}>●</text>
              <text selectable={false} fg={theme.text} wrapMode="none" truncate>{row.name}</text>
              <text selectable={false} fg={theme.textMuted} wrapMode="none" truncate flexGrow={1}>{row.status}</text>
            </box>
          }</For>
        </Match>
      </Switch>
    </Show>
  </box>
}

function McpSection() {
  const [open, setOpen] = createSignal(false)
  const view = createMemo(() => mcpSidebar(store.mcp, true))
  const status = event => {
    if (event.button === 0 || event.button === 2) runCommand(event.button === 2 ? "mcp.settings" : "mcp.list")
  }
  return <box flexShrink={0}>
    <box flexDirection="row" height={1} gap={1}>
      <box flexGrow={1} minWidth={0}
        ref={helpRef(() => open() ? "Collapse MCP servers" : "Expand MCP servers", "Right-click to manage servers for this harness.")}
        onMouseUp={event => {
          if (event.button === 0) setOpen(value => !value)
          if (event.button === 2) runCommand("mcp.settings")
        }}>
        <text selectable={false} fg={theme.text} wrapMode="none" truncate><b>{open() ? "▾" : "▸"} MCP servers</b></text>
      </box>
      <text selectable={false} flexShrink={0} wrapMode="none"
        fg={view().failed ? theme.error : view().active ? theme.success : theme.textMuted}
        ref={commandHelp("mcp.list", "Active MCP servers", "Click for status. Right-click for settings.")}
        onMouseUp={status}>{view().active}/{view().total}{view().failed ? " !" : ""} ›</text>
    </box>
    <Show when={open()}>
      <For each={view().rows} fallback={<text fg={theme.textMuted}>  No MCP servers</text>}>{server =>
        <box flexDirection="row" height={1} gap={1} paddingLeft={2} onMouseUp={status}
          ref={helpRef(server.name, server.status + " · Click for status. Right-click for settings.")}>
          <text selectable={false} flexGrow={1} wrapMode="none" truncate fg={theme.text}>{server.name}</text>
          <text selectable={false} flexShrink={0} fg={server.tone === "muted" ? theme.textMuted : theme[server.tone]}>{server.status}</text>
        </box>
      }</For>
      <text selectable={false} fg={theme.primary} onMouseUp={event => {
        if (event.button === 0 || event.button === 2) runCommand("mcp.settings")
      }}>  MCP settings ›</text>
    </Show>
  </box>
}

export function TasksSection(props) {
  const entries = createMemo(() => props.entries ?? taskEntries())
  const view = useContext(TabView)
  const cached = () => view?.feed.entries() === entries() ? view : undefined
  const counts = createMemo(() => cached()?.work() ?? workCounts(entries()))
  const running = () => counts().workers.running + counts().tasks.running
  const visible = createMemo(() => cached()?.recent()(props.full) ?? recentWork(entries(), props.full ? 40 : 4))
  const groups = createMemo(() =>
    TASK_KINDS.map((kind) => ({ ...kind, items: visible().filter((entry) => entry.kind === kind.id) })).filter((group) => group.items.length),
  )
  return (
    <Show when={entries().length}>
      <Section
        title="Work"
        collapsible={entries().length > 2}
        right={<text fg={running() ? theme.secondary : theme.textMuted}>{counts().workers.running} {counts().workers.running === 1 ? "agent" : "agents"} · {counts().tasks.running} {counts().tasks.running === 1 ? "task" : "tasks"}</text>}
      >
        <Index each={groups()}>
          {(group) => (
            <>
              <Show when={groups().length > 1}>
                <text fg={theme.textMuted}>{group().title}</text>
              </Show>
              <Index each={group().items}>
                {(entry) => (
                  <box flexShrink={0} ref={helpRef("Work details", "Open the recorded activity and result for this task.")} onMouseUp={() => actions.task(entry())}>
                    <box flexDirection="row" gap={1}>
                      <Show when={entry().running} fallback={<text flexShrink={0} fg={entry().failed ? theme.error : theme.textMuted}>{entry().failed ? "✗" : entry().indexed && !entry().end ? "◇" : "✓"}</text>}>
                        <Spinner color={entry().kind === "subagent" || entry().kind === "remote" ? theme.secondary : theme.textMuted} />
                      </Show>
                      <text fg={entry().part && entry().part === store.child ? theme.primary : entry().running ? theme.text : theme.textMuted} wrapMode="none" truncate flexShrink={1}>
                        {entry().title.replace(" Subagent — ", ": ")}
                      </text>
                    </box>
                    <Show when={props.full && agentIdentity(entry())}>
                      {identity => <text fg={theme.secondary} wrapMode="none" truncate>{"  " + identity().label}</text>}
                    </Show>
                    <Show when={entry().activity || (props.full && entry().detail)}>
                      <text fg={theme.textMuted} wrapMode="none" truncate>{"  " + (entry().activity || entry().detail)}</text>
                    </Show>
                  </box>
                )}
              </Index>
            </>
          )}
        </Index>
        <Show when={visible().length < entries().length}>
          <text fg={theme.primary} ref={commandHelp("tasks.all", "All work")} onMouseUp={() => runCommand("tasks.all")}>View all work ›</text>
        </Show>
      </Section>
    </Show>
  )
}

function PlanItems(props) {
  return <For each={props.items}>{(item, index) =>
    <text wrapMode="word" fg={item.status === "in_progress" ? theme.warning : item.status === "completed" ? theme.success : theme.text}>
      {index() + 1}. {item.status === "completed" ? "[✓]" : item.status === "in_progress" ? "[•]" : "[ ]"} {item.content}
    </text>
  }</For>
}

function planProgress(plan) {
  return plan?.items ? plan.done + "/" + plan.items.length : plan?.approval ?? ""
}

export function PlanDialog() {
  const dimensions = useTerminalDimensions()
  const [source, setSource] = createSignal(false)
  return (
    <box paddingLeft={3} paddingRight={3} paddingBottom={1} gap={1}>
      <box flexDirection="row" gap={2}>
        <text fg={theme.primary} attributes={TextAttributes.BOLD}>Plan</text>
        <text fg={theme.secondary} flexGrow={1}>{planProgress(currentPlan())}</text>
        <text fg={theme.textMuted} onMouseUp={() => dialog.pop()}>esc</text>
      </box>
      <Show when={currentPlan()} fallback={<text fg={theme.textMuted}>No current plan.</text>}>
        {plan => <scrollbox maxHeight={Math.max(4, dimensions().height - 10)}>
          <Show when={plan().items}>
            <PlanItems items={plan().items} />
            <text fg={theme.textMuted}>[✓] Completed   [•] In progress   [ ] Pending</text>
            <Show when={plan().approval}><text fg={theme.secondary}>{plan().approval}</text></Show>
          </Show>
          <Show when={plan().items && plan().markdown}>
            <text fg={theme.primary} onMouseUp={() => setSource(value => !value)}>{source() ? "▼ Full plan" : "▶ Full plan"}</text>
          </Show>
          <Show when={(!plan().items || source()) && plan().markdown}>
            {text => <markdown syntaxStyle={syntax()} content={text()} fg={theme.markdownText} bg={theme.backgroundPanel} conceal={true} />}
          </Show>
        </scrollbox>}
      </Show>
    </box>
  )
}

const openPlan = () => dialog.replace(() => <PlanDialog />, undefined, "xlarge")

export function PlanSection() {
  return <Show when={store.mode === "plan" && !currentPlan()}>
    <Section title="Plan"><text fg={theme.textMuted}>Planning… (read-only)</text></Section>
  </Show>
}

function TodoSection() {
  return <Show when={currentPlan()?.items}>
    {items => <Section title="Todo" collapsible={items().length > 2}
      right={<text fg={theme.textMuted}>{planProgress(currentPlan())}</text>}>
      <PlanItems items={items()} />
    </Section>}
  </Show>
}

export function FilesSection() {
  const files = createMemo(() => Object.entries(store.files))
  return (
    <Show when={files().length}>
      <Section title="Modified Files" collapsible={files().length > 2}>
        <For each={files()}>
          {([file, diff]) => (
            <box flexDirection="row" gap={1} justifyContent="space-between">
              <text fg={theme.textMuted} wrapMode="none" truncate flexShrink={1}>
                {file}
              </text>
              <box flexDirection="row" gap={1} flexShrink={0}>
                <Show when={diff.additions}>
                  <text fg={theme.diffAdded}>+{diff.additions}</text>
                </Show>
                <Show when={diff.deletions}>
                  <text fg={theme.diffRemoved}>-{diff.deletions}</text>
                </Show>
              </box>
            </box>
          )}
        </For>
      </Section>
    </Show>
  )
}

export function PluginsSection() {
  const external = createMemo(() => pluginStatus().filter((plugin) => plugin.source !== "internal"))
  const claude = createMemo(() => store.engine ? [] : store.plugins)
  const skills = createMemo(() => store.engine ? 0 : store.skills.length)
  const count = createMemo(() => claude().length + external().length)
  return (
    <Show when={count() || skills()}>
      <Section title="Plugins" collapsible={count() > 2}>
        <For each={claude()}>
          {(plugin) => (
            <text fg={theme.text} wrapMode="none" truncate>
              <span style={{ fg: theme.success }}>•</span> {plugin.name}
              <span style={{ fg: theme.textMuted }}> {plugin.version ?? ""} claude</span>
            </text>
          )}
        </For>
        <For each={external()}>
          {(plugin) => (
            <text fg={theme.text} wrapMode="none" truncate ref={commandHelp("plugins.list", "Plugins")} onMouseUp={() => runCommand("plugins.list")}>
              <span style={{ fg: plugin.active ? theme.success : plugin.enabled ? theme.error : theme.textMuted }}>•</span> {plugin.id}
              <span style={{ fg: theme.textMuted }}> Clanker-Code</span>
            </text>
          )}
        </For>
        <Show when={skills()}>
          <text fg={theme.textMuted}>
            {skills()} skill{skills() === 1 ? "" : "s"}
            {store.agents.length ? ` · ${store.agents.length} agent${store.agents.length === 1 ? "" : "s"}` : ""}
          </text>
        </Show>
      </Section>
    </Show>
  )
}

/** The same schedule data drives the terminal and the web controls. */
function ControlRow(props) {
  const row = createMemo(() => (clock(), configRevision(), scheduleControls(store).find((item) => item.id === props.id)))
  return <PlanRow {...row()} color={theme[row().color] ?? theme.warning} />
}

/** Schedules: how much is planned for this tab; click to toggle, right click to edit. */
export const SchedulesRow = () => <ControlRow id="schedules" />
/** Resume at: the next planned resume (a break's own is on the Break row). */
export const ResumeRow = () => <ControlRow id="resume" />
/** Stop at: the closest planned stop (a time, then a limit level, then near any limit). */
export const StopAfterRow = () => <ControlRow id="stop" />
/** Break (it was "Pause"): click to pause or resume, right click to schedule. */
export function PauseBar() {
  const git=()=>repoControl(store.cwd || process.cwd())
  const row = createMemo(() => (clock(),configRevision(),scheduleControls(store).find(item=>item.id==="break")))
  return <box flexDirection="row" height={1} gap={1} flexShrink={0}>
    <box flexGrow={1} minWidth={0} overflow="hidden">
      <PlanRow {...row()} label={row().on ? "Paused" : "Break"} shortLabel={row().on ? "Paused" : "Break"}
        color={theme[row().color] ?? theme.warning}/>
    </box>
    <text fg={git().on?theme.text:theme.textMuted} selectable={false} flexShrink={0}
      ref={commandHelp("repo.auto","Git Auto",()=>git().status||"Click to review automatic Git actions. Right-click for options.")}
      onMouseUp={e=>{if(e.button===0||e.button===2)runCommand(e.button===2?"repo.settings":"repo.auto")}}>
      <span style={{fg:git().error?theme.error:git().busy?theme.warning:git().on?theme.success:theme.textMuted}}>{git().on?"●":"○"}</span>{" Auto"}
    </text>
    <text fg={theme.secondary} selectable={false} flexShrink={0} ref={commandHelp("repo.push","Build & push all","Review changed files and update all Git repositories in this workspace.")}
      onMouseUp={e=>{if(e.button===0)runCommand("repo.push")}}>↑ Push</text>
    <text fg={theme.primary} selectable={false} flexShrink={0} ref={commandHelp("repo.release","Build, push & release","Review, build and push the workspace with new release tags.")}
      onMouseUp={e=>{if(e.button===0)runCommand("repo.release")}}>◆ Release</text>
  </box>
}

/** One switch row of the sidebar's footer: a click runs `toggle`, a right click `settings`. */
function SwitchRow(props) {
  return (
    <PlanRow
      icon={props.on ? "◉" : "○"}
      color={theme.success}
      on={props.on}
      label={props.label}
      shortLabel={props.shortLabel}
      action={`Left ${props.on ? "off" : "on"} · Right ${props.option ?? "settings"}`}
      click={props.toggle}
      right={props.settings}
    />
  )
}

export function AutoResumeToggle() {
  const on = () => (configRevision(), config.autoResume !== false)
  const one = () => (configRevision(), config.autoResumeMode === "one")
  const git=()=>repoControl(store.cwd || process.cwd())
  return <box flexDirection="row" height={1} flexShrink={0}>
    <box flexGrow={1} minWidth={0} overflow="hidden">
      <PlanRow icon={on()?"◉":"○"} on={on()} color={theme.success} label="Auto-resume"
        action="Click to toggle · Right-click for mode" hint={on()?(one()?"On · one tab":"On · all tabs"):"Off"}
        click="auto.resume.toggle" right="auto.resume.mode" />
    </box>
    <text width={16} textAlign="center" fg={theme.primary} selectable={false} flexShrink={0} wrapMode="none" truncate
      ref={commandHelp("repo.remote","Git destination",()=>git().remote||"Choose a remote for Push and Release")}
      onMouseUp={e=>{if(e.button===0||e.button===2)runCommand(e.button===2?"repo.settings":"repo.remote")}}>{git().label}</text>
  </box>
}


/** Fable fallback: a Fable tab at the Fable limit goes on with another model, its level raised. */
export function FableFallbackToggle() {
  const rule = () => (configRevision(), fableFallback())
  return (
    <SwitchRow
      on={rule().enabled}
      label={rule().enabled ? "Fable fallback on" : "Fable fallback off"}
      toggle="fable.fallback.toggle"
      settings="fable.fallback.settings"
    />
  )
}

/** Back to Fable: after a used-up Fable limit resets, Opus/Sonnet/Haiku tabs return to Fable, their level lowered. */
export function FableReturnToggle() {
  const rule = () => (configRevision(), fableUpgrade())
  return (
    <SwitchRow
      on={rule().enabled}
      label={rule().enabled ? "Back to Fable on" : "Back to Fable off"}
      toggle="fable.upgrade.toggle"
      settings="fable.upgrade.settings"
    />
  )
}

export function OrchestratorToggle() {
  const on = () => (configRevision(), config.subagents !== false && orchestrator().enabled)
  const routing = () => (configRevision(), config.subagents !== false && subagentRouting().enabled)
  return (
    <SwitchRow
      on={on()}
      label={`Orchestrator mode ${on() ? "on" : "off"}${routing() ? " · routing on" : ""}`}
      shortLabel={`Orchestrator ${on() ? "on" : "off"}`}
      toggle="orchestrator.toggle"
      settings="orchestrator.settings"
    />
  )
}


/**
 * This window's Remote server: off / on with how many devices are connected, and who is typing from afar right now
 * (a remote device's keys act here as if typed). A click turns it on or off; a right click opens its settings.
 */
export function RemoteRow() {
  const live = () => (clock(), configRevision(), remoteState())
  const typing = () => live().clients.find((client) => client.lastInput && clock() - client.lastInput < 5000)
  const label = () =>
    live().running ? `Remote server · ${live().clients.length} connected${typing() ? ` · ⇄ ${typing().name} typing` : ""}` : "Remote server off"
  const compact = () => typing() ? `⇄ ${typing().name} typing` : `Remote · ${live().clients.length} connected`
  return <SwitchRow on={live().running} label={label()} shortLabel={compact()} toggle="remote.toggle" settings="remote.settings" />
}

/** Remote connect: control another computer's Clanker-Code from this terminal. */
export function RemoteConnectRow() {
  return <PlanRow icon="⇄" accent label="Remote connect" action="Connect to another PC" click="remote.connect" right="remote.connect" />
}

export function AccessRow() {
  return <PlanRow {...accessControl(store)} color={theme.primary} />
}

/** The harness the tab's model runs in, with its version when it is known. */
function engineLabel(room) {
  const name = store.engine ? (harnessById(store.engine)?.name ?? store.engine).replace(/ \(.*\)$/, "") : "Claude Code"
  const version = store.engine ? store.engineVersion : store.version
  const label = version ? name + " " + version : name
  return label.length <= room ? label : name
}

function location() {
  const home = os.homedir()
  const dir = home && store.cwd.startsWith(home) ? "~" + store.cwd.slice(home.length) : store.cwd
  return store.branch ? dir + ":" + store.branch : dir
}

function FollowupRow(props) {
  const dimensions = useTerminalDimensions()
  const width = () => sidebarLayout(dimensions().width).content
  const [hover, setHover] = createSignal(false)
  const together = () => props.row.together
  return (
    <box flexDirection="row" flexShrink={0} gap={1}>
      <box flexGrow={1} flexShrink={1} minWidth={0}>
        <PlanRow {...props.row} color={theme[props.row.color]} extra=""
          label={width() < 34 ? props.row.label.replace(" · ", " ") : props.row.label} />
      </box>
      <box flexShrink={0} backgroundColor={hover() ? theme.backgroundElement : theme.backgroundPanel}
        ref={helpRef("Send queued prompts together", "Click to switch between combined and separate turns. Right-click for queue settings.")}
        onMouseOver={() => setHover(true)}
        onMouseOut={() => setHover(false)}
        onMouseUp={event => {
          if (event.button === 0) runCommand("codex.queue.together")
          if (event.button === 2) runCommand("codex.queue")
        }}>
        <text fg={theme.textMuted} selectable={false} wrapMode="none">
          {width() >= 32 ? "Together " : "All "}<span style={{fg:together() ? theme.success : theme.primary}}>{together() ? "Yes" : "No"}</span>
        </text>
      </box>
    </box>
  )
}

function ThinkingRow() {
  const [hover, setHover] = createSignal(false)
  return (
    <box flexDirection="row" gap={1} flexShrink={0}>
      <box flexGrow={1}>
        <PlanRow icon={showThinking() ? "◉" : "○"} label="Thinking" on={showThinking()} color={theme.success}
          click="session.toggle.thinking" right="session.expand.thinking"
          action={showThinking() ? "Hide thinking summaries" : "Show thinking summaries"} />
      </box>
      <box flexShrink={0} backgroundColor={hover() ? theme.backgroundElement : theme.backgroundPanel}
        ref={helpRef(() => thinkingOpen() ? "Collapse summaries by default" : "Expand summaries by default",
          "Choose whether available thinking summaries start expanded in the conversation.")}
        onMouseOver={() => setHover(true)}
        onMouseOut={() => setHover(false)}
        onMouseUp={event => {
          if (event.button === 0 || event.button === 2) runCommand("session.expand.thinking")
        }}>
        <text fg={thinkingOpen() || hover() ? theme.primary : theme.textMuted} selectable={false}>
          {thinkingOpen() ? "▾ Expanded" : "▸ Collapsed"}
        </text>
      </box>
    </box>
  )
}

function SessionControls() {
  const dimensions = useTerminalDimensions()
  const followup = createMemo(() => followupControl(store))
  const waiting = createMemo(() => active().waitingItems().length)
  return (
    <box flexShrink={0} gap={dimensions().height >= 36 ? 1 : 0}>
      <box flexShrink={0}>
        <ThinkingRow />
        <OrchestratorToggle />
      </box>
      <box flexShrink={0}>
        <PlanRow icon="≡" label="Prompt queue" on={!!waiting()} color={theme.primary}
          extra={" · " + waiting()} click="prompts.queue" right="prompts.schedule" action="Open · Right schedule" />
        <Show when={followup()}>{row => <>
          <FollowupRow row={row()} />
          <PlanRow icon="№" label={"Organized · " + (row().organized ? "Yes" : "No")}
            on={row().organized} color={theme.success}
            click="codex.queue.organized" right="codex.queue" action="Send ready prompts together as numbered requests" />
        </>}</Show>
      </box>
      <box flexShrink={0}>
        <SchedulesRow />
        <ResumeRow />
        <StopAfterRow />
        <Show when={showFableControls(store)}>
          <FableFallbackToggle />
          <FableReturnToggle />
        </Show>
        <AutoResumeToggle />
        <PauseBar />
      </box>
    </box>
  )
}

function WorkspaceControls(props) {
  const dimensions = useTerminalDimensions()
  return (
    <box flexShrink={0}>
      <RemoteRow />
      <RemoteConnectRow />
      <PlanRow {...botControl("discord")} color={theme.success} />
      <PlanRow {...botControl("app")} color={theme.success} />
      <box flexShrink={0} paddingTop={props.split ? 1 : 0}>
        <Show when={props.split}><text fg={theme.text} attributes={TextAttributes.BOLD}>Harness</text></Show>
        <AccessRow />
        <PlanRow {...harnessControl()} color={theme.primary} />
        <box paddingTop={1} flexShrink={0}>
          <PlanRow icon="≈" label="Session Token Costs .md" on color={theme.textMuted} click="setup.context" right="setup.context" action="Inspect usage and context" />
        </box>
      </box>
      <Show when={dimensions().height >= 20}>
        {/* This harness and its version; to the right, the harness the tab's model runs in. */}
        <box flexDirection="row" justifyContent="space-between" gap={1}>
          <text fg={theme.textMuted} wrapMode="none" flexShrink={0}>
            <span style={{ fg: theme.success }}>•</span> <span style={{ fg: theme.text }}><b>{APP_NAME}</b></span> {appVersion()}
          </text>
          <text fg={theme.textMuted} wrapMode="none" truncate flexShrink={1}>
            {engineLabel(sidebarLayout(dimensions().width).content - APP_NAME.length - appVersion().length - 4)}
          </text>
        </box>
      </Show>
    </box>
  )
}

function Footer(props) {
  return (
      <box flexShrink={0} paddingTop={1}>
        <text fg={theme.text} wrapMode="none" truncate>
          <b>{props.workspace ? "Connections" : "Session controls"}</b>
        </text>
        <Show when={!props.workspace}>
          <Slot name="sidebar_footer" mode="single_winner" session_id={store.sessionID ?? ""}>
            <SessionControls />
          </Slot>
        </Show>
        <Show when={!props.split}>
          <box paddingTop={1} flexDirection="row" gap={1}>
            <text fg={theme.text} attributes={TextAttributes.BOLD}>Connections</text>
            <text fg={theme.textMuted} flexGrow={1} wrapMode="none" truncate>{location()}</text>
          </box>
        </Show>
        <Show when={props.workspace || !props.split}>
          <WorkspaceControls split={props.split} />
        </Show>
      </box>
  )
}

// The side panel's tabs (as in opencode's desktop app): everything, the files, or the work in progress.
const SIDE_TABS = [
  { id: "session", title: "Session" },
  { id: "files", title: "Files" },
  { id: "work", title: "Work" },
]
const [sideTab, setSideTab] = createSignal("session")
export const nextSideTab = () => setSideTab((id) => SIDE_TABS[(SIDE_TABS.findIndex((tab) => tab.id === id) + 1) % SIDE_TABS.length].id)

function SideTabs(props) {
  return (
    <box flexShrink={0} flexDirection="row" gap={1} paddingBottom={props.compact ? 0 : 1}>
      <For each={SIDE_TABS}>
        {(tab) => (
          <box paddingLeft={1} paddingRight={1} backgroundColor={sideTab() === tab.id ? theme.backgroundElement : undefined} ref={helpRef("Sidebar tab", "Switch which group of session information is visible in this panel.")} onMouseUp={() => setSideTab(tab.id)}>
            <text fg={sideTab() === tab.id ? theme.text : theme.textMuted} attributes={sideTab() === tab.id ? TextAttributes.BOLD : undefined}>
              {tab.title}{tab.id === "work" && props.running ? " " + props.running : ""}
            </text>
          </box>
        )}
      </For>
    </box>
  )
}

function WorkflowButton(props) {
  const [hover, setHover] = createSignal(false)
  return (
    <box flexDirection="row" gap={1} paddingLeft={1} paddingRight={1} flexShrink={0}
      backgroundColor={hover() ? theme.border : theme.backgroundElement}
      onMouseOver={() => setHover(true)} onMouseOut={() => setHover(false)}
      ref={commandHelp(() => props.command)} onMouseUp={e => { if (e.button === 0) runCommand(props.command) }}>
      <text fg={theme.primary} flexGrow={1} wrapMode="none" truncate>{props.label}</text>
      <text fg={props.running ? theme.secondary : theme.textMuted} flexShrink={0}>
        {props.running ? props.running + " live  ›" : "›"}
      </text>
    </box>
  )
}

function WorkspaceHeader(props) {
  const setup = createMemo(() => {
    configRevision()
    const own = !config.agentMixFile || config.agentMixFile === "prompt"
    return setupName((own && config.sessionAgentMix?.[store.sessionID]) || config.agentMix)
  })
  return (
    <box flexShrink={0} gap={props.compact ? 0 : 1}>
      <text fg={theme.text} attributes={TextAttributes.BOLD}>Workspace</text>
      <text fg={theme.textMuted} wrapMode="none" truncate>{location()}</text>
      <box flexDirection="row" gap={1} paddingLeft={1} paddingRight={1} backgroundColor={theme.backgroundElement}
        ref={commandHelp("setup.list", "Setups")} onMouseUp={() => runCommand("setup.list")}>
        <text fg={theme.primary} flexShrink={0}>◇  Setups</text>
        <text fg={theme.textMuted} flexGrow={1} wrapMode="none" truncate textAlign="right">{setup()}</text>
        <text fg={theme.textMuted} flexShrink={0}>›</text>
      </box>
    </box>
  )
}

function SessionHeader(props) {
  const title = createMemo(() => store.title ?? "New session")
  return (
    <box flexShrink={0}>
      <box paddingBottom={props.compact ? 0 : 1}>
        <Slot name="sidebar_title" mode="single_winner" session_id={store.sessionID ?? ""} title={title()}>
          <text fg={theme.text} attributes={TextAttributes.BOLD} wrapMode="none" truncate>{title()}</text>
        </Slot>
      </box>
      <SideTabs compact={props.compact} running={props.running} />
      <box flexDirection="row" flexShrink={0} backgroundColor={theme.backgroundElement}>
        <box flexGrow={1}><WorkflowButton command="tasks.game" label="▦ Game  Studio" /></box>
        <WorkflowButton command="tasks.factory" label="Factory" />
      </box>
      <WorkflowButton command="tasks.workflow" label="⑂  Workflow map" running={props.running} />
      <box flexDirection="row" flexShrink={0} backgroundColor={theme.backgroundElement}>
        <box flexGrow={1} minWidth={0}><WorkflowButton command="usage.history" label="▥  Usage history" /></box>
        <text fg={theme.primary} selectable={false} flexShrink={0} wrapMode="none"
          ref={commandHelp("work.memoryclean", "AiTrash · review files for cleanup")}
          onMouseUp={e => { if (e.button===0) runCommand("work.memoryclean") }}>{" 🗑 "}</text>
      </box>
      <Show when={currentPlan()}>
        {plan => <box flexDirection="row" gap={1} paddingLeft={1} paddingRight={1} backgroundColor={theme.backgroundElement}
          ref={helpRef("Current plan", "Open the session’s plan and review its steps and progress.")} onMouseUp={e => { if (e.button === 0) openPlan() }}>
          <text fg={theme.primary} flexGrow={1} wrapMode="none" truncate>☑  Plan</text>
          <text fg={theme.secondary} wrapMode="none" truncate>{planProgress(plan())}  ›</text>
        </box>}
      </Show>
    </box>
  )
}

// Model details live in the session column. The drawer keeps the compact
// original view because the active model is also in the composer.
function SessionDetails() {
  const context = createMemo(() => showDetails() ? shownContext(store) : undefined)
  function Detail(props) {
    return (
      <box flexDirection="row" gap={1} flexShrink={0} ref={commandHelp(() => props.command, () => props.label)} onMouseUp={() => runCommand(props.command)}>
        <text fg={theme.textMuted} width={8}>{props.label}</text>
        <text fg={props.color ?? theme.text} wrapMode="none" truncate flexGrow={1} textAlign="right">{props.value}</text>
      </box>
    )
  }
  return (
    <box flexShrink={0}>
      <Detail label="Model" command="model.list" value={active().modelLabel()} />
      <Detail label="Variant" command="variant.list" color={theme.warning}
        value={isSolInstant(store.model) ? "Instant" : store.effort || store.nativeEffort || "default"} />
      <Show when={context()?.tokens}>
        <Detail label="Context" command="context.limit" value={(context().estimated ? "~" : "") +
          context().tokens.toLocaleString() + (context().percent ? " · " + context().percent + "%" : " tokens")} />
      </Show>
    </box>
  )
}

function Sidebar(props) {
  const dimensions = useTerminalDimensions()
  const compact = () => dimensions().height <= 32
  const separate = () => !props.layout.combined
  const scrollFooter = () => dimensions().height < (props.layout.combined ? 32 : props.workspace ? 21 : 24)
  const running = createMemo(() => {
    let count = 0
    // taskEntries puts live calls first.
    for (const entry of props.entries) {
      if (!entry.running) break
      count++
    }
    return count
  })
  return (
    <box
      backgroundColor={theme.backgroundPanel}
      width={props.layout.width}
      flexShrink={0}
      height="100%"
      paddingLeft={props.layout.padding}
      paddingRight={props.layout.padding}
      onMouseUp={event => event.stopPropagation()}
    >
      <Show when={props.workspace} fallback={<SessionHeader compact={compact()} running={running()} />}>
        <WorkspaceHeader compact={compact()} />
      </Show>
      <scrollbox flexGrow={1} minHeight={0} horizontalScrollbarOptions={{ visible: false }} verticalScrollbarOptions={{ visible: false }}>
        <box flexShrink={0} gap={compact() ? 0 : 1} paddingRight={1} paddingTop={separate() ? 1 : 0}>
          <Switch>
            <Match when={props.workspace}>
              <Slot name="sidebar_workspace" session_id={store.sessionID ?? ""} />
            </Match>
            <Match when={sideTab() === "files"}>
              <FilesSection />
              <FileTreeSection />
            </Match>
            <Match when={sideTab() === "work"}>
              <TasksSection entries={props.entries} full />
              <SidebarServers />
              <PlanSection />
              <TodoSection />
              <Show when={!props.entries.length && !servers().length && !currentPlan()}>
                <text fg={theme.textMuted}>No tasks, plan or checklist in this session yet.</text>
              </Show>
            </Match>
            <Match when={true}>
              <box flexShrink={0}>
                <Show when={separate()}><SessionDetails /></Show>
                <LoginSection />
                <McpSection />
              </box>
              <Show when={!separate()}>
                <Slot name="sidebar_workspace" session_id={store.sessionID ?? ""} />
              </Show>
              <Slot name="sidebar_content" session_id={store.sessionID ?? ""} />
            </Match>
          </Switch>
        </box>
        <Show when={scrollFooter()}>
          <Footer workspace={props.workspace} split={separate()} scrolling />
        </Show>
      </scrollbox>
      <Show when={!scrollFooter()}>
        <Footer workspace={props.workspace} split={separate()} />
      </Show>
    </box>
  )
}

function Overlay(props) {
  onCleanup(dismissSidebars)
  useLayer({
    priority: 90, commands: () => [],
    handler: event => {
      if (event.name !== "escape" || dialog.open) return false
      dismissSidebars()
      return true
    },
  })
  return (
    <box position="absolute" top={0} left={0} right={0} bottom={0} zIndex={1500}
      alignItems={props.layout.left ? "flex-start" : "flex-end"}
      backgroundColor={RGBA.fromInts(0, 0, 0, 70)} onMouseUp={dismissSidebars}>
      <Sidebar workspace={props.layout.right && !props.layout.combined} layout={props.layout} entries={props.entries} />
    </box>
  )
}

// Keep the center mounted during resize and layout changes, including while
// the prompt has a draft or the transcript is scrolled back into history.
export function Sidebars(props) {
  const dimensions = useTerminalDimensions()
  const layout = createMemo(() => sidebarLayout(dimensions().width))
  const shown = () => sidebarShown(dimensions().width)
  return (
    <box flexDirection="row" flexGrow={1} minHeight={0}>
      <Show when={shown() && layout().docked && layout().left}>
        <Sidebar layout={layout()} entries={props.entries} />
      </Show>
      {props.children}
      <Show when={shown() && layout().docked && layout().right}>
        <Sidebar workspace={!layout().combined} layout={layout()} entries={props.entries} />
      </Show>
      <Show when={shown() && !layout().docked}>
        <Overlay layout={layout()} entries={props.entries} />
      </Show>
    </box>
  )
}

export function DialogSidebars() {
  const dimensions = useTerminalDimensions()
  return <DialogSelect title="Sidebars" filter={false}
    current={config.sidebarMode === "hide" ? "hide" : sidebarPlacement()}
    options={[
      { title: "Both sides", value: "both", description: "Session left · Workspace right at 110+ columns" },
      { title: "Session only", value: "session", description: "Left · usage, files, work and controls" },
      { title: "Workspace only", value: "workspace", description: "Right · setups, memory and connections" },
      { title: "Combined left", value: "left", description: "Both groups in one panel on the left" },
      { title: "Combined right", value: "right", description: "Both groups in one panel on the right" },
      { title: "Hidden", value: "hide", description: "Give the full width to chat" },
    ]}
    onSelect={item => { chooseSidebars(dimensions().width, item.value); dialog.pop() }}
  />
}
