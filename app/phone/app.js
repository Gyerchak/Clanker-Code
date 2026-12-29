import { renderRecord, renderProviderAlert } from "./transcript.js"
import { formatToolName } from "./tool-names.js"
import { queueActions, mergeChoice, queueMergeToolbar, patchChat, sameSnapshot, originalButton, showOriginal } from "./transcript.js"
import { agentIdentity } from "./tree.js"
import { activityNote, createWorkflow, createQueue, identityLine, quotaWindows, quotaValue, workerTitleParts } from "./workflow.js"
// Clanker-Code on a phone: shows the tabs and chats of Clanker-Code running on a computer, sends prompts and files, stops, pauses
// and answers permission prompts. The computer does the work; this page only talks to Clanker-Code's phone server.

import { openUsageHistory } from "./history.js"
import { openDesktop } from "./desktop.js"
import { attachmentBytes, attachmentLimit, createAttachmentQueue, MiB, transferFiles, wireAttachmentDrop } from "./attachments.js"

const $ = (id) => document.getElementById(id)

// Phones paired before the rename kept their token under "occ.…": carry it over once, so they stay paired.
for (const key of ["token", "tab", "showFiles", "showTools"]) {
  const old = localStorage.getItem(`occ.${key}`)
  if (old !== null && localStorage.getItem(`acode.${key}`) === null) localStorage.setItem(`acode.${key}`, old)
  localStorage.removeItem(`occ.${key}`)
}
const state = { token: "", tabs: [], current: localStorage.getItem("acode.tab") ?? "", detail: undefined, files: [], serverFiles: true }
const prefs = {
  showFiles: localStorage.getItem("acode.showFiles") !== "0",
  showTools: localStorage.getItem("acode.showTools") !== "0",
  showThinking: (localStorage.getItem("acode.showThinking") ?? localStorage.getItem("acode.showTools")) !== "0",
}

const REMOTE_KEY = "acode.remote.token"
const link = new URLSearchParams(location.hash.slice(1))
if (location.hash) history.replaceState(null, "", location.pathname)
if (link.get("t")) localStorage.setItem("acode.token", link.get("t"))
state.token = sessionStorage.getItem("acode.web.t") || sessionStorage.getItem(REMOTE_KEY) || localStorage.getItem(REMOTE_KEY) || localStorage.getItem("acode.token") || ""

