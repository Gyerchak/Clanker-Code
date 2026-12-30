import { newlineRange } from "./phone/newline.js"
import { escape, markdown } from "./markdown.js"
import { formatToolName } from "./phone/tool-names.js"
import { installDwell } from "./dwell.js"
import { wordmarkSVG } from "./wordmark.js"
import { renderRecord, renderProviderAlert } from "./phone/transcript.js"
import { openUsageHistory } from "./phone/history.js"
import { queueActions, mergeChoice, queueMergeToolbar, patchChat, sameSnapshot, originalButton } from "./phone/transcript.js"
import { quotaReset } from "./phone/quota.js"
import { agentIdentity } from "./phone/tree.js"
import { activityNote, createWorkflow, identityLine, quotaNote, quotaValue, renderSpend, sinceHitLabel, workerTitleParts } from "./phone/workflow.js"
import { audioPromptTarget, captureVoice, recordingPreferences, recordingSettings, voiceFields, voicePlayer } from "./voicenote.js"
import { attachmentBytes, attachmentLimit, createAttachmentQueue, MiB, transferFiles, wireAttachmentDrop } from "./phone/attachments.js"
// Clanker-Code web app: the browser side. It talks to an Clanker-Code window: the one on this computer (clanker-web's
// server on 127.0.0.1, with the launcher's one-time code in the address, #c=…), or any window's Remote server from
// another device (signed in with a pairing code or a login; #pair=… / #user=… fill the sign-in in). Chats live in
// Clanker-Code; this page shows them and sends what you type. The "terminal view" shows Clanker-Code's own screen.
const $ = (id) => document.getElementById(id)
document.querySelector("#empty .hello")?.append(wordmarkSVG())
const REMOTE_KEY = "acode.remote.token"
const hashArgs = new URLSearchParams(location.hash.slice(1))
// "web": the launcher's key (this window only); "remote": a device's sign-in to a Remote server.
let token = sessionStorage.getItem("acode.web.t") || ""
let tokenKind = token ? "web" : ""
if (!token) {
  token = sessionStorage.getItem(REMOTE_KEY) || localStorage.getItem(REMOTE_KEY) || ""
  if (token) tokenKind = "remote"
}
const onThisComputer = ["127.0.0.1", "localhost", "[::1]", "::1"].includes(location.hostname)
const localVoice = () => tokenKind === "web" && onThisComputer
const localBoxes = () => tokenKind === "web" && onThisComputer
const visibleCommands = (commands = []) => localBoxes() ? commands : commands.filter(command => !["boxes.manage","work.memoryclean","servers.show","auth.login"].includes(command.id))
// What /api/remote/info says about the server (its name, folder, how devices sign in, its certificate).
let info

async function claimKey() {
  // A pairing code from the QR is kept for this tab until it is used (a reload must not lose it).
  if (hashArgs.get("pair")) sessionStorage.setItem("acode.remote.pair", hashArgs.get("pair"))
  if (hashArgs.get("user")) sessionStorage.setItem("acode.remote.user", hashArgs.get("user"))
  history.replaceState(null, "", location.pathname)
  // The address carries a one-time code (other users can see a browser's command line); the page swaps it for the
  // key once and keeps the key for this window only.
  if (hashArgs.get("t")) {
    token = hashArgs.get("t")
    tokenKind = "web"
  } else if (hashArgs.get("c")) {
    const answer = await fetch("api/web/claim", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: hashArgs.get("c") }) })
    const data = await answer.json().catch(() => ({}))
    if (data.token) {
      token = data.token
      tokenKind = "web"
    } else if (!token) throw new Error(data.error || "This link was used already: start clanker-web again.")
  }
  if (tokenKind === "web") sessionStorage.setItem("acode.web.t", token)
}

// ---------------------------------------------------------------------------------------------------- signing in
/** "Firefox on Android": the name this device gets in the server's device list. */
function deviceName() {
  const agent = navigator.userAgent
  const browser = /Edg\//.test(agent) ? "Edge" : /Firefox\//.test(agent) ? "Firefox" : /Chrome\//.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : "Browser"
  const system = /Android/.test(agent) ? "Android" : /iPhone|iPad|iPod/.test(agent) ? "iOS" : /Mac OS X/.test(agent) ? "macOS" : /Windows/.test(agent) ? "Windows" : /Linux/.test(agent) ? "Linux" : "a device"
  return `${browser} on ${system}`
}

let leaving = false
/** This device's sign-in stopped working (revoked, another device took the single account, expired): back to sign-in. */
function signedOut(reason) {
  parked.clear()
  if (tokenKind === "web") throw new Error("This page's key is old: open Clanker-Code again from clanker-web.")
  if (leaving) return
  leaving = true
  localStorage.removeItem(REMOTE_KEY)
  sessionStorage.removeItem(REMOTE_KEY)
  sessionStorage.setItem("acode.remote.reason", reason || "Please sign in again.")
  location.reload()
}

async function loadInfo() {
  const response = await fetch("api/remote/info")
  if (!response.ok) throw new Error(`This Clanker-Code can't be reached (HTTP ${response.status}).`)
  info = await response.json()
}

/** The sign-in screen; resolves once this device has a token. */
function showLogin() {
  return new Promise((resolve) => {
    const box = $("login")
    box.classList.remove("hidden")
    $("login-server").textContent = info ? `${info.name}${info.window === "box" ? " · box" : ""} · ${info.folder}` : ""
    const reason = sessionStorage.getItem("acode.remote.reason")
    sessionStorage.removeItem("acode.remote.reason")
    $("login-reason").textContent = reason ?? ""
    $("login-reason").classList.toggle("hidden", !reason)
    const mode = info?.auth ?? "code"
    $("login-code").classList.toggle("hidden", mode !== "code")
    $("login-user").classList.toggle("hidden", mode === "code")
    $("login-note").textContent = mode === "users" ? "Your first sign-in sets your password." : mode === "single" ? "Signing in here signs every other device out." : ""
    $("login-fp").textContent = info?.tls ? `Certificate ${info.tls.slice(0, 23)}…` : location.protocol === "http:" && !onThisComputer ? "Not encrypted (http): use it on a network you trust." : ""
    $("login-fp").title = info?.tls ? `SHA-256 fingerprint of the server's certificate: ${info.tls}` : ""
    $("code-input").value = sessionStorage.getItem("acode.remote.pair") ?? ""
    $("user-input").value = sessionStorage.getItem("acode.remote.user") ?? ""
    $("remember-input").checked = localStorage.getItem("acode.remote.remember") === "1"
    const first = mode === "code" ? ($("code-input").value ? $("login-submit") : $("code-input")) : $("user-input").value ? $("password-input") : $("user-input")
    setTimeout(() => first.focus(), 0)
    $("login-form").onsubmit = async (event) => {
      event.preventDefault()
      const error = $("login-error")
      error.textContent = ""
      const remember = mode === "code" || $("remember-input").checked
      const body = mode === "code" ? { mode, code: $("code-input").value.replace(/\D/g, ""), device: deviceName() } : { mode, user: $("user-input").value.trim(), password: $("password-input").value, device: deviceName(), remember }
      $("login-submit").disabled = true
      try {
        const response = await fetch("api/remote/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
        const data = await response.json().catch(() => ({}))
        if (response.ok && data.token) {
          token = data.token
          tokenKind = "remote"
          if (mode !== "code") localStorage.setItem("acode.remote.remember", remember ? "1" : "0")
          ;(remember ? localStorage : sessionStorage).setItem(REMOTE_KEY, token)
          sessionStorage.removeItem("acode.remote.pair")
          $("password-input").value = ""
          box.classList.add("hidden")
          return resolve()
        }
        // The server signs in another way now: show that one.
        if (data.auth && data.auth !== mode) {
          await loadInfo().catch(() => {})
          return resolve(showLogin())
        }
        if (response.status === 401 && mode === "code") sessionStorage.removeItem("acode.remote.pair")
        error.textContent = data.error || `Sign-in failed (HTTP ${response.status})`
      } catch {
        error.textContent = "The server can't be reached."
      } finally {
        $("login-submit").disabled = false
      }
    }
  })
}

/** "⇄ remote · host" in the header's free top strip, when this page is not on this computer. */
function showRemoteBadge() {
  if (onThisComputer || !info) return
  const badge = $("remote-badge")
  badge.textContent = `⇄ remote · ${info.name}`
  badge.title = `Clanker-Code on ${info.name} (${info.folder})${info.tls ? `\nCertificate SHA-256 ${info.tls}` : ""}`
  badge.classList.remove("hidden")
  $("hint").textContent = `Clanker-Code runs on ${info.name} · Enter sends · Shift+Enter new line`
}

// composingNew: "New chat" was clicked; the next message makes a new tab (nothing may switch the page back meanwhile).
const state = { boot: undefined, active: undefined, tab: undefined, sessions: [], files: [], openParts: new Map(), sending: false, composingNew: false }

// ---------------------------------------------------------------------------------------------------- the server
async function api(method, url, body, signal) {
  const response = await fetch(url, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal,
  })
  if (response.status === 401) {
    const data = await response.json().catch(() => ({}))
    signedOut(data.kicked || data.error)
    throw new Error("Signed out")
  }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`)
  return data
}
const get = (path) => api("GET", `api/${path}`)
const post = (path, body = {}, signal) => api("POST", `api/${path}`, body, signal)

function toast(text, ms = 3200) {
  const box = $("toast")
  box.textContent = text
  box.classList.remove("hidden")
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => box.classList.add("hidden"), ms)
}

// ---------------------------------------------------------------------------------------------------- sidebar
const ago = (ms) => {
  const minutes = Math.round((Date.now() - ms) / 60000)
  if (minutes < 60) return `${Math.max(1, minutes)}m`
  if (minutes < 1440) return `${Math.round(minutes / 60)}h`
  return `${Math.round(minutes / 1440)}d`
}
const dayOf = (ms) => {
  const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(ms).setHours(0, 0, 0, 0)) / 86400000)
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : days < 7 ? "Previous 7 days" : days < 30 ? "Previous 30 days" : "Older"
}

function renderTabs() {
  const box = $("tabs")
  const signature = JSON.stringify([state.active, state.boot?.tabs?.map(({ key, title, agent, mode, permissions, status }) => [key, title, agent, mode, permissions, status])])
  if (box.signature === signature) return
  box.signature = signature
  box.innerHTML = ""
  for (const tab of state.boot?.tabs ?? []) {
    const item = document.createElement("div")
    item.className = `item${tab.key === state.active ? " active" : ""}`
    item.dataset.mode = String(tab.agent ?? tab.mode ?? "").toLowerCase()
    item.dataset.dwellLabel = tab.title
    item.dataset.dwellDetail = tab.permissions ? "Open this conversation to review a pending approval." :
      tab.status === "running" ? "Open this conversation. Its current turn is still running." :
      "Open this conversation. Your unsent draft stays with its tab."
    if (tab.key === state.active) item.setAttribute("aria-current","page")
    item.tabIndex = 0
    item.onkeydown = (event) => { if (event.key === "Enter" && event.target === item) item.click() }
    const status = tab.permissions ? "attention" : tab.status === "running" ? "running" : ""
    item.innerHTML = `<span class="dot ${status}"></span><span class="label">${escape(tab.title)}</span><span class="meta">${escape(tab.agent ?? "")}</span><button class="x" title="Close tab">✕</button>`
    item.onclick = (event) => {
      if (event.target.classList.contains("x")) return void closeTab(tab.key)
      void selectTab(tab.key)
    }
    box.append(item)
  }
}

function renderSessions() {
  const box = $("sessions")
  const filter = $("search").value.trim().toLowerCase()
  const signature = JSON.stringify([state.active, filter, Math.floor(Date.now() / 60000)])
  if (box.signature === signature && box.sessions === state.sessions) return
  box.signature = signature
  box.sessions = state.sessions
  box.innerHTML = ""
  let day
  for (const item of state.sessions) {
    const source = ({ claude: "Claude", codex: "Codex", dsh: "DeepSeek", opencode: "opencode" })[item.engine] ?? item.engine ?? ""
    if (filter && !`${item.title} ${source} ${item.id}`.toLowerCase().includes(filter)) continue
    const label = dayOf(item.time)
    if (label !== day) {
      day = label
      const title = document.createElement("div")
      title.className = "day"
      title.textContent = label
      box.append(title)
    }
    const row = document.createElement("div")
    row.className = `item history-row${item.open && item.open === state.active ? " active" : ""}`
    row.tabIndex = 0
    row.onkeydown = (event) => { if (event.key === "Enter") void row.onclick(event) }
    row.innerHTML = `<span class="label">${escape(item.title)}</span><span class="source">${escape(source)}</span><span class="meta">${item.cost ? `$${item.cost.toFixed(2)} · ` : ""}${ago(item.time)}</span>`
    row.title = item.title + "\nShift+click to continue with the current model"
    row.onclick = async (event) => {
      if (item.open && !event.shiftKey) return void selectTab(item.open)
      const opened = await post("web/open", { id: item.id, key: state.active, useCurrentModel: event.shiftKey })
      await refreshBoot()
      if (opened.key) await selectTab(opened.key)
    }
    box.append(row)
  }
  if (!box.childElementCount) box.textContent = filter ? "No matching chats" : "No saved chats"
}

// ---------------------------------------------------------------------------------------------------- the chat
function stepLine(parts) {
  const counts = Object.create(null)
  for (const part of parts) {
    if (part.type !== "tool") continue
    const name = part.label ?? formatToolName(part.name)
    counts[name] = (counts[name] ?? 0) + 1
  }
  return Object.entries(counts)
    .map(([name, count]) => (count > 1 ? `${name} ×${count}` : name))
    .join(" · ")
}

/** Preserve explicit opens and closes as the message streams. */
function keepOpen(box, key, expanded = false) {
  box.open = state.openParts.get(key) ?? expanded
  box.addEventListener("toggle", () => {
    if (!box.isConnected) return
    if (box.open === expanded) state.openParts.delete(key)
    else state.openParts.set(key, box.open)
  })
  return box
}

function renderPart(part, key, level, fileContext) {
  if (part.type === "compaction") {
    const div = document.createElement("div")
    div.className = "compaction"
    div.textContent = part.text
    return div
  }
  if (part.type === "text") {
    const div = document.createElement("div")
    div.className = "md"
    const fileLink = fileContext && ((href, label) =>
      `<a href="#" data-file-link="${escape(href)}" title="Left click opens the folder. Right click opens the file.">${label}</a>`)
    div.innerHTML = (part.plan ? '<div class="foot">Proposed plan</div>' : "") + markdown(part.text, fileLink)
    if (fileContext) {
      const open = async (event, kind) => {
        const link = event.target.closest("a[data-file-link]")
        if (!link || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey || !window.getSelection()?.isCollapsed) return
        event.preventDefault()
        try {
          await post("web/file-link", { ...fileContext, href: link.dataset.fileLink, kind })
        } catch (error) { toast(error.message) }
      }
      div.onclick = (event) => { if (event.button === 0) void open(event, "directory") }
      div.oncontextmenu = (event) => { if (event.button === 2) void open(event, "file") }
      div.onauxclick = (event) => { if (event.target.closest("a[data-file-link]")) event.preventDefault() }
    }
    if (part.progress === true) {
      const box = document.createElement("details")
      box.className = "thought update"
      const summary = document.createElement("summary")
      summary.textContent = "Progress"
      box.append(summary, div)
      return keepOpen(box, key, level !== "low")
    }
    return div
  }
  if (part.type === "reasoning") {
    const box = document.createElement("details")
    box.className = "thought"
    const labelText = part.done ? `Thought${part.at ? " " + messageTime(part.at) : ""}${part.ms ? " · " + span(part.ms) : ""}` : "Thinking…"
    const heading = part.reasoningTokens ? labelText + " · " + Number(part.reasoningTokens).toLocaleString() + " tokens" : labelText
    if (!part.text.trim()) {
      const label = document.createElement("span")
      label.className = "foot"
      label.textContent = part.done ? heading + " · No summary provided" : heading
      return label
    }
    box.innerHTML = `<summary>${heading}</summary><pre>${escape(part.text)}</pre>`
    return keepOpen(box, key + ":" + String(part.expanded), part.expanded ?? level === "high")
  }
  const box = document.createElement("details")
  const failed = part.status === "error" || !!part.exit
  box.className = `tool${failed ? " error" : ""}`
  const live = part.status === "running" || part.status === "pending"
  const mark = live ? "…" : failed ? "✗" : "✓"
  const result = Number.isInteger(part.exit) ? "exit " + part.exit + " · " + mark : mark
  const preview = level === "high" && (part.progress || (live && part.name === "Bash" ? part.output?.trim().split("\n").at(-1) : ""))
  const name = part.label ?? formatToolName(part.name).replace(/^mcp__(.+?)__/, "$1.")
  const title = [part.title === name ? "" : part.title, part.count ? part.count + (part.count === 1 ? " tool" : " tools") : ""].filter(Boolean).join(" · ")
  const body = [part.input && part.input !== "{}" ? part.input : part.title, part.progress, part.truncated ? "… output shortened" : "", part.output].filter(Boolean).join("\n") || (live ? "Waiting for output…" : "No output")
  box.innerHTML = `<summary><span class="name">${escape(name)}</span><span class="what">${escape(title)}</span><span class="state">${result}</span>${preview ? `<span class="progress">↳ ${escape(preview.slice(-300))}</span>` : ""}</summary><pre>${escape(body)}</pre>`
  if (live) requestAnimationFrame(() => {
    const pre = box.querySelector("pre")
    if (box.open) pre.scrollTop = pre.scrollHeight
  })
  return keepOpen(box, key)
}

function renderParts(message, worker) {
  const level = state.tab?.transcriptDetail ?? "low"
  const rows = []
  let run = []
  function flush() {
    if (!run.length) return
    if (run.length === 1) rows.push(renderPart(run[0].part, run[0].key, level))
    else {
      const items = run
      const group = keepOpen(document.createElement("details"), "steps:" + items[0].key)
      group.className = "steps"
      const summary = document.createElement("summary")
      summary.textContent = `${items.length} steps · ${stepLine(items.map((item) => item.part))}`
      group.append(summary)
      // Long runs may contain hundreds of calls. Build their bodies on demand.
      const fill = () => {
        if (group.open && group.childElementCount === 1)
          for (const { part, key } of items) group.append(renderPart(part, key, level))
      }
      if (group.open) fill()
      else group.addEventListener("toggle", fill)
      rows.push(group)
    }
    run = []
  }
  for (const [index, part] of message.parts.entries()) {
    if (part.type === "text" && !part.text.trim()) continue
    const key = JSON.stringify([state.active, state.tab?.sessionId, worker, message.id, level, part.type, part.id ?? index])
    if (level === "low" && part.type === "tool" && part.status === "completed" && !part.worker && !part.exit)
      run.push({ part, key })
    else {
      flush()
      const fileContext = !worker && tokenKind === "web" && onThisComputer
        ? { key: state.active, sessionId: state.tab?.sessionId, message: message.id, part: index }
        : undefined
      rows.push(renderPart(part, key, level, fileContext))
    }
  }
  flush()
  return rows
}

/** When a message was sent: "14:32" today, "Wed 14:32" this week, "19 Nov 14:32" before. */
function messageTime(ms) {
  const date = new Date(ms)
  const now = new Date()
  const clock = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  if (date.toDateString() === now.toDateString()) return clock
  if (now - date < 6 * 86_400_000) return `${date.toLocaleDateString([], { weekday: "short" })} ${clock}`
  return `${date.toLocaleDateString([], { day: "numeric", month: "short" })} ${clock}`
}

function renderMessages() {
  const tab = state.tab
  const missing = tab?.setupMissing ?? state.boot?.setupMissing
  const hint = $("setup-tools")
  $("setup-prompt-hint").hidden = !localBoxes() || !(missing > 0) || !!tab?.messages?.length
  hint.querySelector("span").textContent = missing > 0 ? `Check local tools · ${missing} missing` : "Check and set up local tools"
  const box = $("messages")
  if (box.source === tab?.messages && box.ownerKey === state.active && box.renderedLevel === tab?.transcriptDetail && box.initialized) return
  box.initialized = true
  box.source = tab?.messages
  box.ownerKey = state.active
  box.renderedLevel = tab?.transcriptDetail
  const messages = (tab?.messages ?? []).filter(m => m.type === "assistant" || m.type === "user" || m.text?.trim())
  $("app").classList.toggle("fresh", !messages.length)
  $("empty").classList.toggle("hidden", !!messages.length)
  const owner = JSON.stringify([state.active, tab?.sessionId])
  patchChat(box, $("chat"), owner, tab?.transcriptDetail, messages, renderMessage)
  const key = state.active
  queueMergeToolbar(box, tab?.sessionId, async body => {
    if (!key || state.active !== key) return false
    try {
      await post("tabs/" + encodeURIComponent(key) + "/queue", body)
      if (state.active === key) await refreshTab()
      return true
    } catch (error) { toast(error.message); return false }
  })
  pruneVoicePlayers()
}

function addVoicePlayers(div,message) {
    if (localVoice()) {
      const tab = state.active
      for (const [index, note] of (message.voiceNotes ?? []).entries()) {
        if (!tab || !Number.isFinite(note.duration) || note.duration <= 0) continue
        const sessionId=state.tab?.sessionId
        const sync=message.type==="assistant" ? (playing,offset)=>{
          if(localVoice() && state.tab?.companion && state.active===tab && sessionId===state.tab?.sessionId)
            void post("web/talk-playback",{tab,sessionId,id:message.id,index,playing,offset}).catch(()=>{})
        } : undefined
        const player = voicePlayer({duration: note.duration, peaks: note.peaks, sync, load: async signal => {
          if (!localVoice() || state.active !== tab) throw Error("Voice message unavailable")
          const query = new URLSearchParams({tab, voice: message.id, index: String(index)})
          const response = await fetch("api/file?" + query, {
            headers: {authorization: `Bearer ${token}`}, cache: "no-store", signal,
          })
          if (!response.ok) throw Error("Voice message unavailable")
          return response.blob()
        }})
        sentVoicePlayers.add(player)
        div.append(player.element)
      }
    }
}

function renderMessage(message) {
  if (message.type === "user") {
    const div = document.createElement("div")
    div.className = `msg-user${message.unsent && !message.followup ? " unsent" : ""}`
    if (message.promptPaused) {
      const preview = document.createElement("span")
      preview.className = "paused-preview"
      preview.textContent = message.text
      div.append(preview)
    } else div.textContent = message.text
    for (const [index,file] of (message.attachments ?? []).entries()) {
      const label = file.image ? originalButton(file,state.active,message.id,index,token) : document.createElement("span")
      label.className = "msg-file"
      if (!file.image) label.textContent = file.name
      div.append(label)
    }
    addVoicePlayers(div,message)
    if (message.time) {
      const when = document.createElement("span")
      when.className = "time"
      when.textContent = messageTime(message.time)
      div.append(when)
    }
    if (message.unsent || message.queued || message.followup) {
      const tag = document.createElement("span")
      tag.className = "tag"
      tag.textContent = message.followup ?? (message.unsent ? "not sent yet · goes out when the engine is up" : "queued")
      div.append(tag)
    }
    if (message.sendRevision !== undefined || message.retryRevision !== undefined) {
      const key = state.active
      div.append(queueActions(message, state.tab.sessionId, async body => {
        if (key !== state.active || body.sessionId !== state.tab?.sessionId) return false
        try {
          const result = await post("tabs/" + encodeURIComponent(key) + "/queue", body)
          if (result.result === "next") toast("Queued separately after the current turn.")
          if (state.active === key) await refreshTab()
        } catch (error) { toast(error.message); return false }
      }))
    }
    if (message.queueReason) {
      const reason = document.createElement("small")
      reason.className = "queue-reason"
      reason.textContent = message.queueReason
      div.append(reason)
    }
    if (message.mergeRevision !== undefined) div.append(mergeChoice(message))
    return div
  } else if (message.type === "assistant") {
    const div = document.createElement("div")
    div.className = "msg-assistant"
    div.append(...renderParts(message))
    addVoicePlayers(div,message)
    if (message.error) {
      const error = document.createElement("div")
      error.className = "error-line"
      error.textContent = `Error: ${message.error}`
      div.append(error)
    }
    if (message.done) {
      const foot = document.createElement("div")
      foot.className = "foot"
      foot.innerHTML = `<b>${escape(agentName(message.agent))}</b> · ${escape(prettyModel(message.model))}${message.ms ? ` · ${(message.ms / 1000).toFixed(1)}s` : ""}${message.time ? ` · ${messageTime(message.time)}` : ""}`
      const copy = document.createElement("button")
      copy.className = "copy-answer"
      copy.textContent = "Copy reply"
      copy.onclick = async () => {
        const text = message.parts.filter((p) => p.type === "text").map((p) => p.text).join("\n")
        try { await navigator.clipboard.writeText(text); toast("Reply copied") }
        catch { toast("Clipboard unavailable") }
      }
      foot.append(copy)
      div.append(foot)
    } else if (!message.parts.length) {
      const wait = document.createElement("div")
      wait.className = "foot"
      wait.textContent = "…"
      div.append(wait)
    }
    div.hidden = !div.childNodes.length
    return div
  } else {
    const div = document.createElement("div")
    div.className = `msg-notice ${message.variant ?? ""}`
    div.hidden = !message.text?.trim()
    if (message.variant==="local-record") {
      const local=tokenKind==="web" && onThisComputer && state.active
      renderRecord(div,message,local ? get("web/record-image?"+new URLSearchParams({tab:state.active,id:message.id})) : undefined)
    }
    else div.textContent = message.text ?? ""
    return div
  }
}

function renderPermissions() {
  const box = $("permissions")
  const requests = state.tab?.permissions ?? []
  if (box.key === state.active && sameSnapshot(box.requests, requests)) return
  box.key = state.active
  box.requests = requests
  box.innerHTML = ""
  for (const request of state.tab?.permissions ?? []) {
    const card = document.createElement("div")
    card.className = "perm"
    card.innerHTML = `<div><b>${escape(request.title)}</b> wants to run</div><div class="what">${escape(request.detail)}</div><div class="row-buttons"><button data-d="once">Allow once</button><button data-d="always">Always allow</button><button data-d="reject" class="danger">Reject</button></div>`
    if (request.suppressOnce) card.querySelector('[data-d="once"]').remove()
    if (request.suppressAlways) card.querySelector('[data-d="always"]').remove()
    for (const button of card.querySelectorAll("button"))
      button.onclick = () => void post(`tabs/${state.active}/permission`, { id: request.id, decision: button.dataset.d }).then(refreshTab)
    box.append(card)
  }
}

/** "claude-haiku-5-5" → "Haiku 5.5"; a provider model by its label in the model list. */
function prettyModel(id) {
  if (!id) return ""
  const listed = state.boot?.models.find((item) => item.value === id || item.value.endsWith(`/${id}`))
  if (listed) return listed.label
  const claude = String(id).match(/^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?/)
  if (claude) return `${claude[1][0].toUpperCase()}${claude[1].slice(1)} ${claude[2]}${claude[3] ? `.${claude[3]}` : ""}`
  return String(id).split("/").pop()
}
const agentName = (id) => state.boot?.agents.find((agent) => agent.id === id)?.name ?? (id ? id[0].toUpperCase() + id.slice(1) : "Build")
const span = (ms) => {
  const s = Math.floor(ms / 1000)
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s` : `${Math.floor(s / 3600)}h ${String(Math.floor(s / 60) % 60).padStart(2, "0")}m`
}

