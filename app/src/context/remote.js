import { mcpSidebar } from "./mcp-sidebar.js"
import { CLANKER_ENGINE, providerModel, canonicalEngine } from "./identity.js"
import { clankerEnv } from "./environment.js"
import { attachmentLimits, safeAttachmentName } from "../../phone/attachments.js"
import { clankerToolId, formatClankerTool, formatToolName, isClankerToolLabel } from "../../phone/tool-names.js"
import { lanInterfaces } from "./lan.js"
import { discardVoiceNote, storeVoicePCM } from "./voicenote.js"
import { audioMessage } from "./voiceprompt.js"
import { transcriptionSettings } from "./recording.js"
import { decodeVoicePCM, messageWav, voicePreview } from "./voiceweb.js"
import { setupMissing } from "./setup-tools"
import { providerAlert } from "./provideralerts.js"
import { connectionRevision, providerConnections, providerLoginNeeded } from "./provider-login"
import { localRecordCommand, privateExhibit, remoteNotice } from "./localrecord.js"
import { latestPlan } from "./current-plan.js"
import { serverSnapshot, serverAction } from "./server-web.js"
import { sidebarChoice } from "./setupchoices.js"
import { mainProfile, idleWorkerSeats, workerDisplayPolicy } from "./workerprofiles.js"
import { imageAvailable, openChatImage } from "./originalimage.js"
import { hasRenderedFileLink, openLinkedFile, withRemoteLinkInput } from "./filelinks.js"
import { claudeAvailable } from "./claudesdk"
import { currentClaudeModels, modelOrder } from "./modelpicker"
import { transcriptParts } from "./transcriptparts"
import { recordedDuration, recordedTime } from "./transcript-time.js"
import { createRemoteView, followupSnapshot, transcriptWindow, screenReader, taskSnapshot, workflowTasks } from "./remoteview.js"
import { waitingPrompt, changeQueuedPrompt } from "./promptqueue.js"
import { followupNotes, followupModes } from "./followups"
import { currentFollowupMode, queueOrganized, queueTogether, setFollowupMode, setQueueOrganized, setQueueTogether } from "./queueconfig"
import { execFileSync, spawn, spawnSync } from "node:child_process"
import { createHash, randomBytes, X509Certificate } from "node:crypto"
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import http from "node:http"
import https from "node:https"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { readAttachment } from "./attachments"
import { config, configRevision, saveConfig } from "./config"
import { log } from "./log"
import { liveBuild, replacingEngine } from "./live"
import { dataDir, stateDir } from "./paths"
import { findBinary, openCommand } from "./platform"
// tabs before session: tabs.js has to load first (it imports session.js, which reaches back to it).
import { active as activeTab, focusTab, newSession, tabs } from "./tabs"
import { displayQuota, indexedChildren } from "./codexusage"
import { isWorker, taskEntries, taskOutput } from "./tasklist"
import { codexChildKey, workerTranscript } from "./codexworkers"
import { accessEngine, accessEngineName, accessFor, setAccess } from "./access"
import { modelVariants } from "./variants"
import { isSolInstant } from "./solinstant"
import { controlRows } from "./controls"
import { repoControl } from "./repo-control.js"
import { catalog } from "./catalog"
import { historyId, historyPeers, readUsageHistory } from "./usagehistory"
import { answerHistory, portableAppearance } from "./historysync.js"
import { allCommands, runCommand } from "./keymap"
import { dialog as dialogStack, dialogMirror, mirrorAct } from "../ui/dialog"
import { createEffect, createRoot, createSignal } from "solid-js"
import { limits as planLimits, liveWindow as planWindow, onSessionEvent, orchestrator } from "./session"
import { machine, vc, whisperPython, speak, voice } from "./voice"
import { announceSpeaker, speakerProfile, speakerSlots, speakerState } from "./companion.js"
import { gameLines } from "../../phone/workflowworld.js"
import { beginSpeech, wavLevels, needsSpeechLevels } from "./speechmotion.js"
import * as auth from "./remoteauth"

// ---------------------------------------------------------------------------
// The Remote server: control this Clanker-Code window from another device (a browser, a phone, `clanker connect` in
// another computer's terminal). Every window runs its own server on its own port (the first free one from the
// configured port up). It serves the web app (web/) at "/", the old phone app (phone/, for its remote desktop) at
// "/phone/", and the API: /api/remote/* (sign-in, the window's screen, raw input), /api/web/* and /api/tabs/* (the
// chats). Devices sign in (src/context/remoteauth.js) and use a token; the window shows who is connected.
// The same request handling also serves clanker-web's local web server (127.0.0.1, the launcher's own token).
// ---------------------------------------------------------------------------

const appDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "phone")
const uploadDir = path.join(stateDir, "phone-uploads")
const DEFAULT_PORT = 7787
const PORT_TRIES = 50
let version
const clankerVersion = () => (version ??= (() => {
  try {
    return JSON.parse(readFileSync(path.join(appDir, "..", "package.json"), "utf8")).version
  } catch {
    return undefined
  }
})())

// The old "phone" settings become the Remote server's, once (config.phone is left as it was, for older versions).
let migrated = false
function migratePhone() {
  if (migrated) return
  migrated = true
  if (config.remote || !config.phone) return
  const old = config.phone
  config.remote = {
    enabled: !!old.enabled,
    host: old.host ?? "lan",
    port: Number(old.port) || DEFAULT_PORT,
    ...(old.tls ? { tls: old.tls } : {}),
    ...(old.address ? { address: old.address } : {}),
    ...(old.files === false ? { files: false } : {}),
    ...(old.desktop === false ? { desktop: false } : {}),
  }
  saveConfig()
}

export function remoteSettings() {
  migratePhone()
  const own = config.remote ?? {}
  const host = own.host ?? "lan"
  return {
    enabled: !!own.enabled,
    host,
    port: Number(own.port) || DEFAULT_PORT,
    address: own.address,
    // https unless the server is for this computer only.
    tls: own.tls ?? (host === "localhost" ? "off" : "self-signed"),
    auth: auth.authMode(),
    users: auth.authUsers(),
    single: auth.singleAccount(),
    devices: auth.listDevices(),
    background: !!own.background,
    files: own.files !== false,
    // Remote desktop (screen, sound, mouse, keys) for phone/: on unless switched off; KDE still asks once at the PC.
    desktop: own.desktop !== false,
  }
}

export function setRemoteSetting(key, value) {
  migratePhone()
  // Users and the single account live in the auth store (shared by every window), not in config.json.
  if (key === "users") return void auth.setRemoteUsers((value ?? []).map((item) => (typeof item === "string" ? item : item?.name)))
  if (key === "single" || key === "devices") return
  config.remote = { ...(config.remote ?? {}), [key]: value }
  saveConfig()
}

export const remoteDevices = () => auth.listDevices()
export const revokeDevice = (id) => auth.revokeDevice(id)
export const revokeAllDevices = () => auth.revokeAll()
export const setRemoteUsers = (names) => auth.setRemoteUsers(names)
export const resetRemoteUserPassword = (name) => auth.resetRemoteUserPassword(name)
export const setSinglePassword = (user, password) => auth.setSinglePassword(user, password)

export const lanChoices = () => lanInterfaces(os.networkInterfaces())
export function lanAddress() {
  return lanChoices()[0]?.address ?? "127.0.0.1"
}

function bindHost(host) {
  if (host === "lan") return lanAddress()
  if (host === "all") return "0.0.0.0"
  if (host === "localhost") return "127.0.0.1"
  return host
}

const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"])
const urlHost = (host) => (host.includes(":") && !host.startsWith("[") ? `[${host}]` : host)

/** The addresses the server is reached at (the running port, else the configured one). */
function serverUrls() {
  const s = remoteSettings()
  const scheme = s.tls === "off" ? "http" : "https"
  const port = serverPort ?? s.port
  const at = (host) => `${scheme}://${urlHost(host)}:${port}/`
  const list = []
  if (s.address) list.push({ label: "Public address", url: at(s.address) })
  if (s.host === "lan" || s.host === "all") list.push({ label: "Local network", url: at(lanAddress()) })
  else if (s.host !== "localhost") list.push({ label: "Address", url: at(s.host) })
  if (s.host === "all" || s.host === "localhost" || LOOPBACK.has(s.host)) list.push({ label: "This computer", url: at("127.0.0.1") })
  return list
}

/** The address other devices open (the public one when set, else the local network's). */
const mainUrl = () => serverUrls()[0]?.url ?? `http://127.0.0.1:${serverPort ?? remoteSettings().port}/`

function qrText(text) {
  const qrencode = findBinary("qrencode")
  if (!qrencode) return undefined
  try {
    return execFileSync(qrencode, ["-t", "UTF8", "-m", "1", text], { encoding: "utf8" })
  } catch {
    return undefined
  }
}

/** The pairing code (a new one with `renew`), the link that carries it and that link as a QR code in text. */
export function remotePairing(renew = false) {
  const { code, expires } = auth.pairingCode(renew)
  // The code is the one secret allowed in a link: short-lived, single use, and after "#" (never sent to a server).
  const url = `${mainUrl()}phone/#pair=${code}`
  return { code, expires, url, qr: qrText(url) }
}

/** "users" / "single": the page with the login filled in (the single account's, or the given user's). */
export function remoteLoginQr(user) {
  const name = user ?? (auth.authMode() === "single" ? auth.singleAccount()?.user : undefined)
  const url = `${mainUrl()}phone/${name ? `#user=${encodeURIComponent(name)}` : ""}`
  return { url, qr: qrText(url) }
}

/** A self-signed certificate for https (made once with openssl, shared by every window). */
function selfSigned() {
  const cert = path.join(stateDir, "phone-cert.pem")
  const key = path.join(stateDir, "phone-key.pem")
  if (!existsSync(cert) || !existsSync(key)) {
    const openssl = findBinary("openssl")
    if (!openssl) throw new Error("openssl is needed for a self-signed certificate")
    mkdirSync(stateDir, { recursive: true })
    // Two windows starting together must not write two halves of different certificates.
    const lock = path.join(stateDir, "phone-cert.lock")
    let held = false
    try {
      mkdirSync(lock)
      held = true
    } catch {}
    if (held) {
      try {
        const names = new Set(["IP:127.0.0.1", "DNS:localhost"])
        for (const host of [remoteSettings().address, lanAddress()]) if (host) names.add(/^[\d.]+$|:/.test(host) ? `IP:${host}` : `DNS:${host}`)
        const tmpCert = `${cert}.${process.pid}`
        const tmpKey = `${key}.${process.pid}`
        execFileSync(openssl, ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "3650", "-subj", "/CN=Clanker-Code", "-addext", `subjectAltName=${[...names].join(",")}`, "-keyout", tmpKey, "-out", tmpCert], { stdio: "ignore" })
        renameSync(tmpKey, key)
        renameSync(tmpCert, cert)
      } finally {
        rmdirSync(lock)
      }
    } else {
      // Another window is making it: wait for it.
      for (let i = 0; i < 100 && !(existsSync(cert) && existsSync(key)); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100)
    }
  }
  return { cert: readFileSync(cert), key: readFileSync(key) }
}

// ---------------------------------------------------------------------------
// What the phone sees: tabs and a plain copy of their chats
// ---------------------------------------------------------------------------

function tabSummary(session) {
  const s = session.store
  const agent = session.currentAgent()
  return {
    key: session.key,
    gameLimit: orchestrator(s.engine).maxAtOnce,
    transcriptDetail: sidebarChoice(config, s.sessionID, "transcriptDetail"),
    mode: agent.id === "fullauto" && s.automaticMode || agent.name, profile: mainProfile(config, s.sessionID),
    title: s.title ?? "New session",
    model: session.modelLabel?.() ?? s.model,
    engine: s.engine ?? "claude",
    status: s.status,
    paused: s.pause ? { until: s.pause.until, reason: s.pause.reason } : undefined,
    permissions: s.permissions.length,
    unseen: s.unseen,
  }
}

const toolTitle = (part) => {
  const input = part.input ?? {}
  return String(input.command ?? input.file_path ?? input.pattern ?? input.url ?? input.description ?? input.query ?? formatToolName(part.title) ?? input.subagent_type ?? "").split("\n")[0].slice(0, 160)
}

function remoteTool(part, limit) {
  const live = part.status === "running" || part.status === "pending"
  const output = part.error ?? part.output ?? ""
  const tail = live || part.outputTruncated || part.status === "error"
  const builtIn = clankerToolId(part)
  return {
    type: "tool", id: part.id, name: part.name, status: part.status, title: toolTitle(part),
    label: builtIn ? formatClankerTool(builtIn) : undefined,
    progress: live ? formatToolName(part.childTitle) : undefined, count: part.children,
    exit: part.result?.exitCode, worker: !!part.background || ["Task", "Agent"].includes(part.name),
    output: tail ? output.slice(-limit) : output.slice(0, limit),
    truncated: !!part.outputTruncated || output.length > limit,
  }
}

const permissionTitle = (item) => formatToolName(
  [item.tool, item.title, item.displayName].find(isClankerToolLabel) ?? item.title ?? item.displayName ?? item.tool,
)

// Activity rows are abbreviated. Approval must show the entire command and directory.
const permissionDetail = item => item.previewServer
  ? item.input.description + "\n" + item.input.command
  : toolTitle({ input:item.input })

function visiblePart(part, session) {
  return part.type === "text" || part.type === "tool" || part.type === "compaction" ||
    (part.type === "reasoning" && sidebarChoice(config, session.store.sessionID, "thinking") !== "hide")
}

function remoteThought(part, limit, session) {
  const done = part.end !== undefined
  const text = part.text.length <= limit ? part.text : done ? part.text.slice(0, limit) + "…" : "…" + part.text.slice(-limit)
  return { type: "reasoning", expanded: sidebarChoice(config, session.store.sessionID, "thinkingExpanded") ?? undefined, id: part.id, reasoningTokens: part.reasoningTokens, text, done, ms: recordedDuration(part), at: recordedTime(part.start) ?? recordedTime(part.end) }
}

function attachmentLinks(message,phone=false) {
  migratePhone()
  const files=config.remote?.files!==false
  const previews=files && config.attachmentPreviews!==false && message.id!=null
  return (message.attachments ?? []).map(item=>({
    name:item.name,kind:item.kind,
    ...(phone ? {size:item.size,path:files && item.kind!=="image" ? item.path : undefined} : {}),
    ...(imageAvailable(item,previews) ? {image:true} : {}),
  }))
}

function phoneToolFile(file) {
  if (typeof file !== "string" || config.remote?.files === false) return
  if (config.attachmentPreviews === false && /\.(png|jpe?g|gif|webp)$/i.test(file)) return
  return file
}

