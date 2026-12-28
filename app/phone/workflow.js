import { openUsageHistory } from "./history.js"
import { quotaValue, quotaNote } from "./quota.js"
export { quotaValue, quotaNote }
import { agentIdentity, compactAgentModel, liveTree, packedTree, workerTitleParts } from "./tree.js"
import { defaultHistoryMinutes, historyBar, historyMinutes, historyRanges, historyRows, historyWindow, prepareHistory } from "./workflowtime.js"
import { createWorkflowGame } from "./workflowgame.js"
export { workerTitleParts }

// The same read-only activity view is used on the web and in the phone PWA.
// It only consumes snapshots from Clanker-Code, never prompts a model.
const esc = value => String(value ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])
const number = n => Number.isFinite(n) ? n.toLocaleString() : "—"
const time = ms => {
  if (!Number.isFinite(ms) || ms < 0) return "—"
  const seconds = Math.floor(ms / 1000)
  return seconds < 60 ? (ms > 0 && !seconds ? "<1s" : seconds + "s")
    : seconds < 3600 ? Math.floor(seconds / 60) + "m " + seconds % 60 + "s"
    : Math.floor(seconds / 3600) + "h " + Math.floor(seconds / 60) % 60 + "m"
}
const status = (item, done = "Done") => item.running ? "Running" : item.failed ? "Failed" : item.saved ? "Saved" : done
const keyFor = tab => tab?.key ?? tab?.sessionId
const current = tab => tab?.spend?.current?.label || tab?.model || "Current provider"
function amount(data) {
  const dollars = data?.total
  if (!Number.isFinite(dollars) || (data.partial && !dollars && data.tokens)) return "—"
  const value = dollars > 0 && dollars < .0001 ? "<$0.0001" : "$" + dollars.toFixed(dollars < 1 ? 4 : 2)
  return (data.estimated || data.streaming ? "~" : "") + value + (data.partial ? "*" : "")
}

function metrics(label, data) {
  if (!data) return ""
  const prefix = data.thinkingEstimated ? "~" : ""
  const thinking = data.thinkingMs == null ? "—" : prefix + time(data.thinkingMs)
  const elapsed = data.elapsedMs == null ? "—" : (data.elapsedEstimated ? "~" : "") + time(data.elapsedMs)
  return '<div class="wf-metric"><div><b>' + label + '</b><span>' + (data.streaming ? "~" : "") + number(data.tokens) +
    ' tokens</span></div><div><b>' + esc(amount(data)) + '</b><span>' + (data.thinkingNow ? "● " : "") + 'Thinking ' + esc(thinking) +
    ' · ' + (data.elapsedNow ? "● " : "") + 'Elapsed ' + esc(elapsed) + '</span></div></div>'
}

function breakdown(label, data) {
  if (!data) return ""
  return '<section class="wf-block"><h4>' + esc(label) + '</h4>' + (data.mainUsage
    ? metrics("Main", data.mainUsage) + metrics("Subagents", data.subUsage)
    : metrics("Combined", data)) + '</section>'
}

// Preserve expansion while the current chat streams and the numbers change.
export function renderSpend(element, tab) {
  const spend = tab?.spend
  const extra = spend?.others ?? []
  const open = element.dataset.key === keyFor(tab) && element.querySelector("details")?.open
  const unknown = spend?.unattributed && ["mainUsage", "subUsage"].map((role, i) => {
    const item = spend.unattributed[role]
    const show = kind => item[kind + "Ms"] == null ? "—" :
      (item[kind + "Now"] ? "● " : "") + (item[kind + "Estimated"] ? "~" : "") + time(item[kind + "Ms"])
    return (i ? "Subagents" : "Main") + " · Thinking " + show("thinking") + " · Elapsed " + show("elapsed")
  })
  const html = spend ? '<details class="wf-spend"><summary>Whole session <span>' + (1 + extra.length) + ' provider' + (extra.length ? "s" : "") + '</span></summary>' +
    '<div class="wf-detail">' + [spend.current, ...extra].map(provider => breakdown(provider.label, provider)).join("") +
    '<small>' + (spend.total.cached ? number(spend.total.cached) + ' cached input tokens · ' : '') +
    '~ estimate · * partial · — unavailable</small>' + (unknown ? '<section class="wf-block"><h4>Timing · provider unknown</h4><small>' +
      unknown.map(esc).join("<br>") + '</small></section>' : "") + '</div></details>' +
    breakdown("", spend.total) + (extra.length ? breakdown(current(tab) + " · current", spend.current) : '<small>Current · ' + esc(current(tab)) + '</small>')
    : '<small>No usage recorded yet</small>'
  if (element.dataset.key === keyFor(tab) && element.dataset.content === html) return
  const focused = document.activeElement === element.querySelector("summary")
  element.dataset.key = keyFor(tab) ?? ""
  element.dataset.content = html
  element.innerHTML = html
  if (open && spend) element.querySelector("details").open = true
  if (focused) element.querySelector("summary")?.focus({ preventScroll: true })
}

export function quotaWindows(tab) {
  if (tab?.quota) return tab.quota
  if (tab?.modelValue?.includes("/")) return []
  const limits = tab?.limits ?? {}
  return [
    limits.fiveHour && { ...limits.fiveHour, name: "5-hour", label: "5h" },
    limits.week && { ...limits.week, name: "Weekly", label: "wk" },
    ...(limits.scoped ?? []),
  ].filter(Boolean)
}

// A sample used to calibrate percentage estimates is not a recorded hit.
export function sinceHitLabel(item) {
  const known = Number.isSafeInteger(item.sinceHitTokens) && item.sinceHitTokens >= 0
  if (!known && !item.primary) return ""
  return (known ? number(item.sinceHitTokens) : "—") + " tokens since last limit hit"
}