const workflow = createWorkflow($("workflow"), showWorker, tab =>
  get("web/workflow?" + new URLSearchParams({ tab: tab.key, session: tab.sessionId ?? "" })), get, () => runCommandId("workers.profiles"), {
    local:localBoxes,
    launch:openStudio,
    load:({signal,live})=>api("GET","api/web/game"+(live?"?live=1":""),undefined,signal),
    inspect:(id,{signal})=>api("GET","api/web/game?"+new URLSearchParams({id}),undefined,signal),
    image:async(id,key,{signal})=>(await api("GET","api/web/game-image?"+new URLSearchParams({id,key}),undefined,signal)).image,
    speak:index=>post("web/game-speak",{index,tab:state.active,sessionId:state.tab?.sessionId}),
  })
async function openStudio(factory=false) {
  const tab=state.active,sessionId=state.tab?.sessionId
  if(localBoxes() && tab){
    try {
      const answer=await post("web/game-open",{tab,sessionId,factory:factory===true})
      if(answer.opened)return
      if(answer.unavailable)toast("Vulkan window unavailable. Opening the browser studio.")
    }catch(error){toast(error.message)}
    if(tab!==state.active||sessionId!==state.tab?.sessionId)return
  }
  workflow.open(factory===true?"factory":"game")
}
$("game").onclick = $("open-game").onclick = ()=>openStudio()
$("factory").onclick = ()=>openStudio(true)
$("speaker-card").onclick=()=>runCommandId("speaker.settings")
$("speaker-card").oncontextmenu=event=>{event.preventDefault();void runCommandId("speaker.settings")}
$("usage-history").onclick = () => openUsageHistory(get)
$("ai-trash").onclick = () => openAiTrash()

let openingAiTrash = false
async function openAiTrash(prompt="") {
  if (!localBoxes()) return toast("AiTrash is available on the local computer.")
  if (prompt.length>2000) return toast("Use at most 2,000 characters for the cleanup prompt.")
  if (openingAiTrash) return false
  const popup = window.open("about:blank","_blank","popup,width=1000,height=820")
  if (!popup) return toast("Allow this local site to open the AiTrash window.")
  popup.opener = null
  openingAiTrash = true
  try {
    const result = await post("web/aitrash",{key:state.active,prompt})
    if (popup.closed) return false
    const link = new URL(result.url)
    if (link.protocol!=="http:" || link.hostname!=="127.0.0.1" || !link.hash) throw Error("Unexpected AiTrash address.")
    popup.location.replace(link.href)
    return true
  } catch (error) {
    popup.close()
    toast(error.message)
    return false
  } finally {
    openingAiTrash = false
  }
}
$("usage").onclick = event => {
  const meter = event.target.closest("[data-meter]")
  if (meter) openUsageHistory(get, meter.dataset.meter)
}

const providerPanel = $("provider-connections")
const manageProviders = () => void runCommandId("auth.login")
$("provider-manage").onclick = manageProviders
providerPanel.oncontextmenu = event => {
  event.preventDefault()
  manageProviders()
}
let connectionRequest = 0
let connectionStamp
async function renderConnections() {
  const request = ++connectionRequest
  const list = $("provider-rows")
  list.replaceChildren()
  if (!localBoxes()) return
  const count = $("provider-manage")
  if (providerPanel.open) list.textContent = "Checking connections…"
  try {
    const rows = await get("web/provider-connections")
    if (request !== connectionRequest || !localBoxes()) return
    const active = rows.filter(row => row.active).length
    count.textContent = active + "/" + rows.length + " active"
    count.dataset.tone = active ? "success" : "muted"
    count.setAttribute("aria-label", count.textContent + " connections. Log in or manage providers")
    if (!providerPanel.open) return
    list.textContent = rows.length ? "" : "No connections"
    for (const { name, active, status } of rows) {
      const row = document.createElement("button")
      row.type = "button"
      const light = document.createElement("span")
      light.dataset.active = String(active)
      light.textContent = "●"
      const profile = document.createElement("small")
      profile.textContent = status
      row.append(light, name, profile)
      row.onclick = manageProviders
      list.append(row)
    }
  } catch {
    if (request !== connectionRequest) return
    count.textContent = "—"
    count.dataset.tone = "muted"
    count.setAttribute("aria-label", "Status unavailable. Log in or manage providers")
    if (providerPanel.open) list.textContent = "Status unavailable"
  }
}
providerPanel.ontoggle = () => {
  if (providerPanel.open) void renderConnections()
  else $("provider-rows").replaceChildren()
}

$("mcp").oncontextmenu = event => {
  event.preventDefault()
  void runCommandId("mcp.settings")
}

function renderMcp(view) {
  const panel = $("mcp")
  panel.hidden = !view
  if (sameSnapshot(panel.snapshot, view)) return
  panel.snapshot = view
  const list = $("mcp-servers")
  const count = $("mcp-count")
  list.replaceChildren()
  count.textContent = ""
  if (!view) return
  count.textContent = view.active + "/" + view.total + " active" + (view.failed ? " · " + view.failed + " !" : "")
  count.dataset.tone = view.failed ? "error" : view.active ? "success" : "muted"
  if (!view.rows.length) list.textContent = "No MCP servers"
  for (const server of view.rows) {
    const row = document.createElement("div")
    const name = document.createElement("span")
    name.textContent = server.name
    const status = document.createElement("small")
    status.textContent = server.status
    status.dataset.tone = server.tone
    row.append(name, status)
    list.append(row)
  }
}

function renderContext() {
  const tab = state.tab
  renderMcp(tab?.mcp)
  const context = []
  const codex = tab?.modelValue?.startsWith("codex/")
  renderSpend($("spending"), tab)
  workflow.update(tab && { ...tab, limits: state.boot?.limits })
  if (tab?.context?.tokens || (codex && tab?.context?.max)) {
    const { tokens, max, percent, estimated, maxEstimated } = tab.context
    const mark = estimated ? "~" : ""
    const limit = codex && max ? " / " + (maxEstimated ? "~" : "") + max.toLocaleString() : ""
    context.push(mark + tokens.toLocaleString() + limit + " tokens")
    if (Number.isFinite(tab.spend?.cachePercent)) context[0] += ` · Cache ${tab.spend.cachePercent}%`
    if (tokens && (max || percent != null)) context.push(mark + (max ? (100 * tokens / max).toFixed(2) : percent) + "% used")
  }
  const box = $("context")
  const html = context.map((line) => `<div>${escape(line)}</div>`).join("") || "<div>—</div>"
  if (box.content !== html) box.innerHTML = box.content = html
}