function queueFields(message, session) {
  const waiting = !session.store.child && waitingPrompt(message)
  const delivery = waiting ? session.waitingDelivery(message.id) : undefined
  const revision = waiting ? message.queueRevision ?? 0 : undefined
  return {
    queued: !!message.queued, unsent: !!message.unsent,
    promptPaused: waiting && message.followup === "paused" || undefined,
    followup: message.followup === "paused" ? followupNotes.paused : session.store.pause && message.unsent && !message.followup ? "Paused · waiting for Resume"
      : message.solo ? "Next · separate turn" : followupNotes[message.followup],
    canRelease: waiting && ["scheduled","hold"].includes(message.followup) || undefined,
    mergeRevision: message.followup === "paused" ? undefined : revision,
    sendRevision: message.solo ? undefined : revision,
    retryRevision: message.solo ? revision : undefined,
    retryAvailable: waiting && message.solo ? !!delivery?.retry : undefined,
    queueReason: waiting && message.followup !== "paused" ? delivery?.blocked ?? (message.solo ? delivery?.reason ?? message.queueReason : undefined) : undefined,
  }
}

function recentMessages(session, limit) {
  const s = session.store
  const waiting = signatureTimer ? viewFor(s).queue().waiting : session.waitingItems()
  return transcriptWindow(s.messages, limit, waiting)
}

function plainMessages(session) {
  return recentMessages(session, 200).map((message) => {
    if (message.type === "user")
      return {
        type: "user",
        id: message.id,
        time: recordedTime(message.time),
        text: message.text, ...queueFields(message, session),
        attachments: attachmentLinks(message,true),
      }
    if (message.type === "assistant")
      return {
        type: "assistant",
        id: message.id,
        model: message.model,
        done: message.end !== undefined,
        time: recordedTime(message.end) ?? recordedTime(message.start),
        ms: recordedDuration(message),
        error: message.error,
        parts: transcriptParts(message)
          .filter(part => visiblePart(part, session))
          .map(part => {
            if (part.type === "compaction") return { type: "compaction", id: part.id, text: part.text }
            if (part.type === "text") return { type: "text", text: part.text, id: part.id, progress: part.progress }
            if (part.type === "reasoning") return remoteThought(part, 600, session)
            return { ...remoteTool(part, 600), file: phoneToolFile(part.input?.file_path) }
          }),
      }
    if (message.type === "notice") return remoteNotice(message)
    if (message.type === "shell") return { type: "notice", id: message.id, text: `$ ${message.command}\n${(message.output ?? "").slice(-600)}`, variant: "info" }
    return { type: "notice", id: message.id, text: "" }
  })
}

function workflowResponse(session, url, response) {
  const store = session?.store
  const expected = url.searchParams.get("session")
  if (!store || (expected && expected !== store.sessionID))
    return json(response, 404, { error: "This conversation is no longer available" })
  return json(response, 200, { tasks: workflowTasks(taskEntries(store, indexedChildren(store))) })
}

function workerResponse(session, url, response) {
  const s = session?.store
  const entry = s && taskEntries(s, indexedChildren(s)).find((row) => row.key === url.searchParams.get("key"))
  if (!entry) return json(response, 404, { error: "This work is no longer available" })
  const summary = {
    title: entry.title, detail: entry.detail, running: entry.running, failed: entry.failed,
    ...(isWorker(entry) && { worker:true, harness:entry.harness, model:entry.model, variant:entry.variant }),
  }
  if (!entry.part) {
    const { command, output } = taskOutput(s, entry)
    const text = String(output ?? "")
    return json(response, 200, {
      ...summary,
      command: command && String(command), output: text.slice(-32000), truncated: text.length > 32000, messages: [],
    })
  }
  let messages = s.children[entry.part]
  if (!messages?.length && s.engine === "codex" && entry.part.startsWith("acp:")) {
    const row = indexedChildren(s).find((row) => codexChildKey(row.id) === codexChildKey(entry.part))
    if (row) messages = workerTranscript(row)
  }
  const parent = session.findToolPart(entry.part) ?? s.logParts?.[entry.part]
  return json(response, 200, {
    ...summary,
    saved: !!entry.indexed && !entry.end && !entry.running,
    output: !messages?.length ? String(parent?.error ?? parent?.output ?? "").slice(-32000) : undefined,
    messages: webMessages(session, messages ?? []),
  })
}

function tabActivity(session) {
  const s = session.store
  const claude = !s.engine && !s.model?.includes("/")
  return {
    ...tabSummary(session), sessionId: s.sessionID, modelValue: s.model, ready: s.ready,
    context: s.context, quota: webQuota(s), ...webActivity(session),
    limits: claude ? planHistoryWindows() : {},
  }
}

function tabDetail(session) {
  return {
    ...tabActivity(session),
    providerAlert: providerAlert(),
    messages: plainMessages(session),
    permissions: session.store.permissions.map((item) => ({ id: item.id, tool: item.tool, suppressOnce: item.suppressOnce, suppressAlways: item.suppressAlways, title: permissionTitle(item), detail: permissionDetail(item) })),
  }
}

/** Files a phone may download from a tab: its attachments and the files its tools wrote, edited or read. */
function allowedFiles(session) {
  const files = new Set()
  for (const message of session.store.messages) {
    if (message.type === "user") for (const item of message.attachments ?? []) if (item.path) files.add(item.path)
    if (message.type === "assistant")
      for (const part of message.parts) if (part.type === "tool" && part.input?.file_path) files.add(path.resolve(session.store.cwd, part.input.file_path))
  }
  return files
}

// ---------------------------------------------------------------------------
// The server
// ---------------------------------------------------------------------------

let server
let serverPort
let serverError
let fingerprint = null
// Bound to this computer only: then the Host header must name this computer too (see handle()).
let serverLoopback = false
// Open event streams (SSE), of the Remote server and of clanker-web's local server alike.
let streams = new Set()
let signatureTimer
const signatures = new Map()

// -- Who is connected (shown in the window: device, user, address, since when, last input) -------------------------

const remoteClients = new Map()
const listeners = new Set()
const [state, setState] = createSignal({ running: false, port: undefined, urls: [], clients: [], error: undefined, tls: null, screen: undefined })

/** The Remote server as the window shows it: { running, port, urls: [{label, url}], clients: [{id, name, user, ip, since, lastInput}], error, tls, screen }. */
export const remoteState = state

const clientView = (client) => ({ id: client.id, name: client.name, user: client.user, ip: client.ip, since: client.since, lastInput: client.lastInput })

function publish() {
  setState({
    running: !!server,
    port: serverPort,
    urls: server ? serverUrls() : [],
    clients: [...remoteClients.values()].map(clientView),
    error: serverError,
    tls: server ? fingerprint : null,
    screen: source?.kind,
  })
}

/** The app hears connects, disconnects, input from a device and failed sign-ins: fn({ type, client }). Returns an unsubscribe. */
export function onRemoteEvent(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function emit(type, client) {
  for (const fn of listeners)
    try {
      fn({ type, client: clientView(client) })
    } catch (error) {
      log("remote event listener", error)
    }
}

/** A request from a signed-in device: it is (still) connected. */
function seen(device, ip) {
  const now = Date.now()
  let client = remoteClients.get(device.id)
  if (!client) {
    client = { id: device.id, name: device.name, user: device.user, ip, since: now, lastInput: undefined, lastSeen: now, streams: 0, announced: 0, logged: 0 }
    remoteClients.set(device.id, client)
    log("remote: connected", JSON.stringify(device.name), device.user, ip)
    emit("connect", client)
    clientsChanged()
  }
  client.ip = ip
  client.lastSeen = now
  return client
}

function dropClient(client, why = "") {
  if (!remoteClients.delete(client.id)) return
  clearTimeout(client.trailing)
  log("remote: disconnected", JSON.stringify(client.name), client.user, client.ip, why)
  emit("disconnect", client)
  clientsChanged()
}

function clientsChanged() {
  publish()
  broadcast("clients", { count: remoteClients.size })
}

/** A device typed, clicked or sent something: the window marks it (the notice at most once a second per device). */
function touchInput(client) {
  if (!client) return
  const now = Date.now()
  client.lastInput = now
  if (now - client.logged > 60_000) {
    client.logged = now
    log("remote: input from", JSON.stringify(client.name), client.user, client.ip)
  }
  if (now - client.announced >= 1000) {
    client.announced = now
    emit("input", client)
    publish()
  } else if (!client.trailing)
    client.trailing = setTimeout(() => {
      client.trailing = undefined
      publish()
    }, 1000)
}

// Devices with no open event stream and no request for a while are gone; devices revoked in another window too.
let sweepTimer

// "Local network": the address the server was bound to is gone (a new DHCP lease, another network), or there was none
// yet when it started (a background start before the network was up fell back to 127.0.0.1): bind again. Runs from a
// start until the server is stopped on purpose, so a bind that failed is tried again at the next change.
let boundHost
let addressTimer
let rebinding = false
function watchAddress() {
  clearInterval(addressTimer)
  addressTimer = setInterval(() => {
    if (rebinding || !boundHost || remoteSettings().host !== "lan") return
    const now = lanAddress()
    if (now === boundHost) return
    rebinding = true
    log("remote server: the local network address changed from", boundHost, "to", now)
    startRemoteServer()
      .catch((error) => log("remote server rebind", String(error?.message ?? error)))
      .finally(() => (rebinding = false))
  }, 10_000)
  addressTimer.unref?.()
}
function sweep() {
  const now = Date.now()
  for (const client of remoteClients.values()) {
    if (!auth.deviceAlive(client.id)) {
      kick([client.id], "This device was signed out on the server")
      continue
    }
    if (!client.streams && now - client.lastSeen > 20_000) dropClient(client, "(idle)")
  }
}

/** End a device's live connections, telling it why (revoked, taken over by a new sign-in). */
function kick(ids, reason) {
  const line = `event: kicked\ndata: ${JSON.stringify({ reason })}\n\n`
  for (const stream of [...streams])
    if (stream.device && ids.includes(stream.device)) {
      stream.response.write(line)
      stream.response.end()
      streams.delete(stream)
    }
  for (const id of ids) {
    const client = remoteClients.get(id)
    if (client) dropClient(client, `(${reason})`)
  }
  for (const viewer of desktop.viewers) if (viewer.device && ids.includes(viewer.device)) viewer.close(1008)
}
auth.onKick(kick)

// -- The window's screen (registered by src/index.jsx; clanker-web's memory renderer registers itself) -----------------

let source

/**
 * The screen remote devices see and type into: { kind: "terminal"|"headless", capture(), input(buffer), resize?(cols, rows) }.
 * capture() → { cols, rows, cursor: [x, y], lines: [{ spans: [{ text, fg, bg, attributes }] }] }. The last call wins.
 */
export function setRemoteScreen(next) {
  source = next && typeof next.capture === "function" ? next : undefined
  // Devices may be watching already (a window registers its screen after the server started).
  clearInterval(screenTimer)
  screenTimer = undefined
  watchScreen()
  publish()
}

const readScreen = screenReader()
const captureFrame = () => readScreen(source)

// While a device watches the screen: "screen" events when it changed, at most 25 a second.
let screenTimer
function watchScreen() {
  const watching = [...streams].some((stream) => stream.screen)
  if (!watching || !source) {
    clearInterval(screenTimer)
    screenTimer = undefined
    return
  }
  if (screenTimer) return
  let last, retryAt = 0
  screenTimer = setInterval(() => {
    if (Date.now() < retryAt) return
    try {
      const frame = captureFrame()
      if (frame && frame.id !== last) {
        last = frame.id
        const line = `event: screen\ndata: ${JSON.stringify({ id: frame.id })}\n\n`
        for (const stream of streams) if (stream.screen) stream.response.write(line)
      }
    } catch (error) {
      log("remote screen", error)
      // A transient renderer error must not strand remote viewers.
      retryAt = Date.now() + 1000
      last = undefined
    }
  }, 40)
}

// The web page's terminal view sends named keys and mouse clicks; a terminal window takes them as the bytes a
// terminal would send (clanker-web's memory renderer has its own mock input for them).
const CSI_KEYS = { ARROW_UP: "A", ARROW_DOWN: "B", ARROW_RIGHT: "C", ARROW_LEFT: "D", HOME: "H", END: "F" }
const TILDE_KEYS = { DELETE: 3, INSERT: 2, F5: 15, F6: 17, F7: 18, F8: 19, F9: 20, F10: 21, F11: 23, F12: 24 }
const SS3_KEYS = { F1: "P", F2: "Q", F3: "R", F4: "S" }
function keyBytes(body) {
  if (typeof body.text === "string" && body.text) {
    const text = body.text.replace(/\r?\n/g, "\r")
    // More than one character is a paste.
    return [...body.text].length > 1 ? `\x1b[200~${body.text}\x1b[201~` : text
  }
  const key = String(body.key ?? "")
  const mod = 1 + (body.shift ? 1 : 0) + (body.alt ? 2 : 0) + (body.ctrl ? 4 : 0)
  const alt = body.alt ? "\x1b" : ""
  if (key === "RETURN") return `${alt}\r`
  if (key === "BACKSPACE") return `${alt}${body.ctrl ? "\x08" : "\x7f"}`
  if (key === "TAB") return body.shift ? "\x1b[Z" : `${alt}\t`
  if (key === "ESCAPE") return "\x1b"
  if (CSI_KEYS[key]) return mod > 1 ? `\x1b[1;${mod}${CSI_KEYS[key]}` : `\x1b[${CSI_KEYS[key]}`
  if (TILDE_KEYS[key]) return mod > 1 ? `\x1b[${TILDE_KEYS[key]};${mod}~` : `\x1b[${TILDE_KEYS[key]}~`
  if (SS3_KEYS[key]) return mod > 1 ? `\x1b[1;${mod}${SS3_KEYS[key]}` : `\x1bO${SS3_KEYS[key]}`
  if (key.startsWith("\x1b")) return key
  if ([...key].length === 1) {
    if (body.ctrl && /^[a-z@[\\\]^_ ]$/i.test(key)) return `${alt}${String.fromCharCode(key === " " ? 0 : key.toUpperCase().charCodeAt(0) & 0x1f)}`
    return `${alt}${key}`
  }
  return ""
}
function mouseBytes(body, x, y) {
  const button = Number(body.button) || 0
  if (body.type === "scroll") return `\x1b[<${body.direction === "up" ? 64 : 65};${x + 1};${y + 1}M`
  if (body.type === "move") return `\x1b[<35;${x + 1};${y + 1}M`
  if (body.type === "drag") return `\x1b[<${32 + button};${x + 1};${y + 1}M`
  return `\x1b[<${button};${x + 1};${y + 1}${body.type === "up" ? "m" : "M"}`
}
function inject(bytes) {
  if (!bytes || !source?.input) return false
  withRemoteLinkInput(() => source.input(Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes, "utf8")))
  return true
}