const icon = '<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M5 7v9a3 3 0 0 0 3 3h7M5 11h10"/><circle cx="5" cy="5" r="2"/><circle cx="18" cy="11" r="2.5"/><circle cx="18" cy="19" r="2.5"/></svg>'
const stamp = n => n ? new Date(n).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—"
const clamp = n => Math.min(100, Math.max(0, n))
export function identityLine(identity, compact = false) {
  if (!identity) return ""
  const harness = identity.harness ? '<span class="wf-harness">' + esc(identity.harness) + '</span>' : ""
  return '<span class="wf-identity" role="group" aria-label="' + esc(identity.label) + '" title="' + esc(identity.label) +
    '">' + harness + '<span>' + esc(compact ? compactAgentModel(identity.model, 17) : identity.model) + '</span><span class="wf-variant">' + esc(identity.variant) + '</span></span>'
}

// Legacy task details start with the worker model when there is no activity.
export function activityNote(item) {
  if (item.activity) return item.activity
  if (item.model && item.detail === item.model) return ""
  if (item.model && item.detail?.startsWith(item.model + " · ")) return item.detail.slice(item.model.length + 3)
  return item.detail
}

function providerNote(tab, identity) {
  const name = tab.spend?.current?.label
  return name && name !== identity.model ? name : ""
}

function mainCaption(tab) {
  const identity = agentIdentity({ level: 0 }, tab)
  const provider = providerNote(tab, identity)
  return '<span><strong>Main session' + (identity.context ? ' · ' + esc(identity.context) : '') + '</strong>' + identityLine(identity) +
    (provider ? '<small>' + esc(provider) + '</small>' : '') + '</span>'
}

function sessionHeader(tab, counts) {
  const active = (counts?.workers?.running || 0) + (counts?.tasks?.running || 0)
  const running = tab.status === "running" || active
  const label = tab.paused ? "Paused" : running ? "Live" : "Idle"
  return '<div class="wf-root">' + icon + mainCaption(tab) +
    '<span>' + label + (active ? ' · ' + number(active) + ' running' : '') + '</span></div>'
}

const historyPageSize = 160
const newTimeline = () => ({
  minutes: defaultHistoryMinutes, cursor: undefined, filter: "all", collapsed: new Set(), shown: historyPageSize, calls: {},
})
const historyStamp = (at, full = false) => Number.isFinite(at)
  ? new Date(at).toLocaleString(undefined, { ...(full && { month: "short", day: "numeric" }), hour: "2-digit", minute: "2-digit", second: "2-digit" })
  : "—"

function historyContent(tab, history, window, filter, collapsed, shown, records) {
  const rows = historyRows(history, window, filter, collapsed)
  const marker = window ? (window.at - window.start) / window.span * 100 : 0
  const days = window && window.latest - window.first >= 86_400_000
  const statusText = records.error ? '<p role="alert">Could not load earlier calls. <button data-time-retry>Retry</button></p>' :
    records.loading ? '<p role="status">Loading earlier calls…</p>' : ""
  return '<div class="wf-time-intro">' + mainCaption(tab) + '</div>' + statusText +
    (window ? '<div class="wf-time-axis"><span>Activity</span><span><time>' + esc(historyStamp(window.start, days)) +
      '</time><time>' + esc(historyStamp(window.end, days)) + '</time></span></div>' : "") +
    (rows.length ? '<div class="wf-time-tree" style="--cursor:' + marker + '%">' +
      rows.slice(0, shown).map(row => {
        const bar = historyBar(row, window)
        const state = row.context ? "Parent agent" : !row.start ? "Time unavailable" : bar?.active ? "Running at cursor" :
          row.start > window.at ? "Later" : status(row)
        const [title] = row.worker ? workerTitleParts(row.title) : [row.title]
        const hint = [row.start && historyStamp(row.start, days), row.unlinked && "Owner unavailable", state].filter(Boolean).join(" · ")
        const disclosure = row.hasChildren ? '<button class="wf-time-branch" data-time-branch="' + esc(row.key) +
          '" aria-expanded="' + !row.collapsed + '" aria-label="' + (row.collapsed ? "Expand " : "Collapse ") + esc(title) + '">' +
          (row.collapsed ? "▸" : "▾") + '</button>' : ''
        return '<div class="wf-time-row' + (row.worker ? ' wf-time-worker' : '') + (bar?.active ? ' wf-time-active' : '') +
          '" style="--depth:' + Math.min(row.depth, 6) + '">' + disclosure +
          '<button data-entry="' + esc(row.key) + '" class="wf-time-entry" title="' + esc(title + " · " + hint) + '">' +
          '<span class="wf-time-caption"><b>' + (row.worker ? "◆ " : "") + esc(title) + '</b><small>' + esc(hint) +
          '</small></span><span class="wf-time-track">' + (bar
            ? '<i style="left:' + bar.start * 100 + '%;width:' + (bar.end - bar.start) * 100 + '%"></i>' : "") + '</span></button></div>'
      }).join("") + '</div>' + (rows.length > shown ? '<button class="wf-more" data-time-more>Show ' +
      Math.min(historyPageSize, rows.length - shown) + ' more · ' + number(rows.length) + ' total</button>' : "") :
      '<div class="wf-empty"><b>' + (window ? "No matching work in this interval" : "No recorded work yet") + '</b></div>')
}