// Servers belong to the window. Keep rows and terminals mounted across tab changes and log updates.
const serverViews = new Map()
function showServers() {
  if (!localBoxes()) return toast("Servers are available in local Clanker-Code web.")
  if (!serverViews.size) return toast("No managed servers in this window.")
  layout("left", false)
  $("server-title").focus({ preventScroll: true })
  $("server-title").scrollIntoView({ block: "center", inline: "nearest" })
}
$("server-count").onclick = showServers

function serverView(id) {
  const row = $("server-template").content.firstElementChild.cloneNode(true)
  const log = $("server-console").content.firstElementChild.cloneNode(true)
  const toggle = row.querySelector(".server-toggle")
  const actions = row.querySelector(".server-actions")
  function expand(open) {
    actions.hidden = !open
    toggle.setAttribute("aria-expanded", String(open))
    if (open) actions.scrollIntoView({ block: "nearest" })
  }
  toggle.onclick = () => expand(actions.hidden)
  row.oncontextmenu = event => {
    event.preventDefault()
    expand(true)
    actions.querySelector("button:not([hidden])").focus()
  }
  row.onkeydown = event => {
    if (event.key === "Escape" && !actions.hidden) {
      event.preventDefault()
      expand(false)
      toggle.focus()
    }
  }
  let pending = false
  row.onclick = log.onclick = async event => {
    const action = event.target.closest("[data-server]")?.dataset.server
    if (!action || pending || !localBoxes()) return
    pending = true
    try {
      await post("web/server", { key: state.active, id, action })
      if (!actions.hidden) {
        expand(false)
        toggle.focus({ preventScroll: true })
      }
      if (action === "terminal" && narrow()) setSidebarHidden("left", true)
    } catch (error) {
      toast(error.message)
    } finally {
      pending = false
      requestLimits()
    }
  }
  $("server-list").append(row)
  const view = { row, log, actions, toggle }
  serverViews.set(id, view)
  return view
}

function renderServers(servers) {
  if (!localBoxes()) servers = []
  if (!Array.isArray(servers)) return
  const ids = new Set(servers.map(server => server.id))
  for (const [id, { row, log }] of serverViews) {
    if (ids.has(id)) continue
    row.remove()
    log.remove()
    serverViews.delete(id)
  }
  let running = 0
  for (const server of servers) {
    const { id, status, label, port, pid, detail, url } = server
    const { row, log, actions, toggle } = serverViews.get(id) ?? serverView(id)
    const stopped = status === "stopped" || status === "failed"
    const terminal = server.mode === "terminal"
    const title = [label, port && ":" + port].filter(Boolean).join(" ")
    if (!stopped) running++
    row.dataset.status = status
    toggle.querySelector("strong").textContent = title
    toggle.querySelector("small").textContent = [status, pid && "PID " + pid, detail].filter(Boolean).join(" · ")
    const link = row.querySelector("a")
    link.hidden = status !== "running" || !/^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|$)/i.test(url)
    if (!link.hidden) link.href = link.textContent = url
    const mode = actions.firstElementChild
    mode.dataset.server = terminal ? "background" : "terminal"
    mode.textContent = terminal ? "Hide terminal" : "View terminal"
    actions.querySelector('[data-server="stop"]').hidden = log.querySelector('[data-server="stop"]').hidden = stopped || status === "stopping"
    actions.querySelector('[data-server="restart"]').hidden = !stopped
    actions.querySelector('[data-server="clear"]').hidden = !stopped
    const output = log.querySelector("pre")
    if (!terminal) {
      log.remove()
      output.textContent = ""
      continue
    }
    log.querySelector("strong").textContent = title + " · " + status
    if (!log.isConnected) $("server-terminals").append(log)
    const text = server.output || "No output yet."
    if (output.textContent !== text) {
      const follow = output.scrollHeight - output.clientHeight - output.scrollTop < 8
      output.textContent = text
      if (follow) output.scrollTop = output.scrollHeight
    }
  }
  $("server-panel").hidden = !servers.length
  $("server-count").classList.toggle("hidden", !servers.length)
  $("server-count").classList.toggle("active", !!running)
  $("server-count").textContent = $("server-title").textContent = "Servers " + running + "/" + servers.length
}

const workerStatus = (task) => task.running ? "Running" : task.failed ? "Failed" : task.saved ? "Saved" : "Finished"
function renderTasks() {
  const tasks = state.tab?.tasks ?? []
  const box = $("tasks")
  if (sameSnapshot(box.work, [tasks, state.tab?.counts])) return
  box.work = [tasks, state.tab?.counts]
  const group = (worker) => {
    const entries = tasks.filter((entry) => !!entry.worker === worker)
    return { total: entries.length, running: entries.filter((entry) => entry.running).length }
  }
  const { workers, tasks: other } = state.tab?.counts ?? { workers: group(true), tasks: group(false) }
  const label = "Subagents " + workers.running + "/" + workers.total + " · Tasks " + other.running + "/" + other.total
  $("tasks-title").textContent = workers.total || other.total ? label : "Work"
  $("worker-count").textContent = "Subagents " + workers.running + "/" + workers.total
  $("first-worker").classList.toggle("hidden", !workers.total)
  $("task-count").textContent = "Tasks " + other.running + "/" + other.total
  $("worker-count").classList.toggle("active", workers.running > 0)
  $("task-count").classList.toggle("active", other.running > 0)
  $("work-counts").classList.toggle("hidden", !workers.total && !other.total)
  const html = tasks.map((task) => {
    const identity = task.worker ? agentIdentity(task, state.tab) : null
    const [title, description] = identity ? workerTitleParts(task.title) : [task.title, ""]
    const detail = [description, identity ? activityNote(task) : task.detail].filter(Boolean).join(" · ")
    const mark = task.running ? "●" : task.failed ? "×" : task.saved ? "◇" : "✓"
    return `<button class="task ${workerStatus(task).toLowerCase()}" data-key="${escape(task.key)}"><b>${mark}</b> ${escape(title)} ›${identityLine(identity)}${detail ? `<small>${escape(detail)}</small>` : ""}</button>`
  }).join("") || "<div>none running</div>"
  if (box.dataset.view !== html) {
    box.dataset.view = html
    box.innerHTML = html
  }
}

let workerRequest
async function showWorker(key) {
  const dialog = $("worker-view")
  const tab = state.active
  const request = workerRequest = {}
  const body = $("worker-messages")
  if (!dialog.open) {
    $("worker-title").textContent = "Activity"
    $("worker-identity").replaceChildren()
    $("worker-status").textContent = "Loading…"
    body.snapshot = undefined
    body.replaceChildren()
    dialog.showModal()
  }
  try {
    const worker = await get("web/worker?" + new URLSearchParams({ tab, key }))
    if (workerRequest !== request || !dialog.open || tab !== state.active) return
    const identity = worker.worker ? agentIdentity(worker, state.tab) : null
    const [title, description] = identity ? workerTitleParts(worker.title) : [worker.title, ""]
    $("worker-title").textContent = worker.command ? "Shell process" : title
    $("worker-identity").innerHTML = identityLine(identity)
    $("worker-status").textContent = [workerStatus(worker), description, identity ? activityNote(worker) : worker.detail].filter(Boolean).join(" · ")
    const snapshot = [key, worker, state.tab?.transcriptDetail]
    if (!sameSnapshot(body.snapshot, snapshot)) {
      body.snapshot = snapshot
      const follow = body.scrollHeight - body.scrollTop - body.clientHeight < 48
      const parts = worker.messages.flatMap((message) => message.parts ? renderParts(message, key) : [])
      if (worker.command || worker.output) {
        const detail = document.createElement("pre")
        detail.textContent = [worker.command && "$ " + worker.command, worker.truncated && "… earlier output omitted", worker.output].filter(Boolean).join("\n")
        parts.push(detail)
      }
      body.replaceChildren(...(parts.length ? parts : [worker.running ? "Waiting for output…" : "No recorded output"]))
      if (follow) body.scrollTop = body.scrollHeight
    }
    if (worker.running) setTimeout(() => {
      if (workerRequest === request && dialog.open && tab === state.active) void showWorker(key)
    }, 1400)
  } catch (error) {
    if (workerRequest === request) $("worker-status").textContent = error.message
  }
}

$("plan").onclick = () => $("plan-view").showModal()
$("plan-close").onclick = () => $("plan-view").close()
$("plan-view").onkeydown = event => event.stopPropagation()

function renderPlan(tab) {
  const view = $("plan-view")
  const button = $("plan")
  const plan = tab?.plan
  if (view.tab !== tab?.key || !plan) view.close()
  view.tab = tab?.key
  button.hidden = !plan
  if (sameSnapshot(view.snapshot, plan)) return
  view.snapshot = plan
  if (!plan) return $("plan-body").replaceChildren()
  const progress = plan.items ? plan.done + "/" + plan.items.length : ""
  button.querySelector(".wf-count").textContent = progress || plan.approval || "›"
  $("plan-title").textContent = ["Plan", progress, plan.approval].filter(Boolean).join(" · ")
  const steps = plan.items?.map(item => {
    const [mark, label] = item.status === "completed" ? ["✓", "Completed"] :
      item.status === "in_progress" ? ["●", "In progress"] : ["○", "Pending"]
    return '<li class="' + item.status + '"><span aria-label="' + label + '" title="' + label + '">' + mark + '</span> ' + escape(item.content) + '</li>'
  }).join("")
  const source = plan.markdown && markdown(plan.markdown)
  $("plan-body").innerHTML = (steps ? "<ol>" + steps + "</ol>" : "") +
    (source && steps ? "<details><summary>Full plan</summary>" + source + "</details>" : source || "")
}

function renderPanels() {
  renderControls()
  renderContext()
  renderUsage()
  renderTasks()
  renderPlan(state.tab)
}

/** Provider readings and local estimates use the same notation as the terminal. */
function renderUsage() {
  const limits = state.boot?.limits ?? {}
  const compact = []
  const box = $("usage")
  const button = $("status-limits")
  const quota = state.tab?.quota
  const claude = state.tab && !state.tab.modelValue?.includes("/")
  const bar = (label, window) => {
    if (!window) return ""
    const { used, text } = quotaValue(window)
    const color = used >= 90 ? "bad" : used >= 75 ? "warn" : ""
    if (compact.length < 2 && window.primary !== false) {
      const short = window.label || (label === "5-hour" ? "5h" : label === "Weekly" ? "wk" : label)
      compact.push(`<span class="${color}">${escape(short)} ${text}</span>`)
    }
    const sinceHit = sinceHitLabel(window)
    const reset = quotaReset(window.resetsAt)?.sidebar
    return `<button class="usage-meter" data-meter="${escape(window.historyId ?? "")}" title="View usage history"><span>${escape(label)} ${text}</span><span class="bar"><i class="${color}" style="width:${Math.min(100, used)}%"></i></span><span class="small">${[reset, escape(quotaNote(window)), sinceHit].filter(Boolean).join(" · ")}</span></button>`
  }
  const meters = quota ?? (claude ? [
    limits.fiveHour && { ...limits.fiveHour, name: "5-hour" },
    limits.week && { ...limits.week, name: "Weekly" },
    ...(limits.scoped ?? []),
  ].filter(Boolean) : [])
  const html = meters.map((meter) => bar(meter.name, meter)).join("") || (quota || claude ? "<div>—</div>" : "No usage reported")
  const status = compact.join("")
  if (button.dataset.value !== status) {
    button.dataset.value = status
    button.innerHTML = status
    button.classList.toggle("hidden", !status)
  }
  if (quota) {
    const key = JSON.stringify([state.active, ...quota.map((meter) => [meter.historyId, meter.name, meter.resetsAt])])
    if (box.dataset.meters === key && box.view === html) return
    box.view = html
    if (box.dataset.meters !== key) {
      box.dataset.meters = key
      box.innerHTML = html
    } else {
      const next = document.createElement("template")
      next.innerHTML = html
      Array.from(next.content.children).forEach((item, index) => {
        const current = box.children[index]
        if (!item.hasAttribute("data-meter")) return
        current.firstChild.textContent = item.firstChild.textContent
        current.lastChild.textContent = item.lastChild.textContent
        const fill = current.querySelector("i")
        const updated = item.querySelector("i")
        fill.style.width = updated.style.width
        fill.className = updated.className
      })
    }
    return
  }
  delete box.dataset.meters
  if (box.view !== html) box.innerHTML = box.view = html
}
// The engine can swap under the same port. CSS swaps independently, and
// the browser only reloads changed code once every local draft is clear.
let updatingStyle
let lastInteraction = Date.now()
let pendingPage
const viewKey = "acode.web.liveView"
for (const type of ["keydown", "pointerdown", "input", "wheel"]) {
  document.addEventListener(type, () => { lastInteraction = Date.now() }, { passive: true, capture: true })
}

function followBuild(release) {
  const { dataset } = document.documentElement
  if (!release || !dataset.page) return
  if (release.css !== dataset.css && !updatingStyle) {
    const old = document.querySelector('link[rel="stylesheet"]')
    const link = old.cloneNode()
    link.href = `style.css?v=${encodeURIComponent(release.css)}`
    updatingStyle = true
    link.onload = () => {
      old.remove()
      dataset.css = release.css
      updatingStyle = false
    }
    link.onerror = () => { link.remove(); updatingStyle = false }
    old.after(link)
  }
  if (release.page === dataset.page) { pendingPage = undefined; return }
  if (pendingPage !== release.page) {
    pendingPage = release.page
    toast("Web update ready. Waiting for an idle page.")
    lastInteraction = Date.now()
    return
  }
  if (document.querySelector("dialog[open]") || (release.waiting && tokenKind === "web") || Date.now() - lastInteraction < 6000 || state.sending || state.uploads || state.dialog || term.open ||
      state.tab?.status === "running" || state.tab?.permissions?.length || $("input").value || state.files.length ||
      document.querySelector(".overlay:not(.hidden)") || window.getSelection()?.toString()) return
  for (const [key, draft] of drafts) if (key !== state.active && (draft.text || draft.files.length)) return
  const chat = $("chat")
  sessionStorage.setItem(viewKey, JSON.stringify({
    user: state.boot.users.current, key: state.active, fresh: state.composingNew, model: state.newModel,
    agent: state.newAgent, bottom: chat.scrollHeight - chat.clientHeight - chat.scrollTop,
  }))
  location.reload()
}

function restoreView() {
  const raw = sessionStorage.getItem(viewKey)
  if (!raw) return
  sessionStorage.removeItem(viewKey)
  try {
    const saved = JSON.parse(raw)
    if (saved.user !== state.boot.users.current) return
    if (saved.fresh) {
      state.composingNew = true
      state.newModel = saved.model
      state.newAgent = saved.agent
      activate(undefined)
    } else if (state.boot.tabs.some((item) => item.key === saved.key)) activate(saved.key)
    else return
    return saved
  } catch {}
}

// Only fetch the small local snapshot. Never overlap requests on slow links.
let readingLimits = false
let nextLimits = 0
let pendingLimits = false
function requestLimits() {
  if (readingLimits) pendingLimits = true
  else {
    nextLimits = 0
    void refreshLimits()
  }
}
async function refreshLimits() {
  if (readingLimits || !state.boot || document.visibilityState !== "visible") return
  if (!workflow.visible() && state.tab?.status !== "running" && !state.tab?.thinkingNow && Date.now() < nextLimits) return
  const key = state.active, tab = state.tab
  readingLimits = true
  try {
    const limits = await get(`web/limits?tab=${encodeURIComponent(key ?? "")}`)
    if (key !== state.active) return
    state.boot.limits = limits
    renderServers(limits.servers)
    if (tab && tab === state.tab && state.tab.key === key && limits.model === state.tab.modelValue) {
      state.tab.quota = limits.quota
      state.tab.context = limits.context
      state.tab.mcp = limits.mcp
      state.tab.spend = limits.spend
      state.tab.counts = limits.counts
      state.tab.tasks = limits.tasks
      for (const key of ["workflow", "variant", "followupMode", "queueTogether", "queueOrganized", "canSteer", "heldCount", "queuedCount"])
        if (key in limits) state.tab[key] = limits[key]
      renderTasks()
      renderSend()
      state.tab.thinkingMs = limits.thinkingMs
      state.tab.subThinkingMs = limits.subThinkingMs
      state.tab.thinkingNow = limits.thinkingNow
      renderContext()
    }
    renderUsage()
    followBuild(limits.release)
  } catch {} finally {
    readingLimits = false
    nextLimits = pendingLimits ? 0 : Date.now() + 1800
    pendingLimits = false
  }
}
setInterval(refreshLimits, 500)

const workspaceToggles = new Set(["studio", "styles", "dictionary", "expressions", "creative", "video", "brief", "testing"])