// -- HTTP -----------------------------------------------------------------------------------------------------------

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".png": "image/png", ".json": "application/json" }
const FILE_MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".webp": "image/webp", ".pdf": "application/pdf", ".mp4": "video/mp4", ".webm": "video/webm", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8", ".json": "application/json" }
const KB = 1024
const MB = 1024 * 1024

function json(response, status, body) {
  response.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" })
  response.end(JSON.stringify(body))
}

function readBody(request, limit = 60 * MB) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    request.on("data", (chunk) => {
      size += chunk.length
      if (size > limit) {
        const error = new Error("too large")
        error.status = 413
        reject(error)
        request.destroy()
      } else chunks.push(chunk)
    })
    request.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {})
      } catch (error) {
        error.status = 400
        reject(error)
      }
    })
    request.on("error", reject)
  })
}

const findSession = (key) => tabs().find((session) => session.key === key)
/** Makes the tab the page is showing the app's focused one (a command, a slash command or a setting acts on that). */
const focusSession = (session) => {
  if (session && activeTab() !== session) focusTab(session)
}

async function saveUploads(list) {
  if (list==null || (Array.isArray(list) && !list.length)) return []
  const bad = status => { throw Object.assign(new Error("Invalid attachment"),{status}) }
  if (!Array.isArray(list) || list.length>attachmentLimits.count) bad(400)
  let total=0
  const uploads=list.map(item=>{
    if (typeof item?.data!=="string" || typeof item.name!=="string") bad(400)
    if (item.data.length>Math.ceil(attachmentLimits.file/3)*4) bad(413)
    const bytes=Buffer.from(item.data,"base64")
    if (bytes.length>attachmentLimits.file || (total+=bytes.length)>attachmentLimits.total) bad(413)
    if (bytes.toString("base64")!==item.data) bad(400)
    const name=safeAttachmentName(item.name)
    return {name,bytes}
  })
  const out=[]
  mkdirSync(uploadDir,{recursive:true,mode:0o700})
  const dir=path.join(uploadDir,randomBytes(16).toString("hex"))
  mkdirSync(dir,{mode:0o700})
  try {
    for (const [index,{name,bytes}] of uploads.entries()) {
      // Separate subdirectories preserve both the extension and the display
      // name even when several drops share one basename or timestamp.
      const sub=path.join(dir,String(index))
      mkdirSync(sub,{mode:0o700})
      const file=path.join(sub,name)
      writeFileSync(file,bytes,{flag:"wx",mode:0o600})
      out.push(await readAttachment(file))
    }
    return out
  } catch(error) {
    rmSync(dir,{recursive:true,force:true})
    throw error
  }
}

async function handleApi(request, response, url, who) {
  const parts = url.pathname.split("/").filter(Boolean) // api, …
  if (request.method === "GET" && parts[1] === "history") {
    try { return json(response, 200, await readUsageHistory(Object.fromEntries(url.searchParams))) }
    catch { return json(response, 503, { error: "Local usage history is unavailable" }) }
  }
  if (request.method === "GET" && parts[1] === "state")
    return json(response, 200, {
      host: os.hostname(),
      version: clankerVersion(),
      files: remoteSettings().files,
      tabs: tabs().map(tabSummary),
      desktop: { available: !!DESKTOP_HELPER && remoteSettings().desktop, secure: remoteSettings().tls !== "off" },
    })
  if (parts[1] === "desktop") {
    if (!remoteSettings().desktop) return json(response, 403, { error: "Remote desktop is switched off on the PC (Remote server settings)" })
    return desktopApi(request, response, url, parts)
  }
  if (request.method === "GET" && parts[1] === "events") return events(request, response, who, false)
  if (parts[1] === "tabs" && parts[2]) {
    const session = findSession(parts[2])
    if (!session) return json(response, 404, { error: "no such tab" })
    if (request.method === "GET" && parts[3] === "activity") return json(response, 200, tabActivity(session))
    if (request.method === "GET" && parts[3] === "workflow") return workflowResponse(session, url, response)
    if (request.method === "GET" && parts[3] === "worker") return workerResponse(session, url, response)
    if (request.method === "GET" && !parts[3]) return json(response, 200, tabDetail(session))
    if (request.method !== "POST") return json(response, 405, { error: "method" })
    const conversation = session.store.sessionID
    const body = await readBody(request)
    switch (parts[3]) {
      case "queue": {
        if (body.action === "sendNow" || body.action === "retryCurrent") {
          if (typeof body.id !== "string" || !Number.isSafeInteger(body.revision) ||
              body.sessionId !== session.store.sessionID || findSession(parts[2]) !== session)
            return json(response, 409, { error: "The queue has changed. Check this conversation." })
          const currentOnly = body.action === "retryCurrent"
          const result = session.sendWaiting(body.id, body.revision, currentOnly)
          if (!result) {
            const delivery = session.waitingDelivery(body.id)
            return json(response, 409, { error: (currentOnly ? delivery?.reason : delivery?.blocked) ??
              "The queue changed. Check this conversation." })
          }
          broadcast("tab", { key: session.key })
          return json(response, 200, { ok: true, result })
        }
        if (["edit", "remove", "schedule", "releasePrompt", "move", "pause", "resume"].includes(body.action)) {
          const apply = () => changeQueuedPrompt(session, body)
          if (findSession(parts[2]) !== session || conversation !== session.store.sessionID ||
              !(who.local ? apply() : withRemoteLinkInput(apply)))
            return json(response, 409, {error:"Prompt changed or action unavailable. Check the queue and delivery rules."})
          broadcast("tab", { key: session.key })
          return json(response, 200, {ok:true})
        }
        if (body.action === "mergeSelected" || body.action === "mergeAll") {
          if (body.sessionId !== session.store.sessionID || findSession(parts[2]) !== session ||
              !session.mergeWaiting(body.items, body.action === "mergeAll"))
            return json(response,409,{error:"The queue changed or these prompts have different delivery rules or cross a command. Select matching prompts."})
          broadcast("tab", { key: session.key })
          return json(response,200,{ok:true})
        }
        if (session.store.engine !== "codex") return json(response, 400, { error: "Select a Codex session first." })
        if (Object.hasOwn(body, "together") || Object.hasOwn(body, "organized")) {
          const key = Object.hasOwn(body, "organized") ? "organized" : "together"
          if (typeof body[key] !== "boolean" || Object.keys(body).length !== 1)
            return json(response, 400, { error: "Choose Yes or No separately from the follow-up mode." })
          if (key === "organized") setQueueOrganized(session.store, body.organized)
          else setQueueTogether(session.store, body.together)
          broadcast("tab", { key: session.key })
          return json(response, 200, { ok: true, queueTogether: queueTogether(session.store), queueOrganized: queueOrganized(session.store) })
        }
        if (body.action === "release") {
          const released = session.queueHeld()
          if (!released) return json(response, 409, { error: "No held messages ready. Resume the session or wait for it to connect." })
          return json(response, 200, { ok: true, released })
        }
        if (!followupModes.some(mode => mode.value === body.mode)) return json(response, 400, { error: "Unknown queue mode" })
        if (body.mode === "steer" && !session.store.canSteer)
          return json(response, 409, { error: "This Codex adapter does not support mid-turn messages." })
        const change = setFollowupMode(body.mode, session)
        broadcast("tab", { key: session.key })
        return json(response, 200, { ok: true, ...change })
      }
      case "send": {
        if (body.voicePCM !== undefined) {
          if (!who.local || !request.headers.authorization) return json(response,403,{error:"Local desktop access required"})
          const direct = body.voiceMode === "audio"
          const text = typeof body.text === "string" ? body.text.trim() : ""
          const pcm = decodeVoicePCM(body.voicePCM)
          if (!pcm || !direct && !text || text.startsWith("/") ||
              body.voiceMode !== undefined && !["audio","transcript"].includes(body.voiceMode))
            return json(response,400,{error:"Check the recording and prompt."})
          const matches = () => body.voiceModel && body.voiceModel === session.store.model &&
            ["audio","file"].includes(body.voiceTransport) && body.voiceTransport === session.audioTransport?.()
          if (direct && !matches()) return json(response,409,{error:"The audio target changed. Review the recording and model."})
          const attachments = await saveUploads(body.attachments)
          if (findSession(parts[2]) !== session || conversation !== session.store.sessionID || session.disposed)
            return json(response,409,{error:"Chat changed. Review the voice message before sending."})
          if (direct && !matches()) return json(response,409,{error:"The audio target changed during upload. Review the recording and model."})
          const note = storeVoicePCM(pcm)
          if (direct) Object.assign(note,{mode:"audio",model:body.voiceModel,transport:body.voiceTransport})
          try { session.send(text || audioMessage, {manual:true, attachments, voiceNotes:[note]}) }
          catch (error) { discardVoiceNote(note.file); throw error }
          return json(response,200,{ok:true})
        }
        if (localRecordCommand(body.text)) {
          session.send(body.text, {manual:true})
          return json(response, 200, {ok:true})
        }
        const attachments = await saveUploads(body.attachments)
        const text = String(body.text ?? "").trim() || (attachments.length ? "See the attached files." : "")
        if (!text) return json(response, 400, { error: "empty" })
        // "/schedules", "/models"…: the terminal's own command (its dialog opens in the page), not a message.
        const command = !attachments.length && slashCommand(text)
        if (command) {
          if (command.id === "auth.login" && (!who.local || !request.headers.authorization))
            return json(response, 403, { error: "Use the local app to manage provider logins." })
          focusSession(session)
          if (who.local) runCommand(command.id)
          else withRemoteLinkInput(() => runCommand(command.id))
          return json(response, 200, { ok: true, command: command.id })
        }
        session.send(text, { manual: true, attachments })
        return json(response, 200, { ok: true })
      }
      case "interrupt":
        await session.interrupt()
        return json(response, 200, { ok: true })
      case "pause":
        session.pause(body.minutes ? Date.now() + Number(body.minutes) * 60_000 : undefined)
        return json(response, 200, { ok: true })
      case "resume":
        session.resume()
        return json(response, 200, { ok: true })
      case "permission":
        session.replyPermission(String(body.id), body.decision === "always" ? "always" : body.decision === "reject" ? "reject" : "once")
        return json(response, 200, { ok: true })
    }
    return json(response, 404, { error: "unknown action" })
  }
  if (request.method === "POST" && parts[1] === "new") {
    const body = await readBody(request)
    const session = await newSession()
    const attachments = await saveUploads(body.attachments)
    if (String(body.text ?? "").trim()) session.send(String(body.text), { manual: true, attachments })
    return json(response, 200, { key: session.key })
  }
  if (request.method === "GET" && parts[1] === "file") {
    if (url.searchParams.has("voice")) {
      if (!who.local || !request.headers.authorization) return json(response,403,{error:"Local desktop access required"})
      const tab = findSession(url.searchParams.get("tab"))
      const audio = messageWav(tab?.store.messages, url.searchParams.get("voice"), url.searchParams.get("index"))
      if (!audio) return json(response,404,{error:"Voice message unavailable"})
      response.writeHead(200,{"content-type":"audio/wav","content-length":audio.length,"cache-control":"private, no-store"})
      return response.end(audio)
    }
    if (!remoteSettings().files) return json(response, 403, { error: "file downloads are off in Clanker-Code (Remote server settings)" })
    const session = findSession(url.searchParams.get("tab") ?? "")
    if (url.searchParams.has("image")) {
      const image=session && await openChatImage(session.store.messages,url.searchParams,config.attachmentPreviews!==false)
      if (!image) return json(response,404,{error:"Image unavailable"})
      response.writeHead(200,{"content-type":image.type,"content-length":image.size,"cache-control":"private, no-store"})
      const stream=image.handle.createReadStream()
      response.once("close",()=>stream.destroy())
      return stream.on("error",()=>response.destroy()).pipe(response)
    }
    const file = path.resolve(session?.store.cwd ?? process.cwd(),url.searchParams.get("path") ?? "")
    if (!session || !allowedFiles(session).has(file) || !existsSync(file) || !statSync(file).isFile()) return json(response, 404, { error: "not a file of this chat" })
    response.writeHead(200, {
      "content-type": FILE_MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream",
      "content-length": statSync(file).size,
      "content-disposition": `${url.searchParams.get("download") ? "attachment" : "inline"}; filename="${path.basename(file).replace(/[^\x20-\x7e]|"/g, "_")}"; filename*=UTF-8''${encodeURIComponent(path.basename(file))}`,
    })
    return createReadStream(file).on("error", () => response.destroy()).pipe(response)
  }
  return json(response, 404, { error: "unknown" })
}

/**
 * Server-sent events: "tabs" when the tab list changes, "tab" with a key when that chat changed, "dialog", "clients"
 * {count}, "kicked" {reason}, "bye"; with `screen` also "screen" {id} when the window's screen changed.
 */
function events(request, response, who, screen, terminalOnly = false) {
  response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive", "x-accel-buffering": "no" })
  response.write("retry: 3000\n\n")
  const stream = { response, terminalOnly, device: who.device?.id, local: who.local, remote: who.mode === "remote", screen }
  streams.add(stream)
  const client = who.client
  if (client) client.streams++
  // A comment now and then keeps proxies from closing a quiet stream and finds dead ones.
  const ping = setInterval(() => response.write(":\n\n"), 25_000)
  request.on("close", () => {
    clearInterval(ping)
    streams.delete(stream)
    if (client) {
      client.streams = Math.max(0, client.streams - 1)
      client.lastSeen = Date.now()
      // Gone (or reloading): it isn't typing any more; it is dropped after a short grace if it doesn't come back.
      if (!client.streams && client.lastInput) {
        client.lastInput = undefined
        publish()
      }
    }
    if (![...streams].some(item => !item.terminalOnly)) {
      clearInterval(signatureTimer)
      signatureTimer = undefined
      signatures.clear()
      dropViews(new Set())
    }
    watchScreen()
  })
  // Cheap change detection: a signature per tab, compared a few times a second while a page listens.
  if (!terminalOnly && !signatureTimer) signatureTimer = setInterval(checkChanges, 600)
  watchScreen()
  return undefined
}

function broadcast(event, data) {
  const line = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
  for (const stream of streams) {
    if (stream.terminalOnly && ["tabs", "tab", "usage", "dialog"].includes(event)) continue
    stream.response.write(line)
  }
}

const views = new Map()
function viewFor(store) {
  if (!views.has(store)) views.set(store, createRemoteView(store, indexedChildren))
  return views.get(store)
}

function dropViews(active) {
  for (const [store, view] of views) if (!active.has(store)) {
    view.dispose()
    views.delete(store)
  }
}