function timeline(items, flow, tab, shells) {
  const times = items.map(i => i.start).filter(Number.isFinite)
  const base = times.reduce((a, b) => Math.min(a, b), flow.startedAt || times[0])
  const now = flow.active && flow.startedAt ? flow.startedAt + flow.elapsedMs : Date.now()
  const span = items.reduce((a, item) => Math.max(a, ((item.running ? now : item.end) || base) - base), Math.max(1, flow.elapsedMs || 0))
  const owners = new Map(flow.nodes.map((item, index) => [item.key, index + 1]))
  return '<div class="wf-origin"><span>◆</span>' + mainCaption(tab) + '</div>' +
    (flow.peak ? '<small>Peak concurrency · ' + number(flow.peak) + ' · Main shell calls · ' + number(flow.mainShells?.total) + '</small>' : "") +
    (base ? '<div class="wf-axis"><span>' + stamp(base) + '</span><span>+' + esc(time(span)) + '</span></div>' : "") +
    items.map((item, index) => {
      const owner = owners.get(shells ? item.owner : item.parent)
      const id = (shells ? "T" : "A") + (index + 1)
      const label = status(item)
      const duration = item.start && (item.end || item.running) ? (item.running ? now : item.end) - item.start : undefined
      const facts = [owner ? "from A" + owner : "from main",
        item.tools ? number(item.tools) + (item.tools === 1 ? " tool" : " tools") : "",
        item.tokens ? number(item.tokens) + " tokens" : "",
        item.shells?.total ? item.shells.running + "/" + item.shells.total + " shells" : ""].filter(Boolean)
      const left = item.start ? clamp((item.start - base) / span * 100) : 0
      const width = duration == null ? 0 : Math.min(100 - left, clamp(duration / span * 100))
      const depth = Math.max(0, Math.min(5, Number(item.depth) || 0))
      const [title, description] = shells ? [item.title, ""] : workerTitleParts(item.title)
      const note = [description, item.activity || (shells ? item.detail : "")].filter(Boolean).join(" · ")
      return '<button class="wf-node wf-' + label.toLowerCase() + '" data-entry="' + esc(item.key) + '" style="--level:' + depth +
        '"><span class="wf-state"><b>' + id + '</b><strong>' + label + '</strong><span>' + esc(time(duration)) +
        '</span></span><span class="wf-track">' + (item.start ? '<i style="left:' + left + '%;width:' + width + '%"></i>' : "") +
        '</span><b class="wf-title">' + esc(title) + '</b>' +
        (shells ? '' : identityLine(agentIdentity({ ...item, worker: true }, tab))) + '<small>' + esc(facts.join(" · ")) +
        '</small>' + (note ? '<span class="wf-note">' + esc(note) + '</span>' : "") + '</button>'
    }).join("")
}

// The server sends workers in tree order and a bounded snapshot of active and
// recent tasks. Attach those tasks to the reported owner, never to the worker
// that merely happened to be running at the same time.
function processMap(flow, tasks, tab, expanded) {
  const owners = new Map(flow.nodes.map((node, i) => [node.key, "A" + (i + 1)]))
  const byOwner = new Map()
  const counts = flow.counts ?? tab.counts
  for (const task of tasks) {
    const owner = owners.has(task.owner) ? task.owner : task.owner ? "unlinked" : null
    if (!byOwner.has(owner)) byOwner.set(owner, [])
    byOwner.get(owner).push(task)
  }
  const now = Date.now()
  function branch(item, depth, facts, label, identity) {
    const state = status(item)
    const elapsed = item.start && (item.end || item.running) ? (item.running ? now : item.end) - item.start : undefined
    const [title, description] = identity ? workerTitleParts(item.title) : [item.title, ""]
    const note = [description, facts, identity ? activityNote(item) : item.detail].filter(Boolean).join(" · ")
    return '<button class="wf-branch wf-' + state.toLowerCase() + '" data-entry="' + esc(item.key) +
      '" style="--level:' + Math.min(depth, 5) + '">' +
      '<span class="wf-kind">' + esc(label) + '</span><span class="wf-caption"><b>' + esc(title) +
      '</b>' + identityLine(identity) + '<small>' + esc(note) + '</small></span><span class="wf-progress">' + state +
      (elapsed != null ? '<small>' + esc(time(elapsed)) + '</small>' : '') + '</span></button>'
  }
  const names = { shell: "Shell", terminal: "Term", monitor: "Watch", workflow: "Flow", tool: "Tool" }
  function calls(owner, depth) {
    const calls = byOwner.get(owner) ?? []
    const group = owner ?? "root"
    const open = expanded.has(group)
    const active = calls.filter(task => task.running)
    const complete = calls.filter(task => !task.running)
    const visible = [...active, ...(open ? complete : complete.slice(0, 3))]
    const more = complete.length - 3
    return visible.map(task => branch(task, depth,
      task.owner && !owners.has(task.owner) ? "Owner unavailable" : "", names[task.kind] || "Task")).join("") +
      (more > 0 ? '<button class="wf-more" data-group="' + esc(group) + '" aria-expanded="' + open + '">' +
        (open ? "Show fewer tasks" : "Show " + more + " more completed " + (more === 1 ? "task" : "tasks")) + "</button>" : "")
  }
  return sessionHeader(tab, counts) +
    (tasks.length || owners.size ? "" : '<p class="wf-wait">Tool calls and subagents appear here as work starts.</p>') +
    calls(null, 0) + flow.nodes.map(node => {
      const depth = Math.max(0, Number(node.depth) || 0)
      const facts = "from " + (owners.get(node.parent) || "main")
      return branch(node, depth, facts, owners.get(node.key), agentIdentity({ ...node, worker: true }, tab)) + calls(node.key, depth + 1)
    }).join("") + calls("unlinked", 0) +
    (counts?.tasks?.total > tasks.length ? '<small>Showing active and recent tasks</small>' : "")
}