/** The terminal sidebar's control rows: a click, a right click and ctrl+click run the same commands as there. */
function renderControls() {
  const spot=$("speaker-card"), actor=localVoice() && state.tab?.companion
  spot.hidden=!actor
  if (actor) {
    spot.dataset.look=actor.look
    spot.classList.toggle("speaking",!!actor.speaking && actor.animated!==false)
    spot.querySelector("strong").textContent=actor.name+" · "+actor.trait
    spot.querySelector("small").textContent=actor.speaking?"Speaking…":"Talk · Settings"
  }
  const box = $("controls")
  const rows = (state.tab?.controls ?? []).filter(row => row.id !== "mcp" || !state.tab?.mcp)
  if (localVoice()) rows.push({id:"speaker",icon:"◈",on:!!actor,label:"Talk",click:"speaker.toggle",right:"speaker.settings",hint:"Open a small character window that moves with spoken replies. Right-click for voice and agent settings."})
  const git=localVoice() ? state.tab?.git : undefined
  const snapshot={rows,git}
  if (!box || sameSnapshot(box.rowsSnapshot, snapshot)) return
  box.rowsSnapshot = snapshot
  const connections = $("connection-rows")
  const workspace = $("workspace-rows")
  connections.replaceChildren()
  workspace.replaceChildren()
  box.innerHTML = ""
  for (const row of rows) {
    const div = document.createElement("div")
    div.className = `ctl${row.on ? "" : " off"}${row.highlight ? " lit" : ""}`
    if (row.id === "sessioncost") div.style.marginTop = "1em"
    div.title = row.action || row.hint || row.label
    div.dataset.dwellLabel = row.label
    div.dataset.dwellDetail = [...new Set([row.hint,row.action].filter(Boolean))].join(" · ") || div.title
    div.innerHTML = `<span class="icon">${escape(row.icon ?? "")}</span><span>${escape(row.label)}<span class="extra">${escape(row.extra ?? "")}</span></span>`
    if (row.id === "autoresume" && localVoice()) div.children[1].textContent="Auto-resume"
    if (workspaceToggles.has(row.id) || row.id === "followups" || row.id === "antislop") {
      const delivery = document.createElement("button")
      delivery.className = "ctl-delivery"
      delivery.setAttribute("aria-label", row.label + (row.extra ?? "") + ". " + div.title)
      if (workspaceToggles.has(row.id)) delivery.setAttribute("aria-pressed", String(row.on))
      delivery.append(...div.children)
      div.append(delivery)
    }
    div.onclick = (event) => void runCommandId(event.ctrlKey && row.ctrl ? row.ctrl : row.click)
    div.oncontextmenu = (event) => {
      event.preventDefault()
      void runCommandId(row.right ?? row.click)
    }
    if (row.right && row.right !== row.click) {
      const options = document.createElement("button")
      options.className = "ctl-options"
      options.textContent = "⋯"
      options.setAttribute("aria-label", row.label + " options")
      options.onclick = (event) => {
        event.stopPropagation()
        void runCommandId(row.right)
      }
      div.append(options)
    }
    if ((row.id === "autoresume" || row.id === "break") && localVoice()) {
      div.classList.add("ctl-git")
      const button = document.createElement("button")
      const remote = row.id === "autoresume"
      button.className = remote ? "git-target" : "git-auto"
      button.textContent = remote ? git?.label || "GitHub" : (git?.on?"●":"○")+" Auto"
      if (!remote) button.dataset.lamp=git?.error?"error":git?.busy?"working":git?.on?"on":"off"
      button.title = remote ? "Choose Git remote" : "Git Auto · right-click for settings"
      button.dataset.dwellDetail = (remote ? git?.remote : git?.status) || button.title
      button.onclick = event=>{event.stopPropagation(); void runCommandId(remote?"repo.remote":"repo.auto")}
      button.oncontextmenu = event=>{event.preventDefault();event.stopPropagation();void runCommandId("repo.settings")}
      div.append(button)
    }
    if (row.id === "break" && localVoice()) {
      div.classList.add("ctl-break")
      for (const [label,id,detail] of [["Push","repo.push","Build and push all workspace repositories"],["Release","repo.release","Build, push and publish release tags"]]) {
        const button = document.createElement("button")
        button.textContent = label
        button.dataset.dwellDetail = detail
        button.setAttribute("aria-label",detail)
        button.onclick = event => {event.stopPropagation(); void runCommandId(id)}
        div.append(button)
      }
    }
    if (["remote", "remoteconnect", "discord", "companion"].includes(row.id)) connections.append(div)
    else if (workspaceToggles.has(row.id) || ["preferences", "antislop", "rea", "rea-animation", "memory", "auto-learn", "auto-forget", "access", "harness", "sessioncost"].includes(row.id)) workspace.append(div)
    else box.append(div)
  }
  $("workspace-controls").hidden = !workspace.childElementCount
  $("connections").hidden = !connections.childElementCount
}

async function runCommandId(id) {
  if (id === "prompt.newline") {
    const input=$("input")
    input.setRangeText("\n",input.selectionStart,input.selectionEnd,"end")
    input.dispatchEvent(new Event("input",{bubbles:true}))
    input.focus()
    return
  }
  if (id === "servers.show") return showServers()
  if (id === "boxes.manage") return openBoxSettings()
  if (id === "tasks.workflow") return workflow.open()
  if (id === "tasks.game") return openStudio()
  if (id === "tasks.factory") return openStudio(true)
  if (id === "tasks.compactGame") return workflow.open("game")
  if (id === "usage.history") return openUsageHistory(get)
  if (id === "work.memoryclean") return openAiTrash()
  if (id === "tab.close") return state.active ? closeTab(state.active) : toast("Select an open tab first.")
  if (!id) return
  try {
    // The page's tab: the server focuses it first, so the command acts on the chat shown here.
    if ((!state.active || state.composingNew) && ["setup.preset","settings.reset"].includes(id)) id += ".new"
    const fresh = (id === "tools.setup" || id === "tools.recommended") && state.composingNew
    await post("web/command", { id, key: state.active, ...(fresh ? { newChat: true, model: $("model").value, agent: state.newAgent } : {}) })
  } catch (error) {
    toast(error.message)
  }
  // A command may open a dialog (the page draws it) or change the tab.
  await Promise.all([refreshDialog(), refreshTab()])
}

// --- The terminal's dialog, drawn here ----------------------------------------------------------------------------
// A filter typed here goes out after a short pause; it is kept so Enter can send it first.
let filterTimer, filterRequest
let dialogRequest = 0
async function refreshDialog() {
  const request = ++dialogRequest
  const before = state.dialog?.seq
  try {
    const { open, dialog } = await get("web/dialog")
    if (request !== dialogRequest) return
    state.dialog = open ? (dialog ?? { kind: "other" }) : undefined
  } catch { return }
  // Another dialog now: a filter typed for the old one must not go to it.
  if (state.dialog?.seq !== before) {
    if (before && !state.dialog && providerPanel.open) void renderConnections()
    filterRequest = undefined
    $("dlg-filter").value = state.dialog?.filter ?? ""
    clearTimeout(filterTimer)
    filterTimer = undefined
  }
  renderDialog()
}
// Each op names the dialog it was meant for (seq): the server refuses it when another one is open by now.
const dialogAct = (op, args = {}) => {
  // Keep the list available behind the detail view. Selecting a worker in the
  // browser must not redirect a terminal tab into its child transcript.
  if (state.dialog?.workList && op === "select" && /^(agent|task|tool|shell):/.test(args.value))
    return showWorker(args.value)
  // Going from Queue to Steer and back can complete within one status tick.
  // Refresh after choosing a delivery mode even if no tab event fires.
  const insert = op === "select" && state.dialog?.options?.find(item => item.value === args.value)?.promptInsert
  const destination = state.active
  const delivery = op === "select" && ["queue", "steer", "hold", "release", "batch", "organized"].includes(args.value)
  const setupRun = state.dialog?.kind === "toolsetup" && args.keybind === "run"
  return post("web/dialog", { op, seq: state.dialog?.seq, ...args })
    .then(() => {
      if (setupRun && destination === state.active) {
        if (state.composingNew) {
          state.composingNew = false
          state.newModel = state.newAgent = undefined
        }
        return refreshBoot().then(refreshTab)
      }
      if (!insert || destination !== state.active) return
      const input = $("input")
      const pos = input.selectionStart ?? input.value.length
      const pad = pos && !/\s/.test(input.value[pos-1]) ? " " : ""
      input.setRangeText(pad + insert, pos, pos, "end")
      input.dispatchEvent(new Event("input"))
      input.focus()
    })
    .catch((error) => toast(error.message))
    .then(() => delivery ? Promise.all([refreshDialog(), refreshTab()]) : refreshDialog())
}

async function copyPreview(preview, button) {
  const label = button.textContent
  button.disabled = true
  try {
    await navigator.clipboard.writeText(preview.textContent)
    button.textContent = "Copied"
    setTimeout(() => {
      button.textContent = label
      button.disabled = false
    }, 1400)
  } catch {
    button.disabled = false
    if (!preview.isConnected || preview.hidden) return
    window.getSelection()?.selectAllChildren(preview)
    toast("Clipboard unavailable. Copy the selected text manually.")
  }
}

function renderToolSetup(d, list, toolbar, foot) {
  const rows = d.rows ?? []
  const ready = d.selectionCount > 0 && !!d.prompt && !d.loading && !d.error
  let pending = false
  async function act(op, args) {
    if (pending || !sameSnapshot(d, state.dialog)) return
    pending = true
    $("dlg").setAttribute("aria-busy", "true")
    try { await dialogAct(op, args) }
    finally {
      pending = false
      $("dlg").removeAttribute("aria-busy")
    }
  }
  const action = keybind => act("action", { keybind })
  function button(parent, id, label, click, disabled = false) {
    const node = document.createElement("button")
    node.dataset.setup = id
    node.textContent = label
    node.disabled = disabled
    node.onclick = event => {
      if (!pending && sameSnapshot(d, state.dialog)) click(event)
    }
    parent.append(node)
    return node
  }
  const picker = document.createElement("div")
  picker.className = "setup-picker"
  list.append(picker)
  const info = document.createElement("div")
  info.className = "setup-info"
  info.textContent = d.loading ? "Checking tools…" : d.error || (rows.length ? d.hardware : "All checked tools are ready.")
  picker.append(info)
  if (rows.length && !d.loading && !d.error) {
    for (const [id, label] of [["recommended", "Recommended"], ["all", "All"], ["none", "Clear"]])
      button(toolbar, id, label, () => action(id))
    for (const [kind, title] of [["install", "Install"], ["setup", "Set up"]]) {
      const column = document.createElement("section")
      const items = rows.filter(row => row.kind === kind)
      column.innerHTML = `<h3>${title} <span class="muted">${items.length}</span></h3>`
      const install = kind === "install"
      button(column.querySelector("h3"), "jump-" + kind, install ? "Set up ↓" : "Install ↑", () => {
        const target = install ? picker.lastElementChild : picker.querySelector("section")
        target.scrollIntoView({ block: "start" })
      })
      if (!items.length) column.insertAdjacentHTML("beforeend", '<div class="muted">Nothing missing</div>')
      for (const group of new Set(items.map(item => item.group))) {
        const heading = document.createElement("h4")
        heading.textContent = group
        column.append(heading)
        for (const row of items.filter(item => item.group === group)) {
          const label = document.createElement("label")
          const tag = [row.required && "Required", row.recommended && "Recommended"].filter(Boolean).join(" · ")
          label.innerHTML = `<input type="checkbox"><span><strong>${escape(row.title)}</strong>
            <small>${escape(tag)}</small><span class="muted">${escape(row.reason)}</span>
            ${row.risk ? `<span class="setup-warning">${escape(row.risk)}</span>` : ""}</span>`
          if (row.verify) label.title = "Check · " + row.verify
          const check = label.querySelector("input")
          check.dataset.setup = "row-" + row.id
          check.checked = row.selected
          check.onchange = () => {
            check.checked = row.selected
            void act("select", { value: row.id })
          }
          column.append(label)
        }
      }
      picker.append(column)
    }
  }
  button(toolbar, "refresh", "Check again", () => action("refresh"), d.loading)
  if (!rows.length || d.loading || d.error) return

  // Review lives only for this exact snapshot. Another client changing the selection resets it.
  const preview = document.createElement("pre")
  preview.className = "dlg-preview"
  preview.hidden = true
  list.append(preview)
  const note = document.createElement("span")
  note.setAttribute("role", "status")
  note.textContent = d.selectionCount + " selected"
  foot.append(note)
  let scroll
  const review = button(foot, "review", "Review prompt", () => {
    scroll = list.scrollTop
    preview.textContent = d.prompt
    toggleReview(true)
    back.focus()
  }, !ready)
  const back = button(foot, "back", "Back", () => {
    toggleReview(false)
    review.focus()
  })
  const copy = button(foot, "copy", "Copy prompt", () => copyPreview(preview, copy), !ready)
  const run = button(foot, "run", "Run prompt", event => {
    if (event.detail < 2) void act("action", { keybind: "run", expectedPrompt: d.prompt })
  }, !ready || !d.canRun)
  function toggleReview(open) {
    picker.hidden = review.hidden = open
    toolbar.classList.toggle("hidden", open)
    preview.hidden = back.hidden = copy.hidden = run.hidden = !open
    list.scrollTop = open ? 0 : scroll
  }
  if (d.preview && ready) preview.textContent = d.prompt
  toggleReview(!!d.preview && ready)
  if (d.warning) {
    const warning = document.createElement("div")
    warning.className = "setup-warning"
    warning.textContent = d.warning
    foot.prepend(warning)
  }
}

let mirroredModelCursor
function modelCursorIndex(dialog) {
  const options = dialog.options ?? []
  if (dialog.modelPicker && mirroredModelCursor?.seq === dialog.seq && mirroredModelCursor.filter === dialog.filter) {
    const index = options.findIndex(item => item.value === mirroredModelCursor.value && item.category === mirroredModelCursor.category)
    if (index >= 0) return index
  }
  const exact = options.findIndex(item => item.value === dialog.selected && item.category === dialog.selectedCategory)
  return exact >= 0 ? exact : Math.max(0, options.findIndex(item => item.value === dialog.selected))
}