const quotaSignatures = new WeakMap()
function checkChanges() {
  const list = tabs()
  dropViews(new Set(list.map(session => session.store)))
  const keys = new Set(list.map(session => session.key))
  for (const key of signatures.keys()) if (key !== "tabs" && !keys.has(key)) signatures.delete(key)
  const listSig = String(setupMissing()) + JSON.stringify(list.map(session => [session.key, session.store.title, session.store.model,
    session.currentAgent().id, session.store.status, session.store.pause?.until, session.store.pause?.reason, session.store.permissions.length]))
  if (signatures.get("tabs") !== listSig) {
    signatures.set("tabs", listSig)
    broadcast("tabs", {})
  }
  for (const session of list) {
    // A provider correction can arrive even when this tab is idle. Invalidate
    // only the small usage snapshot, without retransmitting the transcript.
    const s = session.store
    const meters = s.engine ? s.quota : s.model?.startsWith("opencode-go/") ? Object.values(catalog.go ?? {})
      : s.model?.includes("/") ? [] : [planLimits.fiveHour, planLimits.week, ...(planLimits.scoped ?? [])]
    const stamp = (meters ?? []).map(w => [w?.meterId, w?.utilization, w?.resetsAt, w?.hit].join("/")).join("|")
    if (quotaSignatures.get(session) !== stamp) {
      quotaSignatures.set(session, stamp)
      broadcast("usage", { key: session.key })
    }
    const messages = session.store.messages
    // A held or steered message can sit below a still-streaming reply.
    const last = messages.findLast((message) => message.type === "assistant")
    const lastPart = last?.type === "assistant" ? last.parts.at(-1) : undefined
    const grows = lastPart?.type === "text" || lastPart?.type === "reasoning" ? (lastPart.text?.length ?? 0) : (lastPart?.status ?? "")
    const flags = viewFor(s).queue().signature
    // The control rows (schedules, resume, stop, switches, access) change without any message.
    let controls = ""
    try {
      controls = JSON.stringify([repoControl(s.cwd||process.cwd()),controlRows(session.store, phoneServerState()).map(({ color, ...row }) => row)])
    } catch {}
    const sig = `${config.thinking}:${config.thinkingExpanded}:${sidebarChoice(config, session.store.sessionID, "transcriptDetail")}:${session.store.activityRevision}:${speakerSlots(s.sessionID)?JSON.stringify(speakerState(s.sessionID)):""}:${controls}:${Object.keys(session.store.tasks ?? {}).join(",")}:${messages.length}:${last?.type === "assistant" ? last.parts.length : 0}:${grows}:${last?.error ?? ""}:${flags}:${session.store.status}:${session.store.permissions.length}:${!!session.store.pause}`
    const previous = signatures.get(session.key)
    const tail = messages.at(-1)
    const fields = [sig, configRevision(), setupMissing(), providerAlert()?.until, viewFor(s).workRevision(), viewFor(s).transcriptRevision(), s.sessionID, s.ready, s.fatal, s.model, s.modelId, s.effort, s.nativeEffort, s.mode, session.currentAgent().id, s.automaticMode, mainProfile(config, s.sessionID), s.pause?.until,
      s.pause?.reason, last?.id, last?.end, lastPart?.text, lastPart?.output, tail?.id, tail?.text, tail?.output, tail?.running,
      s.permissions[0]?.id, s.canSteer, s.engine === "codex" && queueTogether(s), s.engine === "codex" && queueOrganized(s)]
    if (!previous || fields.some((value, i) => value !== previous[i])) {
      signatures.set(session.key, fields)
      broadcast("tab", { key: session.key })
    }
  }
}