// A vertical tree on a pannable surface. The links and motion are rendered
// by the browser. Refreshes with identical activity preserve the entire DOM.
function liveMap(flow, tasks, tab, all, aspect) {
  const tree = liveTree([...flow.nodes, ...(flow.workerSeats ?? [])], tasks, { all: !!all })
  const count = tree.nodes.filter(n => n.running).length
  const total = tree.nodes.length - 1
  const seats = tree.nodes.filter(n => n.seat).length
  const summary = (all ? number(total - seats) + " shown · " + number(count) + " running" :
    count ? number(count) + " running" : "No active work") + (seats ? " · " + seats + " idle" : "")
  const head = '<div class="wf-tools"><strong>' + summary + '</strong>' +
    '<button data-full aria-keyshortcuts="f" title="Toggle full screen (F)">Full screen</button>' +
    '<button data-profiles>Profiles</button>' +
    '<button data-all aria-keyshortcuts="a" title="Toggle all activity (A)">' + (all ? "Active only" : "Show all") + '</button>' +
    (total ? '<span class="wf-zoom"><button data-scale="out" aria-label="Zoom out" aria-keyshortcuts="-" title="Zoom out (−)">−</button><button data-scale="fit" title="Fit all branches (0)" aria-keyshortcuts="0">Fit all</button>' +
    '<button data-scale="in" aria-label="Zoom in" aria-keyshortcuts="+" title="Zoom in (+)">+</button></span>' : '') + '<button data-history>History ›</button></div>' +
    (all?.error ? '<div role="alert">Could not load all tasks. <button class="wf-more" data-retry>Retry</button></div>' :
      all?.loading ? '<small role="status">Loading all tasks…</small>' : '')
  if (!total) return head + sessionHeader(tab, flow.counts ?? tab.counts) + '<div class="wf-empty">' +
    (all ? '<b>No activity yet</b>' : '<b>Waiting for activity</b><span>Running agents and tasks will appear here.</span>') + '</div>'
  const cardWidth = 232, laneWidth = cardWidth + 18
  const agentHeight = 108, levelHeight = agentHeight + 42, padding = 13
  const layout = packedTree(tree, aspect * levelHeight / laneWidth)
  const width = layout.width * laneWidth, height = (layout.height - 1) * levelHeight + agentHeight + padding * 2
  const x = n => layout.boxes.get(n).x * laneWidth
  const y = n => layout.boxes.get(n).y * levelHeight + agentHeight / 2 + padding
  const halfHeight = n => n.level === 0 || n.worker ? agentHeight / 2 : 40
  let edges = "", cards = ""
  const kinds = { shell: "Shell", terminal: "Terminal", monitor: "Monitor", workflow: "Workflow", tool: "Tool" }
  for (const n of tree.nodes) {
    for (const child of n.children) {
      const halfway = y(n) + levelHeight / 2
      const box = layout.boxes.get(n)
      const route = y(child) === y(n) + levelHeight
        ? ' C' + x(n) + ' ' + halfway + ' ' + x(child) + ' ' + halfway + ' ' + x(child) + ' ' + (y(child) - halfHeight(child))
        : ' V' + halfway + ' H' + (box.left + box.gutter / 2) * laneWidth + ' V' + (y(child) - levelHeight / 2) + ' H' + x(child) + ' V' + (y(child) - halfHeight(child))
      const d = 'M' + x(n) + ' ' + (y(n) + halfHeight(n)) + route
      edges += '<path d="' + d + '"/>'
      if (child.live) edges += '<path class="wf-flow" d="' + d + '"/>'
    }
    const root = n.level === 0
    const [label, description] = root ? ["Main session", ""] : n.worker ? workerTitleParts(n.title) : [n.title, ""]
    const kind = root ? "Session" : n.seat ? "Configured worker" : n.worker ? "Agent" : kinds[n.kind] || "Task"
    const identity = agentIdentity(n, tab)
    const note = root ? providerNote(tab, identity) : n.unlinked ? "Owner unavailable" :
      (n.worker ? activityNote(n) || description : n.activity || n.detail || n.title.split(" — ")[1] || kind)
    const state = root ? (tab.paused ? "Paused" : count || tab.status === "running" ? "Live" : "Idle") : n.seat ? "Idle seat" :
      all ? status(n, "Finished") : n.running ? "Running" : "Idle parent"
    const title = [root ? "Main session · View history" : n.title, identity?.label, note, "Right-click or press I for settings"].filter(Boolean).join("\n")
    const detail = [identity?.context, note].filter(Boolean).join(" · ")
    cards += '<button class="wf-card ' + (root ? 'wf-main' : n.worker ? 'wf-agent' : 'wf-job') +
      (n.failed ? ' wf-failed' : '') + (n.seat ? ' wf-seat' : '') + '" style="width:' + cardWidth + 'px;height:' + halfHeight(n) * 2 +
      'px;left:' + (x(n) - cardWidth / 2) + 'px;top:' + (y(n) - halfHeight(n)) + 'px" ' +
      (root ? 'data-history' : n.seat ? 'data-seat="' + esc(n.key) + '"' : 'data-entry="' + esc(n.key) + '"') + ' title="' + esc(title) +
      '"><span>' + kind + '<em>' + state +
      '</em></span><b>' + esc(label) + '</b>' + identityLine(identity, true) +
      (detail ? '<small>' + esc(detail) + '</small>' : '') + '</button>'
  }
  return head + '<div class="wf-world" data-scope="' + (all ? "all" : "active") + '" tabindex="0" aria-label="Workflow map. Drag to pan or use arrow keys."><div class="wf-bounds">' +
    '<div class="wf-tree" data-entries="' + total + '" style="width:' + width + 'px;height:' + height + 'px"><svg aria-hidden="true" width="' + width + '" height="' + height + '">' +
    edges + '</svg>' + cards + '</div></div></div>'
}