function renderDialog() {
  const box = $("dlg")
  const d = state.dialog
  // In the terminal view the same dialog is on its screen already.
  box.classList.toggle("hidden", !d || !$("terminal").classList.contains("hidden"))
  if (sameSnapshot(box.snapshot, d)) return
  const focused = box.contains(document.activeElement) ? document.activeElement.dataset.setup : undefined
  const opened = box.snapshot?.seq !== d?.seq
  const scroll = opened ? 0 : $("dlg-list").scrollTop
  box.snapshot = d
  box.classList.toggle("tool-setup", d?.kind === "toolsetup")
  if (!d) return
  $("dlg-title").textContent = d.title || (d.kind === "other" ? "A dialog is open" : "")
  const list = $("dlg-list")
  list.classList.toggle("profile-picker", !!d.profilePicker)
  list.classList.toggle("review-menu", !!d.options?.some(option => option.reviewDraft))
  $("dlg-copy")?.remove()
  const filter = $("dlg-filter")
  const tabsRow = $("dlg-tabs")
  list.innerHTML = ""
  tabsRow.innerHTML = ""
  tabsRow.classList.remove("hidden")
  filter.classList.toggle("hidden", d.kind !== "select" || d.filterable === false)
  $("dlg-foot").textContent = d.footer ?? ""
  if (d.kind === "toolsetup") {
    renderToolSetup(d, list, tabsRow, $("dlg-foot"))
    list.scrollTop = scroll
    const target = focused && box.querySelector(`[data-setup="${CSS.escape(focused)}"]`)
    const focus = target || $("dlg-close")
    focus.focus({ preventScroll: true })
    return
  }
  if (d.kind === "preview") {
    const preview = document.createElement("div")
    preview.className = "dlg-preview"
    if (d.formatted) {
      preview.classList.add("guide")
      preview.innerHTML = markdown(d.text)
    } else {
      preview.textContent = d.text
      const copy = document.createElement("button")
      copy.id = "dlg-copy"
      copy.textContent = "Copy text"
      copy.disabled = !d.text
      copy.onclick = () => void copyPreview(preview, copy)
      $("dlg-close").before(copy)
    }
    list.append(preview)
    list.scrollTop = 0
    return
  }
  if (d.kind === "other") {
    list.innerHTML = `<div class="dlg-prompt">This dialog is only in the terminal view. <button id="dlg-term">Open the terminal view</button></div>`
    $("dlg-term").onclick = () => openTerminal?.()
    return
  }
  if (d.kind === "prompt" || d.kind === "confirm") {
    const row = document.createElement("div")
    row.className = "dlg-prompt"
    if (d.kind === "prompt") {
      if (d.secret) row.innerHTML = `<input id="dlg-input" type="password" autocomplete="new-password" class="search" placeholder="${escape(d.placeholder ?? "")}" /><button id="dlg-ok">OK</button>`
      else if (d.multiline) row.innerHTML = '<textarea id="dlg-input" class="search" rows="9"></textarea><button id="dlg-ok">Save</button>'
      else row.innerHTML = `<input id="dlg-input" class="search" placeholder="${escape(d.placeholder ?? "")}" value="${escape(d.value ?? "")}" /><button id="dlg-ok">OK</button>`
      list.append(row)
      const input = $("dlg-input")
      if (d.multiline && !d.secret) {
        input.value = d.value ?? ""
        input.placeholder = d.placeholder ?? ""
        if (d.confirmLabel) $("dlg-ok").textContent = d.confirmLabel
      }
      const ok = () => {
        void dialogAct("confirm", { text: input.value })
        if (d.secret) input.value = ""
      }
      $("dlg-ok").onclick = ok
      input.onkeydown = event => { if (d.multiline ? event.ctrlKey && event.key==="s" : event.key==="Enter") {event.preventDefault(); ok()} }
      setTimeout(() => input.focus(), 0)
    } else {
      row.innerHTML = `<span style="flex:1">${escape(d.message ?? "")}</span><button id="dlg-yes">Yes</button><button id="dlg-no">No</button>`
      list.append(row)
      $("dlg-yes").onclick = () => void dialogAct("confirm")
      $("dlg-no").onclick = () => void dialogAct("close")
      if (d.defaultCancel && !box.classList.contains("hidden")) $("dlg-no").focus()
    }
    return
  }
  for (const tab of d.tabs ?? []) {
    const button = document.createElement("button")
    button.textContent = tab.title
    button.className = tab.key === d.tab ? "on" : ""
    button.onclick = () => void dialogAct("tab", { key: tab.key })
    tabsRow.append(button)
  }
  for (const action of d.actions ?? []) {
    if (action.requiresSelection !== false) continue
    const button = document.createElement("button")
    button.textContent = action.label
    button.onclick = () => void dialogAct("action", { keybind: action.keybind })
    tabsRow.append(button)
  }
  if (document.activeElement !== filter) filter.value = d.filter ?? ""
  let category
  const modelSelection = d.modelPicker ? modelCursorIndex(d) : -1
  const simplePicker = d.profilePicker && !d.reorder && !d.actions?.length
  for (const [index, option] of (d.options ?? []).entries()) {
    if (option.category !== category) {
      category = option.category
      if (category) {
        const head = document.createElement("div")
        head.className = "dlg-cat"
        head.textContent = category
        list.append(head)
      }
    }
    const row = document.createElement("div")
    row.className = `dlg-row${(d.modelPicker ? index === modelSelection : option.value === d.selected) ? " sel" : ""}`
    if (simplePicker && !option.side) {
      row.tabIndex = 0
      row.setAttribute("role", "button")
      row.onkeydown = event => {
        if (event.target !== row || !["Enter", " "].includes(event.key)) return
        event.preventDefault()
        if (!event.repeat) row.click()
      }
    }
    if (option.modelDetails) row.title = option.modelDetails
    const identity = option.worker ? agentIdentity({ ...option.worker, worker: true }) : null
    const [name, detail] = identity ? workerTitleParts(option.title) : [option.title, ""]
    const title = `<span>${escape(name)}</span>`
    const description = `<span class="desc">${escape([detail, option.description].filter(Boolean).join(" · "))}</span>`
    const footer = `<span class="foot">${escape(option.footer ?? "")}</span>`
    const copy = identity ? `<span class="dlg-worker">${title}${identityLine(identity)}${description}${footer}</span>` : title + description
    row.innerHTML = `<span class="mark">${escape(option.mark ?? "")}</span>${copy}<span class="chips"></span>${identity ? "" : footer}`
    if (typeof option.explanation === "string") {
      row.classList.add("guide-entry")
      row.setAttribute("aria-expanded",String(!!option.explanation))
      if (option.explanation) {
        const more=document.createElement("div")
        more.className="guide-explanation"
        more.textContent=option.explanation
        row.append(more)
      }
    }
    if (d.reorder && option.draggable !== false) {
      row.draggable = true
      row.ondragstart = event => event.dataTransfer.setData("application/clanker-row", option.value)
      row.ondragover = event => event.preventDefault()
      row.ondrop = event => {
        event.preventDefault()
        const value = event.dataTransfer.getData("application/clanker-row")
        if (value && value !== option.value) void dialogAct("reorder",{value,target:option.value})
      }
    }
    const chips = row.querySelector(".chips")
    const chip = (label, run) => {
      const button = document.createElement("button")
      button.textContent = label
      button.onclick = (event) => {
        event.stopPropagation()
        run()
      }
      chips.append(button)
    }
    if (option.side) chip(option.side, () => void dialogAct("side", { value: option.value }))
    for (const action of d.actions ?? []) if (action.requiresSelection !== false && !option.family && (!action.orderOnly || option.draggable)) chip(action.label, () => void dialogAct("action", { value: option.value, keybind: action.keybind }))
    const draft = option.reviewDraft === true && option.value === "draft"
    row.onclick = event => {
      if (draft) {
        const text = $("input").value
        if (!text.trim()) return toast("Write a draft in the chat box first.")
        if (text.length > 100000) return toast("Review up to 100,000 characters at a time using Review pasted text.")
        return void dialogAct("select", { value: option.value, text })
      }
      void dialogAct("select", { value: option.value, ctrl: event.ctrlKey })
    }
    row.oncontextmenu = (event) => {
      event.preventDefault()
      if (draft) return row.click()
      if (d.rightClick) void dialogAct("right", { value: option.value })
    }
    list.append(row)
  }
  if (opened && simplePicker && !box.classList.contains("hidden")) {
    const choice = list.querySelector(".dlg-row.sel[tabindex]") ?? list.querySelector(".dlg-row[tabindex]")
    choice?.focus()
  }
}

// --- The command list (ctrl+p in the terminal) ----------------------------------------------------------------------
async function openCommands() {
  $("cmds").classList.remove("hidden")
  try {
    state.commands = visibleCommands((await get("web/commands")).commands)
  } catch (error) {
    toast(error.message)
  }
  $("cmds-filter").value = ""
  renderCommands()
  setTimeout(() => $("cmds-filter").focus(), 0)
}
function renderCommands() {
  const needle = $("cmds-filter").value.trim().toLowerCase()
  const list = $("cmds-list")
  list.innerHTML = ""
  let category
  const shown = (state.commands ?? []).filter((item) => !needle || `${item.title} ${item.category} /${item.slash ?? ""}`.toLowerCase().includes(needle))
  for (const item of shown.sort((a, b) => a.category.localeCompare(b.category))) {
    if (item.category !== category) {
      category = item.category
      const head = document.createElement("div")
      head.className = "dlg-cat"
      head.textContent = category || "Other"
      list.append(head)
    }
    const row = document.createElement("div")
    row.className = "dlg-row"
    row.innerHTML = `<span>${escape(item.title)}</span><span class="desc"></span><span class="foot">${item.slash ? `/${escape(item.slash)}` : ""}</span>`
    row.onclick = () => {
      $("cmds").classList.add("hidden")
      void runCommandId(item.id)
    }
    list.append(row)
  }
}

function renderSend() {
  renderVoice()
  const tab = state.tab
  const codex = tab?.engine === "codex" || tab?.modelValue?.startsWith("codex/")
  const delivery = tab?.followupMode?.value ?? tab?.followupMode
  const followup = tab?.status === "running" && codex ? delivery === "hold" ? "Hold until the next manual send"
    : delivery === "steer" && tab.canSteer && !state.files.length && !voiceDraft ? "Steer the current turn" : "Queue for the next turn" : ""
  const running = tab?.status === "running" && !$("input").value.trim() && !state.files.length && !voiceDraft && !recording
  const send = $("send")
  send.disabled = Boolean(recording || transcribing || voiceDraft?.target && !matchesAudioTarget(voiceDraft.target))
  if (send.running === running && send.followup === followup) return
  send.running = running
  send.followup = followup
  $("input").placeholder = followup ? followup + "…" : "Ask anything, drop files or type / for commands"
  send.textContent = running ? "■" : "↑"
  send.classList.toggle("stop", running)
  send.title = running ? "Stop" : followup || "Send (Enter to send, Shift+Enter for a new line)"
  send.setAttribute("aria-label", running ? "Stop" : followup || "Send")
}

function renderComposer() {
  renderSend()
  const tab = state.tab
  const fresh = !state.active || tab && !tab.sessionId && !tab.messages?.some(message => ["assistant", "user"].includes(message.type))
  $("provider-login-hint").hidden = !localBoxes() || !state.boot?.loginNeeded || !fresh
  const mode = $("mode")
  // Lists are rebuilt only when they change (a rebuild closes a list that is open, while a reply streams).
  const modes = (state.boot?.agents ?? []).map((agent) => `<option value="${escape(agent.id)}">${escape(agent.name)}</option>`).join("")
  if (mode.dataset.list !== modes) {
    mode.innerHTML = modes
    mode.dataset.list = modes
  }
  if (document.activeElement !== mode) mode.value = tab?.agent ?? state.newAgent ?? state.boot?.defaultAgent ?? "chat"
  mode.classList.toggle("mode-chat", mode.value === "chat")
  const model = $("model")
  const choices = [state.boot?.models, tab?.modelValue]
  if (document.activeElement !== model && !sameSnapshot(model.choices, choices)) {
    const groups = Object.create(null)
    for (const item of state.boot?.models ?? []) (groups[item.group] ??= []).push(item)
    model.innerHTML = Object.entries(groups)
      .map(([group, items]) => `<optgroup label="${escape(group)}">${items.map((item) => `<option value="${escape(item.value)}">${escape(item.label)}${Number.isSafeInteger(item.maxContext) ? " · " + item.maxContext.toLocaleString() + " max" : ""}</option>`).join("")}</optgroup>`)
      .join("")
    // Keep an old conversation identifiable without offering its retired model.
    if (tab?.modelValue && ![...model.options].some((option) => option.value === tab.modelValue)) {
      const historical = new Option(tab.model ?? tab.modelValue, tab.modelValue)
      historical.disabled = true
      model.add(historical)
    }
    model.choices = choices
  }
  if (document.activeElement !== model) {
    model.value = tab?.modelValue ?? state.newModel ?? state.boot?.defaultModel ?? ""
    // Never switch providers silently if a saved selection has been retired.
    if (!tab && !model.value && model.options.length) {
      if (!model.querySelector("option[value='']")) {
        const choose = new Option("Choose a model", "")
        choose.disabled = true
        model.prepend(choose)
      }
      model.value = ""
    }
  }
  const effort = $("effort")
  const levels = tab?.efforts ?? []
  const efforts = tab?.instantVariant ? "<option value=\"\">Instant</option>"
    : `<option value="">default</option>${levels.map((level) => `<option>${escape(level)}</option>`).join("")}`
  if (effort.dataset.list !== efforts) {
    effort.innerHTML = efforts
    effort.dataset.list = efforts
  }
  if (document.activeElement !== effort) effort.value = tab?.instantVariant ? "" : tab?.effort ?? ""
  effort.classList.toggle("hidden", !levels.length)
  $("title").textContent = tab?.title ?? "New chat"
  $("engine").textContent = tab ? `${tab.engine === "claude" ? "Claude Code" : tab.engine} · ${tab.model}${tab.fatal ? " · stopped" : tab.ready ? "" : " · starting"}` : ""
}

async function setComposerModel(value) {
  const key = state.active
  if (!key) {
    state.newModel = value
    renderComposer()
    return
  }
  try {
    await post("web/model", { key, model: value })
    if (state.active === key) await refreshTab()
  } catch (error) {
    toast(error.message)
    renderComposer()
  }
}