async function api(path, body) {
  const response = await fetch(`api/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { authorization: `Bearer ${state.token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (response.status === 401 && state.token && path !== "remote/login") signedOut(data.error)
  if (!response.ok) throw new Error(data.error ?? `HTTP ${response.status}`)
  return data
}

const escape = (text) => String(text ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])

/** Just enough markdown for chat replies: code blocks, inline code, bold, links. */
function markdown(text) {
  const blocks = String(text ?? "").split(/```/)
  return blocks
    .map((block, index) => {
      if (index % 2) return `<pre>${escape(block.replace(/^[\w+-]*\n/, ""))}</pre>`
      return `<div class="text">${escape(block)
        .replace(/`([^`\n]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
        .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')}</div>`
    })
    .join("")
}

const fileUrl = (path, download) => `api/file?tab=${encodeURIComponent(state.current)}&path=${encodeURIComponent(path)}&t=${encodeURIComponent(state.token)}${download ? "&download=1" : ""}`

function fileLink(path, name) {
  if (!prefs.showFiles || !state.serverFiles || !path) return ""
  const isImage = /\.(png|jpe?g|gif|webp)$/i.test(path)
  const label=escape(name ?? path.split("/").pop())
  if (isImage) return `<button type="button" class="file" data-picture="${escape(path)}">⤢ ${label}</button>`
  return `<a class="file" href="${fileUrl(path,true)}" target="_blank" rel="noopener">⇩ ${label}</a>`
}

document.addEventListener("click",event=>{
  const button=event.target.closest?.("button[data-picture]")
  if (button && prefs.showFiles && state.serverFiles)
    showOriginal(state.token,{tab:state.current,path:button.dataset.picture},button.textContent.slice(2))
})

function renderTabs() {
  const nav = $("tabs")
  const key = JSON.stringify([state.current, state.tabs.map(t => [t.key, t.title, t.status, !!t.paused, t.permissions])])
  if (nav.signature === key) return
  nav.signature = key
  nav.innerHTML = ""
  for (const tab of state.tabs) {
    const button = document.createElement("button")
    button.textContent = tab.title
    button.className = [tab.key === state.current && "active", tab.status === "running" && "running", tab.paused && "paused", tab.permissions && "ask"].filter(Boolean).join(" ")
    button.onclick = () => selectTab(tab.key)
    nav.append(button)
  }
}

// While a message streams, keep each explicitly changed
// disclosure attached to the same part, including while its output grows.
const openParts = new Map()
document.addEventListener("toggle", (event) => {
  if (!event.target.isConnected) return
  const { dataset, open } = event.target
  if (!dataset.part) return
  if (open === (dataset.expanded === "true")) openParts.delete(dataset.part)
  else openParts.set(dataset.part, open)
}, true)

function disclosure(key, classes, title, body, expanded = false) {
  const open = openParts.get(key) ?? expanded
  return `<details class="tool ${classes}" data-part="${escape(key)}" data-expanded="${expanded}"${open ? " open" : ""}><summary>${escape(title)}</summary>${body}</details>`
}

function renderParts(message, level = "low") {
  const rows = []
  let run = []
  function flush() {
    if (!run.length) return
    const tools = run.map((item) => item.row).join("")
    const title = `${run.length} steps · ${[...new Set(run.map((item) => item.name))].join(" · ")}`
    rows.push(run.length === 1 ? tools : disclosure("steps:" + run[0].key, "steps", title, tools))
    rows.push(...run.map((item) => item.file))
    run = []
  }
  for (const [index, part] of message.parts.entries()) {
    if (part.type === "text" && !part.text.trim()) continue
    const group = level === "low" && part.type === "tool" && part.status === "completed" && !part.worker && !part.exit
    if (!group) flush()
    const key = JSON.stringify([state.current, message.id, level, part.type, part.id ?? index])
    if (part.type === "text") rows.push(part.progress === true
      ? disclosure(key, "update", "Progress", markdown(part.text), level !== "low") : markdown(part.text))
    else if (part.type === "compaction") rows.push(`<div class="compaction">${escape(part.text)}</div>`)
    else if (part.type === "reasoning") {
      if (!prefs.showThinking) continue
      const label = part.done ? "Thought" + (part.ms ? " · " + Math.ceil(part.ms / 1000) + "s" : "") : "Thinking…"
      const title = part.reasoningTokens ? label + " · " + Number(part.reasoningTokens).toLocaleString() + " tokens" : label
      const classes = part.done ? "thought" : "thought running"
      rows.push(part.text.trim()
        ? disclosure(key, classes, title, `<pre>${escape(part.text)}</pre>`, level === "high")
        : `<div class="tool ${classes}">${title}${part.done ? " · No summary provided" : ""}</div>`)
    } else if (!prefs.showTools) rows.push(fileLink(part.file))
    else {
      const live = part.status === "running" || part.status === "pending"
      const failed = part.status === "error" || !!part.exit
      const exit = Number.isInteger(part.exit) ? " · exit " + part.exit : ""
      const preview = level === "high" && live && (part.progress || (part.name === "Bash" && part.output?.trim().split("\n").at(-1)))
      const name = part.label ?? formatToolName(part.name)
      const title = `${live ? "…" : failed ? "✗" : "✓"} ${name}${exit} ${preview || (part.title === name ? "" : part.title) || ""}`
      const output = [part.title, part.progress, part.truncated ? "… output shortened" : "", part.output].filter(Boolean).join("\n")
      const row = disclosure(key, live ? "running" : failed ? "error" : "", title, `<pre>${escape(output || (live ? "Waiting for output…" : "No output"))}</pre>`)
      const file = /^(Write|Edit|MultiEdit|NotebookEdit)$/.test(part.name) ? fileLink(part.file) : ""
      if (group) run.push({ key, row, file, name })
      else rows.push(row, file)
    }
  }
  flush()
  return rows.join("")
}

function renderMessage(message) {
  const box = document.createElement("div")
  if (message.type === "empty") {
    box.className = "empty muted"
    box.textContent = message.text
  } else if (message.type === "user") {
    box.className = "msg user"
    const tag = message.followup || (message.unsent ? "Not sent" : message.queued ? "Queued" : "")
    const text = message.promptPaused ? '<span class="paused-preview">' + escape(message.text) + '</span>' : escape(message.text)
    box.innerHTML = text + (tag ? '<div class="queue-state">' + escape(tag) + '</div>' : "") +
      (message.attachments ?? []).map(item => fileLink(item.path, item.name)).join("")
    if (message.sendRevision !== undefined || message.retryRevision !== undefined) {
      const key = state.current
      box.append(queueActions(message, state.detail.sessionId, async body => {
        if (key !== state.current || body.sessionId !== state.detail?.sessionId) return false
        try {
          await api("tabs/" + encodeURIComponent(key) + "/queue", body)
          if (state.current === key) await refreshTab()
        } catch (error) { showError(error); return false }
      }))
    }
    if (message.queueReason) {
      const reason = document.createElement("small")
      reason.className = "queue-reason"
      reason.textContent = message.queueReason
      box.append(reason)
    }
    if (message.mergeRevision !== undefined) box.append(mergeChoice(message))
    if (prefs.showFiles && state.serverFiles) {
      for (const [index,file] of (message.attachments ?? []).entries()) if (file.image) {
        const button=originalButton(file,state.current,message.id,index,state.token)
        button.className="file"
        box.append(button)
      }
    }
  } else if (message.type === "assistant") {
    box.className = "msg assistant"
    box.innerHTML = renderParts(message, state.detail.transcriptDetail) +
      (message.error ? '<div class="notice error">' + escape(message.error) + '</div>' : "") +
      (message.done ? '<div class="meta">' + escape(message.model) + '</div>' : "")
  } else {
    box.className = message.variant === "compaction" ? "msg compaction" : "msg notice" + (message.variant === "error" ? " error" : "")
    if (message.variant==="local-record") renderRecord(box,message)
    else box.textContent = message.text
  }
  return box
}

function renderChat() {
  renderProviderAlert(state.detail?.providerAlert)
  const chat = $("chat")
  const detail = state.detail
  renderActivity()
  const messages = detail ? detail.messages.filter(m => m.type === "user" || m.type === "assistant" || m.text) :
    [{ type: "empty", text: state.newChat ? "Write the first message" : state.current ? "Loading…" : state.tabs.length ? "Pick a tab" : "No tabs open in Clanker-Code" }]
  const owner = JSON.stringify([state.current, !!detail, detail?.sessionId])
  const mode = JSON.stringify([detail?.transcriptDetail, prefs, state.serverFiles])
  patchChat(chat, chat, owner, mode, messages, renderMessage, 120)
  const key = state.current
  queueMergeToolbar(chat, detail?.sessionId, async body => {
    if (!key || state.current !== key) return false
    try {
      await api("tabs/" + encodeURIComponent(key) + "/queue", body)
      if (state.current === key) await refreshTab()
      return true
    } catch (error) { showError(error); return false }
  })
  // Permission prompts should keep focus through unrelated chat updates.
  const box = $("permissions")
  const requests = detail?.permissions ?? []
  if (box.key === state.current && sameSnapshot(box.requests, requests)) return
  box.key = state.current
  box.requests = requests
  box.hidden = !requests.length
  box.innerHTML = requests
    .map(
      (item) => `<div class="ask-card"><div class="title">Allow ${escape(item.title)}?</div><div class="detail">${escape(item.detail)}</div>
      <div class="row"><button data-id="${escape(item.id)}" data-decision="once" ${item.suppressOnce ? "hidden" : ""} class="primary">Allow once</button><button data-id="${escape(item.id)}" data-decision="always" ${item.suppressAlways ? "hidden" : ""}>Always</button><button data-id="${escape(item.id)}" data-decision="reject">Reject</button></div></div>`,
    )
    .join("")
  for (const button of box.querySelectorAll("button"))
    button.onclick = () => api(`tabs/${state.current}/permission`, { id: button.dataset.id, decision: button.dataset.decision }).then(refreshTab).catch(showError)
}

const workflow = createWorkflow($("workflow"), showWorker, tab =>
  api("tabs/" + encodeURIComponent(tab.key) + "/workflow?session=" + encodeURIComponent(tab.sessionId ?? "")), api, () => openFullClient("workerProfiles"))
const updateQueue = createQueue($("queue-settings"), async body => {
  const key = state.current
  if (!key) return
  try {
    await api("tabs/" + encodeURIComponent(key) + "/queue", body)
    if (state.current === key) await refreshTab()
  } catch (error) { showError(error) }
})

function renderActivity() {
  const tab = state.detail
  workflow.update(tab)
  updateQueue(tab)
  $("activity").hidden = !tab
  $("studio-workflows").disabled = $("studio-styles").disabled = $("harness-settings").disabled = $("show-controls").disabled = !tab
  $("interrupt").disabled = tab?.status !== "running"
  $("pause").disabled = !tab
  $("pause").textContent = tab?.paused ? "▶ Resume" : "⏸ Pause"
  $("status").textContent = tab ? [tab.model, tab.paused ? "paused" : tab.status].filter(Boolean).join(" · ") : ""
  $("status").disabled = !tab
  if (!tab) { $("prompt").placeholder = "Ask anything…"; $("send").setAttribute("aria-label", "Send"); return }
  for (const [id, label, count] of [["agents", "Agents", tab.counts?.workers], ["processes", "Tasks", tab.counts?.tasks]]) {
    $(id).textContent = label + " " + (count?.running ?? 0) + "/" + (count?.total ?? 0)
    $(id).classList.toggle("live", !!count?.running)
  }
  $("usage").textContent = quotaWindows(tab).filter(m => m.primary !== false).slice(0, 2)
    .map(m => (m.label || m.name) + " " + quotaValue(m).text).join(" · ") || "Usage ›"
  updateSend()
}

function updateSend() {
  const tab = state.detail
  if (!tab) return
  const mode = tab.followupMode?.value ?? tab.followupMode
  const codex = tab.engine === "codex" || tab.modelValue?.startsWith("codex/")
  const followup = tab.status === "running" && codex ? mode === "hold" ? "Hold for next manual send" :
    mode === "steer" && tab.canSteer && !state.files.length ? "Steer this turn" : "Queue next message" : ""
  $("send").setAttribute("aria-label", followup || "Send")
  $("prompt").placeholder = (followup || "Ask anything") + "…"
}

$("game").onclick = () => workflow.open("game")
$("usage-history").onclick = () => openUsageHistory(api)
$("agents").onclick = () => workflow.open("agents")
$("processes").onclick = () => workflow.open("tasks")
$("usage").onclick = $("status").onclick = () => workflow.open("usage")
let inspecting
async function showWorker(key) {
  const tab = state.current
  const dialog = $("work-view")
  const request = inspecting = {}
  if (!dialog.open) {
    $("work-name").textContent = "Activity"
    $("work-identity").replaceChildren()
    $("work-status").textContent = "Loading…"
    $("work-output").snapshot = undefined
    $("work-output").replaceChildren()
    dialog.showModal()
  }
  try {
    const work = await api("tabs/" + encodeURIComponent(tab) + "/worker?key=" + encodeURIComponent(key))
    if (request !== inspecting || state.current !== tab || !dialog.open) return
    const identity = work.worker ? agentIdentity(work, state.detail) : null
    const [title, description] = identity ? workerTitleParts(work.title) : [work.title, ""]
    $("work-name").textContent = title
    $("work-identity").innerHTML = identityLine(identity)
    $("work-status").textContent = [work.running ? "Running" : work.failed ? "Failed" : work.saved ? "Saved" : "Finished",
      description, identity ? activityNote(work) : work.detail].filter(Boolean).join(" · ")
    const body = $("work-output")
    const snapshot = [key, work, state.detail?.transcriptDetail, { ...prefs }, state.serverFiles]
    if (!sameSnapshot(body.snapshot, snapshot)) {
      body.snapshot = snapshot
      const follow = body.scrollHeight - body.scrollTop - body.clientHeight < 60
      const transcript = (work.messages ?? []).map(m => m.parts ? renderParts(m, state.detail?.transcriptDetail) : "").join("")
      const output = [work.command && "$ " + work.command, work.truncated && "… earlier output omitted", work.output].filter(Boolean).join("\n")
      body.innerHTML = transcript || output ? transcript + (output ? "<pre>" + escape(output) + "</pre>" : "") :
        work.running ? "Waiting for output…" : "No recorded output"
      if (follow) body.scrollTop = body.scrollHeight
    }
    if (work.running) setTimeout(() => {
      if (request === inspecting && dialog.open && tab === state.current) void showWorker(key)
    }, 1400)
  } catch (error) { if (request === inspecting) $("work-status").textContent = error.message }
}
$("work-close").onclick = () => $("work-view").close()
$("work-view").onclose = event => { if (!event.currentTarget.open) inspecting = undefined }

let latestState = 0, latestTab = 0
async function refreshState(full = false) {
  const request = ++latestState
  const data = await api("state")
  if (latestState !== request) return
  const filesChanged = state.serverFiles !== data.files
  state.tabs = data.tabs
  state.serverFiles = data.files
  $("host").textContent = data.host
  $("desktop-button").hidden = data.desktop?.available === false
  $("paired").textContent = data.host
  if (!state.newChat && !state.tabs.some(tab => tab.key === state.current)) switchTo(state.tabs[0]?.key ?? "")
  renderTabs()
  if (state.current && (!state.detail || full || filesChanged)) await refreshTab()
  else if (state.detail) {
    const summary = state.tabs.find(tab => tab.key === state.current)
    if (summary) Object.assign(state.detail, summary, { permissions: state.detail.permissions })
    renderActivity()
  } else renderChat()
}

async function refreshTab() {
  const key = state.current
  if (!key) return
  const request = ++latestTab
  const detail = await api("tabs/" + encodeURIComponent(key))
  if (key !== state.current || latestTab !== request) return
  state.detail = detail
  renderChat()
}

// Usage events invalidate a small snapshot. Do not fetch the entire chat to
// update a timer or request another read from a provider.
let reading = false, pending = false
async function refreshActivity() {
  if (document.hidden || !state.current || !state.detail || !state.token || !events) return
  if (reading) { pending = true; return }
  const key = state.current, tab = state.detail
  reading = true
  try {
    const fields = await api("tabs/" + encodeURIComponent(key) + "/activity")
    if (state.current === key && state.detail === tab && (!fields.modelValue || fields.modelValue === tab.modelValue)) {
      Object.assign(tab, fields, { permissions: tab.permissions })
      renderActivity()
    }
  } catch (error) { if (key === state.current) showError(error) }
  finally {
    reading = false
    if (pending) { pending = false; void refreshActivity() }
  }
}
setInterval(() => {
  if (state.detail?.status === "running" || state.detail?.counts?.workers?.running || workflow.visible()) void refreshActivity()
}, 1100)

const drafts = new Map()
function renderFiles() {
  uploading = attachmentQueue.pending()
  updateSend()
  $("attached").replaceChildren(...state.files.map((file, i) => {
    const button = document.createElement("button")
    button.textContent = file.name + " ×"
    button.setAttribute("aria-label", "Remove " + file.name)
    button.onclick = () => { state.files.splice(i, 1); renderFiles() }
    return button
  }))
  if (uploading || state.files.length) {
    const status = document.createElement("small")
    status.className = "attachment-meta"
    status.setAttribute("role", "status")
    const bytes = state.files.reduce((sum, item) => sum + attachmentBytes(item), 0)
    status.textContent = uploading ? "Reading " + uploading + (uploading === 1 ? " file…" : " files…") :
      (bytes / MiB).toFixed(1) + " / 36 MiB"
    $("attached").append(status)
  }
}
function switchTo(key) {
  if (key === state.current) return
  if ($("prompt").value || state.files.length || uploading)
    drafts.set(state.current, { text: $("prompt").value, files: state.files })
  else drafts.delete(state.current)
  state.current = key
  localStorage.setItem("acode.tab", key)
  state.detail = undefined
  latestTab++
  $("work-view").close()
  $("pause-dialog").close()
  workflow.close()
  $("prompt").value = drafts.get(key)?.text || ""
  sizePrompt()
  state.files = drafts.get(key)?.files || []
  drafts.delete(key)
  renderFiles()
  renderChat()
}

function selectTab(key) {
  state.newChat = !key
  switchTo(key)
  renderTabs()
  void refreshTab().catch(showError)
}

function showError(error) {
  $("status").textContent = String(error?.message ?? error)
  $("status").title = $("status").textContent
}

// Reconnect after mobile browsers suspend page timers and network streams.
let events
function connect(alreadyLoaded = false) {
  events?.close()
  events = new EventSource("api/events?t=" + encodeURIComponent(state.token))
  events.onopen = () => {
    $("dot").classList.add("on")
    if (!alreadyLoaded) void refreshState(true).catch(showError)
    alreadyLoaded = false
  }
  events.onerror = () => {
    $("dot").classList.remove("on")
    if (events?.readyState === EventSource.CLOSED) void refreshState().catch(showError)
  }
  events.addEventListener("kicked", () => signedOut("Please sign in again."))
  events.addEventListener("usage", event => {
    if (JSON.parse(event.data).key === state.current) void refreshActivity()
  })
  // A slow connection can take longer than the event interval. Process a
  // response before starting the next one so streaming updates cannot starve.
  function coalesce(refresh) {
    let loading = false, again = false
    return async () => {
      if (document.hidden) return
      if (loading) { again = true; return }
      loading = true
      try {
        do {
          again = false
          await refresh().catch(showError)
        } while (again && !document.hidden && state.token)
      } finally { loading = false }
    }
  }
  const changed = coalesce(refreshTab)
  events.addEventListener("tabs", coalesce(refreshState))
  events.addEventListener("tab", event => {
    const { key, attention } = JSON.parse(event.data)
    if (key === state.current) void changed()
    if (attention && document.hidden && "Notification" in window && Notification.permission === "granted") new Notification("Clanker-Code", { body: "A session needs your attention", icon: "icon-192.png", tag: "clanker-" + key })
  })
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !state.token) return
  if (events?.readyState !== EventSource.OPEN) connect()
  else void refreshState(true).catch(showError)
})