// One sheet for drill-down from the session sidebar or the phone's status row.
export function createWorkflow(button, inspect, loadAll, get, profiles, game) {
  const dialog = document.createElement("dialog")
  dialog.className = "wf-dialog"
  dialog.setAttribute("aria-label", "Session workflow")
  dialog.innerHTML = '<div class="wf-head">' + icon + '<strong>Workflow</strong><button class="wf-close" aria-label="Close workflow" autofocus>×</button></div>' +
    '<div class="wf-nav"><button data-page="game">Game</button><button data-page="factory">Factory</button><button data-page="map">Map</button><button data-page="timeline">Timeline</button><button data-page="agents">Subagents</button><button data-page="tasks">Tasks</button><button data-page="usage">Usage</button></div>' +
    '<div class="wf-game" hidden></div>' +
    '<div class="wf-scroll"><div class="wf-report"></div><div class="wf-ledger" hidden><button class="usage-link">Usage history ↗</button><div class="wf-spending"></div><div class="wf-limits"></div></div></div>' +
    '<div class="wf-time-controls" hidden><div class="wf-time-options">' + historyRanges.map(value =>
      '<button data-time-minutes="' + value + '">' + value + 'm</button>').join("") +
    '<button data-time-custom>Custom</button><select aria-label="Timeline activity"><option value="all">All work</option><option value="workers">Subagents</option><option value="tasks">Tasks</option></select></div>' +
    '<form class="wf-time-custom" hidden><label>Minutes <input inputmode="numeric" name="minutes" required></label><button>Apply</button><small role="alert"></small></form>' +
    '<div class="wf-time-scrub"><label>Scrub <output></output><input type="range" min="0" max="1" value="1" step="1" aria-label="Scrub session history"></label><button data-time-latest>Latest</button></div></div>'
  document.body.append(dialog)
  const workerInfo = document.createElement("dialog")
  workerInfo.className = "wf-dialog wf-worker-info"
  workerInfo.setAttribute("aria-label", "Worker configuration")
  workerInfo.innerHTML = '<div class="wf-head"><strong>Worker configuration</strong><button class="wf-close" aria-label="Close configuration" autofocus>×</button></div>' +
    '<div class="wf-scroll"><div class="wf-worker-facts"></div><p>To read private instructions or file paths, right-click the activity in the local terminal with Remote off.</p>' +
    '<button class="wf-more" data-worker-settings>Open worker settings</button></div>'
  workerInfo.querySelector(".wf-close").onclick = () => workerInfo.close()
  workerInfo.onkeydown = event => event.stopPropagation()
  workerInfo.querySelector("[data-worker-settings]").onclick = () => {
    workerInfo.close()
    dialog.close()
    profiles()
  }
  document.body.append(workerInfo)
  const report = dialog.querySelector(".wf-report")
  const normalScroll = report.parentNode
  const gameWorld = createWorkflowGame(dialog.querySelector(".wf-game"), game, () => select("factory"))
  const ledger = dialog.querySelector(".wf-ledger")
  const limitBox = ledger.querySelector(".wf-limits")
  ledger.querySelector(".usage-link").onclick = () => openUsageHistory(get)
  limitBox.onclick = event => {
    const meter = event.target.closest("[data-meter]")
    if (meter) openUsageHistory(get, meter.dataset.meter)
  }
  const spending = ledger.querySelector(".wf-spending")
  const timelineControls = dialog.querySelector(".wf-time-controls")
  const rangeButtons = [...timelineControls.querySelectorAll("[data-time-minutes]")]
  const customButton = timelineControls.querySelector("[data-time-custom]")
  const rangeForm = timelineControls.querySelector("form")
  const rangeInput = rangeForm.elements.minutes
  const filterSelect = timelineControls.querySelector("select")
  const scrubber = timelineControls.querySelector("input[type=range]")
  const cursorText = timelineControls.querySelector("output")
  const newest = timelineControls.querySelector("[data-time-latest]")
  const pages = Array.from(dialog.querySelectorAll("[data-page]"))
  const summary = button.querySelector(".wf-count")
  const expanded = new Set()
  let tab, page = "map", prior = "", zoom, drag, all, aspect = 1.6, chronology = newTimeline(), temporalWindow
  // Only the map needs the older calls. Keep one request in flight and
  // discard its result if the user closed the sheet or changed scope.
  async function fetchCalls(snapshot) {
    snapshot.loading = true
    try {
      const result = await loadAll(tab)
      if (snapshot !== all || !dialog.open) return
      snapshot.calls = new Map(result.tasks.filter(t => !t.worker).map(t => [t.key, t]))
    } catch {
      snapshot.error = true
    }
    snapshot.signature = undefined
    snapshot.loading = false
    if (snapshot === all && page === "map") render()
  }
  async function fetchHistory(snapshot) {
    snapshot.loading = true
    try {
      const result = await loadAll(tab)
      if (snapshot !== chronology.calls || !dialog.open) return
      snapshot.rows = new Map(result.tasks.filter(task => !task.worker).map(task => [task.key, task]))
    } catch {
      snapshot.error = true
    } finally {
      snapshot.loading = false
      if (snapshot === chronology.calls && page === "timeline") render()
    }
  }
  function timelineContent(flow, tasks, counts) {
    const snapshot = chronology.calls
    const total = counts?.tasks?.total ?? tasks.length
    if (total > tasks.length) {
      if (!snapshot.rows && all?.calls) snapshot.rows = new Map(all.calls)
      if (snapshot.rows) for (const task of tasks) snapshot.rows.set(task.key, task)
      if (snapshot.rows?.size !== total && !snapshot.loading && !snapshot.error && snapshot.requested !== total) {
        snapshot.requested = total
        void fetchHistory(snapshot)
      }
    } else {
      snapshot.rows = undefined
      snapshot.error = false
      snapshot.requested = undefined
    }
    if (chronology.prepared?.tab !== tab || chronology.prepared.rows !== snapshot.rows) {
      chronology.prepared = { tab, rows: snapshot.rows,
        history: prepareHistory(flow.nodes, snapshot.rows ? [...snapshot.rows.values()] : tasks) }
    }
    const history = chronology.prepared.history
    const window = temporalWindow = historyWindow(history, chronology.minutes, chronology.cursor, Date.now())
    const span = window ? window.latest - window.first : 0
    const steps = Math.max(1, Math.ceil(span / 1000))
    scrubber.max = String(steps)
    scrubber.value = String(span ? Math.round((window.at - window.first) * steps / span) : 0)
    scrubber.disabled = !span
    const marker = window ? historyStamp(window.at, span >= 86_400_000) : "Time unavailable"
    cursorText.value = marker
    scrubber.setAttribute("aria-valuetext", marker)
    newest.disabled = !window || chronology.cursor === undefined
    rangeButtons.forEach(node => node.setAttribute("aria-pressed", String(Number(node.dataset.timeMinutes) === chronology.minutes)))
    customButton.textContent = historyRanges.includes(chronology.minutes) ? "Custom" : chronology.minutes + "m · Custom"
    filterSelect.value = chronology.filter
    return historyContent(tab, history, window, chronology.filter, chronology.collapsed, chronology.shown, snapshot)
  }
  function setRange(minutes) {
    chronology.minutes = minutes
    chronology.shown = historyPageSize
    rangeForm.hidden = true
    render()
  }
  rangeButtons.forEach(node => node.onclick = () => setRange(Number(node.dataset.timeMinutes)))
  customButton.onclick = () => {
    rangeInput.value = String(chronology.minutes)
    rangeForm.querySelector("small").textContent = ""
    rangeForm.hidden = !rangeForm.hidden
    if (!rangeForm.hidden) rangeInput.select()
  }
  rangeForm.onsubmit = event => {
    event.preventDefault()
    const minutes = historyMinutes(rangeInput.value)
    if (minutes) {
      customButton.focus()
      return setRange(minutes)
    }
    rangeForm.querySelector("small").textContent = "Enter whole minutes."
  }
  filterSelect.onchange = () => {
    chronology.filter = filterSelect.value
    chronology.shown = historyPageSize
    render()
  }
  scrubber.oninput = () => {
    if (!temporalWindow) return
    const fraction = Number(scrubber.value) / Number(scrubber.max)
    chronology.cursor = fraction === 1 ? undefined : Math.round(temporalWindow.first +
      fraction * (temporalWindow.latest - temporalWindow.first))
    chronology.shown = historyPageSize
    render()
  }
  newest.onclick = () => { chronology.cursor = undefined; chronology.shown = historyPageSize; render() }
  function mapContent(flow, tasks, counts) {
    if (!all) return liveMap(flow, tasks, tab, undefined, aspect)
    // Polls also update token usage and elapsed times. Avoid rebuilding a
    // potentially large tree when none of its inputs changed.
    const signature = JSON.stringify([aspect, tasks, counts, flow.nodes, flow.workerSeats, tab.paused, tab.status, agentIdentity({ level: 0 }, tab),
      tab.spend?.current?.label, all.loading, all.error])
    if (all.signature === signature) return prior
    all.signature = signature
    const total = counts?.tasks?.total
    if (total > tasks.length) {
      // The regular snapshot always includes every running call. Merge
      // additions and updates locally, refetching only after a gap.
      const calls = all.calls
      if (calls) for (const task of tasks) calls.set(task.key, task)
      const merged = calls && Array.from(calls.values())
      const missing = !merged || merged.length !== total ||
        merged.filter(t => t.running).length !== tasks.filter(t => t.running).length
      if (missing && !all.loading && !all.error) {
        const revision = JSON.stringify([total, tasks.map(t => [t.key, t.running])])
        if (all.requested !== revision) {
          all.requested = revision
          fetchCalls(all)
        }
      }
      if (merged) tasks = merged
    } else if (all.calls || all.error || all.loading) {
      // The bounded snapshot now covers everything, including after a rewind.
      all = {}
    }
    return liveMap(flow, tasks, tab, all, aspect)
  }
  function toggleAll() {
    all = all ? undefined : {}
    render()
  }
  function resizeMap(command, position) {
    const world = report.querySelector(".wf-world")
    if (!world?.clientWidth || !world.clientHeight) return
    const tree = world.querySelector(".wf-tree")
    const bounds = tree.parentNode
    const fit = Math.min(1, world.clientWidth / tree.offsetWidth, world.clientHeight / tree.offsetHeight)
    const initial = Number(tree.dataset.entries) > 4 ? fit : world.clientWidth <= 520 ? 1 : Math.max(.75, fit)
    const previous = Number(tree.dataset.zoom) || initial
    if (command === "fit") zoom = "fit"
    else if (command === "in") zoom = Math.min(2, previous * 1.4)
    else if (command === "out") zoom = previous / 1.4 <= fit ? "fit" : previous / 1.4
    const scale = zoom === "fit" ? fit : Math.max(fit, zoom ?? initial)
    const cx = (world.scrollLeft + world.clientWidth / 2) / Math.max(1, world.scrollWidth)
    const cy = (world.scrollTop + world.clientHeight / 2) / Math.max(1, world.scrollHeight)
    tree.classList.toggle("wf-mini", scale < .5)
    tree.dataset.zoom = scale
    tree.style.transform = "scale(" + scale + ")"
    bounds.style.width = tree.offsetWidth * scale + "px"
    bounds.style.height = tree.offsetHeight * scale + "px"
    world.scrollLeft = position?.left ?? ((command === "fit" || position ? .5 : cx) * world.scrollWidth - world.clientWidth / 2)
    world.scrollTop = position?.top ?? (command === "fit" ? 0 : cy * world.scrollHeight - world.clientHeight / 2)
  }
  new ResizeObserver(() => {
    const world = report.querySelector(".wf-world")
    if (!world?.clientHeight) return
    const ratio = Math.round(world.offsetWidth / world.offsetHeight * 10) / 10
    if (aspect !== ratio) {
      aspect = Math.max(.1, ratio)
      render()
    }
    resizeMap()
  }).observe(report)
  function fullscreen(on) {
    dialog.classList.toggle("wf-full", on)
    const button = report.querySelector("[data-full]")
    if (button) {
      button.textContent = on ? "Exit full screen" : "Full screen"
      button.setAttribute("aria-pressed", String(on))
    }
  }
  function toggleFull() {
    fullscreen(!dialog.classList.contains("wf-full"))
    resizeMap()
  }
  report.addEventListener("pointerdown", event => {
    const world = event.target.closest(".wf-world")
    if (!world || event.pointerType !== "mouse" || event.button || event.target.closest("button")) return
    world.setPointerCapture(event.pointerId)
    drag = { world, x: event.clientX + world.scrollLeft, y: event.clientY + world.scrollTop }
  })
  report.onpointermove = event => {
    if (!drag || !event.buttons) return
    drag.world.scrollLeft = drag.x - event.clientX
    drag.world.scrollTop = drag.y - event.clientY
  }
  report.onlostpointercapture = () => { drag = undefined }
  function render() {
    if (!dialog.open) return
    const gaming = page === "game" || page === "factory"
    const flow = tab?.workflow ?? { nodes: [] }
    const counts = flow.counts ?? tab?.counts
    const shells = page === "tasks"
    pages.forEach(node => {
      node.setAttribute("aria-pressed", String(node.dataset.page === (page === "history" ? "map" : page)))
      node.disabled = !tab && node.dataset.page !== "game" && node.dataset.page !== "factory"
      const count = node.dataset.page === "agents" ? counts?.workers : node.dataset.page === "tasks" ? counts?.tasks : null
      const text = { game: "Game", factory: "Factory", map: "Map", timeline: "Timeline", agents: "Subagents", tasks: "Tasks", usage: "Usage" }[node.dataset.page]
      node.textContent = text + (count ? " " + count.running + "/" + count.total : "")
    })
    normalScroll.hidden = gaming
    dialog.classList.toggle("wf-game-dialog", gaming)
    ledger.hidden = page !== "usage"
    report.hidden = !ledger.hidden
    timelineControls.hidden = page !== "timeline"
    dialog.classList.toggle("wf-temporal", page === "timeline")
    if (gaming) return gameWorld.show(tab, page === "factory")
    gameWorld.hide()
    if (!tab) return
    const tasks = (tab.tasks ?? []).filter(t => !t.worker)
    const items = shells ? tasks : flow.nodes
    if (!ledger.hidden) {
      renderSpend(spending, tab)
      const ctx = tab.context
      const context = ctx?.max ? '<div><b>Context · ' + (ctx.estimated ? "~" : "") + number(ctx.tokens) + ' / ' + number(ctx.max) +
        ' tokens</b><progress max="100" value="' + clamp(100 * (ctx.tokens || 0) / ctx.max) + '"></progress></div>' : ""
      const limits = context + quotaWindows(tab).map(item => {
        const { text, used } = quotaValue(item)
        const sinceHit = sinceHitLabel(item)
        return '<button class="usage-meter" data-meter="' + esc(item.historyId) + '" title="View usage history"><b>' + esc(item.name || item.label) + ' · ' + text + '</b><progress max="100" value="' + used + '"></progress>' +
          (sinceHit ? '<small>' + esc(sinceHit) + '</small>' : "") +
          (quotaNote(item) ? '<small>' + esc(quotaNote(item)) + '</small>' : "") +
          (item.resetsAt > Date.now() ? '<small>Resets ' + esc(new Date(item.resetsAt).toLocaleString()) + '</small>' : "") + '</button>'
      }).join("")
      if (limitBox.content !== limits) {
        const focused = document.activeElement?.dataset.meter
        limitBox.innerHTML = limitBox.content = limits
        if (focused != null) limitBox.querySelector('[data-meter="' + CSS.escape(focused) + '"]')?.focus({ preventScroll: true })
      }
      return
    }
    const content = page === "map" ? mapContent(flow, tasks, counts) :
      page === "timeline" ? timelineContent(flow, tasks, counts) :
      page === "history" ? '<div class="wf-tools"><strong>History</strong><button data-timeline>Timeline ›</button><button data-live>Back to map ›</button></div>' + processMap(flow, tasks, tab, expanded) :
      items.length ? (shells && counts?.tasks?.total > items.length ? '<small>Showing active and recent tasks</small>' : "") + timeline(items, flow, tab, shells) :
      '<div class="wf-empty">' + icon + '<b>No ' + (shells ? "tasks" : "subagents") + ' yet</b><span>Activity appears here as the session runs.</span></div>'
    if (content !== prior) {
      const focused = report.contains(document.activeElement) && document.activeElement
      const scroll = report.parentNode.scrollTop
      const world = report.querySelector(".wf-world")
      const sameMap = world && world.dataset.scope === (all ? "all" : "active") && !report.querySelector('[role="status"]')
      const position = sameMap ? { left: world.scrollLeft, top: world.scrollTop } : { top: 0 }
      drag = undefined
      report.innerHTML = prior = content
      fullscreen(dialog.classList.contains("wf-full"))
      resizeMap(undefined, position)
      if (focused) {
        const attr = ["full", "group", "scale", "entry", "seat", "all", "history", "timeline", "time-branch", "time-more", "time-retry"]
          .find(key => focused.hasAttribute("data-" + key))
        const target = attr ? report.querySelector('[data-' + attr + '="' + CSS.escape(focused.getAttribute("data-" + attr)) + '"]') :
          focused === world ? report.querySelector(".wf-world") : null
        ;(target ?? report.querySelector("[data-live], [data-all]"))?.focus({ preventScroll: true })
      }
      report.parentNode.scrollTop = scroll
    }
  }
  function select(next) {
    if (all) all.signature = undefined
    if (next !== "map") fullscreen(false)
    if (next !== "timeline") rangeForm.hidden = true
    page = next
    dialog.querySelector(".wf-scroll").scrollTop = 0
    render()
  }
  function open(next = "map") {
    if (!tab && next !== "game" && next !== "factory") return
    if (!dialog.open) {
      all = undefined
      dialog.showModal()
    }
    select(next)
  }
  button.addEventListener("click", () => open())
  dialog.onclose = () => {
    if (dialog.open) return
    fullscreen(false)
    gameWorld.hide()
    all = drag = undefined
    chronology.calls = {}
    chronology.prepared = undefined
    rangeForm.hidden = true
    prior = ""
    report.replaceChildren()
    workerInfo.close()
  }
  function showWorkerInfo(target) {
    if (!tab || !target) return
    const flow = tab.workflow ?? { nodes: [] }
    const root = target.hasAttribute("data-history") && target.classList.contains("wf-card")
    const key = target.dataset.seat ?? target.dataset.entry
    if (!root && !key) return
    const node = root ? { level: 0, title: "Main session" } :
      [...flow.nodes, ...(flow.workerSeats ?? []), ...(tab.tasks ?? [])].find(row => row.key === key) ??
        all?.calls?.get(key) ?? chronology.calls.rows?.get(key)
    if (!node) return
    const prefs = flow.workerOptions
    const config = root ? prefs?.defaults : node.role && Object.hasOwn(prefs?.roles ?? {}, node.role)
      ? prefs.roles[node.role] : prefs?.defaults
    const facts = workerInfo.querySelector(".wf-worker-facts")
    const reported = agentIdentity(node, tab)?.label
    const worker = node.worker || node.seat || node.kind === "subagent" || node.kind === "remote"
    const fields = [
      [node.seat ? "Status" : "Reported", node.seat ? "Idle seat" : reported || node.detail],
      ["Role", node.role],
      ["Configured name", worker && config?.name],
      ["Requested model", worker && config?.model],
      ["Requested reasoning", worker && config?.effort],
      ["Requested mode", worker && config?.mode],
      ["Concurrent limit", worker && config?.max],
    ].filter(([, value]) => value)
    facts.innerHTML = '<h3>' + esc(node.title) + '</h3>' + (fields.length
      ? '<dl>' + fields.map(([label, value]) => '<dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd>').join("") + '</dl>' : "") +
      (!root && (worker || prefs?.native) ? '<small>' + (prefs?.native ? "The native adapter decides which launch preferences it can apply." :
        "Configured preferences apply to new assignments.") + '</small>' : "")
    if (!workerInfo.open) workerInfo.showModal()
  }
  dialog.onkeydown = event => {
    event.stopPropagation()
    if (page !== "map" || event.altKey || event.ctrlKey || event.metaKey) return
    const key = event.key.toLowerCase()
    const command = { "+": "in", "=": "in", "-": "out", "0": "fit" }[key]
    if (command) resizeMap(command)
    else if (!event.repeat && key === "i") showWorkerInfo(document.activeElement?.closest(".wf-card"))
    else if (!event.repeat && key === "a") toggleAll()
    else if (!event.repeat && key === "f") toggleFull()
    else return
    event.preventDefault()
  }
  dialog.oncancel = event => {
    if (!dialog.classList.contains("wf-full")) return
    event.preventDefault()
    fullscreen(false)
  }
  dialog.querySelector(".wf-close").onclick = () => dialog.close()
  pages.forEach(node => node.onclick = () => {
    const next = node.dataset.page
    if (next === "factory") return game?.launch ? game.launch(true) : open("factory")
    return next === "game" && game?.launch ? game.launch() : select(next)
  })
  report.oncontextmenu = event => {
    const target = event.target.closest(".wf-card, [data-entry]")
    if (!target) return
    event.preventDefault()
    showWorkerInfo(target)
  }
  report.onclick = event => {
    if (event.target.closest("[data-profiles]")) {
      dialog.close()
      return profiles()
    }
    if (event.target.closest("[data-full]")) return toggleFull()
    if (event.target.closest("[data-all]")) return toggleAll()
    if (event.target.closest("[data-retry]")) {
      all = {}
      return render()
    }
    if (event.target.closest("[data-history]")) return select("history")
    const seat = event.target.closest("[data-seat]")
    if (seat) return showWorkerInfo(seat)
    if (event.target.closest("[data-timeline]")) return select("timeline")
    if (event.target.closest("[data-live]")) return select("map")
    if (event.target.closest("[data-time-retry]")) {
      chronology.calls = {}
      return render()
    }
    if (event.target.closest("[data-time-more]")) {
      chronology.shown += historyPageSize
      return render()
    }
    const branch = event.target.closest("[data-time-branch]")?.dataset.timeBranch
    if (branch) {
      if (!chronology.collapsed.delete(branch)) chronology.collapsed.add(branch)
      return render()
    }
    const command = event.target.closest("button[data-scale]")?.dataset.scale
    if (command) return resizeMap(command)
    const group = event.target.closest("[data-group]")?.dataset.group
    if (group) {
      if (expanded.has(group)) expanded.delete(group)
      else expanded.add(group)
      return render()
    }
    const row = event.target.closest("[data-entry]")
    if (row) inspect(row.dataset.entry)
  }
  function update(next) {
    if (keyFor(tab) !== keyFor(next) || tab?.sessionId !== next?.sessionId) {
      gameWorld.hide()
      if (dialog.open) dialog.close()
      workerInfo.close()
      expanded.clear()
      zoom = undefined
      chronology = newTimeline()
      temporalWindow = undefined
    }
    tab = next
    button.disabled = !tab
    const counts = tab?.workflow?.counts ?? tab?.counts
    const active = (counts?.workers?.running || 0) + (counts?.tasks?.running || 0)
    if (summary) summary.textContent = active ? active + " live" : ""
    button.classList.toggle("wf-live", !!active)
    render()
  }
  return { open, update, close: () => dialog.close(), visible: () => dialog.open }
}