const tokenOf = (request, url) => (request.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || url.searchParams.get("t") || ""

/** GET /api/remote/info: what a client shows before signing in (no secrets). */
function remoteInfo() {
  const folder = process.cwd()
  const home = os.homedir()
  return {
    // Pairing identifier accepted by installed terminal clients.
    app: "agent-code", product: "Clanker-Code",
    version: clankerVersion(),
    name: os.hostname(),
    window: clankerEnv("BOX_DIR") ? "box" : "clanker",
    folder: folder === home || folder.startsWith(`${home}${path.sep}`) ? `~${folder.slice(home.length)}` : folder,
    auth: auth.authMode(),
    tls: fingerprint,
    screen: source?.kind ?? (webServer ? "headless" : "terminal"),
  }
}

async function remoteApi(request, response, url, parts, who, token) {
  const what = parts[2]
  if (what === "usage-sync") {
    const allowed = () => who.mode === "remote" && request.socket.encrypted && who.device?.id &&
      request.headers.authorization && auth.listDevices().some(d=>d.id===who.device.id && d.usageSync && d.remember && d.expires>Date.now())
    if (request.method !== "POST" || parts.length!==3 || !allowed()) return json(response,403,{error:"Usage sync needs a trusted device over HTTPS."})
    const body = await readBody(request,4*MB)
    if (!allowed()) return json(response,403,{error:"Device access changed."})
    if (body?.version===1 && body.appearance===true)
      return json(response,200,{machine:historyPeers().machine(),appearance:portableAppearance(config)})
    try { return json(response,200,answerHistory(historyPeers(),body)) }
    catch (error) {
      if (error instanceof RangeError) return json(response,400,{error:"Invalid usage page or computer."})
      log("Usage sync unavailable",error.code)
      return json(response,503,{error:"Local usage history unavailable."})
    }
  }
  if (request.method === "GET" && what === "screen") {
    const frame = captureFrame()
    if (!frame) return json(response, 503, { error: "this window's screen is not available" })
    return json(response, 200, Number(url.searchParams.get("have")) === frame.id ? { id: frame.id, same: true } : frame)
  }
  if (request.method === "GET" && what === "events") return events(request, response, who, url.searchParams.get("screen") !== "0", url.searchParams.get("view") === "terminal")
  if (request.method === "GET" && what === "me") return json(response, 200, { user: who.device?.user, device: who.device?.name, local: !!who.local })
  if (request.method !== "POST") return json(response, 404, { error: "unknown" })
  if (what === "logout") {
    if (who.device) auth.logout(token)
    return json(response, 200, { ok: true })
  }
  if (what === "input") {
    const body = await readBody(request, 2 * MB)
    const bytes = Buffer.from(String(body.data ?? ""), "base64")
    if (!source?.input) return json(response, 503, { error: "this window takes no input" })
    if (bytes.length) {
      touchInput(who.client)
      inject(bytes)
    }
    return json(response, 200, { ok: true })
  }
  if (what === "resize") {
    const body = await readBody(request, 4 * KB)
    const now = captureFrame()
    // Only a headless window follows the device's size; a terminal window keeps its own.
    if (source?.kind === "headless" && source.resize) {
      const cols = Math.max(40, Math.min(400, Number(body.cols) | 0))
      const rows = Math.max(12, Math.min(150, Number(body.rows) | 0))
      source.resize(cols, rows)
      return json(response, 200, { resized: true, cols, rows })
    }
    return json(response, 200, { resized: false, cols: now?.cols, rows: now?.rows })
  }
  return json(response, 404, { error: "unknown" })
}

// POSTs that are a device doing something in the window (the window marks the device's last input).
const INPUT_WEB = new Set(["key", "mouse", "command", "dialog", "new", "open", "close", "model", "effort", "agent", "restart", "setting", "user", "box", "quit"])
const isInput = (parts) => parts[1] === "tabs" || parts[1] === "new" || (parts[1] === "web" && INPUT_WEB.has(parts[2]))

// Security headers on everything: no framing, no type guessing, no referrer (the address may carry a pairing code).
const SECURITY_HEADERS = { "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "no-referrer", "content-security-policy": "frame-ancestors 'none'" }

const localHostHeader = (request) => {
  const host = String(request.headers.host ?? "").replace(/:\d+$/, "").toLowerCase()
  return !host || ["127.0.0.1", "localhost", "[::1]"].includes(host)
}

/** One handler for both servers: mode "remote" (the Remote server) or "web" (clanker-web's own, on 127.0.0.1). */
async function handle(request, response, mode) {
  const url = new URL(request.url ?? "/", "http://clanker")
  const ip = request.socket.remoteAddress ?? ""
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) response.setHeader(name, value)
  // DNS rebinding: a page on another site whose name points at 127.0.0.1 would send its own Host. Only for servers
  // on this computer alone; a server for the network is reached by whatever name or address the devices use.
  if ((mode === "web" || serverLoopback) && !localHostHeader(request)) {
    response.writeHead(403)
    return response.end()
  }
  try {
    // The phone app lives under /phone/ and asks for "api/…" relative to it.
    if (url.pathname.startsWith("/phone/api/")) url.pathname = url.pathname.slice("/phone".length)
    if (url.pathname.startsWith("/api/")) {
      if (request.method === "GET") return await route(request, response, url, mode, ip)
      activeWrites++
      try { return await route(request, response, url, mode, ip) }
      finally {
        activeWrites--
        lastWrite = Date.now()
      }
    }
    if (url.pathname === "/phone") {
      response.writeHead(301, { location: "/phone/" })
      return response.end()
    }
    // The web app (or the phone app): static files, no secrets in them.
    const phone = url.pathname.startsWith("/phone/")
    let root = phone ? appDir : webDir
    const rest = phone ? url.pathname.slice("/phone".length) : url.pathname
    const name = rest === "/" ? "index.html" : path.normalize(decodeURIComponent(rest)).replace(/^[/\\]+/, "")
    if (!phone && ["app.js", "style.css", "icon.svg", "index.html"].includes(name) &&
      existsSync(path.join(builtWebDir, name))) root = builtWebDir
    const file = path.join(root, name)
    if (!file.startsWith(root + path.sep) || !existsSync(file) || !statSync(file).isFile() || name === "launch.mjs") {
      response.writeHead(404)
      return response.end()
    }
    response.writeHead(200, { "content-type": MIME[path.extname(file)] ?? "application/octet-stream", "cache-control": "no-cache" })
    createReadStream(file).on("error", () => response.destroy()).pipe(response)
  } catch (error) {
    // Only readBody's own errors carry an HTTP status (others may have a `status` of their own, e.g. a native -13,
    // which writeHead refused with a RangeError that left the request unanswered).
    if (error?.status === 400 || error?.status === 413) return void (!response.headersSent && json(response, error.status, { error: error.status === 413 ? "too large" : "bad request" }))
    log(`${mode} server error`, error)
    if (!response.headersSent) json(response, 500, { error: String(error?.message ?? error) })
  }
}

async function route(request, response, url, mode, ip) {
  const parts = url.pathname.split("/").filter(Boolean)
  // Before signing in: what the server is, and the sign-in itself.
  if (parts[1] === "remote" && parts[2] === "info" && request.method === "GET") return json(response, 200, remoteInfo())
  if (parts[1] === "remote" && parts[2] === "login" && request.method === "POST") {
    const body = await readBody(request, 16 * KB)
    const result = await auth.login(body, ip)
    if (result.status === 401) {
      const client = { id: undefined, name: String(body?.device ?? "").slice(0, 60), user: String(body?.user ?? "").slice(0, 60), ip, since: Date.now() }
      log("remote: failed sign-in", body?.mode, JSON.stringify(client.user), ip)
      emit("login-failed", client)
    } else if (result.status === 200) log("remote: signed in", JSON.stringify(result.device.name), result.device.user, ip)
    if (result.status === 429) response.setHeader("retry-after", String(result.body.retryAfter))
    return json(response, result.status, result.body)
  }
  if (mode === "web" && url.pathname === "/api/web/claim" && request.method === "POST") {
    // The address the browser opens carries a one-time code (visible to other users in the process list), never
    // the key: the first page that shows it gets the key, and the code is spent.
    const body = await readBody(request, 4 * KB)
    if (!webCode || !auth.safeEqual(String(body.code ?? ""), webCode)) return json(response, 403, { error: "this link was used already: start clanker-web again" })
    webCode = undefined
    return json(response, 200, { token: webToken })
  }
  // Everything else needs a token: a signed-in device's, or (clanker-web's own server) the launcher's.
  const wait = auth.blockedFor(ip, "token")
  if (wait) {
    response.setHeader("retry-after", String(wait))
    return json(response, 429, { error: "too many wrong tokens: wait a few minutes", retryAfter: wait })
  }
  const token = tokenOf(request, url)
  const who = { mode }
  if (mode === "web" && webToken && auth.safeEqual(token, webToken)) who.local = true
  else {
    const device = auth.checkToken(token)
    if (device) {
      who.device = device
      who.client = seen(device, ip)
    }
  }
  if (!who.local && !who.device) {
    auth.failed(ip, "token")
    const reason = auth.revokedReason(token)
    return json(response, 401, { error: reason ?? "sign in again (this device's key is wrong or was revoked)", kicked: reason })
  }
  auth.clearFailures(ip, "token")
  if (parts[1] === "remote") return remoteApi(request, response, url, parts, who, token)
  if (request.method === "POST" && isInput(parts)) touchInput(who.client)
  if (parts[1] === "web") return await webApi(request, response, url, parts, who)
  return await handleApi(request, response, url, who)
}

const listen = (made, port, host) =>
  new Promise((resolve, reject) => {
    made.once("error", reject)
    made.listen(port, host, () => {
      made.off("error", reject)
      resolve()
    })
  })

/** Start (or restart) the Remote server with the current settings: the first free port from the configured one. */
let startGen = 0
export async function startRemoteServer() {
  stopRemoteServer(false)
  // Two starts at once (a quick off/on, a rebind): only the newest keeps its server; an older one closes its own.
  const gen = ++startGen
  listenToSessions()
  watchDialogs()
  const s = remoteSettings()
  serverError = undefined
  let tls
  try {
    tls = s.tls === "off" ? undefined : typeof s.tls === "object" && s.tls?.cert ? { cert: readFileSync(s.tls.cert), key: readFileSync(s.tls.key) } : selfSigned()
    fingerprint = tls ? new X509Certificate(tls.cert).fingerprint256 : null
  } catch (error) {
    serverError = `HTTPS: ${String(error?.message ?? error)}`
    publish()
    throw error
  }
  const host = bindHost(s.host)
  boundHost = host
  watchAddress()
  serverLoopback = LOOPBACK.has(host)
  for (let port = s.port; port < s.port + PORT_TRIES && port < 65536; port++) {
    const made = tls ? https.createServer(tls, (request, response) => void handle(request, response, "remote")) : http.createServer((request, response) => void handle(request, response, "remote"))
    // Slow clients can't hold connections open forever (event streams are responses, not affected).
    made.headersTimeout = 20_000
    made.requestTimeout = 10 * 60_000
    try {
      await listen(made, port, host)
      if (gen !== startGen || server) {
        made.close()
        return state()
      }
      server = made
      serverPort = port
      break
    } catch (error) {
      if (error?.code === "EADDRINUSE") continue
      serverError = String(error?.message ?? error)
      log("remote server failed", error)
      publish()
      throw error
    }
  }
  if (!server) {
    serverError = `no free port from ${s.port} to ${s.port + PORT_TRIES - 1}`
    publish()
    throw new Error(serverError)
  }
  server.on("upgrade", upgrade)
  server.on("error", (error) => log("remote server", error))
  server.on("tlsClientError", () => {})
  clearInterval(sweepTimer)
  sweepTimer = setInterval(sweep, 5000)
  sweepTimer.unref?.()
  publish()
  keepPairingFile()
  clearInterval(pairingTimer)
  pairingTimer = setInterval(keepPairingFile, 5000)
  pairingTimer.unref?.()
  log("remote server", serverUrls().map((item) => item.url).join(" "), fingerprint ? `tls ${fingerprint}` : "no tls", `auth ${auth.authMode()}`)
  return state()
}

/** Stop the Remote server: devices hear "bye" (clanker-web's own server and its page keep running). */
// A pairing code for windowless servers (background mode): every running server keeps a valid, unused code in
// <state>/remote-pairing/<pid>.json (readable by this user only); `clanker --pair` prints it. A used or expired code is
// replaced at once.
const pairingDir = path.join(stateDir, "remote-pairing")
const pairingFile = path.join(pairingDir, `${process.pid}.json`)
let pairingTimer
let pairingWritten = ""
function keepPairingFile() {
  if (!server || auth.authMode() !== "code") return dropPairingFile()
  const { code, expires } = auth.pairingCode(false)
  const body = JSON.stringify({ pid: process.pid, port: serverPort, urls: serverUrls().map((item) => item.url), code, expires, folder: process.cwd() })
  if (body === pairingWritten) return
  try {
    mkdirSync(pairingDir, { recursive: true, mode: 0o700 })
    writeFileSync(pairingFile, body, { mode: 0o600 })
    pairingWritten = body
  } catch (error) {
    log("pairing file", error)
  }
}
function dropPairingFile() {
  pairingWritten = ""
  rmSync(pairingFile, { force: true })
}

/** The pairing codes of this user's running servers (for `clanker --pair`): [{ pid, port, urls, code, expires, folder }]. */
export function runningPairings() {
  let names = []
  try {
    names = readdirSync(pairingDir)
  } catch {}
  const out = []
  for (const name of names) {
    try {
      const item = JSON.parse(readFileSync(path.join(pairingDir, name), "utf8"))
      process.kill(item.pid, 0)
      if (item.expires > Date.now()) out.push({ ...item, qr: qrText(item.urls?.[0] ? `${item.urls[0]}#pair=${item.code}` : "") })
    } catch {}
  }
  return out
}

export function stopRemoteServer(quiet = false) {
  // A start still waiting for its port gives up (it would bring the server back after this stop).
  startGen++
  clearInterval(addressTimer)
  addressTimer = undefined
  boundHost = undefined
  if (!server) return
  clearInterval(pairingTimer)
  pairingTimer = undefined
  dropPairingFile()
  stopDesktop(true)
  for (const stream of [...streams])
    if (stream.remote) {
      stream.response.write("event: bye\ndata: {}\n\n")
      stream.response.end()
      streams.delete(stream)
    }
  for (const client of [...remoteClients.values()]) dropClient(client, "(server stopped)")
  clearInterval(sweepTimer)
  sweepTimer = undefined
  watchScreen()
  server.close()
  server.closeAllConnections?.()
  server = undefined
  serverPort = undefined
  if (!quiet) log("remote server stopped")
  publish()
}

/** On Clanker-Code's start: run the server when it is switched on. */
export function autostartRemoteServer() {
  if (!remoteSettings().enabled) return
  startRemoteServer().catch((error) => log("remote server not started", String(error?.message ?? error)))
}

// -- The old phone names (the app's /phone dialog and sidebar row use them until they move to the Remote ones) ------

export function phoneSettings() {
  return { ...remoteSettings(), token: undefined }
}
export function setPhoneSetting(key, value) {
  if (key !== "token") setRemoteSetting(key, value)
}
/** The pairing code; `renew` signs every device out and makes a new code. */
export function phoneToken(renew = false) {
  if (renew) auth.revokeAll()
  return remotePairing(renew).code
}
export const phoneLink = () => remotePairing().url
export const phoneQr = () => remotePairing().qr
export function phoneServerState() {
  const now = state()
  return { running: now.running, clients: now.clients.length, port: now.port }
}
export const startPhoneServer = () => startRemoteServer().then(() => remotePairing().url)
export const stopPhoneServer = () => stopRemoteServer()
export const autostartPhoneServer = () => autostartRemoteServer()

// A tab asking for permission or finishing is worth a quick push to the devices (hooked when a server starts, so
// importing this module never touches the session registry while the modules are still loading).
let listening = false
function listenToSessions() {
  if (listening) return
  listening = true
  onSessionEvent((event) => {
    if (streams.size && (event.type === "attention" || event.type === "idle" || event.type === "voice")) broadcast("tab", { key: event.session.key, attention: event.type === "attention" })
  })
}

// The page hears when a dialog opens, changes or closes.
let watchingDialogs = false
function watchDialogs() {
  if (watchingDialogs) return
  watchingDialogs = true
  createRoot(() =>
    createEffect(() => {
      // Also when the top dialog is one the mirror can't read: it comes and goes without the mirror changing.
      dialogMirror()
      void dialogStack.top
      broadcast("dialog", {})
    }),
  )
}

// ---------------------------------------------------------------------------
// Remote desktop: the PC's screen and sound on the phone; the phone's touches, keys, microphone and voice typing on
// the PC. On demand: the helper (src/remote-desktop/desktop.py: portal session + GStreamer) starts when a phone
// opens the Desktop view and stops DESKTOP_IDLE_STOP after the last one leaves. Video and sound go to the phone over
// a WebSocket (/api/desktop/ws, same token as the rest of the API):
//   server → phone  binary [1][flags][pts u64][H.264 Annex B] video · [2][pts u64][Opus] sound · text: JSON events
//   phone → server  text: JSON commands ({cmd, id?}) · binary [1 Opus | 2 PCM s16 48 kHz mono][data]: microphone
// ---------------------------------------------------------------------------

const DESKTOP_HELPER = [path.join(appDir, "..", "src", "remote-desktop", "desktop.py")].find(existsSync)
const VOICE_SCRIPT = [path.join(appDir, "..", "voice", "clanker_voice.py")].find(existsSync)
const ONE_SCREEN_MARK = path.join(stateDir, "desktop-one-screen.json")
const DESKTOP_IDLE_STOP = 15_000
const TEST_DESKTOP = clankerEnv("DESKTOP_TEST") === "1"
const COMMANDS = new Set(["move", "rel", "button", "click", "scroll", "key", "combo", "text", "view", "quality", "keyframe", "audio", "mic", "desktops", "desktop", "windows", "activate", "apps", "launch", "files", "open", "oneScreen"])
const desktop = { proc: undefined, viewers: new Set(), stopTimer: undefined, buffer: Buffer.alloc(0), cache: {}, pending: new Map(), nextId: 1, icons: new Set(), quality: "", keyAsked: 0, whisper: undefined }

export function desktopState() {
  return { available: !!DESKTOP_HELPER, running: !!desktop.proc, viewers: desktop.viewers.size }
}

/** Start the helper with no phone yet, so screen sharing can be approved at the PC once (it stops a minute later). */
export function setupDesktop() {
  startDesktop()
  scheduleDesktopStop(60_000)
}

function helperSend(message) {
  try {
    desktop.proc?.stdin.write(`${JSON.stringify(message)}\n`)
  } catch (error) {
    log("desktop helper write", error)
  }
}

function startDesktop() {
  clearTimeout(desktop.stopTimer)
  desktop.stopTimer = undefined
  if (desktop.proc) return
  if (!DESKTOP_HELPER) throw new Error("src/remote-desktop/desktop.py is missing from this install")
  const proc = spawn(findBinary("python3") ?? "python3", [DESKTOP_HELPER, "--state", stateDir], { stdio: ["pipe", "pipe", "pipe"] })
  desktop.proc = proc
  desktop.buffer = Buffer.alloc(0)
  desktop.cache = {}
  desktop.quality = ""
  proc.stdout.on("data", onHelperData)
  proc.stderr.on("data", (chunk) => {
    // Input lines are noise in normal use; in test mode they are what shows the phone's touches arrived.
    for (const line of chunk.toString().split("\n")) if (line.trim() && (TEST_DESKTOP || !line.startsWith("[desktop] input"))) log("desktop", line.trim().slice(0, 400))
  })
  proc.stdin.on("error", () => {})
  proc.on("error", (error) => log("desktop helper", error))
  proc.on("exit", (code, sig) => {
    log("desktop helper ended", code, sig)
    if (desktop.proc !== proc) return
    desktop.proc = undefined
    stopWhisper()
    // A helper that was killed can't put the screens back itself.
    if (existsSync(ONE_SCREEN_MARK)) spawnSync(findBinary("python3") ?? "python3", [DESKTOP_HELPER, "--restore", "--state", stateDir], { stdio: "ignore", timeout: 20_000 })
    // Stopped on purpose while a phone (re)connected: start again for it.
    if (desktop.stopping && desktop.viewers.size) {
      desktop.stopping = false
      try {
        return startDesktop()
      } catch (error) {
        log("desktop restart", error)
      }
    }
    desktop.stopping = false
    for (const viewer of desktop.viewers) viewer.send(JSON.stringify({ type: "status", state: "stopped", text: "Screen sharing stopped on the PC" }))
  })
}

function scheduleDesktopStop(delay = DESKTOP_IDLE_STOP) {
  clearTimeout(desktop.stopTimer)
  desktop.stopTimer = setTimeout(() => {
    if (desktop.viewers.size) return
    stopDesktop()
  }, delay)
}

export function stopDesktop(now = false) {
  clearTimeout(desktop.stopTimer)
  desktop.stopTimer = undefined
  for (const viewer of desktop.viewers) if (now) viewer.close(1001)
  const proc = desktop.proc
  if (!proc) return
  desktop.stopping = !now
  helperSend({ cmd: "stop" })
  setTimeout(() => proc.exitCode === null && proc.kill("SIGTERM"), now ? 1500 : 4000)
}

process.on("exit", () => desktop.proc?.kill("SIGTERM"))

// "Everything on one screen" left on by a crash or a power loss: put the screens back when Clanker-Code starts.
setTimeout(() => {
  if (!desktop.proc && DESKTOP_HELPER && existsSync(ONE_SCREEN_MARK))
    spawn(findBinary("python3") ?? "python3", [DESKTOP_HELPER, "--restore", "--state", stateDir], { stdio: "ignore", detached: true }).unref()
}, 4000).unref?.()

function onHelperData(chunk) {
  let buffer = desktop.buffer.length ? Buffer.concat([desktop.buffer, chunk]) : chunk
  let at = 0
  while (buffer.length - at >= 5) {
    const length = buffer.readUInt32BE(at + 1)
    if (buffer[at] < 1 || buffer[at] > 3 || length > 32 * 1024 * 1024) {
      log("desktop helper output broken: restarting it", buffer[at], length)
      desktop.buffer = Buffer.alloc(0)
      desktop.proc?.kill("SIGTERM")
      return
    }
    if (buffer.length - at - 5 < length) break
    onHelperFrame(buffer[at], buffer.subarray(at + 5, at + 5 + length))
    at += 5 + length
  }
  desktop.buffer = at >= buffer.length ? Buffer.alloc(0) : at ? Buffer.from(buffer.subarray(at)) : buffer
}

const TYPE_VIDEO = Buffer.from([1])
const TYPE_AUDIO = Buffer.from([2])

function askKeyframe() {
  if (Date.now() - desktop.keyAsked < 500) return
  desktop.keyAsked = Date.now()
  helperSend({ cmd: "keyframe" })
}

function onHelperFrame(type, payload) {
  if (type === 1) {
    const key = (payload[0] & 1) === 1
    for (const viewer of desktop.viewers) {
      // A phone that can't keep up skips to the next keyframe instead of falling behind.
      if (viewer.socket.writableLength > 1_500_000) {
        viewer.needKey = true
        continue
      }
      if (viewer.needKey && !key) {
        askKeyframe()
        continue
      }
      viewer.needKey = false
      viewer.sendParts(2, TYPE_VIDEO, payload)
    }
    return
  }
  if (type === 2) {
    for (const viewer of desktop.viewers) if (viewer.socket.writableLength < 400_000) viewer.sendParts(2, TYPE_AUDIO, payload)
    return
  }
  if (type !== 3) return
  let message
  try {
    message = JSON.parse(payload.toString("utf8"))
  } catch {
    return
  }
  if (message.type === "reply") {
    const asked = desktop.pending.get(message.id)
    desktop.pending.delete(message.id)
    if (message.apps) for (const app of message.apps) if (app.icon) desktop.icons.add(app.icon)
    if (message.oneScreen !== undefined) {
      desktop.cache.oneScreen = { type: "oneScreen", on: message.oneScreen }
      for (const viewer of desktop.viewers) viewer.send(JSON.stringify(desktop.cache.oneScreen))
    }
    if (asked) asked.viewer.send(JSON.stringify({ ...message, id: asked.id }))
    return
  }
  if (["hello", "screens", "view", "status"].includes(message.type)) desktop.cache[message.type] = message
  const text = JSON.stringify(message)
  for (const viewer of desktop.viewers) viewer.send(text)
}

function onViewerText(viewer, text) {
  let message
  try {
    message = JSON.parse(text)
  } catch {
    return
  }
  if (message.cmd === "hello") {
    const quality = { cmd: "quality", maxw: Number(message.maxw) || 1920, maxh: Number(message.maxh) || 1080, bitrate: Number(message.bitrate) || 8000 }
    const sig = JSON.stringify(quality)
    if (sig !== desktop.quality) {
      desktop.quality = sig
      helperSend(quality)
    }
    for (const key of ["hello", "screens", "view", "status", "oneScreen"]) if (desktop.cache[key]) viewer.send(JSON.stringify(desktop.cache[key]))
    viewer.needKey = true
    askKeyframe()
    return
  }
  if (!COMMANDS.has(message.cmd)) return
  if (message.cmd === "quality") desktop.quality = ""
  if (message.id !== undefined) {
    const id = desktop.nextId++
    desktop.pending.set(id, { viewer, id: message.id })
    message = { ...message, id }
  }
  helperSend(message)
}

function onViewerBinary(viewer, data) {
  if (data.length < 2) return
  helperSend({ cmd: "micdata", data: data.subarray(1).toString("base64") })
}

// -- A small WebSocket (RFC 6455) endpoint: no library needed for one route ---------------------------------------

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

function upgrade(request, socket) {
  const url = new URL(request.url ?? "/", "http://clanker")
  const ip = request.socket.remoteAddress ?? ""
  // The phone app, served under /phone/, asks for it relative to that.
  if (!["/api/desktop/ws", "/phone/api/desktop/ws"].includes(url.pathname) || String(request.headers.upgrade ?? "").toLowerCase() !== "websocket" || !request.headers["sec-websocket-key"]) return socket.destroy()
  if (serverLoopback && !localHostHeader(request)) return socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n")
  const device = auth.blockedFor(ip, "token") ? undefined : auth.checkToken(tokenOf(request, url))
  if (!device) {
    auth.failed(ip, "token")
    return socket.end("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n")
  }
  seen(device, ip)
  if (!remoteSettings().desktop) return socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n")
  const accept = createHash("sha1").update(`${request.headers["sec-websocket-key"]}${WS_GUID}`).digest("base64")
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`)
  socket.setNoDelay(true)
  const viewer = webSocket(socket, {
    text: (text) => onViewerText(viewer, text),
    binary: (data) => onViewerBinary(viewer, data),
    close: () => {
      desktop.viewers.delete(viewer)
      for (const [id, item] of desktop.pending) if (item.viewer === viewer) desktop.pending.delete(id)
      if (!desktop.viewers.size) {
        helperSend({ cmd: "mic", on: false })
        scheduleDesktopStop()
      }
    },
  })
  viewer.device = device.id
  desktop.viewers.add(viewer)
  try {
    startDesktop()
  } catch (error) {
    viewer.send(JSON.stringify({ type: "status", state: "error", text: String(error?.message ?? error) }))
  }
}

function webSocket(socket, on) {
  let buffer = Buffer.alloc(0)
  let fragments = []
  let opcode = 0
  let closed = false
  const frame = (code, ...parts) => {
    if (closed || socket.destroyed) return
    const length = parts.reduce((sum, part) => sum + part.length, 0)
    let header
    if (length < 126) header = Buffer.from([0x80 | code, length])
    else if (length < 65536) {
      header = Buffer.alloc(4)
      header[1] = 126
      header.writeUInt16BE(length, 2)
    } else {
      header = Buffer.alloc(10)
      header[1] = 127
      header.writeBigUInt64BE(BigInt(length), 2)
    }
    header[0] = 0x80 | code
    socket.cork()
    socket.write(header)
    for (const part of parts) socket.write(part)
    socket.uncork()
  }
  const finish = () => {
    if (closed) return
    closed = true
    clearInterval(ping)
    on.close()
  }
  const peer = {
    socket,
    needKey: true,
    send: (text) => frame(1, Buffer.from(text)),
    sendParts: (code, ...parts) => frame(code, ...parts),
    close: (code = 1000) => {
      const body = Buffer.alloc(2)
      body.writeUInt16BE(code)
      frame(8, body)
      socket.end()
      finish()
    },
  }
  let heard = Date.now()
  const ping = setInterval(() => {
    if (Date.now() - heard > 45_000) {
      log("desktop viewer silent for 45 s: dropped")
      socket.destroy()
      return finish()
    }
    frame(9)
  }, 15_000)
  socket.on("close", finish)
  socket.on("error", finish)
  socket.on("data", (chunk) => {
    heard = Date.now()
    buffer = buffer.length ? Buffer.concat([buffer, chunk]) : chunk
    while (buffer.length >= 2) {
      const fin = (buffer[0] & 0x80) !== 0
      const code = buffer[0] & 0x0f
      let length = buffer[1] & 0x7f
      let offset = 2
      if (!(buffer[1] & 0x80)) return peer.close(1002)
      if (length === 126) {
        if (buffer.length < 4) return
        length = buffer.readUInt16BE(2)
        offset = 4
      } else if (length === 127) {
        if (buffer.length < 10) return
        const big = buffer.readBigUInt64BE(2)
        if (big > 4_000_000n) return peer.close(1009)
        length = Number(big)
        offset = 10
      }
      if (buffer.length < offset + 4 + length) return
      const mask = buffer.subarray(offset, offset + 4)
      const data = Buffer.from(buffer.subarray(offset + 4, offset + 4 + length))
      for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3]
      buffer = buffer.subarray(offset + 4 + length)
      if (code === 8) return peer.close()
      if (code === 9) {
        frame(10, data)
        continue
      }
      if (code === 10) continue
      if (code !== 0) {
        opcode = code
        fragments = []
      }
      fragments.push(data)
      // A message is at most 16 MB in all its fragments (a signed-in device could otherwise fill the memory).
      if (fragments.reduce((sum, part) => sum + part.length, 0) > 16 * 1024 * 1024) return peer.close(1009)
      if (!fin) continue
      const message = fragments.length === 1 ? fragments[0] : Buffer.concat(fragments)
      fragments = []
      try {
        if (opcode === 1) on.text(message.toString("utf8"))
        else if (opcode === 2) on.binary(message)
      } catch (error) {
        log("desktop viewer message", error)
      }
    }
  })
  socket.on("close", finish)
  socket.on("end", finish)
  socket.on("error", finish)
  return peer
}

// -- Voice typing: the phone records, faster-whisper (the local speech-to-text Clanker-Code's /voice uses) writes it,
// -- and the text is typed where the PC's cursor is.

function readRaw(request, limit = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    request.on("data", (chunk) => {
      size += chunk.length
      if (size > limit) {
        reject(new Error("too large"))
        request.destroy()
      } else chunks.push(chunk)
    })
    request.on("end", () => resolve(Buffer.concat(chunks)))
    request.on("error", reject)
  })
}

async function whisper() {
  const helper = desktop.proc
  if (desktop.whisper && !desktop.whisper.dead) return desktop.whisper
  const python = await whisperPython()
  if (!python || !VOICE_SCRIPT) throw new Error("Voice typing needs faster-whisper: on the PC open /voice → Check & set up")
  const model = vc().sttModel ?? "small"
  const device = vc().sttDevice ?? ((await machine()).gpu ? "cuda" : "cpu")
  if (!helper || helper !== desktop.proc) throw new Error("Desktop stopped during voice setup")
  if (desktop.whisper && !desktop.whisper.dead) return desktop.whisper
  const proc = spawn(python, [VOICE_SCRIPT, "whisper", "--model", model, "--device", device], { stdio: ["pipe", "pipe", "pipe"] })
  const worker = { proc, dead: false, next: 1, pending: new Map() }
  let readyDone
  worker.ready = new Promise((resolve, reject) => (readyDone = { resolve, reject }))
  let rest = ""
  proc.stdout.on("data", (chunk) => {
    rest += chunk.toString()
    let index
    while ((index = rest.indexOf("\n")) >= 0) {
      const line = rest.slice(0, index)
      rest = rest.slice(index + 1)
      let message
      try {
        message = JSON.parse(line)
      } catch {
        continue
      }
      if (message.id === 0) readyDone.resolve()
      const waiter = worker.pending.get(message.id)
      if (!waiter) continue
      worker.pending.delete(message.id)
      if (message.ok) waiter.resolve(message)
      else waiter.reject(new Error(message.error ?? "speech recognition failed"))
    }
  })
  proc.stderr.on("data", () => {})
  proc.stdin.on("error", () => {})
  proc.on("exit", () => {
    worker.dead = true
    readyDone.reject(new Error("speech recognition stopped"))
    for (const waiter of worker.pending.values()) waiter.reject(new Error("speech recognition stopped"))
  })
  worker.request = async (body) => {
    await worker.ready
    const id = worker.next++
    return new Promise((resolve, reject) => {
      worker.pending.set(id, { resolve, reject })
      proc.stdin.write(`${JSON.stringify({ id, ...body })}\n`)
    })
  }
  desktop.whisper = worker
  return worker
}

function stopWhisper() {
  desktop.whisper?.proc.kill()
  desktop.whisper = undefined
}

const AUDIO_EXT = { "audio/webm": ".webm", "audio/ogg": ".ogg", "audio/mp4": ".m4a", "audio/aac": ".aac", "audio/wav": ".wav", "audio/mpeg": ".mp3" }

async function desktopApi(request, response, url, parts) {
  if (request.method === "GET" && parts[2] === "state") return json(response, 200, { ...desktopState(), secure: remoteSettings().tls !== "off" })
  if (request.method === "GET" && parts[2] === "icon") {
    const file = url.searchParams.get("path") ?? ""
    if (!desktop.icons.has(file) || !existsSync(file)) return json(response, 404, { error: "no icon" })
    response.writeHead(200, { "content-type": file.endsWith(".svg") ? "image/svg+xml" : "image/png", "cache-control": "max-age=86400" })
    return createReadStream(file).pipe(response)
  }
  if (request.method === "POST" && parts[2] === "dictate") {
    if (!desktop.proc) return json(response, 409, { error: "open the Desktop view first" })
    const audio = await readRaw(request)
    if (audio.length < 200) return json(response, 400, { error: "nothing recorded" })
    mkdirSync(uploadDir, { recursive: true })
    const type = String(request.headers["content-type"] ?? "").split(";")[0].trim()
    const file = path.join(uploadDir, `dictate-${Date.now()}${AUDIO_EXT[type] ?? ".webm"}`)
    writeFileSync(file, audio)
    try {
      const result = await (await whisper()).request({ audio: file, language: vc().language === "pl" ? "pl" : undefined })
      const text = String(result.text ?? "").trim()
      if (text && url.searchParams.get("type") !== "0") helperSend({ cmd: "text", text: `${text} ` })
      return json(response, 200, { text })
    } finally {
      rmSync(file, { force: true })
    }
  }
  return json(response, 404, { error: "unknown" })
}

// ---------------------------------------------------------------------------
// The web app (clanker-web): Clanker-Code itself runs without a terminal (CLANKER_HEADLESS=1, drawing into memory) and this
// server, on 127.0.0.1 only, gives the browser app its pages (web/), the same API the phone uses, and what a desktop
// app needs on top: the session list, models, modes and settings, users, and the program's own screen as a live
// "terminal view" (frames out; keys and mouse in), so everything the terminal has is reachable from the browser.
// The Remote server serves the same page and API (handle() above) to signed-in devices.
// ---------------------------------------------------------------------------

const webDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "web")
const builtWebDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "web")
let webToken
let webCode
let activeWrites = 0
let lastWrite = 0

export function updateBusy() {
  return !!(webCode || desktop.proc || remoteClients.size || activeWrites || Date.now() - lastWrite < 4000)
}

function webRelease() {
  const build = config.liveUpdates !== false && clankerEnv("LIVE_UPDATE") !== "0" && liveBuild()
  return build ? { page: build.page, css: build.css, waiting: replacingEngine(build) } : undefined
}
let webEnvSaved = {}
// clanker-web's memory renderer (its mock keys and mouse); undefined in a terminal window.
let screen
let webServer
export const headlessWindow = () => source?.kind === "headless" || !!webServer

/** Switches the web settings page shows (the plain on/off ones; the rest live in the terminal view's Settings). */
const WEB_SETTINGS = [
  { key: "liveUpdates", title: "Live updates when idle", fallback: true },
  { key: "chatByDefault", title: "New chats start in Chat mode", fallback: true },
  { key: "autoAllow", title: "Allow everything (no permission prompts)", access: true },
  { key: "askQuestions", title: "Clarifying questions", access: true },
  { key: "runTests", title: "Run tests", access: true },
  { key: "preferTools", title: "Prefer installed tools", access: true },
  { key: "installTools", title: "Install software", access: true },
  { key: "downloads", title: "Download files", access: true },
  { key: "web", title: "Web access", access: true },
  { key: "planning", title: "Planning checklist", fallback: false, restart: true },
  { key: "subagents", title: "Subagents", fallback: true, restart: true },
  { key: "memoryUse", title: "Memory", fallback: true, restart: true },
  { key: "autoResume", title: "Auto-resume after a limit", fallback: true },
  { key: "smallSessions", title: "Claude Code auto-compaction", fallback: true },
]

function webMessages(session, messages, local = false) {
  return (messages ? messages.slice(-300) : recentMessages(session, 300)).filter((message) => !message.repeat).map((message) => {
    if (message.type === "user")
      return { type: "user", id: message.id, time: recordedTime(message.time), text: message.text, ...queueFields(message, session),
        voiceNotes: local ? message.voiceNotes?.map(note => ({duration:note.duration,peaks:note.peaks})) : undefined,
        attachments: attachmentLinks(message) }
    if (message.type === "assistant")
      return {
        type: "assistant",
        id: message.id,
        voiceNotes: local ? message.voiceNotes?.map(note=>({duration:note.duration,peaks:note.peaks})) : undefined,
        model: message.model,
        agent: message.agent,
        effort: message.effort,
        done: message.end !== undefined,
        time: recordedTime(message.end) ?? recordedTime(message.start),
        ms: recordedDuration(message),
        error: message.error,
        parts: transcriptParts(message).filter(part => visiblePart(part, session)).map((part) => {
          if (part.type === "compaction") return { type: "compaction", id: part.id, text: part.text }
          if (part.type === "text") return { type: "text", id: part.id, text: part.text, plan: part.plan, progress: part.progress }
          if (part.type === "reasoning") return remoteThought(part, 4000, session)
          return {
            ...remoteTool(part, 4000),
            input: JSON.stringify(part.input ?? {}).slice(0, 1500),
          }
        }),
      }
    if (message.type === "notice") return remoteNotice(message)
    if (message.type === "shell") return { type: "notice", id: message.id, text: `$ ${message.command}\n${(message.output ?? "").slice(-1500)}`, variant: "command" }
    return { type: "notice", id: message.id, text: "" }
  })
}

/** The terminal's command list, for the page's palette. */
function webCommands() {
  return allCommands()
    .filter((command) => command.palette !== false && command.title && (!command.enabled || command.enabled()))
    .map((command) => ({ id: command.id, title: String(command.title), category: command.category ?? "", slash: command.slash, aliases: command.slashAliases }))
}

/** A typed "/name" that is one of the terminal's commands (its own name first, then an alias; any case). */
function slashCommand(text) {
  const match = text.match(/^\/([^\s]+)$/)
  if (!match) return undefined
  const name = match[1].toLowerCase()
  const usable = allCommands().filter((command) => !command.enabled || command.enabled())
  return usable.find((command) => command.slash?.toLowerCase() === name) ?? usable.find((command) => command.slashAliases?.some((alias) => alias.toLowerCase() === name))
}

/** The dialog open now, as the page draws it: the mirror, or kind "other" for one the mirror can't read (an alert, a custom one). */
function webDialog(local) {
  const open = dialogStack.open
  const current=dialogMirror()
  if (!local && current?.localOnly) return {open:false}
  return { open, dialog: open ? (current ?? { kind: "other" }) : undefined }
}

const withHistory = (engine, meter, slot) => meter && { ...meter, historyId: historyId(engine, meter, slot) }
function planHistoryWindows() {
  return {
    fiveHour: withHistory("claude", planWindow(planLimits.fiveHour, "fiveHour"), "fiveHour"),
    week: withHistory("claude", planWindow(planLimits.week, "week"), "week"),
    scoped: planLimits.scoped?.map(item => withHistory("claude", item, "model/" + item.name)),
  }
}

function webQuota(s) {
  if (!s) return
  const go = /^opencode-go\//.test(providerModel(s.model)) && (!s.engine || canonicalEngine(s.engine) === CLANKER_ENGINE)
  return go
    ? ["rolling", "weekly", "monthly"].filter(key => catalog.go?.[key]).map(key => withHistory("go", { name: key, ...catalog.go[key] }, key))
    : s.engine ? displayQuota(s).map(item => withHistory(s.engine, item)) : undefined
}

function webTiming(spend) {
  const { mainUsage: main, subUsage: sub } = spend?.total ?? {}
  return {
    thinkingMs: main?.thinkingMs ?? 0, subThinkingMs: sub?.thinkingMs ?? 0,
    elapsedMs: main?.elapsedMs ?? null, subElapsedMs: sub?.elapsedMs ?? null,
    thinkingNow: !!(main?.thinkingNow || sub?.thinkingNow),
  }
}

function webActivity(session) {
  if (!session) return {}
  const s = session.store
  const spend = session.usage()
  // A one-shot HTTP request does not need subscriptions to every tool.
  let activity
  if (signatureTimer) activity = viewFor(s).activity()
  else {
    const { tasks, workflow } = taskSnapshot(taskEntries(s, indexedChildren(s)))
    const { heldCount, queuedCount } = followupSnapshot(s.messages)
    activity = { tasks, workflow, counts: workflow.counts, heldCount, queuedCount }
  }
  const workflow = {...activity.workflow,
    workerSeats:idleWorkerSeats(config,activity.workflow.nodes,s.engine),
    workerOptions:workerDisplayPolicy(config,s.engine)}
  return { ...activity, workflow, ...webTiming(spend), variant: (s.engine && s.nativeEffort) || s.effort || "default", spend: spend && { ...spend, models: undefined },
    canSteer: !!s.canSteer, followupMode: currentFollowupMode(), queueTogether: s.engine === "codex" && queueTogether(s),
    queueOrganized: s.engine === "codex" && queueOrganized(s) }
}

function webTranscript(session, local, known) {
  const s = session.store
  const build = () => webMessages(session, undefined, local)
  if (known == null || !signatureTimer || s.status === "running" || s.permissions.length) return { messages: build() }
  // A saved focus or draft also changes configRevision. Only settings used
  // by webMessages belong in the transcript's cache key.
  const scope = JSON.stringify([local, session.key, s.sessionID, s.engine, s.model,
    sidebarChoice(config, s.sessionID, "thinking"), sidebarChoice(config, s.sessionID, "thinkingExpanded"),
    sidebarChoice(config, s.sessionID, "transcriptDetail"), config.remote?.files, config.attachmentPreviews])
  return viewFor(s).transcript(scope, known, build)
}

function webTab(session, full, local = false, known, localServerAccess = false) {
  const s = session.store
  const audioTransport = local ? session.audioTransport?.() : undefined
  const quota = webQuota(s)
  return {
    ...tabSummary(session),
    sessionId: s.sessionID,
    modelValue: s.model,
    ...(local ? {audioPrompt:!!audioTransport,audioTransport} : {}),
    companion: local ? speakerState(s.sessionID) : undefined,
    servers: full && local && localServerAccess ? serverSnapshot() : undefined,
    mcp: mcpSidebar(s.mcp, local && full),
    git: local && full ? repoControl(s.cwd||process.cwd()) : undefined,
    quota,
    effort: s.effort,
    agent: session.currentAgent().id,
    ready: s.ready,
    fatal: s.fatal,
    context: s.context,
    cost: (s.historyCost ?? 0) + s.cost + (s.liveCost ?? 0),
    subCost: (s.historySubCost ?? 0) + (s.subCost ?? 0) + (s.liveSubCost ?? 0),
    // The sidebar's control rows (Schedules, Resume at, Stop at, Break, the switches, Access).
    ...(full ? { controls: controlRows(s, phoneServerState()).map(({ color, ...row }) => row), ...webActivity(session) } : {}),
    ...(full
      ? {
          providerAlert: providerAlert(),
          ...webTranscript(session, local, known),
          plan: latestPlan(s.messages),
          setupMissing: setupMissing(),
          permissions: s.permissions.map((item) => ({ id: item.id, tool: item.tool, suppressOnce: item.suppressOnce, suppressAlways: item.suppressAlways, title: permissionTitle(item), detail: permissionDetail(item) })),
          instantVariant: isSolInstant(s.model),
          efforts: s.engine && s.nativeEfforts?.length ? s.nativeEfforts.filter(item => item !== "default" || isSolInstant(s.model)) : modelVariants(s.model) ?? s.models?.find((model) => model.value === s.model)?.supportedEffortLevels ?? [],
        }
      : {}),
  }
}

let startedDiscovery = false
async function webModels() {
  const { claudeModelList } = await import("./session")
  const { modelRoutes, refreshHarnessModels, discoverHarnessModels } = await import("./providers")
  if (!startedDiscovery) {
    startedDiscovery = true
    discoverHarnessModels()
  }
  if (findBinary("codex-acp")) refreshHarnessModels("codex")
  const hosted = claudeAvailable()
  const claude = currentClaudeModels(hosted ? claudeModelList() : [])
    .filter((model) => model.value !== "default")
    .map((model) => ({ value: model.value, label: model.displayName.replace(/\s*\(.*\)$/, ""), group: "Anthropic" }))
  const others = modelRoutes("all", hosted)
  return [...claude, ...others].sort(modelOrder)
}

function webUsers() {
  const root = webEnvSaved.CLANKER_WEB_USERS
  let names = []
  try {
    names = readdirSync(root).filter((name) => statSync(path.join(root, name)).isDirectory())
  } catch {}
  return { current: webEnvSaved.CLANKER_WEB_USER || "main", list: ["main", ...names.filter((name) => name !== "main" && !/^\.+$/.test(name))] }
}

/** Tell the launcher what to do next (another user, a restart) and leave: it starts Clanker-Code again. */
function webRelaunch(next) {
  if (webEnvSaved.CLANKER_WEB_CONTROL)
    try {
      writeFileSync(webEnvSaved.CLANKER_WEB_CONTROL, JSON.stringify(next))
    } catch (error) {
      log("web control", error)
    }
  setTimeout(() => (webShutdown ? void webShutdown(0) : process.kill(process.pid, "SIGTERM")), 150)
}
let webShutdown
/** Clanker-Code's own exit (saves tabs and the config): web restarts and quits go through it. */
export function setWebShutdown(fn) {
  webShutdown = fn
}

let webReplay
async function webApi(request, response, url, parts, who) {
  const { app, closeTab, tabCloseWarning, focusTab, openSession, refreshSessions, active } = await import("./tabs")
  const what = parts[2]
  if (request.method === "GET") {
    if (what === "provider-connections") {
      if (!who.local || !request.headers.authorization || parts.length !== 3)
        return json(response, 403, { error: "Local desktop access required" })
      response.setHeader("Cache-Control", "private, no-store")
      return json(response, 200, await providerConnections())
    }
    if (what === "boxes") {
      if (!who.local || !request.headers.authorization) return json(response,403,{error:"Local desktop access required"})
      const {listBoxes} = await import("./boxidentity.js")
      return json(response,200,listBoxes().map(({id,name,dir})=>({id,name,dir})))
    }
    if (what === "record-image") {
      if (!who.local || !request.headers.authorization || parts.length!==3)
        return json(response,403,{error:"Local desktop access required"})
      const tab=findSession(url.searchParams.get("tab"))
      const image=privateExhibit(dataDir,who.local,tab?.store.messages,url.searchParams.get("id"))
      response.setHeader("Cache-Control","private, no-store")
      return json(response,200,{image})
    }
    if (what === "game" || what === "game-image") {
      if (!who.local || !request.headers.authorization || parts.length!==3)
        return json(response,403,{error:"Local desktop access required"})
      const { officeCatalog, inspectRoom } = await import("./gameoffice.js")
      const id=url.searchParams.get("id")
      response.setHeader("Cache-Control","private, no-store")
      const key=url.searchParams.get("key")
      const previews=what==="game-image"
      if(previews && (!id || !/^[a-f0-9]{16}$/.test(key??"")))return json(response,400,{error:"Invalid preview"})
      const cancel=new AbortController()
      response.once("close",()=>cancel.abort())
      const snapshot=id===null ? await officeCatalog(!url.searchParams.has("live")) : await inspectRoom(id,true,true,cancel.signal)
      if(previews) {
        const {screenSources,thumbnail}=await import("./studio-image.js")
        const source=snapshot?.[screenSources]?.find(row=>row.key===key)
        const bytes=source && await thumbnail(source,cancel.signal,true)
        return bytes ? json(response,200,{image:"data:image/jpeg;base64,"+bytes.toString("base64")}) :
          json(response,404,{error:"Preview unavailable"})
      }
      return snapshot ? json(response,200,snapshot) : json(response,404,{error:"Session is no longer available"})
    }
    if (what === "workflow") return workflowResponse(findSession(url.searchParams.get("tab")), url, response)
    if (what === "worker") return workerResponse(findSession(url.searchParams.get("tab")), url, response)
    // The plan meters alone (the page asks every few seconds while it is open): readings plus the live estimate.
    if (what === "limits") {
      const session = findSession(url.searchParams.get("tab") ?? "")
      const tab = session?.store
      return json(response, 200, { release: webRelease(), ...webActivity(session),
        servers: who.local && request.headers.authorization ? serverSnapshot() : undefined, mcp: mcpSidebar(tab?.mcp, who.local), quota: webQuota(tab), context: tab?.context, model: tab?.model, ...planHistoryWindows() })
    }
    if (what === "boot") {
      const { agentList } = await import("./session")
      const [models, loginNeeded] = await Promise.all([webModels(), providerLoginNeeded()])
      // The access settings are for the page's tab (`tab`), else the focused one.
      const forTab = (findSession(url.searchParams.get("tab") ?? "") ?? activeTab())?.store
      return json(response, 200, {
        version: clankerVersion(),
        cwd: app.cwd,
        host: os.hostname(),
        users: webUsers(),
        promptHints:config.promptHints!==false,
        optionalGuidance:config.optionalGuidance!==false,
        setupMissing: setupMissing(),
        agents: agentList().map((agent) => ({ id: agent.id, name: agent.name })),
        models,
        loginNeeded,
        connectionRevision: who.local && request.headers.authorization ? connectionRevision() : undefined,
        // Access settings are per harness: the page's tab's.
        settings: WEB_SETTINGS.map((item) =>
          item.access
            ? { key: item.key, title: `${item.title} (${accessEngineName(forTab)})`, value: !!accessFor(forTab)[item.key] }
            : { key: item.key, title: item.title, value: config[item.key] ?? item.fallback },
        ),
        limits: planHistoryWindows(),
        tabs: tabs().map((session) => webTab(session, false)),
        active: active()?.key,
        defaultModel: config.model ?? "haiku",
        defaultAgent: config.chatByDefault === false ? "build" : "chat",
        box: !!clankerEnv("BOX_DIR"),
      })
    }
    if (what === "sessions") {
      await refreshSessions()
      const { knownSessionSpend } = await import("./spendhistory")
      return json(
        response,
        200,
        app.sessions.map((item) => {
          const spent = item.engine ? undefined : knownSessionSpend(app.cwd, item.sessionId)
          return {
            id: item.sessionId,
            engine: item.engine ?? "claude",
            title: (item.customTitle ?? item.summary ?? item.firstPrompt ?? item.sessionId).replace(/\s+/g, " ").slice(0, 120),
            time: item.lastModified,
            open: tabs().find((session) => session.store.sessionID === item.sessionId)?.key,
            cost: spent ? spent.main + spent.sub : undefined,
          }
        }),
      )
    }
    if (what === "tab") {
      const session = findSession(parts[3])
      return session ? json(response, 200, webTab(session, true, !!who.local, url.searchParams.get("messages"), !!request.headers.authorization)) : json(response, 404, { error: "no such tab" })
    }
    if (what === "alive") return json(response, 200, { pages: streams.size })
    // Everything the terminal's command list (ctrl+p) has, and the dialog open now (drawn by the page natively).
    if (what === "commands") return json(response, 200, { commands: webCommands() })
    if (what === "dialog") return json(response, 200, webDialog(!!who.local))
    if (what === "screen") {
      const now = captureFrame()
      if (!now) return json(response, 503, { error: "this window's screen is not available" })
      return json(response, 200, Number(url.searchParams.get("have")) === now.id ? { id: now.id, same: true } : now)
    }
    return json(response, 404, { error: "unknown" })
  }
  if (what === "talk-playback") {
    if(request.method!=="POST"||parts.length!==3||!who.local||!request.headers.authorization||
        !/^application\/json(?:$|;)/i.test(request.headers["content-type"]??""))
      return json(response,403,{error:"Local playback only"})
    const {tab,sessionId,id,index,playing,offset}=await readBody(request,2048)
    const s=findSession(tab)?.store
    if(!s||s.sessionID!==sessionId||activeTab()?.store!==s||!speakerSlots(sessionId)||
       !Number.isInteger(index)||index<0||index>=10000||!Number.isFinite(offset)||offset<0||
       !s.messages.some(m=>m.id===id&&m.type==="assistant"))return json(response,409,{error:"Voice clip unavailable"})
    if(playing===true && needsSpeechLevels()) {
      const file=messageWav(s.messages,id,String(index))
      if(!file)return json(response,404,{error:"Missing voice clip"})
      webReplay={id,index,stop:beginSpeech(wavLevels(file),offset)}
    }else if(webReplay?.id===id && webReplay.index===index){
      webReplay.stop()
      webReplay=undefined
    }
    return json(response,200,{ok:true})
  }
  if (what === "game-open") {
    if (request.method!=="POST" || parts.length!==3 || !who.local || !request.headers.authorization ||
        !/^application\/json(?:$|;)/i.test(request.headers["content-type"]??""))
      return json(response,403,{error:"Local desktop access required"})
    const body=await readBody(request,2048)
    const s=findSession(body?.tab)?.store
    if(!s || s.sessionID!==body.sessionId)return json(response,409,{error:"Session changed. Reopen Game."})
    try {
      const { launchStudio }=await import("./nativegame.js")
      return json(response,200,{opened:await launchStudio(body.factory===true)})
    } catch (error) {
      log("session studio",error)
      return json(response,200,{opened:false,unavailable:true})
    }
  }
  if (what === "game-speak") {
    if (request.method!=="POST" || parts.length!==3 || !who.local || !request.headers.authorization ||
        !/^application\/json(?:$|;)/i.test(request.headers["content-type"]??""))
      return json(response,403,{error:"Local desktop access required"})
    const {index,tab,sessionId}=await readBody(request,2048)
    const s=findSession(tab)?.store
    if (!s || s.sessionID!==sessionId || !speakerSlots(sessionId) || !Number.isInteger(index) || !gameLines[index])
      return json(response,409,{error:"Enable the speaker for this session first."})
    if (!voice.speaking && !voice.thinking && !voice.recording) {
      const output=speakerProfile(sessionId).output
      const line=(output?.language || vc().language)==="pl" ? [
        "Podejdź do pracowni. Naciśnij Enter przy drzwiach, aby sprawdzić, kto tam pracuje.",
        "Otwórz sesje i wybierz pokój. Postać sama do niego podejdzie.",
        "Przy biurkach widać bieżące i zakończone zadania. Wybierz zadanie, aby poznać szczegóły."
      ][index] : gameLines[index]
      announceSpeaker(sessionId,line)
      void speak(line,undefined,{output})
    }
    return json(response,200,{ok:true})
  }
  if (what === "voice-transcript") {
    if (request.method !== "POST" || parts.length !== 3 || !who.local || !request.headers.authorization)
      return json(response,403,{error:"Local desktop access required"})
    const body = await readBody(request, 5 * MB)
    const samples = decodeVoicePCM(body.pcm)
    if (!samples) return json(response,400,{error:"Check the voice recording."})
    try { return json(response,200,{text:await voicePreview(samples,undefined,transcriptionSettings(body.settings))}) }
    catch (error) {
      log("voice transcription", error)
      return json(response,503,{error:"Local transcription unavailable. Type the message or check /voice."})
    }
  }
  if (what === "server") {
    if (request.method !== "POST" || parts.length !== 3 || !who.local || !request.headers.authorization ||
        !/^application\/json(?:$|;)/i.test(request.headers["content-type"] ?? "")) return json(response,403,{error:"Local desktop access required"})
    const body = await readBody(request, 8 * KB)
    if (!body?.key || !findSession(body.key)) return json(response,409,{error:"Select an open tab."})
    try {
      if (await serverAction(body)) return json(response,200,{ok:true})
    } catch {}
    return json(response,409,{error:"Server action unavailable. Check the current server and port."})
  }
  if (what === "file-link") {
    if (request.method !== "POST" || parts.length !== 3 || !who.local || !request.headers.authorization ||
      !/^application\/json(?:$|;)/i.test(request.headers["content-type"] ?? "")) return json(response, 403, { error: "Local desktop access required" })
    const body = await readBody(request, 16 * KB)
    const session = typeof body?.key === "string" && findSession(body.key)
    if (!session || body.sessionId !== session.store.sessionID || typeof body.href !== "string" || body.href.length > 4096 ||
      !["file", "directory"].includes(body.kind) || !Number.isInteger(body.part) || body.part < 0 ||
      typeof body.message !== "string") return json(response, 404, { error: "File link unavailable" })
    const message = webMessages(session).find((item) => item.type === "assistant" && item.id === body.message)
    const part = message?.parts[body.part]
    if (part?.type !== "text" || !hasRenderedFileLink(part.text, body.href))
      return json(response, 404, { error: "File link unavailable" })
    if (!await openLinkedFile(body.href, session.store.cwd, body.kind))
      return json(response, 409, { error: "Could not open this local path" })
    return json(response, 200, { ok: true })
  }
  const body = await readBody(request, MB)
  const session = body.key ? findSession(body.key) : undefined
  // Restarts, other users and quitting belong to clanker-web's launcher (or a headless window): a terminal window's
  // own user would lose their window to a remote click.
  if ((what === "user" || what === "quit") && !screen && source?.kind !== "headless") return json(response, 409, { error: "only a Clanker-Code without a terminal (clanker-web, background) can do this" })
  if (what === "user" && !webEnvSaved.CLANKER_WEB_CONTROL) return json(response, 409, { error: "users can be switched in clanker-web only" })
  switch (what) {
    case "aitrash": {
      if (!who.local || !request.headers.authorization || parts.length!==3)
        return json(response,403,{error:"Use AiTrash on the local desktop."})
      if (body.key && !session) return json(response,409,{error:"This tab closed. Reopen AiTrash."})
      try {
        const { launchAiTrash } = await import("./aitrash-launch.js")
        const link=await launchAiTrash(session ?? activeTab(),body.prompt ?? "",true)
        return json(response,200,{url:link})
      } catch {
        return json(response,409,{error:"Cannot open AiTrash. Check the local installation and try again."})
      }
    }
    case "new": {
      // A new chat's tab, on the model and mode picked in the page.
      const { newSession } = await import("./tabs")
      const made = await newSession({newTab:true})
      if (body.model && body.model !== made.store.model && await made.setModel(String(body.model)) === false)
        return json(response, 409, { key: made.key, error: "Could not switch models. Choose a model before sending." })
      if (body.agent) made.setAgent(String(body.agent))
      return json(response, 200, { key: made.key })
    }
    case "open": {
      const opened = await openSession(String(body.id), undefined, body.useCurrentModel ? session?.store.model : undefined)
      return json(response, 200, { key: opened?.key })
    }
    case "focus":
      if (session) focusTab(session)
      return json(response, 200, { ok: !!session })
    case "close": {
      const warning = session && tabCloseWarning(session)
      if (warning && body.confirmed !== true) return json(response, 200, { ok: false, warning })
      const ok = !!session && closeTab(session, { confirmed: body.confirmed === true })
      return json(response, 200, { ok })
    }
    case "refresh-models": {
      const { refreshModelLists, modelScanSummary } = await import("./providers")
      const { refreshCatalog } = await import("./catalog")
      const { refreshClaudeModels } = await import("./session")
      await Promise.all([refreshModelLists(), refreshCatalog(true), refreshClaudeModels()])
      return json(response, 200, modelScanSummary())
    }
    case "model":
      if (session && await session.setModel(String(body.model)) === false)
        return json(response, 409, { error: "The model did not change. Check the current turn and the model selection." })
      return json(response, 200, { ok: !!session })
    case "effort":
      if (session) await session.setEffort(body.effort || undefined)
      return json(response, 200, { ok: !!session })
    case "agent":
      if (session) session.setAgent(String(body.agent))
      return json(response, 200, { ok: !!session })
    case "restart":
      if (session) await session.restart(true)
      return json(response, 200, { ok: !!session })
    case "setting": {
      const item = WEB_SETTINGS.find((entry) => entry.key === body.name)
      if (!item) return json(response, 400, { error: "unknown setting" })
      // The page's tab is the focused one first.
      focusSession(session)
      if (item.access) {
        // The focused tab's harness; its idle tabs start again with the new instructions.
        const engine = accessEngine(activeTab()?.store)
        setAccess(engine, item.key, !!body.value)
        for (const tab of tabs()) if (tab.live && tab.store.status === "idle" && accessEngine(tab.store) === engine) void tab.restart()
        return json(response, 200, { ok: true })
      }
      config[item.key] = !!body.value
      saveConfig()
      if (item.restart) for (const tab of tabs()) if (tab.live && tab.store.status === "idle") void tab.restart()
      return json(response, 200, { ok: true })
    }
    case "key": {
      // clanker-web's memory renderer has mock keys; a terminal window gets the bytes its terminal would send.
      if (screen?.mockInput) {
        if (typeof body.text === "string" && body.text) await screen.mockInput.typeText(body.text)
        else if (body.key) screen.mockInput.pressKey(String(body.key), { ctrl: !!body.ctrl, shift: !!body.shift, meta: !!body.alt })
      } else if (!inject(keyBytes(body))) return json(response, 503, { error: "this window takes no input" })
      return json(response, 200, { ok: true })
    }
    case "mouse": {
      const x = Math.max(0, Number(body.x) | 0)
      const y = Math.max(0, Number(body.y) | 0)
      if (screen?.mockMouse) {
        if (body.type === "scroll") await screen.mockMouse.scroll(x, y, body.direction === "up" ? "up" : "down")
        else await screen.mockMouse.emitMouseEvent(["down", "up", "move", "drag"].includes(body.type) ? body.type : "move", x, y, Number(body.button) || 0)
      } else if (!inject(mouseBytes(body, x, y))) return json(response, 503, { error: "this window takes no input" })
      return json(response, 200, { ok: true })
    }
    case "resize": {
      // A terminal window keeps its own size.
      const cols = Math.max(60, Math.min(400, Number(body.cols) | 0))
      const rows = Math.max(20, Math.min(150, Number(body.rows) | 0))
      if (source?.kind === "headless" && source.resize) source.resize(cols, rows)
      else if (screen) screen.resize(cols, rows)
      else return json(response, 200, { ok: true, resized: false })
      return json(response, 200, { ok: true, resized: true })
    }
    case "user": {
      const name = String(body.name ?? "").trim().replace(/[^\p{L}\p{N} _.-]/gu, "").replace(/^[. ]+|[. ]+$/g, "").slice(0, 40)
      if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name)) return json(response, 400, { error: "that name is reserved" })
      if (body.action === "reset") return json(response,409,{error:"Confirm the reset in local Settings or /prebuild."})
      if (!name) return json(response, 400, { error: "a name is needed" })
      json(response, 200, { ok: true })
      return webRelaunch({ user: name, create: body.action === "new" })
    }
    case "box": {
      if (!who.local || !request.headers.authorization) return json(response,403,{error:"Local desktop access required"})
      const { createBox, refreshBox, launchBox } = await import("./box")
      try {
        if (body.action === "open") {
          await launchBox(body.id)
          return json(response,200,{ok:true})
        }
        const where = path.resolve(app.cwd, String(body.dir || ".").replace(/^~(?=$|\/)/, os.homedir()))
        if (!existsSync(where) || !statSync(where).isDirectory()) return json(response,400,{error:"Select an existing folder."})
        const box = body.action==="register" ? await refreshBox(where) : await createBox(String(body.name ?? "Clanker-Box").trim(),where)
        return json(response,200,{ok:true,id:box.id,name:box.name,dir:box.dir})
      } catch (error) { return json(response,400,{error:error.message}) }
    }
    case "command": {
      if (String(body.id) === "auth.login" && (!who.local || !request.headers.authorization))
        return json(response, 403, { error: "Use the local app to manage provider logins." })
      if (["app.devupdate","servers.show","work.memoryclean","settings.factory","settings.reset","settings.reset.new","setup.preset","setup.preset.new"].includes(body.id)) {
        if (!who.local) return json(response,403,{error:"Use the local app for this setting."})
        if (body.key && !session) return json(response,409,{error:"The selected chat is no longer open."})
      }
      if(String(body.id).startsWith("repo.") && (!who.local || !session || !request.headers.authorization))
        return json(response,403,{error:"Use the local app for Git actions."})
      if (["tools.setup","tools.recommended"].includes(body.id) && body.newChat === true) {
        const { openToolSetup } = await import("../component/tool-setup")
        openToolSetup(undefined, {model:String(body.model??""),agent:String(body.agent??"")}, body.id === "tools.recommended")
        return json(response, 200, {ok:true})
      }
      // A stale browser tab must never redirect a close command to the terminal's focused chat.
      if ((body.id === "tab.close" || body.id === "tab.close.right") && !session)
        return json(response, 409, { error: "Select an open tab first." })
      focusSession(session)
      const invoke = () => runCommand(String(body.id ?? ""))
      const ok = who.local ? invoke() : withRemoteLinkInput(invoke)
      return json(response, ok ? 200 : 404, ok ? { ok: true } : { error: "no such command here" })
    }
    case "dialog": {
      if (!who.local && dialogMirror()?.localOnly) return json(response,403,{error:"Use the local app for this setting."})
      const op = String(body.op ?? "")
      const setup = dialogMirror()?.kind === "toolsetup"
      if (setup && body.seq === undefined) return json(response,409,{ error:"Refresh the setup picker." })
      let done = await (who.local ? mirrorAct(op,body) : withRemoteLinkInput(() => mirrorAct(op,body)))
      if (setup && done !== true && op === "action" && body.keybind === "run")
        return json(response,409,{error:"The setup or destination changed. Review the current selection."})
      // A dialog the mirror can't read still closes.
      if (done === false && op === "close" && dialogStack.open) {
        dialogStack.pop()
        done = true
      }
      if (done === true) return json(response, 200, { ok: true })
      if (done === "unknown") return json(response, 404, { error: "that option is not in the dialog any more" })
      return json(response, 409, { error: "that dialog is not open any more" })
    }
    case "openurl": {
      // A link opens on this computer's screen: only for the page on this computer (a device opens links itself).
      if (!who?.local) return json(response, 403, { error: "open the link on this device" })
      const target = String(body.url ?? "")
      if (!/^https?:\/\//i.test(target)) return json(response, 400, { error: "only web links" })
      const [command, list] = openCommand(target)
      spawn(command, list, { stdio: "ignore", detached: true }).unref()
      return json(response, 200, { ok: true })
    }
    case "quit":
      json(response, 200, { ok: true })
      return webRelaunch({ quit: true })
  }
  return json(response, 404, { error: "unknown" })
}

/** Start the web app's server (headless Clanker-Code only): 127.0.0.1, the port and token the launcher chose. */
export function startWebServer(memory, env = {}) {
  screen = memory
  webEnvSaved = env
  webToken = env.CLANKER_WEB_TOKEN || randomBytes(18).toString("base64url")
  webCode = env.CLANKER_WEB_CODE
  // The memory renderer is this window's screen for remote devices too, unless src/index.jsx registered one already.
  if (!source)
    setRemoteScreen({
      kind: "headless",
      capture: () => memory.captureSpans(),
      input: (bytes) => memory.renderer.stdin.emit("data", bytes),
      resize: (cols, rows) => memory.resize(cols, rows),
    })
  watchDialogs()
  const port = Number(env.CLANKER_WEB_PORT) || 7790
  listenToSessions()
  // Nothing draws by itself without a terminal: a few frames a second keep layout, scrolling and the view current.
  let drawing = false
  setInterval(() => {
    if (drawing) return
    drawing = true
    memory.renderOnce().catch(() => {}).finally(() => (drawing = false))
  }, 120).unref?.()
  webServer = http.createServer((request, response) => void handle(request, response, "web"))
  return new Promise((resolve, reject) => {
    webServer.once("error", reject)
    webServer.listen(port, "127.0.0.1", () => {
      log("web server", `http://127.0.0.1:${port}/`)
      // The launcher waits for this line.
      console.error(`CLANKER_WEB_READY ${port}`)
      resolve(port)
    })
  })
}