let uploading = 0
const attachmentQueue = createAttachmentQueue({
  current: () => state.current,
  owner: () => state.token,
  files(key) {
    if (key === state.current) return state.files
    const draft = drafts.get(key) ?? { text: "", files: [] }
    drafts.set(key, draft)
    return draft.files
  },
  change: () => renderFiles(),
  error: message => showError(message),
})
const addFiles = list => attachmentQueue.add(list)
$("files").onchange = event => {
  const picked = Array.from(event.target.files ?? [])
  event.target.value = ""
  void addFiles(picked)
}
$("prompt").addEventListener("paste", event => {
  const files = transferFiles(event.clipboardData)
  if (!files.length) return
  event.preventDefault()
  void addFiles(files)
})
wireAttachmentDrop(document, $("prompt").closest("footer"), addFiles, message => showError(message))

async function send() {
  if ($("send").disabled || !state.token) return
  if (uploading) return showError("Wait for files to finish loading")
  const original = $("prompt").value
  const text = original.trim()
  const key = state.current
  const files = state.files
  if (!text && !files.length) return
  const fileLimit = attachmentLimit(files)
  if (fileLimit) return showError(fileLimit)
  if (!files.length && ["/studio", "/recipes", "/styles", "/preferences", "/direction"].includes(text.toLowerCase())) {
    if (!key) return showError("Select a session first")
    const name = text.slice(1).toLowerCase()
    if (openFullClient(name === "recipes" ? "studio" : name)) {
      $("prompt").value = ""
      sizePrompt()
    }
    return
  }
  if (!files.length && ["/game", "/game-visualisation", "/game-visualization", "/workflow", "/workflows", "/map", "/tasks", "/spend", "/workers", "/background-tasks", "/queue"].includes(text.toLowerCase())) {
    if (!state.detail) return showError("Select a session first")
    $("prompt").value = ""
    sizePrompt()
    const command = text.toLowerCase()
    if (command === "/queue") return $("settings-button").click()
    workflow.open(command.startsWith("/game") ? "game" : command === "/spend" ? "usage" : ["/tasks", "/background-tasks"].includes(command) ? "tasks" : command === "/workers" ? "agents" : "map")
    return
  }
  $("send").disabled = true
  $("prompt").value = ""
  $("prompt").style.height = "auto"
  state.files = []
  renderFiles()
  let sent = false
  try {
    const response = await api(key ? "tabs/" + encodeURIComponent(key) + "/send" : "new",
      { text: text || "See the attached files.", attachments: files })
    sent = true
    if (state.current !== key) return
    if (!key) {
      state.newChat = false
      state.current = response.key
      localStorage.setItem("acode.tab", response.key)
      await refreshState(true)
    } else await refreshTab()
  } catch (error) {
    if (!sent) {
      const current = key === state.current
      const next = current ? { text: $("prompt").value, files: state.files } : drafts.get(key)
      const draft = { text: [original, next?.text].filter(Boolean).join("\n"), files: [...files, ...(next?.files ?? [])] }
      if (current) { $("prompt").value = draft.text; state.files = draft.files; renderFiles(); sizePrompt() }
      else drafts.set(key, draft)
    }
    showError(error)
  } finally { $("send").disabled = false }
}