function openModelBrowser() {
  const owner = state.active
  const sessionId = state.tab?.sessionId
  const opener = document.activeElement
  const rows = state.boot?.models ?? []
  const dialog = document.createElement("dialog")
  dialog.className = "sheet dlg"
  dialog.setAttribute("aria-label", "Find model")
  dialog.innerHTML = '<header class="row"><strong>Find model</strong><button type="button" class="model-browser-close">Close</button></header>' +
    '<div class="dlg-tabs"><input class="search" type="search" placeholder="Search models, providers or IDs" aria-label="Search models" role="combobox" aria-expanded="true" aria-controls="model-browser-options">' +
    '<select aria-label="Model provider"><option value="">All providers</option></select></div>' +
    '<div class="dlg-list" id="model-browser-options" role="listbox" aria-label="Available models"></div>'
  const query = dialog.querySelector("input")
  const providers = dialog.querySelector("select")
  const list = dialog.querySelector(".dlg-list")
  for (const group of new Set(rows.map(row => row.group).filter(Boolean))) providers.add(new Option(group, group))
  let matches = [], selected = 0
  const choose = row => {
    if (!row) return
    dialog.close()
    if (owner === state.active && sessionId === state.tab?.sessionId) void setComposerModel(row.value)
  }
  function highlight(scroll = false) {
    const buttons = list.querySelectorAll("button")
    buttons.forEach((button, index) => {
      button.classList.toggle("sel", index === selected)
      button.setAttribute("aria-selected", String(index === selected))
    })
    if (buttons[selected]) {
      query.setAttribute("aria-activedescendant", buttons[selected].id)
      if (scroll) buttons[selected].scrollIntoView({ block: "nearest" })
    } else query.removeAttribute("aria-activedescendant")
  }
  function render(preserve = false) {
    const value = preserve ? matches[selected]?.value ?? $("model").value : undefined
    const needle = query.value.trim().toLowerCase()
    const terms = needle.split(/\s+/).filter(Boolean)
    matches = rows.filter(row => (!providers.value || row.group === providers.value) &&
      terms.every(term => [row.label, row.group, row.value].some(field => String(field ?? "").toLowerCase().includes(term))))
    if (needle) matches.sort((a, b) => Number(b.value.toLowerCase() === needle) - Number(a.value.toLowerCase() === needle))
    selected = Math.max(0, matches.findIndex(row => row.value === value))
    list.replaceChildren(...matches.map((row, index) => {
      const button = document.createElement("button")
      button.type = "button"
      button.className = "dlg-row"
      button.id = "model-browser-row-" + index
      button.tabIndex = -1
      button.setAttribute("role", "option")
      const title = document.createElement("b")
      title.textContent = row.label
      const detail = document.createElement("span")
      detail.className = "desc"
      detail.textContent = [row.group, row.value,
        Number.isSafeInteger(row.maxContext) ? row.maxContext.toLocaleString() + " context" : ""].filter(Boolean).join(" · ")
      button.append(title, detail)
      button.onclick = () => choose(row)
      return button
    }))
    if (!matches.length) list.textContent = "No matching models."
    highlight()
  }
  query.oninput = () => render()
  providers.onchange = () => { render(); query.focus() }
  query.onkeydown = event => {
    if (event.isComposing || !matches.length) return
    const key = event.key
    if (key === "Enter") choose(matches[selected])
    else if (key === "ArrowDown" || key === "ArrowUp") {
      selected = (selected + (key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length
      highlight(true)
    } else return
    event.preventDefault()
  }
  dialog.onkeydown = event => event.stopPropagation()
  dialog.querySelector(".model-browser-close").onclick = () => dialog.close()
  dialog.onclose = () => { dialog.remove(); opener?.focus() }
  document.body.append(dialog)
  render(true)
  dialog.showModal()
  query.focus()
  highlight(true)
}

function render() {
  renderProviderAlert(state.tab?.providerAlert)
  renderTabs()
  renderSessions()
  renderMessages()
  renderPermissions()
  renderPanels()
  renderComposer()
}

// ---------------------------------------------------------------------------------------------------- actions
// Retain only detached transcripts. Approval UI, controls, live players and
// paused prompts never enter this cache. A server validator gates reattachment.
const parked = new Map()
function matchesTab(tab, summary) {
  return summary && tab.sessionId === summary.sessionId && tab.engine === summary.engine &&
    tab.transcriptDetail === summary.transcriptDetail
}
function parkMessages() {
  const tab = state.tab
  if (!tab?.messagesRevision || !matchesTab(tab, state.boot.tabs.find(t => t.key === state.active))) return
  const box = $("messages")
  if (box.source !== tab.messages || box.ownerKey !== state.active) return
  const chat = $("chat")
  const top = chat.scrollHeight - chat.scrollTop - chat.clientHeight <= 40 ? null : chat.scrollTop
  box.queueMerge?.remove()
  box.replaceWith(box.cloneNode(false))
  parked.set(state.active, { box, top, sessionId: tab.sessionId, engine: tab.engine,
    transcriptDetail: tab.transcriptDetail, messagesRevision: tab.messagesRevision })
  if (parked.size > 4) parked.delete(parked.keys().next().value)
}

let bootRequest = 0
async function refreshBoot() {
  // The access settings in it are for this page's tab.
  const request = ++bootRequest
  const boot = await get(`web/boot${state.active ? `?tab=${encodeURIComponent(state.active)}` : ""}`)
  if (request !== bootRequest && state.boot) return
  if (state.boot && state.boot.users.current !== boot.users.current) {
    parked.clear()
    ++tabRequest
    location.reload()
    return
  }
  for (const [key, entry] of parked)
    if (!matchesTab(entry, boot.tabs.find(t => t.key === key))) parked.delete(key)
  state.boot = boot
  if (state.composingNew) return finishBoot()
  if (!state.active || !state.boot.tabs.some((tab) => tab.key === state.active)) activate(state.boot.active ?? state.boot.tabs[0]?.key)
  finishBoot()
}
function finishBoot() {
  document.querySelector(".start-recommended").hidden = !localBoxes()
  $("start-box").hidden = !localBoxes()
  $("ai-trash").hidden = !localBoxes()
  const local = localBoxes()
  const panel = $("provider-panel")
  // The boot snapshot changes frequently. Reuse the count until the
  // provider list or sign-in state changes, or the user opens the list.
  if (local && (panel.hidden || !sameSnapshot(connectionStamp, state.boot.connectionRevision))) {
    connectionStamp = state.boot.connectionRevision
    void renderConnections()
  }
  panel.hidden = !local
  $("hint").hidden = state.boot.promptHints === false
  $("user-name").textContent = state.boot.users.current
  $("avatar").textContent = state.boot.users.current.slice(0, 1).toUpperCase()
  document.title = `Clanker-Code${state.boot.box ? " · box" : ""}`
}
let tabRequest = 0
async function refreshTab() {
  const key = state.active
  if (!key) return render()
  const request = ++tabRequest
  const saved = parked.get(key)
  const known = saved?.messagesRevision ?? state.tab?.messagesRevision
  let restored
  try {
    const tab = await get(`web/tab/${encodeURIComponent(key)}?messages=${known ?? ""}`)
    // Another tab was picked while this one loaded: its answer is stale.
    if (state.active !== key || request !== tabRequest) return
    if (tab.messages === undefined) {
      if (!known || tab.messagesRevision !== known || !matchesTab(saved ?? state.tab, tab)) return
      if (saved) {
        if (parked.get(key) !== saved) return
        restored = saved
        $("messages").queueMerge?.remove()
        $("messages").replaceWith(saved.box)
        saved.box.after(saved.box.queueMerge)
        saved.box.initialized = false
        tab.messages = saved.box.source
      } else tab.messages = state.tab.messages
    }
    parked.delete(key)
    state.tab = tab
    renderServers(tab.servers)
  } catch {
    // A failed load keeps what is shown (a reconnect brings it up to date).
    if (state.active !== key) return
  }
  render()
  if (restored) $("chat").scrollTop = restored.top ?? $("chat").scrollHeight
}
async function refreshSessions() {
  try {
    state.sessions = await get("web/sessions")
  } catch {}
  renderSessions()
}
async function selectTab(key) {
  // On a phone the chat list closes over the chat it opened.
  if (narrow()) layout("right", true)
  state.composingNew = false
  activate(key)
  render()
  await post("web/focus", { key })
  // Access settings are the focused tab's harness's: the settings come again with the tab.
  await Promise.all([refreshTab(), refreshBoot().catch(() => {})])
  renderPanels?.()
  $("input").focus()
}
// Browser confirm() accepts Enter by default. Keep Cancel focused and Esc local to this dialog.
function confirmTabClose(key, message) {
  const box = document.createElement("dialog")
  const title = state.boot?.tabs?.find(tab => tab.key === key)?.title
  box.style.cssText = "max-width:min(28rem,90vw);border:1px solid var(--border);border-radius:12px;background:var(--panel);color:var(--text);overflow-wrap:anywhere"
  box.innerHTML = `<strong>${escape(title || "Close tab")}</strong><p>${escape(message)}</p>
    <form method="dialog"><button class="login-submit" autofocus value="cancel">Cancel</button> <button class="login-submit" value="close">Close tab</button></form>`
  box.onkeydown = event => event.stopPropagation()
  document.body.append(box)
  return new Promise(resolve => {
    box.onclose = () => {
      box.remove()
      resolve(box.returnValue === "close")
    }
    box.showModal()
  })
}

async function closeTab(key) {
  const draft = key === state.active ? { text: $("input").value, files: state.files, voice: voiceDraft || recording } : drafts.get(key)
  if ((draft?.text || draft?.files?.length || draft?.voice) && !await confirmTabClose(key, "Close this tab and discard its browser draft?")) return
  let result = await post("web/close", { key })
  if (result.warning && await confirmTabClose(key, result.warning)) result = await post("web/close", { key, confirmed: true })
  if (!result.ok) return
  await refreshBoot()
  drafts.delete(key)
  await refreshTab()
  await refreshSessions()
}

/** The id of the terminal command a typed "/name" stands for (its name, then an alias), if it is one. */
async function loadCommands() {
  if (state.commands) return state.commands
  const pending = state.loadingCommands ??= get("web/commands")
  try {
    const commands = visibleCommands((await pending).commands)
    if (pending === state.loadingCommands) state.commands = commands
    return commands
  } catch { return [] }
  finally { if (pending === state.loadingCommands) state.loadingCommands = undefined }
}
async function slashCommandId(text) {
  const match = text.match(/^\/([^\s]+)$/)
  if (!match) return undefined
  const name = match[1].toLowerCase()
  const commands = await loadCommands()
  const found = commands.find((item) => item.slash?.toLowerCase() === name) ?? commands.find((item) => item.aliases?.some((alias) => alias.toLowerCase() === name))
  return found?.id
}

async function sendMessage() {
  const editor=$("input")
  const range=newlineRange(editor.value.slice(0,editor.selectionStart))
  if (range) {
    editor.setRangeText("\n",...range,"end")
    editor.dispatchEvent(new Event("input",{bubbles:true}))
    editor.focus()
    return
  }
  if (state.sending) return
  if (attachmentQueue.pending()) return toast("Wait for the attachments to finish loading")
  if (recording || transcribing) return
  const input = $("input")
  const text = input.value.trim()
  const voice = voiceDraft
  if (voice?.target && !matchesAudioTarget(voice.target)) return toast(audioTargetChanged)
  if (voice && !voice.target && !text) return toast("Add a transcript or message before sending the recording.")
  if (voice && text.startsWith("/")) return toast("Send the voice message as text, or remove it to run a command.")
  const cleanup = /^\/(?:memoryclean|aitrash)(?:\s+([\s\S]*))?$/i.exec(text)
  if (cleanup) {
    if (state.files.length) return toast("Remove attachments before opening AiTrash.")
    const key = state.active, original = input.value, user = state.boot?.users.current
    if (!await openAiTrash(cleanup[1] ?? "")) return
    if (user !== state.boot?.users.current || attachmentQueue.pending(key)) return
    // The composer may now belong to a different tab, even with identical text.
    if (state.active !== key) {
      const saved = drafts.get(key)
      if (saved?.text === original && !saved.files.length && !saved.voice) drafts.delete(key)
    } else if (input.value === original && !state.files.length && !voiceDraft && !recording && !transcribing) {
      input.value = ""
      autosize()
    }
    return
  }
  if (/^\/box(?:es)?$/i.test(text) && !state.files.length) {
    input.value = ""
    autosize()
    return openBoxSettings()
  }
  if (["/factory","/game","/game-compact","/game-visualisation","/game-visualization","/workflow", "/workflows", "/map"].includes(text.toLowerCase()) && !state.files.length && state.tab) {
    input.value = ""
    autosize()
    if(text.toLowerCase()==="/factory")void openStudio(true)
    else if(text.toLowerCase()==="/game-compact")workflow.open("game")
    else if(text.toLowerCase().startsWith("/game"))void openStudio()
    else workflow.open("map")
    return
  }
  if (state.tab?.status === "running" && !text && !state.files.length && !voice) return void post(`tabs/${state.active}/interrupt`)
  if (!text && !state.files.length && !voice) return
  const fileLimit = attachmentLimit(state.files)
  if (fileLimit) return toast(fileLimit)
  state.sending = true
  let destination = state.active
  const options = { model: $("model").value, agent: state.newAgent }
  const original = input.value
  const attachments = state.files.map((file) => ({ name: file.name, data: file.data }))
  const body = {text, attachments, ...voiceFields(voice)}
  input.value = ""
  state.files = []
  voiceDraft = undefined
  renderFiles()
  autosize()
  try {
    const slash = attachments.length || voice ? undefined
      : text.toLowerCase() === "/servers" ? "servers.show"
      : text.toLowerCase() === "/devupdate" ? "app.devupdate"
      : text.toLowerCase() === "/setup-tools" ? "tools.setup"
      : /^\/(?:prebuild|preset|present)$/i.test(text) ? "setup.preset"
      : /^\/anti-?slop$/i.test(text) ? "antislop.settings"
      : !destination ? await slashCommandId(text) : undefined
    if (slash) {
      // A terminal command typed in a new chat runs without making an empty tab first.
      await runCommandId(slash)
    } else if (!destination) {
      // A new chat: its tab first (with the model and mode picked here), then the message.
      if (!options.model) throw new Error("Choose a model for this chat")
      const made = await post("web/new", options)
      destination = made.key
      if (state.active === undefined) {
        state.newModel = state.newAgent = undefined
        state.composingNew = false
        // Draft text entered during web/new belongs to the new conversation.
        activate(destination, true)
      }
      await post(`tabs/${destination}/send`, body)
    } else await post(`tabs/${destination}/send`, body)
  } catch (error) {
    toast(error.message)
    const current = state.active === destination
    const next = current ? { text: input.value, files: state.files, voice: voiceDraft } : drafts.get(destination)
    const saved = { text: [original, next?.text].filter(Boolean).join("\n"), files: [...attachments, ...(next?.files ?? [])], voice: voice ?? next?.voice }
    if (current) {
      input.value = saved.text
      state.files = saved.files
      voiceDraft = saved.voice
      renderFiles()
      autosize()
    } else drafts.set(destination, saved)
  } finally {
    state.sending = false
    renderSend()
  }
  await refreshBoot().catch(() => {})
  await refreshTab()
  // A slash command may have opened one of the terminal's dialogs: it is drawn here.
  if (text.startsWith("/")) void refreshDialog()
  setTimeout(refreshSessions, 1500)
}

let voiceDraft, voiceDraftPlayer, recording, transcribing
const sentVoicePlayers = new Set()
let micPreferences, nextAudioTarget
const audioTargetChanged = "Audio destination changed. Return to the original model or remove the recording."

function audioTarget() {
  if (localVoice()) return audioPromptTarget(state.tab, state.active)
}

function matchesAudioTarget(target) {
  const current = audioTarget()
  return current && current.key === target.key && current.model === target.model && current.transport === target.transport
}

function audioNotice(target) {
  return target.transport === "file" ? `Local WAV attachment for ${target.model} · agent needs file tools · may cost tokens.`
    : `Send WAV audio to ${target.model} · uses model tokens.`
}

function openRecordingSettings() {
  if ($("record-settings").hidden || $("record-settings").disabled) return
  const target = audioTarget()
  micPreferences ??= recordingPreferences()
  const attach = nextAudioTarget && matchesAudioTarget(nextAudioTarget)
  recordingSettings(micPreferences, target && audioNotice(target), attach, (preferences, audio) => {
    micPreferences = preferences
    nextAudioTarget = audio ? target : undefined
    renderSend()
  })
}

function pruneVoicePlayers(all = false) {
  for (const player of sentVoicePlayers) {
    if (!all && player.element.isConnected) continue
    player.dispose()
    sentVoicePlayers.delete(player)
  }
}

function cancelVoiceWork() {
  $("record-dialog").close()
  nextAudioTarget = undefined
  if (recording) {
    recording.capture?.cancel()
    clearInterval(recording.timer)
    recording = undefined
  }
  if (transcribing && voiceDraft) voiceDraft.transcriptionFailed = true
  transcribing?.abort()
  transcribing = undefined
}

function renderVoice() {
  const record = $("record-voice")
  const status = $("voice-status")
  const draftBox = $("voice-draft")
  record.hidden = !localVoice() || !navigator.mediaDevices?.getUserMedia || !globalThis.AudioContext
  const settings = $("record-settings")
  settings.hidden = record.hidden
  settings.disabled = state.sending || Boolean(recording || voiceDraft)
  record.disabled = state.sending || Boolean(voiceDraft) || recording?.phase === "finishing"
  const target = voiceDraft?.target ?? recording?.target ?? nextAudioTarget
  const phase = recording?.phase ?? ""
  record.dataset.phase = phase
  const label = phase === "recording" ? "Stop recording" : phase === "opening" ? "Cancel microphone" : "Record voice message"
  record.setAttribute("aria-label", label)
  record.title = voiceDraft ? "Remove the current recording to record again" : label
  record.querySelector("b").textContent = phase === "recording" ? "Stop" : phase === "opening" ? "Cancel" : "Record"
  status.textContent = phase === "recording" ? `Recording · ${Math.floor((Date.now() - recording.started) / 1000)} / 120 s`
    : phase === "opening" ? "Waiting for microphone permission…"
    : phase === "finishing" ? "Preparing recording…"
    : target && !matchesAudioTarget(target) ? (voiceDraft ? audioTargetChanged : "Audio destination changed. Review recording settings.")
    : target ? (voiceDraft ? "" : "Next recording · ") + audioNotice(target)
    : transcribing ? "Transcribing recording…"
    : voiceDraft?.transcriptionFailed ? "Transcript unavailable. Type a message to send this recording." : ""
  status.hidden = !status.textContent
  if (draftBox.note === voiceDraft) return
  voiceDraftPlayer?.dispose()
  voiceDraftPlayer = undefined
  draftBox.replaceChildren()
  draftBox.note = voiceDraft
  if (!voiceDraft || !localVoice()) return
  document.querySelector(".slash-box")?.classList.add("hidden")
  const note = voiceDraft
  voiceDraftPlayer = voicePlayer({...note, load: () => note.blob, onRemove: () => {
    cancelVoiceWork()
    voiceDraft = undefined
    renderSend()
  }})
  draftBox.append(voiceDraftPlayer.element)
}

async function finishRecording(job) {
  if (job !== recording || job.phase !== "recording") return
  job.phase = "finishing"
  clearInterval(job.timer)
  renderSend()
  try {
    const note = await job.capture.finish()
    if (recording !== job) return
    recording = undefined
    voiceDraft = note
    if (job.target) {
      note.target = job.target
      nextAudioTarget = undefined
      renderSend()
      return
    }
    const request = new AbortController()
    transcribing = request
    renderSend()
    try {
      const {text} = await post("web/voice-transcript", {pcm: note.pcm, settings: micPreferences.settings}, request.signal)
      if (transcribing !== request || voiceDraft !== note) return
      if (typeof text !== "string" || !text.trim()) throw Error("No speech detected")
      const input = $("input")
      input.value += (input.value ? "\n\n" : "") + text.trim()
      autosize()
    } catch {
      if (transcribing === request && voiceDraft === note) note.transcriptionFailed = true
    } finally {
      if (transcribing === request) {
        transcribing = undefined
        renderSend()
      }
    }
  } catch (error) {
    if (recording !== job) return
    recording = undefined
    renderSend()
    toast(error.message)
  }
}

async function toggleRecording() {
  if (!localVoice() || voiceDraft || state.sending) return
  if (recording?.phase === "recording") return finishRecording(recording)
  if (recording?.phase === "opening") {
    cancelVoiceWork()
    renderSend()
    return
  }
  if (recording) return
  voiceDraftPlayer?.suspend()
  for (const player of sentVoicePlayers) player.suspend()
  if (nextAudioTarget && !matchesAudioTarget(nextAudioTarget)) return openRecordingSettings()
  micPreferences ??= recordingPreferences()
  const job = {phase: "opening", target: nextAudioTarget}
  recording = job
  renderSend()
  try {
    job.capture = captureVoice(() => void finishRecording(job), micPreferences.device)
    if (!await job.capture.ready || recording !== job) return
    job.phase = "recording"
    job.started = Date.now()
    job.timer = setInterval(renderVoice, 1000)
    renderSend()
  } catch (error) {
    if (recording !== job) return
    recording = undefined
    renderSend()
    toast(error.name === "NotAllowedError" ? "Microphone permission was denied."
      : "Could not start the microphone. Check recording settings.")
  }
}

const attachmentQueue = createAttachmentQueue({
  current: () => state.active,
  owner: () => token + "\0" + (state.boot?.users.current ?? ""),
  files(key) {
    if (key === state.active) return state.files
    const draft = drafts.get(key) ?? { text: "", files: [] }
    drafts.set(key, draft)
    return draft.files
  },
  change: () => renderFiles(),
  error: message => toast(message),
})

function renderFiles() {
  state.uploads = attachmentQueue.total()
  renderSend()
  const box = $("files")
  box.innerHTML = ""
  state.files.forEach((file, index) => {
    const chip = document.createElement("span")
    chip.className = "file"
    chip.innerHTML = `${escape(file.name)} <button title="Remove">✕</button>`
    chip.querySelector("button").onclick = () => {
      state.files.splice(index, 1)
      renderFiles()
    }
    box.append(chip)
  })
  const pending = attachmentQueue.pending()
  if (pending || state.files.length) {
    const status = document.createElement("span")
    status.className = "attachment-meta"
    status.setAttribute("role", "status")
    const bytes = state.files.reduce((sum, item) => sum + attachmentBytes(item), 0)
    status.textContent = pending ? "Reading " + pending + (pending === 1 ? " file…" : " files…") :
      (bytes / MiB).toFixed(1) + " / 36 MiB"
    box.append(status)
  }
}
const addFiles = list => attachmentQueue.add(list)

function autosize() {
  const input = $("input")
  input.style.height = "auto"
  input.style.height = `${Math.min(input.scrollHeight, window.innerHeight * 0.4)}px`
}

// ---------------------------------------------------------------------------------------------------- terminal view
const term = { generation: 0, open: false, timer: undefined, frame: 0, cols: 0, rows: 0, escapes: 0 }
function cellSize() {
  // A row as the screen draws it (its height is the line spacing, not the font's box).
  const line = document.createElement("div")
  line.className = "line"
  line.style.visibility = "hidden"
  line.textContent = "M".repeat(10)
  $("screen").append(line)
  const range = document.createRange()
  range.selectNodeContents(line)
  const width = range.getBoundingClientRect().width
  const height = line.getBoundingClientRect().height
  line.remove()
  return { w: width / 10, h: height }
}
async function fitTerminal() {
  const screen = $("screen")
  const cell = cellSize()
  term.cell = cell
  const cols = Math.max(80, Math.floor((screen.clientWidth - 12) / cell.w))
  const rows = Math.max(24, Math.floor((screen.clientHeight - 12) / cell.h))
  if (cols !== term.cols || rows !== term.rows) {
    term.cols = cols
    term.rows = rows
    await post("web/resize", { cols, rows }).catch(() => {})
  }
}
window.addEventListener("resize", () => term.open && void fitTerminal())
async function openTerminal() {
  const generation = ++term.generation
  term.open = true
  term.escapes = 0
  $("terminal").classList.remove("hidden")
  // The terminal view shows the dialog itself: hide ours.
  renderDialog()
  $("screen").focus()
  // After a restart (another user) Clanker-Code is back at its own size: always send it.
  term.cols = term.rows = 0
  await fitTerminal()
  if (!term.open || term.generation !== generation) return
  term.frame = 0
  pollScreen(generation)
}
function closeTerminal() {
  term.open = false
  clearTimeout(term.timer)
  $("terminal").classList.add("hidden")
  // The dialog hidden while the terminal view was open is drawn again.
  renderDialog()
  // Tabs may have been switched in the terminal view: the page follows the app's tab.
  void refreshBoot()
    .then(() => {
      if (state.composingNew || !state.boot.active || state.boot.active === state.active) return
      activate(state.boot.active)
      return refreshBoot()
    })
    .then(refreshTab)
}
async function pollScreen(generation) {
  if (!term.open || term.generation !== generation) return
  try {
    const frame = await get(`web/screen?have=${term.frame}`)
    if (!term.open || term.generation !== generation) return
    if (!frame.same) {
      term.frame = frame.id
      const html = frame.lines
        .map((line, y) => {
          let x = 0
          const spans = line
            .map(([text, fg, bg, attrs]) => {
              let style = ""
              if (fg) style += `color:#${fg};`
              if (bg) style += `background:#${bg};`
              if (attrs & 1) style += "font-weight:700;"
              if (attrs & 4) style += "text-decoration:underline;"
              const at = frame.cursorVisible !== false && frame.cursor && frame.cursor[1] === y && frame.cursor[0] >= x && frame.cursor[0] < x + text.length ? frame.cursor[0] - x : -1
              x += text.length
              // The cursor marks one cell, not the whole run of text it sits in.
              if (at < 0) return `<span style="${style}">${escape(text)}</span>`
              return `<span style="${style}">${escape(text.slice(0, at))}<span class="cur">${escape(text[at])}</span>${escape(text.slice(at + 1))}</span>`
            })
            .join("")
          return `<div class="line">${spans || " "}</div>`
        })
        .join("")
      $("screen").innerHTML = html
    }
  } catch {}
  if (term.open && term.generation === generation) term.timer = setTimeout(() => pollScreen(generation), 90)
}
const KEYS = { Enter: "RETURN", Backspace: "BACKSPACE", Tab: "TAB", Escape: "ESCAPE", ArrowUp: "ARROW_UP", ArrowDown: "ARROW_DOWN", ArrowLeft: "ARROW_LEFT", ArrowRight: "ARROW_RIGHT", Delete: "DELETE", Home: "HOME", End: "END", PageUp: "\u001b[5~", PageDown: "\u001b[6~", F1: "F1", F2: "F2", F3: "F3", F4: "F4", F5: "F5", F6: "F6", F7: "F7", F8: "F8", F9: "F9", F10: "F10", F11: "F11", F12: "F12" }
function screenKey(event) {
  if (!term.open) return
  // Esc twice quickly leaves the terminal view.
  if (event.key === "Escape") {
    if (Date.now() - term.escapes < 450) {
      // Closing here must not also interrupt the chat underneath.
      event.preventDefault()
      event.stopPropagation()
      return closeTerminal()
    }
    term.escapes = Date.now()
  }
  const named = KEYS[event.key]
  let body
  if (named) body = { key: named, ctrl: event.ctrlKey, shift: event.shiftKey, alt: event.altKey }
  else if (event.key.length === 1 && (event.ctrlKey || event.altKey)) body = { key: event.key.toLowerCase(), ctrl: event.ctrlKey, shift: event.shiftKey, alt: event.altKey }
  else if (event.key.length === 1) body = { text: event.key }
  if (!body) return
  event.preventDefault()
  void post("web/key", body)
}
function screenMouse(type, event) {
  if (!term.cell) return
  const box = $("screen").getBoundingClientRect()
  const x = Math.floor((event.clientX - box.left - 6) / term.cell.w)
  const y = Math.floor((event.clientY - box.top - 6) / term.cell.h)
  if (type === "scroll") return void post("web/mouse", { type, x, y, direction: event.deltaY < 0 ? "up" : "down" })
  void post("web/mouse", { type, x, y, button: event.button === 2 ? 2 : event.button === 1 ? 1 : 0 })
}

// ---------------------------------------------------------------------------------------------------- settings
let boxListRequest = 0
async function renderBoxes() {
  if (!localBoxes()) return
  const request = ++boxListRequest
  const list = $("box-list")
  try {
    const boxes = await get("web/boxes")
    if (request !== boxListRequest || !localBoxes()) return
    list.replaceChildren(...boxes.map(box => {
      const row = document.createElement("button")
      row.type = "button"
      const name = document.createElement("strong")
      name.textContent = box.name
      const path = document.createElement("small")
      path.textContent = box.dir
      row.append(name, path)
      row.onclick = async () => {
        row.disabled = true
        try {
          await post("web/box",{action:"open",id:box.id})
          $("box-out").textContent = "Launching " + box.dir
        } catch (error) { $("box-out").textContent = error.message }
        finally { row.disabled = false }
      }
      return row
    }))
    if (!boxes.length) list.textContent = "No registered boxes."
  } catch (error) {
    if (request === boxListRequest) $("box-out").textContent = error.message
  }
}

function openSettings() {
  $("box-section").hidden = !localBoxes()
  $("reset-section").hidden = !localBoxes()
  $("reset-user").textContent = state.boot?.box ? "Factory reset Clanker-Code Box…" : "Factory reset Clanker-Code…"
  if ($("settings").classList.contains("hidden")) $("box-out").textContent = ""
  renderSettings()
  $("settings").classList.remove("hidden")
  void renderBoxes()
}

function openBoxSettings() {
  if (!localBoxes()) return toast("Box management is available in local Clanker-Code web.")
  openSettings()
  $("box-section").scrollIntoView({block: "start"})
  $("box-name").focus({preventScroll: true})
}

function renderSettings() {
  const list = $("settings-list")
  list.innerHTML = ""
  const light = document.documentElement.classList.contains("light")
  const theme = document.createElement("div")
  theme.className = "setting"
  theme.innerHTML = `<span>Light theme (this window)</span><button class="switch${light ? " on" : ""}" aria-label="Light theme"></button>`
  theme.querySelector("button").onclick = () => {
    toggleTheme()
    renderSettings()
  }
  list.append(theme)
  for (const item of state.boot?.settings ?? []) {
    const row = document.createElement("div")
    row.className = "setting"
    row.innerHTML = `<span>${escape(item.title)}</span><button class="switch${item.value ? " on" : ""}" aria-label="${escape(item.title)}"></button>`
    row.querySelector("button").onclick = async () => {
      await post("web/setting", { name: item.key, value: !item.value, key: state.active })
      await refreshBoot()
      renderSettings()
    }
    list.append(row)
  }
  const users = $("users")
  users.innerHTML = ""
  for (const name of state.boot?.users.list ?? []) {
    const button = document.createElement("button")
    button.textContent = name
    button.className = name === state.boot.users.current ? "on" : ""
    button.onclick = () => name !== state.boot.users.current && switchUser(name)
    users.append(button)
  }
}
async function switchUser(name, create = false) {
  toast(`Switching to ${name}…`, 6000)
  try { await post("web/user", { name, action: create ? "new" : "switch" }) }
  catch (error) { return toast(error.message) }
  parked.clear()
  clearVoiceDrafts()
  setTimeout(waitForRestart, 1200)
}
async function waitForRestart() {
  for (let i = 0; i < 60; i++) {
    try {
      await refreshBoot()
      activate(undefined)
      drafts.clear()
      $("input").value = ""
      state.files = []
      state.composingNew = false
      renderFiles()
      await refreshBoot()
      await refreshTab()
      await refreshSessions()
      $("settings").classList.add("hidden")
      return toast(`User: ${state.boot.users.current}`)
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 700))
    }
  }
}