// The phone shares Codex delivery preferences with the terminal.
export function createQueue(element, submit) {
  element.innerHTML = `
    <label>Codex follow-ups <select aria-label="Default Codex follow-up mode">
      <option value="queue">Queue</option><option value="steer">Steer mid-turn</option><option value="hold">Hold</option>
    </select></label>
    <label>Send queued together <select name="together">
      <option value="yes">Yes</option><option value="no">No</option>
    </select></label>
    <label>Organized <select name="organized">
      <option value="yes">Yes</option><option value="no">No</option>
    </select></label>
    <small></small><button type="button" hidden></button>`
  const select = element.querySelector("select")
  const organized = element.querySelector('[name="organized"]')
  const together = element.querySelector('[name="together"]')
  const hint = element.querySelector("small")
  const release = element.querySelector("button")
  let pending = false, tab
  function update(next) {
    tab = next
    element.hidden = !(tab?.engine === "codex" || tab?.modelValue?.startsWith("codex/"))
    if (element.hidden || pending) return
    const mode = tab.followupMode?.value ?? tab.followupMode ?? "queue"
    select.value = mode
    organized.value = tab.queueOrganized ? "yes" : "no"
    together.value = tab.queueTogether ? "yes" : "no"
    select.querySelector('[value="steer"]').disabled = !tab.canSteer
    const queueHelp = tab.queueOrganized ? "Send ready prompts together as numbered requests." : tab.queueTogether ? "Send queued messages in one turn when idle." : "Send one queued message per turn."
    const help = mode === "queue" ? queueHelp : mode === "hold" ? "Join the next manual message." :
      tab.canSteer ? "Guide the active turn with text. Attachments queue." : "Steering unavailable. Messages will queue."
    hint.textContent = [tab.queuedCount ? tab.queuedCount + " queued" : "", help,
      tab.heldCount && mode !== "queue" ? "Choosing Queue releases held messages." : ""].filter(Boolean).join(" · ")
    release.hidden = !tab.heldCount
    release.textContent = "Queue " + tab.heldCount + " held"
  }
  async function change(body) {
    if (pending) return
    select.disabled = together.disabled = organized.disabled = release.disabled = pending = true
    try { await submit(body) }
    finally { select.disabled = together.disabled = organized.disabled = release.disabled = pending = false; update(tab) }
  }
  select.onchange = () => void change({ mode: select.value })
  organized.onchange = () => void change({ organized: organized.value === "yes" })
  together.onchange = () => void change({ together: together.value === "yes" })
  release.onclick = () => void change({ action: "release" })
  return update
}