$("send").onclick = send
$("prompt").addEventListener("keydown", (event) => {
  if (event.key === "ArrowDown" && !$("prompt").value && !event.isComposing && !event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
    const first = state.detail?.tasks?.find(t => t.worker)
    if (first) { event.preventDefault(); void showWorker(first.key) }
    return
  }
  if (event.key === "Enter" && !event.isComposing && !event.shiftKey && !matchMedia("(pointer: coarse)").matches) {
    event.preventDefault()
    void send()
  }
})
function sizePrompt() {
  const input = $("prompt")
  input.style.height = "auto"
  if (input.value) input.style.height = input.scrollHeight + "px"
}
$("prompt").addEventListener("input", sizePrompt)
$("interrupt").onclick = () => api(`tabs/${state.current}/interrupt`, {}).catch(showError)
$("pause").onclick = () => {
  if (state.detail?.paused) return void api(`tabs/${state.current}/resume`, {}).catch(showError)
  $("pause-dialog").showModal()
}
for (const button of $("pause-dialog").querySelectorAll("button")) {
  button.onclick = () => {
    $("pause-dialog").close()
    if (button.hasAttribute("data-close")) return
    void api(`tabs/${state.current}/pause`, { minutes: button.dataset.minutes ? Number(button.dataset.minutes) : undefined }).catch(showError)
  }
}
$("new").onclick = () => { selectTab(""); renderChat(); $("prompt").focus() }
$("settings-button").onclick = () => {
  $("show-files").checked = prefs.showFiles
  $("show-tools").checked = prefs.showTools
  $("show-thinking").checked = prefs.showThinking
  $("settings").showModal()
  if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission()
}
// Use the full client's native command mirror. No credentials in the URL.
// A separate same-origin tab keeps unsent text and attachments on this page.
function openFullClient(panel) {
  const target = window.open("about:blank", "_blank")
  if (!target) {
    $("settings").close()
    return showError("Allow this site to open a tab for the full app")
  }
  target.opener = null
  target.sessionStorage.setItem("acode.phone.view", JSON.stringify({ key: state.current, panel }))
  if (!sessionStorage.getItem("acode.web.t") && !sessionStorage.getItem(REMOTE_KEY) && !localStorage.getItem(REMOTE_KEY))
    target.sessionStorage.setItem(REMOTE_KEY, state.token)
  target.location.replace("../")
  return true
}
$("harness-settings").onclick = () => openFullClient("harness")
$("show-controls").onclick = () => openFullClient("controls")
$("studio-workflows").onclick = () => openFullClient("studio")
$("studio-styles").onclick = () => openFullClient("styles")
$("show-files").onchange = (event) => {
  prefs.showFiles = event.target.checked
  localStorage.setItem("acode.showFiles", prefs.showFiles ? "1" : "0")
  renderChat()
}
$("show-tools").onchange = (event) => {
  prefs.showTools = event.target.checked
  localStorage.setItem("acode.showTools", prefs.showTools ? "1" : "0")
  renderChat()
}
$("show-thinking").onchange = (event) => {
  prefs.showThinking = event.target.checked
  localStorage.setItem("acode.showThinking", prefs.showThinking ? "1" : "0")
  renderChat()
}
$("close-settings").onclick = () => $("settings").close()
$("desktop-button").onclick = () => (state.token ? openDesktop(state.token) : showError("Pair this phone first"))
$("unpair").onclick = async () => {
  await api("remote/logout", {}).catch(() => {})
  signedOut()
}