// ---------------------------------------------------------------------------------------------------- wiring
const narrow = () => window.matchMedia("(max-width: 900px)").matches
const icons = {
  left: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM9 4v16",
  right: "M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm10 0v16",
  new: "M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7M17 3l4 4-10 10-5 1 1-5Z",
  clip: "m21 11-9 9a6 6 0 0 1-8-9l9-9a4 4 0 0 1 6 6l-9 9a2 2 0 0 1-3-3l8-8",
  theme: "M21 13A9 9 0 1 1 11 3a7.8 7.8 0 0 0 10 10Z",
  command: "M9 9V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V9",
  terminal: "M4 5h16v14H4zM7 9l3 3-3 3m6 0h4",
  settings: "M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Zm7 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z",
  agents: "M13 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM2 20c0-7 14-7 14 0m0-16c5 0 5 8 0 8m2 3q4 1 4 5",
  lock: "M5 10h14v11H5ZM8 10V7a4 4 0 1 1 8 0v3m-4 5v2",
  plug: "m9 6 9 9m-8-8-4 4c-4 4 3 11 7 7l4-4M7 17l-5 5M14 7l4-4m-1 7 4-4",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6",
}

function wireWorkspace() {
  for (const el of document.querySelectorAll("[data-icon]")) {
    if (el.title) el.setAttribute("aria-label", el.title)
    el.innerHTML = `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[el.dataset.icon]}"/></svg>`
  }
  $("choose-files").onclick = () => $("attach").click()
  $("theme-toggle").onclick = toggleTheme
  $("workspace-controls").open = window.innerHeight >= 850
  $("connections").open = window.innerHeight >= 720
  $("sidebars").onclick = () => toggleSidebar("left")
  $("sidebars").oncontextmenu = (event) => {
    event.preventDefault()
    toggleSidebar("right")
  }
  $("toggle-right").onclick = () => toggleSidebar("right")
  $("close-left").onclick = () => layout("left", true)
  $("close-right").onclick = () => layout("right", true)
  $("scrim").onclick = () => { layout("left", true); layout("right", true) }
  $("all-options").onclick = () => {
    $("settings").classList.add("hidden")
    void openCommands()
  }
  for (const button of document.querySelectorAll("[data-command]")) {
    button.onclick = async () => {
      $("settings").classList.add("hidden")
      if (narrow()) $("scrim").click()
      try {
        const { commands } = await get("web/commands")
        const command = commands.find((item) => item.slash === button.dataset.command || item.aliases?.includes(button.dataset.command))
        if (!command) return void openCommands()
        await runCommandId(command.id)
      } catch (error) { toast(error.message) }
    }
  }
  const fit = () => {
    for (const part of ["left", "right"]) {
      // Older versions saved chats on the left and session controls on the right.
      const legacy = part === "left" ? "right" : "left"
      const preference = localStorage.getItem(sidebarKey(part)) ?? localStorage.getItem(`acode.web.${legacy}`)
      setSidebarHidden(part, narrow() || (preference ? preference === "hidden" : part === "left"))
    }
  }
  window.matchMedia("(max-width: 900px)").addEventListener("change", fit)
  fit()
}

function toggleTheme() {
  const light = document.documentElement.classList.toggle("light")
  localStorage.setItem("acode.web.theme", light ? "light" : "dark")
}

// Drafts and pending uploads are local to this page and tab, never browser storage.
const drafts = new Map()
function clearVoiceDrafts() {
  cancelVoiceWork()
  voiceDraft = undefined
  for (const draft of drafts.values()) delete draft.voice
  for (const player of sentVoicePlayers) player.suspend()
  renderSend()
}
function activate(key, carryDraft = false) {
  if (state.active === key) return
  ++tabRequest
  parkMessages()
  cancelVoiceWork()
  pruneVoicePlayers(true)
  $("worker-view").close()
  const input = $("input")
  if (!carryDraft && (input.value || state.files.length || voiceDraft)) drafts.set(state.active, { text: input.value, files: state.files, voice: voiceDraft })
  else drafts.delete(state.active)
  const next = carryDraft ? { text: input.value, files: state.files, voice: voiceDraft } : drafts.get(key)
  drafts.delete(key)
  state.active = key
  state.tab = undefined
  renderMcp(undefined)
  state.commands = undefined
  state.loadingCommands = undefined
  state.files = next?.files ?? []
  voiceDraft = next?.voice
  input.value = next?.text ?? ""
  renderFiles()
  autosize()
  document.querySelector(".slash-box")?.classList.add("hidden")
}

function sidebarKey(part) {
  return part === "left" ? "acode.web.sessionPanel" : "acode.web.chatsPanel"
}

function setSidebarHidden(part, hidden) {
  $("app").classList.toggle(`${part}-hidden`, hidden)
  $(part).inert = hidden
  $(part === "left" ? "sidebars" : "toggle-right").setAttribute("aria-expanded", String(!hidden))
}

function toggleSidebar(part) {
  layout(part, !$("app").classList.contains(`${part}-hidden`))
}

function layout(part, hidden) {
  if (narrow() && !hidden) setSidebarHidden(part === "left" ? "right" : "left", true)
  setSidebarHidden(part, hidden)
  // What a phone does is not what the computer's window should remember.
  if (!narrow()) localStorage.setItem(sidebarKey(part), hidden ? "hidden" : "shown")
}