function signedOut(reason) {
  events?.close()
  events = undefined
  latestState++
  latestTab++
  for (const storage of [sessionStorage, localStorage]) {
    if (storage.getItem(REMOTE_KEY) === state.token) storage.removeItem(REMOTE_KEY)
  }
  if (sessionStorage.getItem("acode.web.t") === state.token) sessionStorage.removeItem("acode.web.t")
  localStorage.removeItem("acode.token")
  sessionStorage.setItem("acode.phone.notice", reason || "")
  location.reload()
}

async function pairing() {
  $("pairing").hidden = false
  document.body.classList.add("pairing")
  $("login-error").textContent = sessionStorage.getItem("acode.phone.notice") ?? ""
  sessionStorage.removeItem("acode.phone.notice")
  let info
  try { info = await api("remote/info") }
  catch {
    $("login-error").textContent = "Connect to the Clanker-Code server to sign in."
    $("submit").textContent = "Retry"
    $("signin").onsubmit = event => { event.preventDefault(); location.reload() }
    return
  }
  const mode = info.auth || "code"
  $("pair-server").textContent = [info.name, info.folder].filter(Boolean).join(" · ")
  $("code-label").hidden = mode !== "code"
  $("account").hidden = mode === "code"
  $("code").value = link.get("pair") || ""
  $("user").value = link.get("user") || ""
  $("auth-note").textContent = (mode === "code" ? "Open Remote server on your computer to get a pairing code." :
    mode === "users" ? "Your first sign-in sets the password." : "Signing in will sign out other devices.") +
    (location.protocol === "http:" ? " This connection is unencrypted." : "")
  $("signin").onsubmit = async event => {
    event.preventDefault()
    const remember = mode === "code" || $("remember").checked
    const body = mode === "code" ? { mode, code: $("code").value.replace(/\D/g, "") } :
      { mode, user: $("user").value.trim(), password: $("password").value, remember }
    $("submit").disabled = true
    try {
      const result = await api("remote/login", { ...body, device: "Clanker-Code · Phone" })
      state.token = result.token
      ;(remember ? localStorage : sessionStorage).setItem(REMOTE_KEY, result.token)
      $("password").value = $("code").value = ""
      $("pairing").hidden = true
      document.body.classList.remove("pairing")
      await start()
    } catch (error) { $("login-error").textContent = error.message }
    finally { $("submit").disabled = false }
  }
}

async function start() {
  if (!state.token) return pairing()
  let loaded = false
  try { await refreshState(true); loaded = true }
  catch (error) { showError(error) }
  if (state.token) connect(loaded)
}
void start()

if ("serviceWorker" in navigator && window.isSecureContext) void navigator.serviceWorker.register("sw.js").catch(() => {})