function wire() {
  // Delegate once. A streaming reply should never walk the entire transcript
  // to rebind every old code block and link.
  $("chat").addEventListener("click", event => {
    const link = event.target.closest("a[href^='http']")
    if (link && tokenKind === "web") {
      event.preventDefault()
      void post("web/openurl", { url: link.href }).catch(error => toast(error.message))
    }
    const button = event.target.closest("button.copy")
    if (button) {
      void navigator.clipboard.writeText(button.nextElementSibling.textContent)
      toast("Copied")
    }
  })
  $("open-map").onclick = () => workflow.open()
  $("all-work").onclick = () => void runCommandId("tasks.all")
  $("first-worker").onclick = () => {
    const first = state.tab?.tasks?.find(t => t.worker)
    if (first) void showWorker(first.key)
  }
  $("status-limits").onclick = () => {
    layout("left", false)
    $("usage").scrollIntoView({ block: "center", inline: "nearest" })
  }
  $("tasks").onclick = (event) => {
    const button = event.target.closest("button.task")
    if (button) void showWorker(button.dataset.key)
  }
  $("worker-close").onclick = () => $("worker-view").close()
  // Closing queues this event. A quick reopen may already own a new request.
  $("worker-view").onclose = event => {
    if (!event.currentTarget.open) workerRequest = undefined
  }
  $("worker-view").onkeydown = (event) => event.stopPropagation()
  wireWorkspace()
  $("open-commands").onclick = () => void openCommands()
  $("cmds-close").onclick = () => $("cmds").classList.add("hidden")
  $("cmds-filter").oninput = renderCommands
  $("cmds-filter").onkeydown = (event) => {
    const rows = [...$("cmds-list").querySelectorAll(".dlg-row")]
    const selected = rows.findIndex((row) => row.classList.contains("sel"))
    if (event.key === "Enter") rows[Math.max(0, selected)]?.click()
    if (rows.length && ["ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault()
      const direction = event.key === "ArrowDown" ? 1 : -1
      const index = selected < 0 ? (direction > 0 ? 0 : rows.length - 1) : (selected + direction + rows.length) % rows.length
      rows[selected]?.classList.remove("sel")
      rows[index].classList.add("sel")
      rows[index].scrollIntoView({ block: "nearest" })
    }
    if (event.key === "Escape") {
      // Handled here: it must not also close the dialog under the palette, or stop a running chat.
      event.preventDefault()
      $("cmds").classList.add("hidden")
    }
  }
  $("dlg-close").onclick = () => void dialogAct("close")
  function applyFilter() {
    clearTimeout(filterTimer)
    filterTimer = undefined
    const request = dialogAct("filter", { text: $("dlg-filter").value })
    filterRequest = request
    request.finally(() => { if (filterRequest === request) filterRequest = undefined })
    return request
  }
  $("dlg-filter").oninput = () => {
    mirroredModelCursor = undefined
    clearTimeout(filterTimer)
    filterTimer = setTimeout(applyFilter, 150)
  }
  $("dlg-filter").onkeydown = async (event) => {
    const arrow = state.dialog?.modelPicker && (event.key === "ArrowDown" || event.key === "ArrowUp")
    if ((!arrow && (event.key !== "Enter" || event.repeat)) || event.isComposing) return
    event.preventDefault()
    const seq = state.dialog?.seq
    const query = $("dlg-filter").value
    const pending = filterTimer !== undefined || !!filterRequest
    if (pending) {
      await (filterTimer !== undefined ? applyFilter() : filterRequest)
      if (state.dialog?.seq !== seq || state.dialog?.filter !== query || $("dlg-filter").value !== query) return
    }
    const options = state.dialog?.options
    if (!options?.length) return
    if (arrow) {
      const current = state.dialog
      const index = (modelCursorIndex(current) + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length
      mirroredModelCursor = { seq, filter:current.filter, value:options[index].value, category:options[index].category }
      const rows = [...$("dlg-list").querySelectorAll(".dlg-row")]
      rows.forEach((row, i) => row.classList.toggle("sel", i === index))
      rows[index]?.scrollIntoView({ block:"nearest" })
      return
    }
    const value = state.dialog.modelPicker ? options[modelCursorIndex(state.dialog)].value :
      pending ? options[0].value : state.dialog.selected ?? options[0].value
    void dialogAct("select", { value })
  }
  document.addEventListener("keydown", (event) => {
    if (term.open) return
    if ((event.ctrlKey || event.metaKey) && ["k", "p"].includes(event.key.toLowerCase())) {
      event.preventDefault()
      $("settings").classList.add("hidden")
      void openCommands()
    }
    // Esc closes the palette, else the dialog drawn here (in the terminal view the keys go to the program itself). What
    // it closes it marks as handled: only an Esc that closed nothing interrupts the chat.
    if (event.key === "Escape" && !event.defaultPrevented) {
      if (!$("cmds").classList.contains("hidden")) {
        event.preventDefault()
        $("cmds").classList.add("hidden")
      } else if (!$("settings").classList.contains("hidden")) {
        event.preventDefault()
        $("settings").classList.add("hidden")
      } else if (state.dialog && $("terminal").classList.contains("hidden")) {
        event.preventDefault()
        void dialogAct("close")
      } else if (narrow() && (!$("app").classList.contains("left-hidden") || !$("app").classList.contains("right-hidden"))) {
        event.preventDefault()
        $("scrim").click()
      }
    }
  })
  document.documentElement.classList.toggle("light", localStorage.getItem("acode.web.theme") !== "dark")
  $("setup-tools").onclick = () => void runCommandId("tools.setup")
  $("setup-prompt-hint").onclick = () => void runCommandId("tools.recommended")
  $("start-box").onclick = () => void runCommandId("boxes.manage")
  $("provider-login-hint").onclick = () => void runCommandId("auth.login")
  $("new-chat").onclick = async () => {
    if (narrow()) layout("right", true)
    state.composingNew = true
    activate(undefined)
    state.tab = undefined
    render()
    $("input").focus()
  }
  $("search").oninput = renderSessions
  $("record-hint").onclick = async () => {
    try {
      if (!state.active) {
        const made=await post("web/new",{model:$("model").value,agent:state.newAgent})
        state.composingNew=false
        activate(made.key,true)
      }
      await post(`tabs/${state.active}/send`,{text:"/grok"})
      await refreshTab()
    } catch (error) { toast(error.message) }
  }
  $("send").onclick = () => void sendMessage()
  $("record-voice").onclick = () => void toggleRecording()
  $("record-voice").oncontextmenu = event => {
    event.preventDefault()
    openRecordingSettings()
  }
  $("record-settings").onclick = openRecordingSettings
  window.addEventListener("pagehide", clearVoiceDrafts)
  const input = $("input")
  // "/" at the start: the terminal's slash commands, as suggestions (a click, or Tab, puts one in).
  const slashBox = document.createElement("div")
  slashBox.className = "slash-box hidden"
  $("composer-wrap").prepend(slashBox)
  const showSlash = async () => {
    const text = input.value
    if (voiceDraft || !/^\/[^\s]*$/.test(text)) return slashBox.classList.add("hidden")
    const key = state.active
    const commands = await loadCommands()
    if (voiceDraft || key !== state.active || text !== input.value) return
    const query = text.slice(1).toLowerCase()
    const hits = commands.filter((item) => item.slash && item.slash.toLowerCase().includes(query)).sort((a, b) => (b.slash.toLowerCase().startsWith(query) ? 1 : 0) - (a.slash.toLowerCase().startsWith(query) ? 1 : 0)).slice(0, 8)
    slashBox.innerHTML = hits.map((item) => `<div class="dlg-row" data-slash="${escape(item.slash)}"><b>/${escape(item.slash)}</b><span class="desc">${escape(item.title)}</span></div>`).join("")
    slashBox.classList.toggle("hidden", !hits.length)
    for (const row of slashBox.querySelectorAll(".dlg-row"))
      row.onclick = () => {
        input.value = `/${row.dataset.slash}`
        slashBox.classList.add("hidden")
        void sendMessage()
      }
  }
  input.oninput = () => {
    autosize()
    if (state.tab?.status === "running") renderSend()
    void showSlash()
  }
  input.onkeydown = (event) => {
    if (event.key === "ArrowDown" && !input.value && !event.isComposing && !event.ctrlKey && !event.shiftKey &&
        !event.metaKey && !event.altKey && !state.dialog && state.tab?.tasks?.some(t => t.worker)) {
      event.preventDefault()
      $("first-worker").click()
      return
    }
    if (event.key === "Tab" && !slashBox.classList.contains("hidden")) {
      event.preventDefault()
      const first = slashBox.querySelector(".dlg-row")
      if (first) input.value = `/${first.dataset.slash}`
      return
    }
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) slashBox.classList.add("hidden")
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      void sendMessage()
    }
  }
  input.onpaste = (event) => {
    const files = transferFiles(event.clipboardData)
    if (files.length) {
      event.preventDefault()
      void addFiles(files)
    }
  }
  wireAttachmentDrop(document, $("composer-wrap"), addFiles, message => toast(message))
  $("attach").onchange = (event) => {
    const files = Array.from(event.target.files ?? [])
    event.target.value = ""
    void addFiles(files)
  }
  $("mode").onchange = (event) => (state.active ? void post("web/agent", { key: state.active, agent: event.target.value }).then(refreshTab) : (state.newAgent = event.target.value))
  const refreshModels = $("refresh-models")
  refreshModels.onclick = async () => {
    refreshModels.disabled = true
    refreshModels.textContent = "…"
    try {
      const { local, unavailable } = await post("web/refresh-models")
      await refreshBoot()
      renderComposer()
      toast(`Models refreshed · ${local} local` + (unavailable ? ` · ${unavailable} unavailable connections` : ""))
    } catch (error) { toast(error.message) }
    finally { refreshModels.disabled = false; refreshModels.textContent = "↻" }
  }
  const findModel = document.createElement("button")
  findModel.type = "button"
  findModel.className = "chip"
  findModel.textContent = "Find"
  findModel.title = "Find a model by name, provider or ID"
  findModel.setAttribute("aria-label", "Find model")
  findModel.onclick = openModelBrowser
  refreshModels.before(findModel)
  $("model").onchange = event => void setComposerModel(event.target.value)
  $("effort").onchange = (event) => state.active && void post("web/effort", { key: state.active, effort: event.target.value }).then(refreshTab)
  $("stop").onclick = () => state.active && void post(`tabs/${state.active}/interrupt`)
  $("restart").onclick = () => state.active && void post("web/restart", { key: state.active }).then(() => toast("Engine restarting…"))
  $("close-tab").onclick = () => state.active && void closeTab(state.active)
  $("open-terminal").onclick = () => void openTerminal()
  $("close-terminal").onclick = closeTerminal
  const screen = $("screen")
  screen.onkeydown = screenKey
  screen.onmousedown = (event) => screenMouse("down", event)
  screen.onmouseup = (event) => screenMouse("up", event)
  let lastMove = 0
  screen.onmousemove = (event) => {
    if (Date.now() - lastMove < 40) return
    lastMove = Date.now()
    screenMouse(event.buttons ? "drag" : "move", event)
  }
  screen.oncontextmenu = (event) => event.preventDefault()
  screen.onwheel = (event) => {
    event.preventDefault()
    screenMouse("scroll", event)
  }
  screen.onpaste = (event) => {
    event.preventDefault()
    void post("web/key", { text: event.clipboardData.getData("text") })
  }
  $("open-settings").onclick = $("user-button").onclick = openSettings
  $("close-settings").onclick = () => $("settings").classList.add("hidden")
  $("add-user").onclick = () => {
    const name = $("new-user").value.trim()
    if (name) void switchUser(name, true)
  }
  for (const [button,command] of [["reset-options","settings.reset"],["reset-user","settings.factory"]]) {
    $(button).onclick = () => {
      $("settings").classList.add("hidden")
      void runCommandId(command)
    }
  }
  const manageBox = async action => {
    if (!localBoxes() || $("make-box").disabled) return
    const register = action === "register"
    const dir = $(register ? "box-existing" : "box-dir").value.trim()
    const name = $("box-name").value.trim()
    if (register ? !dir : !name) {
      $("box-out").textContent = register ? "Enter the existing box folder." : "Enter a box name."
      return
    }
    $("make-box").disabled = $("register-box").disabled = true
    try {
      const result = await post("web/box", register ? {action,dir} : {action,name,dir})
      $("box-out").textContent = (register ? "Registered " : "Created ") + result.dir
      $(register ? "box-register-form" : "box-create-form").reset()
      await renderBoxes()
    } catch (error) { $("box-out").textContent = error.message }
    finally { $("make-box").disabled = $("register-box").disabled = false }
  }
  $("box-create-form").onsubmit = event => { event.preventDefault(); void manageBox("create") }
  $("box-register-form").onsubmit = event => { event.preventDefault(); void manageBox("register") }
  $("sign-out").onclick = async () => {
    if (!confirm("Sign this device out?")) return
    await post("remote/logout").catch(() => {})
    localStorage.removeItem(REMOTE_KEY)
    sessionStorage.removeItem(REMOTE_KEY)
    location.reload()
  }
  // Stay in this tab so a session-only login keeps its original lifetime.
  $("open-desktop").onclick = () => location.assign("phone/")
  $("quit").onclick = () => confirm("Quit Clanker-Code?") && void post("web/quit").then(() => window.close())
  document.addEventListener("keydown", (event) => {
    if (term.open) return
    const numbered = event.shiftKey && /^Digit[1-9]$/.test(event.code)
    const step = event.shiftKey ? 0 : event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0
    if (event.ctrlKey && !event.altKey && !event.metaKey && (numbered || step) &&
        !event.defaultPrevented && !event.isComposing && !state.dialog &&
        !document.querySelector("dialog[open],.overlay:not(.hidden)") && !$("input").disabled) {
      const tabs = state.boot?.tabs ?? []
      let index
      if (numbered) index = Number(event.code.at(-1)) - 1
      else {
        const current = tabs.findIndex(tab => tab.key === state.active)
        if (tabs.length < 2 || current < 0) return
        index = (current + step + tabs.length) % tabs.length
      }
      const tab = tabs[index]
      if (!tab) return
      event.preventDefault()
      void selectTab(tab.key).then(()=>{if (state.active===tab.key) $("input").focus()})
    } else if (event.ctrlKey && event.key === "b") {
      event.preventDefault()
      toggleSidebar("right")
    } else if (event.ctrlKey && event.key === ".") {
      event.preventDefault()
      toggleSidebar("left")
    } else if (event.ctrlKey && event.key === "`") {
      event.preventDefault()
      void openTerminal()
    } else if (event.key === "Escape" && !event.defaultPrevented && state.tab?.status === "running") void post(`tabs/${state.active}/interrupt`)
  })
}

/**
 * Server-sent events read with fetch (not EventSource), so the key goes in a header and never into an address.
 * Reconnects by itself (Clanker-Code restarting, sleep, a network blip).
 */
function eventStream(path, on) {
  let first = true
  const run = async () => {
    for (;;) {
      try {
        const response = await fetch(path, { headers: { authorization: `Bearer ${token}` }, cache: "no-store" })
        if (response.status === 401) {
          const data = await response.json().catch(() => ({}))
          return signedOut(data.kicked || data.error)
        }
        if (response.ok && response.body) {
          on.open?.(first)
          first = false
          const reader = response.body.getReader()
          const decoder = new TextDecoder()
          let buffer = ""
          for (;;) {
            const { value, done } = await reader.read()
            if (done) break
            buffer += decoder.decode(value, { stream: true }).replace(/\r/g, "")
            let end
            while ((end = buffer.indexOf("\n\n")) >= 0) {
              const block = buffer.slice(0, end)
              buffer = buffer.slice(end + 2)
              let name = "message"
              let data = ""
              for (const line of block.split("\n")) {
                if (line.startsWith("event:")) name = line.slice(6).trim()
                else if (line.startsWith("data:")) data += line.slice(5).trim()
              }
              if (!data && name === "message") continue
              let value = {}
              try {
                value = data ? JSON.parse(data) : {}
              } catch {}
              on[name]?.(value)
            }
          }
        }
      } catch {}
      await new Promise((resolve) => setTimeout(resolve, 3000))
    }
  }
  void run()
}

function listen() {
  const timers = {}
  // Keep updating during continuous streams, with at most one fetch per kind
  // in flight and one more scheduled if events arrived while waiting.
  const later = (name, fn) => {
    if (timers[name]) {
      timers[name].again = true
      return
    }
    const task = timers[name] = {}
    setTimeout(async () => {
      task.again = false
      try { await fn() } catch {} finally {
        delete timers[name]
        if (task.again) later(name, fn)
      }
    }, 120)
  }
  eventStream("api/events", {
    usage: data => {
      if (data.key !== state.active) return
      requestLimits()
    },
    tab: (data) => !document.hidden && data.key === state.active && later("tab", refreshTab),
    tabs: () => !document.hidden && later("tabs", async () => {
      const current = state.active
      await refreshBoot()
      if (current !== state.active) await refreshTab()
      else render()
    }),
    dialog: () => later("dialog", refreshDialog),
    // Signed out on the server, or another device took the single account.
    kicked: (data) => signedOut(data.reason),
    bye: () => toast("Clanker-Code stopped its remote server", 6000),
    // Each (re)connection: whatever changed meanwhile is fetched (nothing is sent again for an idle chat).
    open: (first) => {
      if (first) return
      void refreshBoot()
        .then(() => refreshTab())
        .then(render)
        .then(() => refreshDialog())
        .catch(() => {})
    },
  })
  // Limits and costs change without chat events too.
  // (the open chat too: its control rows have times in them.)
  const syncVisible = () => {
    if (!document.hidden) void refreshBoot().then(refreshTab).catch(() => {})
  }
  setInterval(syncVisible, 15000)
  document.addEventListener("visibilitychange", syncVisible)
}

async function main() {
  wire()
  try {
    await claimKey()
    if (tokenKind === "web" && onThisComputer) installDwell()
    // Not the launcher's page: a device of a Remote server (signed in already, or now).
    if (tokenKind !== "web") {
      await loadInfo()
      if (!token) await showLogin()
      showRemoteBadge()
      $("remote-section").classList.remove("hidden")
      $("remote-who").textContent = `${info.name} · ${info.folder}`
    }
    await refreshBoot()
    const handoff = sessionStorage.getItem("acode.phone.view")
    sessionStorage.removeItem("acode.phone.view")
    let target
    try { if (handoff) target = JSON.parse(handoff) } catch {}
    const view = !target && restoreView()
    if (target?.key && state.boot.tabs.some(tab => tab.key === target.key)) {
      if (target.key !== state.active) {
        activate(target.key)
        await refreshBoot()
      }
    } else if (target) {
      toast("The selected phone tab has closed")
      target = undefined
    }
    listen()
    await refreshTab()
    if (view) {
      const chat = $("chat")
      chat.scrollTop = chat.scrollHeight - chat.clientHeight - view.bottom
    }
    if (target?.panel === "controls") layout("left", false)
    const panels = {harness:"harness.settings", studio:"preferences.studio", styles:"preferences.styles", workerProfiles:"workers.profiles",
      preferences:"preferences.list", direction:"preferences.direction"}
    if (target && Object.hasOwn(panels,target.panel) && state.active === target.key) await runCommandId(panels[target.panel])
    else await refreshDialog()
    void refreshSessions()
  } catch (error) {
    $("messages").innerHTML = `<div class="msg-notice error">${escape(error.message)}</div>`
  }
  if (!state.dialog && !narrow()) $("input").focus()
}
void main()
