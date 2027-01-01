import { CLANKER_ENGINE, CLANKER_MODEL_PREFIX, CLANKER_MCP, canonicalEngine, canonicalModel } from "./identity.js"
import { clankerEnv } from "./environment.js"
import { assignmentFile, projectInstructions } from "./workerfiles.js"
import { inspectionReminders } from "./rea-policy.js"
import { reaServerAvailable } from "../../tools/rea/server.js"
import { antiPolicy } from "./anti-slop"
import { activeBrand, alertProvider, configuredBrand } from "./provideralerts.js"
import { localRecordCommand, recordNotice } from "./localrecord.js"
import { recordPlan, removePlan } from "./current-plan.js"
import { extraModes, enabledRows, localChoice, availableSetups, useSetup, presetOption, presetReaSettings } from "./setupchoices.js"
import { availableServerMode } from "./server-tools.js"
import { generationDenial } from "../../tools/studio/generation-policy.mjs"
import { creatorState } from "../../tools/studio/creative.mjs"
import { optionalPart, profilePartMode } from "./profile-policy.js"
import { waitingPrompt, setPromptPaused, moveWaiting, editWaiting, mergeRows } from "./promptqueue.js"
import { TranscriptReplay } from "./replay.js"
import { compactReply, eventTime, missingTimes, recordChunk, restoreTimes } from "./replay-time.js"
import { recordedTime } from "./transcript-time.js"
import { appendCompaction, compactionNotice, hasCompaction, insertCompaction } from "./compaction.js"
import { breakEnd, nextWeekly, weeklyLabel } from "./weekly"
import { eligibleModels, excludedClaudeRoute, excludedModel, routeBrand, routeExcluded } from "./modelpolicy.js"
import { currentClaudeModels } from "./modelpicker"
import { pathToFileURL } from "node:url"
import { acpTools } from "./acptools"
import { ClankerClient } from "./clankerclient"
import { mergeQuota, providerPercent, quotaChannel, quotaLogin, quotaWindows, watchQuotaExpiry } from "./quotasync"
import { speakerSlots } from "./companion.js"
import { createVoiceDraft } from "./voicedraft.js"
import { discardVoiceNote, startVoiceRecording, transcribeVoiceNote, voiceNoteWav } from "./voicenote.js"
import { acceptsRecording, audioTransportFor, directRecording, recordingBlocks } from "./voiceprompt.js"
import { spokenAnswer, restoreVoiceLinks, saveVoiceLinks, atomicText, linkConversation, memoryEnabled, hasMemoryPreferences, migrateSelection, openMemories, readConversation, sessionChain, writeConversation } from "./conversations"
import { compactMemories, pendingMemory, prepareBoxMemory, resetMemoryContext, sessionStore } from "../feature-plugins/memorytools"
import os from "node:os"
import { findBinary } from "./platform"
import {
  createSdkMcpServer,
  getSessionMessages,
  query,
  tool,
  claudeAvailable, claudeExecutable, claudeSdk,
} from "./claudesdk"
import { batch, createMemo, createRoot, createSignal } from "solid-js"
import { createStore, produce, reconcile, unwrap } from "solid-js/store"
import { randomUUID } from "node:crypto"
import { z } from "zod"
import { execFile } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs"
import { readdir as readdirAsync, stat as statAsync } from "node:fs/promises"
import { portableRead } from "./transcripts.js"
import { diffLines, structuredPatch } from "diff"
import path from "node:path"
import { AcpClient, acpToolProgress, acpToolInput, acpToolName, opencodeApi } from "./acp"
import { nativeOptions, optionRequest } from "./nativeoptions.js"
import { nativeChanges, codexApprovalOption, openingPermission } from "./nativechanges.js"
import { attachmentMeta } from "./attachments"
import { modPlugins, modsShows } from "./mods"
import { billingLabel, catalog, codexContext, modelMeta, setCatalog, SUBAGENT_TIERS, tierModels } from "./catalog"
import { config, flushConfig, saveConfig, syncQueuePreference, syncSavedQueue } from "./config"
import { effectiveLimit, formatLimit, limitChoice } from "./contextlimit"
import { VARIANT } from "./local"
import { log } from "./log"
import { dataDir, stateDir } from "./paths"
import { claimCodexThread } from "./windows"
import { prepareClaudeBox } from "./box"
import { sessionMcpPlan } from "./mcp"
import { acpMcpRows, acpMcpServers, mcpRows, requestedMcpScopes, normalizeScopes, sameScopes } from "./mcp-routing.js"
import { localBranch } from "./files.js"
import { apiKeyFor, harnessModel, opencodeModel, providerEnv, providerKind, providerName, providers, refreshHarnessModels, refreshProviders, routerEnv, splitModel, updateModelFavorites, workerModelOptions } from "./providers"
import { codexModels, acpEffort, acpModels, acpModes, harnessById, harnessLaunch, harnessModelName, rememberHarnessModels } from "./harnesses"
import { ensureHarnessSession, markHarnessSession } from "./harnesshome"
import { codexStats, harnessSessionEngine, nativeHistory, nativeTimingHistory } from "./harnesssessions"
import { chosenVariant, modelVariants } from "./variants"
import { effortChoices, instantEffort, isSolInstant } from "./solinstant"
import { acpWorkerSettings, mergeWorkerSettings, routedSettings, workerSettings } from "./workeridentity.js"
import { configuredRole, currentMix, mainProfile, nativeRoleGuidance, workerContext, workerInstructions, workerOptions, workerProfilesEnabled, workerProfileTool, workerRoleLimits } from "./workerprofiles.js"
import { sessionSpend, spendSnapshot } from "./spendhistory"
import { accessEngine, accessFor } from "./access"
import { sdkLaunchOptions } from "./sdkdefaults.js"
import { observeMeter, observePlan, recordUsage, renameUsage } from "./usagehistory"
import { sharedStateDir, claimResetOffer, fetchPlanUsage, fetchResetOffer, isLimitError, limitResetTime, onSharedPlanUsage, planDetails, publishPlanUsage } from "./usage"
import { liveWindow, startSpendLedger } from "./planspend"
import { displayQuota, indexedChildren, observeCodexHits, savedCodexTokens, startCodexLedger, workerStream } from "./codexusage"
import { codexChildKey, workerTranscript } from "./codexworkers"
import { isWorker, isSubagentTool } from "./tasklist"
import { combineQueued, nextPromptBatch, queuedText, sdkCommand, steerText, supportsSteering, waitingSteerReason } from "./followups"
import { currentFollowupMode, queuePolicy } from "./queueconfig"
export { isSubagentTool } from "./tasklist"
import { codexDollars } from "./codexcost"
import { reasoningActivity, reasoningForTurn } from "./transcriptparts"
import { cumulativeSpend, providerKey } from "./cumulative"
import { createSessionUsage } from "./apivalue.js"

// Claude Code's model list as a Claude-login process reports it. A process pointed at another provider
// renames every Claude alias to that provider's model (and drops some), so those tabs use this list.
const claudeModelsFile = path.join(stateDir, "claude-models.json")
let claudeModels              = (() => {
  try {
    return eligibleModels(JSON.parse(readFileSync(claudeModelsFile, "utf8")))
  } catch {
    return []
  }
})()

/** The Claude models Claude Code offers with a Claude login (cached from the last such process). */
export function claudeModelList() {
  return claudeModels
}

function rememberClaudeModels(models             ) {
  models = eligibleModels(models)
  if (!models.length || JSON.stringify(models) === JSON.stringify(claudeModels)) return
  claudeModels = models
  updateModelFavorites([], models)
  try {
    mkdirSync(stateDir, { recursive: true })
    writeFileSync(claudeModelsFile, JSON.stringify(models))
  } catch (error) {
    log("claude models write failed", error)
  }
}

/**
 * Each conversation keeps its own reasoning level (variant). The level remembered per model is only the starting
 * point for a new conversation: opening an older one used to take whatever that model was last set to elsewhere.
 */
function rememberSessionEffort(sessionID, effort) {
  const value = effort ?? "default"
  if (!sessionID || config.sessionEffort?.[sessionID] === value) return
  const list = { ...config.sessionEffort }
  delete list[sessionID]
  list[sessionID] = value
  const keys = Object.keys(list)
  for (const key of keys.slice(0, Math.max(0, keys.length - 300))) delete list[key]
  config.sessionEffort = list
  saveConfig()
}

/**
 * The level a conversation was on: Clanker-Code's own record, else the level its transcript last ran at (Claude Code
 * saves it with every request), else the one last chosen for its model. Found in the transcript, it is recorded,
 * so it is the session's own from then on.
 */
function sessionEffort(sessionID, model, history) {
  const own = sessionID ? config.sessionEffort?.[sessionID] : undefined
  if (own !== undefined) return own === "default" ? undefined : own
  const ran = history?.findLast((entry) => entry.type === "assistant" && typeof entry.effort === "string")?.effort
  if (ran && sessionID && !splitModel(model)) {
    rememberSessionEffort(sessionID, ran)
    return ran
  }
  return storedEffort(model)
}

/** Remember which model a conversation runs on (newest last, capped). */
function rememberSessionModel(sessionID                    , model        ) {
  if (!sessionID || config.sessionModels?.[sessionID] === model) return
  const list = { ...config.sessionModels }
  delete list[sessionID]
  list[sessionID] = model
  const keys = Object.keys(list)
  for (const key of keys.slice(0, Math.max(0, keys.length - 300))) delete list[key]
  config.sessionModels = list
  saveConfig()
}

/**
 * The model a saved conversation used: Clanker-Code's own record, else the last model in its transcript.
 * The transcript only has the bare id, so a provider model is matched against the user's recent ones.
 */
function savedModel(sessionID        , history       )                     {
  const own = config.sessionModels?.[sessionID]
  if (own) return own
  const id = history.findLast((entry) => entry.type === "assistant" && entry.message?.model && entry.message.model !== "<synthetic>")?.message.model


  if (!id) return undefined
  const known = [...(config.favoriteModels ?? []), ...(config.recentModels ?? [])]
  const provider = known.find((value) => splitModel(value)?.model.replace(VARIANT, "") === id.replace(VARIANT, ""))
  if (!id.startsWith("claude-")) return provider
  return claudeModels.find((model) => ["opus", "sonnet", "haiku"].includes(model.value) && model.resolvedModel === id)?.value ?? id
}

// ---------------------------------------------------------------------------
// Transcript model (shaped after opencode's session messages)
// ---------------------------------------------------------------------------






































/** What a prompt carries besides its text. */


const attr = (value        ) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")

/** The tag that introduces an attachment; history conversion reads it back (see attachmentsFromHistory). */
function attachmentTag(item            , close = true) {
  const fields                                          = [
    ["kind", item.kind],
    ["name", item.name],
    ["token", item.token],
    ["path", item.path],
    ["mime", item.mime],
    ["size", item.size],
    ["width", item.width],
    ["height", item.height],
    ["duration", item.duration ? Math.round(item.duration * 10) / 10 : undefined],
  ]
  const attrs = fields
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([key, value]) => `${key}="${attr(String(value))}"`)
    .join(" ")
  return `<attachment ${attrs}${close ? " />" : ">"}`
}

/** Claude Code content blocks for attachments: images and PDFs as such, text files inline, the rest by path. */
function attachmentBlocks(attachments              )        {
  const blocks        = []
  for (const item of attachments) {
    if (item.kind === "image" && item.data) {
      blocks.push({ type: "text", text: attachmentTag(item) })
      blocks.push({ type: "image", source: { type: "base64", media_type: item.mime, data: item.data } })
    } else if (item.kind === "pdf" && item.data) {
      blocks.push({ type: "text", text: attachmentTag(item) })
      blocks.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: item.data }, title: item.name })
    } else if (item.kind === "text" && item.text !== undefined) {
      blocks.push({ type: "text", text: `${attachmentTag(item, false)}\n${item.text}\n</attachment>` })
    } else {
      const hint =
        item.kind === "dir"
          ? "a folder: look inside it as needed"
          : item.kind === "video"
            ? "a video file: inspect it from disk as needed (e.g. ffprobe, or ffmpeg to extract frames)"
            : item.kind === "audio"
              ? "an audio file: inspect it from disk as needed (e.g. ffprobe)"
              : item.kind === "binary"
                ? "a binary file: read it from disk as needed"
                : "too large to inline: read it from disk as needed"
      blocks.push({ type: "text", text: `${attachmentTag(item, false)}${hint}</attachment>` })
    }
  }
  return blocks
}

/** Attachments of a stored prompt, rebuilt from its content blocks (tags, images, documents). */
function attachmentsFromHistory(content       )               {
  const out               = []
  for (let i = 0; i < content.length; i++) {
    const block = content[i]
    if (block?.type === "image" && !(content[i - 1]?.type === "text" && String(content[i - 1].text).startsWith("<attachment "))) {
      out.push({ kind: "image", name: "image", mime: block.source?.media_type ?? "image/png", data: block.source?.data })
      continue
    }
    if (block?.type !== "text" || !String(block.text).startsWith("<attachment ")) continue
    const text = String(block.text)
    const head = text.match(/^<attachment ([^>]*?)\s*\/?>/)
    if (!head) continue
    const fields                         = {}
    for (const match of head[1].matchAll(/(\w+)="([^"]*)"/g))
      fields[match[1]] = match[2].replace(/&lt;/g, "<").replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    const item             = {
      kind: (fields.kind                      ) ?? "text",
      name: fields.name ?? "file",
      token: fields.token,
      path: fields.path,
      mime: fields.mime ?? "application/octet-stream",
      size: fields.size ? Number(fields.size) : undefined,
      width: fields.width ? Number(fields.width) : undefined,
      height: fields.height ? Number(fields.height) : undefined,
      duration: fields.duration ? Number(fields.duration) : undefined,
    }
    const next = content[i + 1]
    if (item.kind === "image" && next?.type === "image") {
      item.data = next.source?.data
      i++
    } else if (item.kind === "pdf" && next?.type === "document") i++
    else if (item.kind === "text" && !head[0].endsWith("/>")) {
      const body = text.slice(head[0].length).replace(/<\/attachment>\s*$/, "").replace(/^\n/, "").replace(/\n$/, "")
      item.text = body.split("\n").slice(0, 200).join("\n")
      item.lines = body.split("\n").length
    }
    out.push(item)
  }
  return out
}

/**
 * The same for another harness (ACP content blocks), within what it said it takes (initialize's promptCapabilities):
 * embedded files only with `embeddedContext`, images only with `image`. Every agent takes a link to a file
 * (`resource_link`, ACP's baseline), so a file it can't take inline goes as one and the harness reads it itself
 * (DeepSeek Harness 0.2.2 refuses the whole prompt over an embedded resource). `left` names what could go neither way.
 */
function attachmentAcp(attachments              , caps = {})        {
  const blocks        = []
  const left = []
  const embedded = caps.embedded === true
  const image = caps.image === true
  for (const item of attachments) {
    const uri = item.path ? pathToFileURL(item.path).href : `attachment:${item.name}`
    const link = () => (item.path ? blocks.push({ type: "resource_link", uri, name: item.name, mimeType: item.mime, size: item.size }) : left.push(item.name))
    if (item.kind === "image" && item.data) {
      if (image) blocks.push({ type: "image", mimeType: item.mime, data: item.data, uri: item.path ? uri : undefined })
      else link()
    } else if (item.kind === "pdf" && item.data) {
      if (embedded) blocks.push({ type: "resource", resource: { uri, mimeType: item.mime, blob: item.data } })
      else link()
    } else if (item.kind === "text" && item.text !== undefined) {
      if (embedded) blocks.push({ type: "resource", resource: { uri, mimeType: "text/plain", text: item.text } })
      // Plain text, which every agent takes (a link alone is no use without tools, as in Chat mode).
      else blocks.push({ type: "text", text: `[${item.name}${item.path ? ` — ${item.path}` : ""}]\n${item.text}\n[end of ${item.name}]` })
    } else link()
  }
  return { blocks, left }
}


























/** An MCP server's request for input, waiting for the user. */































export const AGENTS          = [
  { id: "build", name: "Build", mode: "default" },
  { id: "plan", name: "Plan", mode: "plan" },
]









































































/** Where a mod element's handler lives (stamped by the engine on each Button, Input, Select). */




/** `hit`: Anthropic refused a request on this window; it reads as full until it resets. */


// ---------------------------------------------------------------------------
// Streaming input queue for the SDK
// ---------------------------------------------------------------------------

class InputQueue                                          {
          items                   = []
          waiters                                                       = []
          closed = false
  push(message                ) {
    const waiter = this.waiters.shift()
    if (waiter) waiter({ value: message, done: false })
    else this.items.push(message)
  }
  close() {
    this.closed = true
    for (const waiter of this.waiters.splice(0)) waiter({ value: undefined, done: true })
  }
  [Symbol.asyncIterator]()                                {
    return {
      next: () => {
        const item = this.items.shift()
        if (item) return Promise.resolve({ value: item, done: false })
        if (this.closed) return Promise.resolve({ value: undefined, done: true })
        return new Promise((resolve) => this.waiters.push(resolve))
      },
    }
  }
}

// ---------------------------------------------------------------------------
// Events (shared by all sessions)
// ---------------------------------------------------------------------------


const listeners = new Set                               ()

export function onSessionEvent(fn                               ) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** Account-wide plan usage, refreshed from whichever session talks to Claude Code last. */
export const [limits, setLimits] = createStore






  ({})

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build and Plan plus the user's own modes (config.agentModes: a name, a permission mode, an instruction). */
export function agentList() {
  const core=[...AGENTS,CHAT_MODE,...extraModes]
  const own=(config.agentModes??[]).filter(row=>row?.id && row.name && row.id!=="fullauto" && !core.some(item=>item.id===row.id))
  return [...core,...own,...(config.autoModesEnabled ? [{id:"fullauto",name:"FULLAUTO",mode:"default",prompt:""}] : [])]
}

export function currentModeIds() {
  const available=agentList().map(row=>row.id)
  const ids=(config.activeModes??["build","plan","chat",...(config.agentModes??[]).map(row=>row.id)])
    .filter(id=>available.includes(id))
  return ids.length ? ids : ["build","plan","chat"]
}

/**
 * Chat: the tab behaves as a plain chat (answers from what it knows and the conversation, no tools unless asked).
 * New chats start in it unless Settings → "New chats start in Chat mode" is off.
 */
export const CHAT_MODE = {
  id: "chat",
  name: "Chat",
  mode: "default",
  prompt:
    "This is a plain conversation. Answer directly, like a chat assistant, from what you know and what is in this conversation. Do not use tools (no reading or changing files, no commands, no web, no subagents) unless the user asks for that in so many words. If something would need tools, say so in a line and let the user decide; they can switch to Build mode.",
}
export const defaultAgentMode = () => (config.chatByDefault === false ? undefined : CHAT_MODE.id)

export function agentIndex(id        ) {
  return Math.max(0, agentList().findIndex((agent) => agent.id === id))
}

export function agentName(id) {
  return agentList().find((agent) => agent.id === id)?.name ?? (id === "plan" ? "Plan" : "Build")
}

let claudeVersion
let versionWaiters
function readVersion(executable                    , done                           ) {
  if (claudeVersion) return done(claudeVersion)
  // One `claude --version` at a time: several tabs starting together wait for the same answer.
  if (versionWaiters) return void versionWaiters.push(done)
  versionWaiters = [done]
  execFile(executable ?? "claude", ["--version"], { timeout: 5000 }, (error, stdout) => {
    const waiting = versionWaiters ?? []
    versionWaiters = undefined
    const match = error ? null : stdout.match(/(\d+\.\d+\.\d+)/)
    if (!match) return
    claudeVersion = match[1]
    for (const fn of waiting) fn(match[1])
  })
}

/**
 * How the SDK hands MCP servers and inline settings to Claude Code. SDK 0.3.333 sends `mcpServers` over stdin by
 * default (Claude Code 2.1.326+) and 0.3.345 can do the same for `settings` (2.1.327+, off the command line where
 * other users of the machine could read it). An older `claude` exits at startup on either: keep it on argv.
 * Unknown version (first start, still being read): the bundled defaults.
 */
function deliveryFor(executable                    ) {
  if (!executable) return { settingsDelivery: "initialize" }
  if (!claudeVersion) return {}
  const [major, minor, patch] = claudeVersion.split(".").map(Number)
  const old = major < 2 || (major === 2 && (minor < 1 || (minor === 1 && patch < 327)))
  return old ? { mcpServersDelivery: "argv", settingsDelivery: "argv" } : { settingsDelivery: "initialize" }
}

export function errorMessage(error         ) {
  if (error instanceof Error) return error.message
  if (typeof error === "string") return error
  try {
    return JSON.stringify(error)
  } catch {
    return String(error)
  }
}

export function prettyModel(id        ) {
  id = canonicalModel(id)
  // DeepSeek Harness's model ids are opaque selectors ("[\"deepseek-official\",\"deepseek-v4-flash\"]"): read as
  // the name it lists for that model, or as its plain model part.
  if (id.startsWith("[")) {
    const named = harnessModelName(id)
    if (named) return named
    try {
      const parts = JSON.parse(id)
      if (Array.isArray(parts) && parts.length) return String(parts[parts.length - 1])
    } catch {}
  }
  const match = id.match(/^claude-([a-z]+)-(\d+)(?:-(\d+))?/)
  // Clanker-Code's GPU-sized local variants ("qwen3:4b-clanker88k") read as the model itself.
  if (!match) return id.replace(/-(?:clanker|ccode|acode|occ)\d+k$/, "")
  const family = match[1][0].toUpperCase() + match[1].slice(1)
  return `Claude ${family} ${match[2]}${match[3] && match[3].length < 3 ? "." + match[3] : ""}`
}

function toolResultText(content     )         {
  if (typeof content === "string") return content
  if (Array.isArray(content))
    return content
      .map((block) => (block.type === "text" ? block.text : block.type === "image" ? "[image]" : ""))
      .filter(Boolean)
      .join("\n")
  return ""
}

function parseJson(raw        )                                  {
  try {
    return JSON.parse(raw)
  } catch {
    // Close an unterminated streaming object so partial input can be shown.
    for (const suffix of ['"}', "}", '"]}', "]}", '""}']) {
      try {
        return JSON.parse(raw + suffix)
      } catch {}
    }
    return undefined
  }
}

function toolTitle(name        , input                     ) {
  const target = input.file_path ?? input.path ?? input.pattern ?? input.command ?? input.url ?? input.query ?? input.description
  return target ? `${name} ${String(target).split("\n")[0]}` : name
}

function assistantError(code        , msg     ) {
  const text = (msg?.content ?? []).find((block     ) => block.type === "text")?.text
  if (text) return text
  const map                         = {
    authentication_failed: "Not logged in to Claude Code (or the login expired) — run /login",
    billing_error: "Billing error",
    rate_limit: "Rate limited",
    overloaded: "API overloaded",
    max_output_tokens: "Response hit the maximum output tokens",
  }
  return map[code] ?? code
}

function countDiff(result     ) {
  let additions = 0
  let deletions = 0
  for (const hunk of result?.structuredPatch ?? []) {
    for (const line of hunk.lines ?? []) {
      if (line.startsWith("+")) additions++
      else if (line.startsWith("-")) deletions++
    }
  }
  return { additions, deletions }
}

const ansiPattern = /\x1b\[[0-9;]*[A-Za-z]/g
export function stripAnsi(text        ) {
  return text.replace(ansiPattern, "")
}

export function relativeTo(cwd        , file        ) {
  if (!file) return file
  if (file.startsWith(cwd + "/")) return file.slice(cwd.length + 1)
  const home = os.homedir()
  if (home && file.startsWith(home + "/")) return "~/" + file.slice(home.length + 1)
  return file
}

/** Normalise SDK utilization values (0-1 fractions or 0-100 percentages) to a percentage. */
function percent(value        ) {
  return value <= 1 ? value * 100 : value
}

function updateLimitsFromUsage(usage     ) {
  if (!usage) return
  if (!usage.rate_limits_available || !usage.rate_limits) {
    // No plan numbers in this fallback reading: windows already known (from the usage poll) stay on show.
    if (!limits.fiveHour && !limits.week) setLimits({ available: false, updated: Date.now() })
    return
  }
  // SDK 0.3.335: utilization_precise is the same reading to one decimal (display only: a blocked account can read
  // just under 100 there, so a full window keeps the whole-number reading).
  const window = (w     )                              =>
    w && typeof w.utilization === "number"
      ? {
          utilization: providerPercent(w.utilization, w.utilization_precise),
          observedAt: Date.now(),
          resetsAt: w.resets_at ? Date.parse(w.resets_at) : undefined,
        }
      : undefined
  setLimits({
    available: true,
    // Claude Code's own reading leaves windows out now and then: keep the last known one rather than dropping it.
    fiveHour: window(usage.rate_limits.five_hour) ?? (limits.rolling === false ? undefined : limits.fiveHour),
    week: window(usage.rate_limits.seven_day) ?? limits.week,
    updated: Date.now(),
  })
  shareLimits()
}

let usageInflight = false
let usageLast = 0

// Exact plan usage straight from Anthropic, polled every 2 minutes for the whole app (with 429 backoff).
let planPoll
let planInflight = false
let planExact = false

let planLast = 0

/** Refresh the exact plan usage (throttled to one request per 15 s unless forced); true when it came from Anthropic. */
// The provider poll slows down when idle. Local token updates run independently.
let lastWork = 0
const working = () => Date.now() - lastWork < 45_000

export async function pollPlanUsage(force = false) {
  if (planInflight || (!force && Date.now() - planLast < (working() ? 55_000 : 30_000))) {
    checkAutoResume()
    return planExact
  }
  planInflight = true
  planLast = Date.now()
  try {
    const usage = await fetchPlanUsage(force, working() ? 55_000 : 100_000)
    planExact = !!usage
    // Claude Code rewrites the plan into its credentials when the login refreshes (e.g. after a plan change).
    void planDetails().then((plan) => {
      if (plan && plan.type !== catalog.plan) setCatalog("plan", plan.type)
      if (plan && plan.label !== catalog.planLabel) setCatalog("planLabel", plan.label)
    })
    if (usage) {
      applyUsage(usage)
      checkFableReturn()
    }
    // At the 5-hour wall Anthropic may offer a reset: look (at most once a minute).
    if (limits.rolling !== false && (limits.fiveHour?.utilization ?? 0) >= 99) void checkResetOffer()
    else if (limits.offer) setLimits("offer", undefined)
    checkAutoResume()
    return planExact
  } finally {
    planInflight = false
  }
}

/**
 * Anthropic refuses a request when it would go past the limit, so the last reading can be e.g. 97% while
 * you are already blocked. A window that refused a request stays full until its reset time while later
 * readings stay near full; a reading well below that (a changed subscription, an early reset) wins.
 */
function keepHit(current                             , next                             ) {
  const nearFull = (next?.utilization ?? 100) >= 90
  if (current?.hit && nearFull && current.resetsAt && current.resetsAt > Date.now() && (!next?.resetsAt || Math.abs(next.resetsAt - current.resetsAt) <= 60_000))
    return { ...current, utilization: Math.max(100, next?.utilization ?? 0) }
  return next
}

// Only the plan-wide windows drive the two meters; per-model weekly windows (seven_day_opus, …) have their own
// dates and used to overwrite the weekly meter's.
const windowKey = (type                    ) => (type === "five_hour" ? "fiveHour" : type === "seven_day" ? "week" : undefined)

/** A request was refused by a plan limit: show that window full (until it resets) and re-read the real numbers. */
export function markLimitHit(type         , resetsAt         ) {
  let key = windowKey(type)
  if (type && !key) {
    // A named model allowance has its own deadline. Never turn it into
    // a plan-wide refusal by guessing the fuller of the two main meters.
    void pollPlanUsage(true)
    return type
  }
  if (!key) {
    // Unknown window (e.g. only an error text): the fuller of the two.
    key = limits.fiveHour && (limits.fiveHour.utilization ?? 0) >= (limits.week?.utilization ?? 0) ? "fiveHour" : "week"
  }
  // A plan without a rolling limit (Ultra) can only be stopped by a weekly one.
  if (key === "fiveHour" && limits.rolling === false) key = "week"
  const current = limits[key                       ]
  setLimits(key                       , { utilization: 100, resetsAt: resetsAt ?? current?.resetsAt, hit: true, observedAt: Date.now() })
  setLimits("available", true)
  shareLimits()
  void pollPlanUsage(true)
  if (key === "fiveHour") void checkResetOffer(true)
  return key
}

// ---------------------------------------------------------------------------
// Limit resets Anthropic offers at the 5-hour wall (see fetchResetOffer). Shown as a button at the bottom left;
// with auto-resume on (and "Use limit resets" not turned off) it is used by itself once the limit is reached.
// ---------------------------------------------------------------------------

const limitResetListeners = new Set()
let claiming = false

/** Re-read the offer (after a 5-hour limit hit); claim it at once when auto-resume may. */
export async function checkResetOffer(force = false) {
  if (limits.rolling === false) return
  const offer = await fetchResetOffer(force)
  if (JSON.stringify(offer) !== JSON.stringify(limits.offer)) {
    setLimits("offer", offer)
    shareLimits()
  }
  const blocked = (limits.fiveHour?.utilization ?? 0) >= 99
  if (offer && blocked && config.autoResume !== false && config.autoLimitReset !== false) await useLimitReset(true)
}

/** The 5-hour limit was reset (here or by Claude Code's own /limit-reset): waiting and paused tabs go on now. */
export function limitWasReset() {
  const before = limits.fiveHour?.resetsAt
  // The whole window object goes: a merge would keep `hit` from the refused one.
  setLimits("fiveHour", reconcile({ utilization: 0 }))
  setLimits("offer", undefined)
  // Published with the numbers: the other Clanker-Code windows wake their own tabs too (applySharedUsage).
  lastReset = Date.now()
  shareLimits()
  void pollPlanUsage(true)
  wakeAfterReset(before)
}

// When this window last learned of a 5-hour reset (here or from another window); a shared one from before this
// window started doesn't count (its tabs weren't waiting then).
let lastReset = 0
const loadedAt = Date.now()

/** The 5-hour window is new: only the tabs and pauses held by it go on (`before`: its reset time until now). */
function wakeAfterReset(before) {
  for (const session of waitingResume) if (!session.disposed && session.store.resumeAt !== undefined && waitsForFiveHour(session, before)) setResumeAt(session, Date.now())
  checkAutoResume()
  for (const fn of limitResetListeners) fn()
}

/** Use the offered reset. Resolves to a sentence for the user. */
export async function useLimitReset(auto = false) {
  const offer = limits.offer
  if (!offer || claiming) return claiming ? "A limit reset is already on its way" : "No limit reset is offered right now"
  claiming = true
  try {
    const result = await claimResetOffer(offer)
    setLimits("offer", undefined)
    if (result === "reset") {
      log(`limit reset used${auto ? " automatically" : ""}`)
      limitWasReset()
      return `5-hour limit reset${offer.weekly ? " · it still counts toward your weekly limit" : ""}`
    }
    void checkResetOffer(true)
    return {
      already_used: "This week's limit reset was already used",
      not_limited: "Nothing to reset: the 5-hour limit isn't reached",
      ineligible: "A limit reset isn't available for this account right now",
      auth_error: "Couldn't reset the limit with this login: run /login, then try again",
      rate_limited: "Couldn't reset the limit right now: try again in a moment",
    }[result] ?? "Couldn't reset the limit right now: try again in a moment"
  } finally {
    claiming = false
  }
}

/** Hand what this window knows to every other Clanker-Code window (they pick it up on the next local file tick). */
function shareLimits() {
  observePlan(limits)
  // `offer` as null when there is none: JSON drops undefined, and the other windows would keep a used offer.
  publishPlanUsage({ fiveHour: limits.fiveHour, week: limits.week, all: limits.all, scoped: limits.scoped, rolling: limits.rolling, extra: limits.extra, offer: limits.offer ?? null, resetAt: lastReset || undefined })
}

// The shared ledger adds work since each confirmed observation for display.
export { liveWindow }

function applyUsage(usage) {
  // Only an Ultra plan has no rolling limit. A reading without the 5-hour window (the API leaves it out now and then,
  // and an older Clanker-Code may share such a reading as "no rolling limit") doesn't hide the 5-hour meter any more:
  // the last known window stays, or 0% once it has reset.
  const rolling = catalog.plan === "ultra" ? false : usage.rolling === true || catalog.plan ? true : limits.rolling
  const lastFive = limits.fiveHour?.resetsAt > Date.now() ? limits.fiveHour : { utilization: 0, resetsAt: undefined }
  setLimits({
    available: true,
    rolling,
    fiveHour: rolling === false ? undefined : (keepHit(limits.fiveHour, usage.fiveHour) ?? (usage.fiveHour ? undefined : lastFive)),
    week: keepHit(limits.week, usage.week) ?? (usage.week === undefined && limits.week?.resetsAt > Date.now() ? limits.week : undefined),
    all: usage.all ?? limits.all,
    scoped: usage.scoped ?? limits.scoped,
    extra: usage.extra ?? limits.extra,
    updated: Date.now(),
  })
  observePlan(limits)
}

// ---------------------------------------------------------------------------
// Fable fallback and return (sidebar, under the pause bar; Settings → Fable fallback… / Back to Fable…)
//  - fallback: a Fable tab that hits the Fable limit (or would pause before it) goes on at once on another model
//    (Opus by default) with its reasoning level raised (+1 by default). Off by default.
//  - return: once a Fable limit that was used up resets, tabs on Opus, Sonnet or Haiku go back to Fable with their
//    level lowered (Opus 1, Sonnet 2, Haiku 3 levels by default; each model can be left out). On by default.
// ---------------------------------------------------------------------------

export const LEVELS = ["low", "medium", "high", "xhigh", "max"]

// ---------------------------------------------------------------------------
// Schedules (sidebar: Schedules, Resume at, Stop at, Break). What each tab is planned to do, stored per session
// (config.sessionSchedules[id]); a session with none yet starts from its earlier settings, else from the schedule
// for new sessions (config.newSessionSchedule). Entries:
//   { kind: "stop", at }                  stop at a time (then paused until a resume, or by hand)
//   { kind: "stop", window, percent }     stop once when a plan limit reaches a level (goes on when it resets)
//   { kind: "stop", guard }               stop near any limit, each time (checked before each step)
//   { kind: "resume", at }                resume at a time; also holds back the automatic continue after a limit
//                                         and a limit pause's own end until then (it delays them, never earlier)
//   a break: a "stop" and a "resume" with the same `group` (stop now or at a time, then resume or not)
// `frozen`: kept, not acted on.
// ---------------------------------------------------------------------------

const PLAN_WINDOWS = { codexWeek: "Codex weekly", codexFive: "Codex 5-hour", fiveHour: "5-hour", week: "weekly", fable: "Fable" }
const fableWindow = () => (limits.scoped ?? []).find((window) => /fable/i.test(window.name ?? ""))
export const planWindowOf = (key) => (key === "fable" ? fableWindow() : limits[key])
export const hasFableWindow = () => !!fableWindow()
/** How full a plan window is now, as a stop sees it: the live estimate; 0 once the window has reset; undefined
 *  before the first reading. */
function stopReading(key, store) {
  if (key === "codexWeek" || key === "codexFive") {
    const label = key === "codexWeek" ? "wk" : "5h"
    return store?.engine === "codex" ? store.quota?.find((w) => w.primary && w.label === label) : undefined
  }
  if (store?.engine || (store?.model && splitModel(store.model))) return
  return planWindowOf(key)
}

export function stopLevel(key, store) {
  const exact = stopReading(key, store)
  if (exact?.utilization == null) return undefined
  if (exact.resetsAt && exact.resetsAt <= Date.now()) return 0
  if (store?.engine) return exact.utilization
  return liveWindow(exact, key === "fable" ? "week" : key)?.utilization ?? 0
}

/** A time to show: "14:30" today, "Tue 01:00" on another day. */
export function whenText(ms) {
  const today = new Date(ms).toDateString() === new Date().toDateString()
  return new Date(ms).toLocaleString([], { ...(today ? {} : { weekday: "short" }), hour: "2-digit", minute: "2-digit" })
}

/** How long until a time: "now", "in 25 min", "in 3 h 10 min", "in 2 days". */
export function untilText(ms) {
  const minutes = Math.round((ms - Date.now()) / 60_000)
  if (minutes < 1) return "now"
  if (minutes < 60) return `in ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return `in ${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`
  return `in ${Math.round(hours / 24)} days`
}

let entryCount = 0
export const newEntryId = () => `e${Date.now().toString(36)}${(entryCount++).toString(36)}`

/** The schedule a new session starts with (by default: stop near any limit at 95%, as "Auto-pause" did). */
export function templateSchedule() {
  if (Array.isArray(config.newSessionSchedule)) return config.newSessionSchedule
  return config.pauseNearLimit === false ? [] : [{ id: "template-guard", kind: "stop", guard: config.pauseAt ?? 95 }]
}

/** A tab's schedule (undefined id: the one for new sessions). */
export function scheduleOf(sessionID) {
  if (!sessionID) return templateSchedule()
  const own = config.sessionSchedules?.[sessionID]
  if (own) return own
  // Not set up yet: its earlier settings (its own auto-pause, a Stop after rule), else the one for new sessions.
  const auto = config.sessionAutoPause?.[sessionID]
  const rule = config.stopAfter?.tabs?.[sessionID]
  if (!auto && !rule) return templateSchedule()
  const list = []
  if (auto?.on ?? config.pauseNearLimit !== false) list.push({ id: `${sessionID}-guard`, kind: "stop", guard: auto?.at ?? config.pauseAt ?? 95 })
  if (rule && !rule.off) list.push({ id: `${sessionID}-rule`, kind: "stop", ...(rule.time ? { at: rule.time } : { window: rule.window, percent: rule.percent }) })
  return list
}

/** Store a tab's schedule (no id: the one for new sessions). */
export function setSchedule(sessionID, list) {
  if (!sessionID) config.newSessionSchedule = list
  else {
    const all = { ...(config.sessionSchedules ?? {}) }
    delete all[sessionID]
    all[sessionID] = list
    const keys = Object.keys(all)
    for (const old of keys.slice(0, Math.max(0, keys.length - 500))) delete all[old]
    config.sessionSchedules = all
  }
  saveConfig()
  setTimeout(checkSchedules, 0)
}

/** What an entry does, in a few words ("Stop at 22:00", "Resume at Wed 09:00"). */
export function applicableSchedule(entry, store) {
  if (entry.guard) return !store.engine && !store.model?.includes("/")
  if (!entry.window) return true
  return entry.window.startsWith("codex") ? store.engine === "codex" : !store.engine && !store.model?.includes("/")
}

export function describeEntry(entry) {
  if (entry.weekly) return weeklyLabel(entry)
  if (entry.kind === "resume") return `Resume at ${whenText(entry.at)}`
  if (entry.guard) return `Stop near any limit at ${entry.guard}%`
  if (entry.window) return `Stop at ${PLAN_WINDOWS[entry.window]} ${entry.percent}%`
  return `Stop at ${whenText(entry.at)}`
}

/** The near-any-limit stop of a tab ({ on, at }): its lowest active level. */
export function guardFor(sessionID) {
  const levels = scheduleOf(sessionID).filter((entry) => !entry.frozen && entry.kind === "stop" && entry.guard).map((entry) => entry.guard)
  return levels.length ? { on: true, at: Math.min(...levels) } : { on: false, at: 95 }
}

/** The next planned resume (not a break's): automatic continues wait for it. */
export function resumeHold(sessionID, now = Date.now()) {
  const times = scheduleOf(sessionID)
    .filter((entry) => !entry.frozen && entry.kind === "resume" && !entry.group && !entry.weekly && entry.at > now)
    .map((entry) => entry.at)
  return times.length ? Math.min(...times) : undefined
}

function checkSchedules() {
  const now = Date.now()
  for (const session of allSessions) {
    const id = session.store.sessionID
    if (session.disposed || !id) continue
    const list = scheduleOf(id)
    if (!list.length) continue
    let keep = list
    const drop = (entry) => {
      const next = entry.weekly && nextWeekly(entry.weekly, now)
      keep = next ? keep.map((item) => item === entry ? { ...entry, at: next } : item)
        : keep.filter((item) => item !== entry)
    }
    for (const entry of list) {
      if (entry.frozen) continue
      if (entry.kind === "stop" && entry.at) {
        if (now < entry.at) continue
        drop(entry)
        // Checked every 10 s while the tab is open: a time this far past was missed while it was closed.
        if (now - entry.at > 120_000 || session.store.pause) continue
        const back = entry.weekly ? breakEnd(entry) : entry.group ? list.find((item) => item.group === entry.group && item.kind === "resume" && !item.frozen)?.at : undefined
        if (back && back <= now) continue
        session.pause(back, entry.group ? "break" : "stop", undefined, entry.group)
        session.notice?.(`${entry.group ? "Break" : "Stopped"} (schedule)${back ? `: goes on ${whenText(back)}` : ": resume when you want"}.`, "info")
      } else if (entry.kind === "stop" && entry.window && entry.percent) {
        if (session.store.pause || (stopLevel(entry.window, session.store) ?? 0) < entry.percent) continue
        drop(entry)
        const exact = stopReading(entry.window, session.store)
        const until = exact?.resetsAt && exact.resetsAt > now ? exact.resetsAt + 30_000 : undefined
        session.pause(until, "stop", [{ key: entry.window, resetsAt: exact?.resetsAt }])
        session.notice?.(`Stopped at ${PLAN_WINDOWS[entry.window]} ${entry.percent}% (schedule)${until ? `: goes on when it resets, ${whenText(until)}` : ""}.`, "info")
      } else if (entry.kind === "resume" && entry.at && now >= entry.at) {
        drop(entry)
        // Like a stop: a time this far past was missed while the tab was closed, it doesn't resume today's pause.
        if (now - entry.at > 120_000) continue
        const pause = session.store.pause
        if (!pause || (pause.reason === "user" && !pause.until) || (entry.group && pause.group !== entry.group) || (entry.weekly && pause.reason === "break")) continue
        // A limit not reset yet: a planned resume can't come earlier than the limit allows.
        if (pause.reason === "limit" && pause.until && pause.until > now) continue
        session.resume()
      }
    }
    if (keep !== list) setSchedule(id, keep)
  }
}
setInterval(checkSchedules, 10_000).unref?.()
const FABLE_RESUME_PROMPT = "The Fable limit was reached, so this session moved to another model. Continue the work from where it stopped."
const allSessions = new Set()

// Ask an existing Claude login tab for its supported model list. Starting a
// new query or reinitializing a busy SDK session would disrupt ongoing work.
export async function refreshClaudeModels() {
  for (const session of allSessions) {
    if (await session.refreshModels()) return true
  }
  return false
}
function codexActivity() {
  let running
  for (const { store } of allSessions) {
    if (store.engine !== "codex") continue
    if (store.status === "running" || Object.keys(store.tasks).length) return true
    running = false
  }
  return running
}

export const FABLE_FAMILIES = ["opus", "sonnet", "haiku"]
// Only Opus tabs go back to Fable unless Sonnet or Haiku are switched on in its settings.
const UPGRADE_DEFAULTS = { opus: { on: true, step: 1 }, sonnet: { on: false, step: 2 }, haiku: { on: false, step: 3 } }

export function fableFallback() {
  const own = config.fableFallback ?? {}
  return { enabled: own.enabled === true, model: FABLE_FAMILIES.includes(own.model) ? own.model : "opus", step: Number.isInteger(own.step) ? own.step : 1 }
}

export function fableUpgrade() {
  const own = config.fableUpgrade ?? {}
  return {
    enabled: own.enabled !== false,
    models: Object.fromEntries(FABLE_FAMILIES.map((family) => [family, { ...UPGRADE_DEFAULTS[family], ...(own.models?.[family] ?? {}) }])),
  }
}

/** opus, sonnet, haiku or fable: the Claude family a tab's model belongs to. */
export function familyOf(store) {
  return String(store.modelId ?? store.model ?? "").match(/opus|sonnet|haiku|fable/i)?.[0]?.toLowerCase()
}

const isFableLimit = (type) => type === "seven_day_overage_included"

/** A level moved by `step` (negative: lower) within what the model offers; "default" counts as high. */
function shiftEffort(effort, step, levels) {
  const list = LEVELS.filter((level) => !levels?.length || levels.includes(level))
  if (!list.length) return effort
  let index = list.indexOf(effort && list.includes(effort) ? effort : "high")
  if (index < 0) index = Math.min(list.length - 1, 2)
  return list[Math.max(0, Math.min(list.length - 1, index + step))]
}

/** The tab's own value for a family: its alias when Claude Code offers one, else the newest model of it. */
function familyModel(session, family) {
  const models = session.store.models ?? []
  if (models.some((model) => model.value === family)) return family
  const matches = models.filter((model) => String(model.resolvedModel ?? model.value).toLowerCase().includes(family))
  return matches.at(-1)?.value ?? family
}

const levelsOf = (session, value) => session.store.models?.find((model) => model.value === value)?.supportedEffortLevels

/** Move a Fable tab to the fallback model. True when it moved. */
export async function fallBackFromFable(session) {
  const rule = fableFallback()
  if (!rule.enabled || session.disposed || splitModel(session.store.model) || familyOf(session.store) !== "fable") return false
  const target = familyModel(session, rule.model)
  const effort = shiftEffort(session.store.effort, rule.step, levelsOf(session, target))
  const from = `${session.modelLabel?.() ?? "Fable"}${session.store.effort ? ` · ${session.store.effort}` : ""}`
  await session.setModel(target)
  await session.setEffort(effort)
  session.notice?.(`Fable limit reached: moved from ${from} to ${session.modelLabel?.() ?? target} · ${effort} (Fable fallback). Back to Fable when its limit resets${fableUpgrade().enabled ? "" : " is off"}.`, "warning")
  return true
}

/** Tabs on Opus, Sonnet or Haiku go (back) to Fable after its used-up limit reset. */
async function returnToFable() {
  const rule = fableUpgrade()
  if (!rule.enabled) return
  for (const session of allSessions) {
    if (session.disposed || session.store.engine || splitModel(session.store.model)) continue
    const family = familyOf(session.store)
    const own = rule.models[family]
    if (!own?.on) continue
    const target = familyModel(session, "fable")
    const effort = shiftEffort(session.store.effort, -own.step, levelsOf(session, target))
    const from = `${session.modelLabel?.() ?? family}${session.store.effort ? ` · ${session.store.effort}` : ""}`
    try {
      await session.setModel(target)
      await session.setEffort(effort)
      session.notice?.(`The Fable limit has reset: moved from ${from} back to ${session.modelLabel?.() ?? "Fable"} · ${effort} (Back to Fable).`, "info")
    } catch (error) {
      log("back to Fable failed", error)
    }
  }
}

// Whether the Fable window was used up, shared by every window and kept across restarts (only the harness's own
// readings: the usage API's Fable meter and Claude Code's refusals).
const fableFile = () => path.join(clankerEnv("SHARED_STATE") || stateDir, "fable-limit.json")
function readFableState() {
  try {
    return JSON.parse(readFileSync(fableFile(), "utf8")) ?? {}
  } catch {
    return {}
  }
}
function writeFableState(state) {
  try {
    writeFileSync(fableFile(), JSON.stringify(state))
  } catch (error) {
    log("fable state write failed", error)
  }
}

let fableSeenFull
let fableReturned

function noteFableFull(resetsAt) {
  if (!resetsAt) return
  fableSeenFull = resetsAt
  if (readFableState().fullUntil !== resetsAt) writeFableState({ ...readFableState(), fullUntil: resetsAt })
}

/** A refusal by the Fable limit: its meter shows full until it resets. */
function markFableHit(resetsAt) {
  const list = [...(limits.scoped ?? [])]
  const index = list.findIndex((w) => /fable/i.test(w.name))
  const until = resetsAt ?? list[index]?.resetsAt
  const full = { ...(list[index] ?? { name: "Fable" }), utilization: 100, hit: true, resetsAt: until, observedAt: Date.now() }
  if (index >= 0) list[index] = full
  else list.push(full)
  setLimits("scoped", list)
  noteFableFull(until)
  shareLimits()
  void pollPlanUsage(true)
}

/** After each reading: remember a used-up Fable window; once it has reset, bring the tabs back to Fable. */
function checkFableReturn() {
  const fable = (limits.scoped ?? []).find((w) => /fable/i.test(w.name))
  if (fable && fable.utilization >= 100 && fable.resetsAt && fable.resetsAt > Date.now()) return noteFableFull(fable.resetsAt)
  const state = readFableState()
  const until = state.fullUntil ?? (state.returnedFor === fableSeenFull ? fableSeenFull : undefined)
  if (!until || Date.now() < until || fableReturned === until) return
  fableReturned = until
  if (state.fullUntil === until) writeFableState({ returnedFor: until, returnedAt: Date.now() })
  log("Fable limit reset after it was used up: back to Fable")
  void returnToFable()
}

function applySharedUsage(usage                             ) {
  // A window from before a reset (an older Clanker-Code still running publishes what it last saw) doesn't replace a newer one.
  const stale = (theirs, mine) =>
    !!theirs?.resetsAt && !!mine?.resetsAt && mine.resetsAt > Date.now() && (theirs.resetsAt <= Date.now() || theirs.resetsAt < mine.resetsAt - 60_000)
  if (stale(usage.week, limits.week) || stale(usage.fiveHour, limits.fiveHour))
    usage = { ...usage, week: stale(usage.week, limits.week) ? limits.week : usage.week, fiveHour: stale(usage.fiveHour, limits.fiveHour) ? limits.fiveHour : usage.fiveHour }
  const before = limits.fiveHour?.resetsAt
  applyUsage(usage)
  if ("offer" in usage) setLimits("offer", usage.offer ?? undefined)
  checkFableReturn()
  // Another window reset the 5-hour limit: the tabs here that wait for it go on as well.
  if (usage.resetAt > lastReset && usage.resetAt > loadedAt) {
    lastReset = usage.resetAt
    wakeAfterReset(before)
    return
  }
  checkAutoResume()
}

let planUsers = 0
let stopLedger, stopWatching
function releasePlanPoll() {
  if (--planUsers) return
  clearInterval(planPoll)
  planPoll = undefined
  stopWatching()
  stopLedger()
}
function startPlanPoll() {
  if (planUsers++) return releasePlanPoll
  stopWatching = onSharedPlanUsage(applySharedUsage, () => {
    planExact = false
    planLast = lastReset = 0
    setLimits(reconcile({ available: false }))
  })
  stopLedger = startSpendLedger(working)
  void pollPlanUsage()
  // Not forced: forcing skips the shared cache, so every open window hit the endpoint itself and earned 429s.
  let ticks = 0
  // Every minute while work is running, every 2 minutes otherwise (shared by all windows: one asks, all read).
  planPoll = setInterval(() => (working() || ++ticks % 2 === 0) && void pollPlanUsage(), 60_000)
  planPoll.unref?.()
  return releasePlanPoll
}

// Tabs waiting for a plan limit to reset (auto-resume setting).
const RESUME_PROMPT = "The plan usage limit has reset. Continue the work from where it stopped."
const waitingResume = new Set         ()
/** The reset time the refusal itself gave (the event or its text): that is the window actually blocking this tab. */
const refusedUntil = new WeakMap                 ()
/** The plan window that refused the tab ("fiveHour", "week", "fable"), when known: a 5-hour reset wakes only those. */
const refusedWindow = new WeakMap()
const resumeTries = new WeakMap                 ()

/** True when a waiting tab is held by the 5-hour window (`fiveHourReset`: that window's reset time before the reset). */
function waitsForFiveHour(session, fiveHourReset) {
  // Network retries and other providers don't wait for Claude's 5-hour window.
  if (networkWait.has(session) || session.store.engine || splitModel(session.store.model)) return false
  const key = refusedWindow.get(session)
  if (key) return key === "fiveHour"
  // No refusal on record (e.g. restored after a restart): its time is the 5-hour window's reset.
  const until = refusedUntil.get(session) ?? session.store.resumeAt
  return !!fiveHourReset && !!until && Math.abs(until - fiveHourReset) <= 120_000
}

// Waits survive a restart of Clanker-Code (crash, reboot, update): session id → resume time, or { at, network: true }
// for a retry after a network error (so it continues with the network prompt).
const resumeFile = path.join(stateDir, "auto-resume.json")
/** A wait this long overdue when Clanker-Code starts again is stale: leave that session alone. */
const RESUME_KEEP = 12 * 3_600_000

function readPendingResumes() {
  try {
    return JSON.parse(readFileSync(resumeFile, "utf8")) ?? {}
  } catch {
    return {}
  }
}

function writePendingResumes(pending     ) {
  try {
    mkdirSync(stateDir, { recursive: true })
    writeFileSync(resumeFile, JSON.stringify(pending))
  } catch (error) {
    log("auto-resume file write failed", error)
  }
}

function setResumeAt(session         , value                    ) {
  session.setStore("resumeAt", value)
  const id = session.store.sessionID
  if (!id) return
  const pending = readPendingResumes()
  if (value) pending[id] = networkWait.has(session) ? { at: value, network: true } : value
  else if (id in pending) delete pending[id]
  else return
  writePendingResumes(pending)
}

// The usage poll runs only while a tab's process is up and every 2 minutes; a wait needs neither.
let resumeClock
function startResumeClock() {
  if (resumeClock) return
  resumeClock = setInterval(checkAutoResume, 15_000)
  resumeClock.unref?.()
}

/**
 * When a session hit by a limit may continue, from the harness's own data: the latest reset among the windows
 * that are full (≥ 99 %, so rounding can't hide the blocking one); if none reads full, the reset of the
 * fullest window. Claude tabs look at every Claude window Anthropic reports, OpenCode Go tabs at the Go meters;
 * other providers have no windows here, so they back off instead of waiting for a Claude window.
 */
function resumeTime(session         )                     {
  const go = providerKind(session.store.model) === "go"
  if (!go && splitModel(session.store.model)) return undefined
  const windows = (go ? [catalog.go?.rolling, catalog.go?.weekly, catalog.go?.monthly] : [limits.fiveHour, limits.week, ...(limits.all ?? [])]).filter(
    (w)                       => !!w && !!w.resetsAt && w.resetsAt > Date.now() && (!w.model || onModel(session.store, w.model)),
  )
  if (!windows.length) return undefined
  const full = windows.filter((w) => w.utilization >= 99)
  if (full.length) return Math.max(...full.map((w) => w.resetsAt ))
  return windows.reduce((a, b) => (b.utilization > a.utilization ? b : a)).resetsAt
}

// Limit windows whose pause the user resumed: no pause before them again until they reset (key → reset time).
const waivedPauses = new Map()
function waivePause(w) {
  waivedPauses.set(w.key, w.resetsAt)
}
function waivedPause(w) {
  const at = waivedPauses.get(w.key)
  return at !== undefined && Math.abs(at - w.resetsAt) <= 60_000
}

/** True when a tab's model is the one a per-model limit ("Fable") is for. */
export function onModel(store, name) {
  const needle = String(name).toLowerCase()
  return [store.modelId, store.model].some((m) => typeof m === "string" && m.toLowerCase().includes(needle))
}

const NETWORK_PROMPT = "The connection to the API was lost earlier (a network error); it is back now. Continue the work from where it stopped."
/** A turn ended on a network / server error (no connection, DNS, the API overloaded or down). */
export const isNetworkError = (text) =>
  !!text && /ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|can'?t reach the API|fetch failed|socket hang up|network error|getaddrinfo|overloaded|\b(500|502|503|504|529)\b[^.\n]{0,40}(error|unavailable|gateway|overloaded)/i.test(text)
// Tabs waiting after a network error (they continue with NETWORK_PROMPT), and how many tries each has had.
const networkWait = new WeakSet()
const networkTries = new WeakMap()

/**
 * A turn ended on a network error: Clanker-Code tries again by itself — every 30 minutes for 3 tries, then every hour
 * for 3, then every 3 hours for as long as Clanker-Code is open. A turn that goes through starts the count again.
 * It rides on auto-resume (same switch; the footer shows when; pauses and planned resumes are respected).
 */
function armNetworkRetry(session) {
  if (config.autoResume === false) return
  const tries = (networkTries.get(session) ?? 0) + 1
  networkTries.set(session, tries)
  const minutes = tries <= 3 ? 30 : tries <= 6 ? 60 : 180
  const at = Date.now() + minutes * 60_000
  log("network retry armed", session.store.sessionID, tries, new Date(at).toISOString())
  session.notice?.(
    `Can't reach the API: trying again at ${new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} (try ${tries}; every 30 min ×3, then every hour ×3, then every 3 h). Send a message to try now.`,
    "warning",
  )
  networkWait.add(session)
  refusedUntil.set(session, at)
  refusedWindow.delete(session)
  session.setStore("resumeAt", 0)
  waitingResume.add(session)
  startResumeClock()
  checkAutoResume()
}

/** A turn was refused by a limit: wait for the reset, then continue on our own (`key`: the refusing window, if known). */
function armAutoResume(session         , resetsAt         , key) {
  networkWait.delete(session)
  if (config.autoResume === false) return
  log("auto-resume armed", session.store.sessionID, resetsAt ? new Date(resetsAt).toISOString() : "no reset time")
  if (resetsAt) refusedUntil.set(session, resetsAt)
  else refusedUntil.delete(session)
  if (key) refusedWindow.set(session, key)
  else refusedWindow.delete(session)
  session.setStore("resumeAt", 0)
  waitingResume.add(session)
  startResumeClock()
  if (session.store.engine || splitModel(session.store.model)) return checkAutoResume()
  void pollPlanUsage(true)
    .catch((error) => log("auto-resume usage poll failed", error))
    .then(() => checkAutoResume())
}

/** "all" (default): every waiting tab goes on together; "one": one after another, each once the previous is done. */
const resumeMode = () => (config.autoResumeMode === "one" ? "one" : "all")
// Tabs continued by auto-resume whose turn is still going (for "one at a time").
const resumingNow = new Map()

/** Continue a tab whose wait is over, booting or reviving its process first (a bare send would be dropped). */
async function fireAutoResume(session         ) {
  // Paused meanwhile (by the user or Stop after): the continue waits for the pause to end instead of ending it.
  if (session.store.pause && session.store.pause.reason !== "limit") {
    setResumeAt(session, Date.now())
    waitingResume.add(session)
    return
  }
  const hold = !session.heldResume ? resumeHold(session.store.sessionID) : undefined
  if (hold) {
    session.heldResume = hold
    log("auto-resume held by a planned resume", session.store.sessionID, new Date(hold).toISOString())
    setResumeAt(session, hold)
    waitingResume.add(session)
    return
  }
  session.heldResume = undefined
  log("auto-resume fires", session.store.sessionID, session.store.model)
  resumingNow.set(session, { fired: Date.now(), ran: false })
  try {
    if (session.store.fatal && session.store.sessionID) await session.start({ resume: session.store.sessionID })
    else await session.ensureStarted()
    // A user can pause while the adapter is starting. Retain the pending
    // retry, including its type, until the pause is explicitly released.
    if (session.store.pause && session.store.pause.reason !== "limit") {
      resumingNow.delete(session)
      setResumeAt(session, Date.now())
      waitingResume.add(session)
      return
    }
    const network = networkWait.has(session)
    networkWait.delete(session)
    session.send(network ? NETWORK_PROMPT : RESUME_PROMPT)
  } catch (error) {
    log("auto-resume failed, trying again in 5 minutes", error)
    resumingNow.delete(session)
    if (session.disposed) return
    setResumeAt(session, Date.now() + 5 * 60_000)
    waitingResume.add(session)
  }
}

function checkAutoResume() {
  for (const session of waitingResume) {
    try {
      if (session.disposed || config.autoResume === false || session.store.resumeAt === undefined) {
        waitingResume.delete(session)
        // The wait ends without a continue: the next one waits for a planned resume again.
        session.heldResume = undefined
        if (!session.disposed && session.store.resumeAt !== undefined) setResumeAt(session, undefined)
        continue
      }
      // First check after the error: fix the time from the refusal or the limit data, or back off 5 → 10 → 20 → 40 min without data.
      if (!session.store.resumeAt) {
        const tries = resumeTries.get(session) ?? 0
        const stated = refusedUntil.get(session)
        // Another engine's limit with no reset time (e.g. opencode's free tier): three tries, then it is the user's call.
        if (!stated && (session.store.engine || splitModel(session.store.model)) && tries >= 3) {
          waitingResume.delete(session)
          setResumeAt(session, undefined)
          resumeTries.delete(session)
          session.heldResume = undefined
          session.notice?.("Auto-resume stopped after 3 tries: this limit gives no reset time. Send a message when you want to try again.", "info")
          continue
        }
        const when = (stated && stated > Date.now() ? stated : resumeTime(session)) ?? Date.now() + Math.min(40, 5 * 2 ** tries) * 60_000
        setResumeAt(session, when + 20_000)
        continue
      }
      if (Date.now() < session.store.resumeAt) continue
      // A turn is going (e.g. a background task reported in) or the process is booting: continue once it is free.
      if (session.store.status === "running" || session.store.booting) continue
      // Paused by the user (or Stop after): auto-resume waits until the tab is resumed; it must not un-pause it.
      if (session.store.pause && session.store.pause.reason !== "limit") continue
      // One at a time: wait while another tab continued by auto-resume is still working.
      for (const [other, state] of resumingNow) {
        if (other.store.status === "running") state.ran = true
        // Done once its turn ran and ended; a tab that never got going counts for at most 10 minutes.
        if (other.disposed || (state.ran && other.store.status !== "running") || Date.now() - state.fired > 10 * 60_000) resumingNow.delete(other)
      }
      if (resumeMode() === "one" && resumingNow.size) continue
      waitingResume.delete(session)
      resumeTries.set(session, (resumeTries.get(session) ?? 0) + 1)
      setResumeAt(session, undefined)
      void fireAutoResume(session)
      if (resumeMode() === "one") break
      // All together: a limit that let this tab go lets the other Claude tabs on the plan go too, even those whose
      // own time was a guess (a backoff, or a reading the usage endpoint refused to refresh).
      if (!splitModel(session.store.model)) {
        for (const other of waitingResume) {
          if (other === session || other.disposed || splitModel(other.store.model) || !other.store.resumeAt) continue
          if ((refusedUntil.get(other) ?? 0) > Date.now()) continue
          if (other.store.resumeAt > Date.now()) setResumeAt(other, Date.now())
        }
      }
    } catch (error) {
      log("auto-resume check failed", error)
    }
  }
}

/** A turn finished without a limit error: the next limit starts the backoff afresh. */
export function resumeSucceeded(session         ) {
  resumeTries.delete(session)
  networkTries.delete(session)
  // One at a time: this tab is done, the next one may go.
  if (resumingNow.delete(session) && waitingResume.size) checkAutoResume()
}

/** The auto-resume switch changed: turned off, every pending wait ends now instead of at the next 15 s check. */
export function autoResumeChanged() {
  if (config.autoResume === false) checkAutoResume()
}

/** Cancel a pending auto-resume (the user typed something or turned the setting off). */
export function cancelAutoResume(session         ) {
  waitingResume.delete(session)
  // Ended by the user, not by the continue: a later limit wait honours a planned resume again.
  session.heldResume = undefined
  if (session.store.resumeAt !== undefined) setResumeAt(session, undefined)
}

/** A tab came back after Clanker-Code restarted: pick up the wait it was in (the time may already have passed). */
function restoreAutoResume(session         , id        ) {
  const pending = readPendingResumes()
  const entry = pending[id]
  const at = typeof entry === "object" ? entry?.at : entry
  if (!at) return
  if (config.autoResume === false || at < Date.now() - RESUME_KEEP) {
    delete pending[id]
    writePendingResumes(pending)
    return
  }
  // A network retry continues with the network prompt, not "the limit has reset".
  if (entry.network) networkWait.add(session)
  session.setStore("resumeAt", at)
  waitingResume.add(session)
  startResumeClock()
}

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

/** New sessions use Haiku until the user picks another model. */
export const DEFAULT_MODEL = "haiku"












const REJECT_MESSAGE =
  "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed."

const NO_TESTS_PROMPT =
  "The user has turned off running tests. Do not run test suites, test commands, or type/lint checks unless the user explicitly asks for it in this conversation; describe how to verify instead."
const NO_QUESTIONS_PROMPT =
  "The user has turned off clarifying questions. Do not ask the user questions; make reasonable assumptions, state them briefly, and proceed."

export { CLANKER_MCP }
export const TODO_TOOL = `mcp__${CLANKER_MCP}__todowrite`
export const isTodoTool = name => name === "TodoWrite" || name === TODO_TOOL || name === "mcp__clanker__todowrite"

const PLANNING_PROMPT =
  `For any task with three or more steps, keep a checklist with the ${TODO_TOOL} tool. Write the plan before starting, mark exactly one item in_progress while working on it, and mark items completed as soon as they are done. The user sees it as a checklist.`

function planningTools(make = tool) {
  return [
      make(
        "todowrite",
        "Create or replace the task checklist shown to the user. Send the full list every time.",
        {
          todos: z.array(
            z.object({
              content: z.string().describe("Imperative description of the step"),
              status: z.enum(["pending", "in_progress", "completed"]),
              activeForm: z.string().optional().describe("Present-continuous form shown while in progress"),
            }),
          ),
        },
        async (args) => {
          const done = args.todos.filter((todo) => todo.status === "completed").length
          return { content: [{ type: "text", text: `Checklist updated (${done}/${args.todos.length} done).` }] }
        },
        // Keep it in the prompt instead of behind tool search, or the model rarely reaches for it.
        { alwaysLoad: true },
      ),
  ]
}

// Built-in plugins add tools to Clanker-Code's own MCP server. A part is called once per Claude Code start with
// that session and { tool, z }, and returns the tools to offer (or nothing); they are allowed without asking.
const toolParts = new Map()
export function registerToolPart(id, part) {
  toolParts.set(id, part)
  return () => void toolParts.delete(id)
}

/** Clanker-Code's own MCP server for one session: the checklist (when planning is on) and the plugins' tools. */
function sessionTools(session, make = tool) {
  const own = []
  for (const part of toolParts.values()) {
    try {
      own.push(...(part(session, { tool: make, z }) ?? []))
    } catch (error) {
      log("tool part failed", error)
    }
  }
  return [...(config.planning ? planningTools(make) : []), ...own]
}

function clankerServer(session) {
  const all = sessionTools(session)
  if (!all.length) return undefined
  return { server: createSdkMcpServer({ name: CLANKER_MCP, tools: all }), allowed: all.map((item) => `mcp__${CLANKER_MCP}__${item.name}`) }
}

// Built-in plugins (clanker-agents, clanker-memory) add to Claude's system prompt and pre-approve their own tool calls.
const promptParts = new Map                                  ()
const composeWorker = (workerMix,sessionId) => promptParts.get("clanker-agents")?.({ workerMix, sessionId })
const workerMode = id => agentList().find(mode => mode.id === id && id !== "fullauto")
const autoAllows = new Map                                                                   ()

/** Add a system-prompt section; returns the unregister function. Applies from the next Claude Code start. */
export function registerPromptPart(id        , part                          ) {
  promptParts.set(id, part)
  return () => void promptParts.delete(id)
}

const settingsParts = new Map                                                                ()

/** Extra Claude Code settings for new processes (e.g. autoMemoryEnabled), per session model; returns the unregister function. */
export function registerSettingsPart(id        , part                                                        ) {
  settingsParts.set(id, part)
  return () => void settingsParts.delete(id)
}

function extraSettings(model        ) {
  const out                          = {}
  for (const part of settingsParts.values()) Object.assign(out, part(model) ?? {})
  // opencode's experimental.background_compaction: the summary is prepared before the threshold is reached.
  if (config.backgroundCompaction) out.precomputeCompactionEnabled = true
  return Object.keys(out).length ? out : undefined
}

export function registerAutoAllow(id        , check                                                           ) {
  autoAllows.set(id, check)
  return () => void autoAllows.delete(id)
}

function contextEnv(value        , sent         )                         {
  const local = Number(sent?.match(/-(?:clanker|ccode|acode|occ)(\d+)k$/)?.[1]) * 1024
  const context = local || modelMeta(value).context
  return context ? { CLAUDE_CODE_MAX_CONTEXT_TOKENS: String(context) } : {}
}

/**
 * Clanker-Code's instructions for one session, each with an id (so a resumed conversation can be told what changed):
 * the registered parts, the planning checklist, the access switches, then `extra` ({ id, text } or plain text).
 * `context`: the session the prompt is for ({ sessionId, session }), so a part can differ per session.
 */
export function behaviourParts(extra           = [], context = {}, skip = new Set()) {
  const parts = []
  const mix = currentMix(config, context.sessionId ?? context.session?.store.sessionID)
  const add = (id, text) => {
    const value = typeof text === "string" ? text.trim() : ""
    if (!value) return
    const instruction = id === "clanker-agents" ? text : optionalPart(mix, id, value)
    if (instruction) parts.push({ id, text: instruction })
  }
  for (const [id, part] of promptParts) {
    if (skip.has(id)) continue
    try {
      add(id, part(context))
    } catch (error) {
      log("prompt part failed", error)
    }
  }
  if (config.planning && !skip.has("planning")) add("planning", PLANNING_PROMPT)
  // The tab's harness decides (each has its own access settings).
  const access = accessFor(context.session?.store)
  if (!access.runTests) add("noTests", NO_TESTS_PROMPT)
  if (!access.askQuestions) add("noQuestions", NO_QUESTIONS_PROMPT)
  extra.forEach((item, index) => (typeof item === "string" ? add(`extra-${index}`, item) : add(item.id, item.text)))
  return parts
}

/** The same instructions as one text. */
export function behaviourPrompt(extra           = [], context = {}, skip = new Set()) {
  const parts = behaviourParts(extra, context, skip)
  return parts.length ? parts.map((part) => part.text).join("\n\n") : undefined
}

// ---------------------------------------------------------------------------
// Subagent policy (Settings → Subagents). Enforced by rewriting each Agent call's model/effort in a
// PreToolUse hook; other providers need Clanker-Code's router so one Claude Code process can reach several APIs.
// ---------------------------------------------------------------------------

const CLAUDE_ALIASES = ["opus", "sonnet", "haiku", "fable"]

export function subagentPolicy(engine) {
  const rule = orchestrator(engine)
  const unrestricted = rule.enabled && rule.strategy === "any"
  const same = !unrestricted && config.subagentSame === true
  const enabled = config.subagents !== false
  const models = enabled && !same && (unrestricted || config.subagentModels !== false)
  return {
    enabled,
    models,
    effort: enabled && !same && (unrestricted || config.subagentEffort !== false),
    pick: enabled && (unrestricted || config.subagentPick !== false),
    providers: models && Object.values(config.subagentTiers ?? {}).some(Boolean),
  }
}

/**
 * Non-Claude subagents, per enabled tier: the user's prioritised models first, else their favourite or
 * recent ones in that tier, else the first two the provider lists. A few per tier keeps the choice clear.
 */
function providerAgents(main        )                                                               {
  const agents                                  = {}
  const lines           = []
  const used = [...(config.favoriteModels ?? []), ...(config.recentModels ?? [])]
  for (const { tier, title } of SUBAGENT_TIERS) {
    if (!config.subagentTiers?.[tier]) continue
    const all = tierModels(tier).filter((value) => value !== main)
    const priority = (config.subagentPriority?.[tier] ?? []).filter((value) => all.includes(value))
    const picked = priority.length ? priority : used.filter((value) => all.includes(value)).length ? [...new Set(used.filter((value) => all.includes(value)))] : all.slice(0, 2)
    const names           = []
    for (const value of picked.slice(0, 4)) {
      const split = splitModel(value)
      const name = `${tier}-${split.model.replace(/[^a-zA-Z0-9]+/g, "-").replace(/-+$/, "")}`.toLowerCase()
      const meta = modelMeta(value)
      agents[name] = {
        description: `General-purpose agent on ${split.model} (${providerName(value)}, ${billingLabel(meta, providerName(value))}) instead of Claude. ${tier === "local" ? "Runs on this machine: free and private, but slower and weaker." : "Cheaper than Claude; fine for searches, reading, summaries and routine edits."}`,
        prompt: "You are a capable software engineering agent. Complete the task you are given using the available tools, then report the result concisely.",
        model: value,
      }
      names.push(name + (priority.includes(value) ? " (preferred)" : ""))
    }
    if (names.length) lines.push(`- ${title}: ${names.join(", ")}`)
  }
  return { agents, lines }
}

// ---------------------------------------------------------------------------
// Subagent routing (Settings → Subagent routing, right-click to set up): the user fixes the exact model and
// variant of every delegated task, by kind of work and otherwise by complexity. Each slot becomes a subagent type;
// a PreToolUse hook sends every delegation to one of them, so Claude can't pick another model.
// ---------------------------------------------------------------------------

/** Kinds of work that get their own subagent (each can be switched off; then complexity decides). */
export const ROUTE_KINDS = [
  { key: "browsing", title: "Browsing", agent: "browsing", use: "web searches, fetching and reading pages", model: "haiku", effort: "low" },
  { key: "advanced-browsing", title: "Advanced browsing", agent: "advanced-browsing", use: "multi-step web research: comparing many sources, digging through docs, checking facts", model: "sonnet", effort: "medium" },
  { key: "testing", title: "Testing", agent: "testing", use: "writing and running tests, checking that something works", model: "haiku", effort: "medium" },
  { key: "bugfixing", title: "Bugfixing", agent: "bugfixing", use: "finding the cause of a bug and fixing it", model: "sonnet", effort: "high" },
  { key: "optimisation", title: "Optimisation", agent: "optimisation", use: "making code faster, smaller or cheaper; profiling", model: "opus", effort: "high" },
  { key: "orchestrator-code", title: "Code for the orchestrator", agent: "orchestrator-code", use: "writing code that you, the orchestrator, will review and integrate", model: "sonnet", effort: "high" },
]

/** Complexity levels: everything that isn't one of the kinds above (or all of it, with the kinds off). */
export const ROUTE_LEVELS = [
  { key: "simple", title: "Simple tasks", agent: "simple-task", use: "lookups, file searches, reading, summaries, mechanical edits", model: "haiku", effort: "low" },
  { key: "average", title: "Average tasks", agent: "average-task", use: "ordinary implementation and analysis", model: "sonnet", effort: "medium" },
  { key: "hard", title: "Hard tasks", agent: "hard-task", use: "tricky problems that need careful reasoning", model: "opus", effort: "high" },
  { key: "complex", title: "Complex tasks", agent: "complex-task", use: "large multi-part work, architecture, deep debugging", model: "opus", effort: "xhigh" },
  { key: "highest", title: "Highest intelligence tasks", agent: "highest-task", use: "the hardest problems, where the best possible answer matters most", model: "fable", effort: "max" },
]

/** Claude Code's own subagent types and the level they go to while routing is on (custom agents and forks stay). */
const BUILTIN_ROUTES = {
  Explore: "simple-task",
  "claude-code-guide": "simple-task",
  "statusline-setup": "simple-task",
  "web-fetch": "browsing",
  "general-purpose": "average-task",
  claude: "average-task",
  Plan: "hard-task",
}

/** The routing settings with defaults filled in. A slot's model "same" is the session's own model. */
export function subagentRouting(engine) {
  const own = config.subagentRouting ?? {}
  const native = engine && own.harnesses?.[engine]
  // Keep the existing task switches and effort defaults until this harness has
  // its own choices. Claude model aliases cannot be passed to a native worker.
  const slot = (item, group) => {
    const saved = own[group]?.[item.key]
    const local = native?.[group]?.[item.key]
    const model = engine ? local?.model ?? "same" : saved?.model ?? item.model
    return {
      model: routeExcluded(model, config.providers) ? "same" : model,
      effort: local?.effort !== undefined ? local.effort : saved?.effort === undefined ? item.effort : saved.effort,
      ...(group === "kinds" ? { on: (local?.on ?? saved?.on) !== false } : {}),
    }
  }
  return {
    enabled: own.enabled === true,
    kinds: Object.fromEntries(ROUTE_KINDS.map((item) => [item.key, slot(item, "kinds")])),
    levels: Object.fromEntries(ROUTE_LEVELS.map((item) => [item.key, slot(item, "levels")])),
  }
}

/** Every slot in use: the kinds that are on, then all complexity levels. */
function routeSlots(rule = subagentRouting()) {
  return [
    ...ROUTE_KINDS.filter((item) => rule.kinds[item.key].on).map((item) => ({ ...item, ...rule.kinds[item.key] })),
    ...ROUTE_LEVELS.map((item) => ({ ...item, ...rule.levels[item.key] })),
  ]
}

/** Whether routing needs Clanker-Code's router: a slot on another provider, or a Claude slot under a provider tab. */
function routingNeedsRouter(main) {
  const rule = subagentRouting()
  if (!rule.enabled || config.subagents === false) return false
  return routeSlots(rule).some((slot) => (slot.model === "same" ? false : splitModel(slot.model) ? true : !!splitModel(main)))
}

/** Whether orchestrator mode's pool reaches beyond what the session's own connection can call. */
function orchestratorNeedsRouter(main) {
  const rule = orchestrator()
  if (rule.strategy === "effort") return false
  return orchestratorCandidates(main, rule).some((value) => (splitModel(value) ? value !== main : !!splitModel(main)))
}

/** The routed subagent types for one Claude Code start, and the lines telling Claude when to use which. */
function routingAgents(main, mainEffort) {
  const rule = subagentRouting()
  const agents = {}
  const kinds = []
  const levels = []
  for (const slot of routeSlots(rule)) {
    const external = slot.model !== "same" && !!splitModel(slot.model)
    // A provider model carries its variant in the name ("<provider>/<model>#<variant>"); the router applies it.
    const model = slot.model === "same" ? "inherit" : external && slot.effort ? `${slot.model}#${slot.effort}` : slot.model
    const effort = external ? undefined : slot.model === "same" ? (slot.effort ?? mainEffort) : slot.effort
    agents[slot.agent] = {
      description: `Delegated ${slot.title.toLowerCase()}: ${slot.use}.`,
      prompt: `You are a capable software engineering agent doing ${slot.title.toLowerCase()} (${slot.use}). Complete the task you are given using the available tools, then report the result concisely.`,
      model,
      ...(effort ? { effort } : {}),
    }
    ;(ROUTE_KINDS.some((item) => item.agent === slot.agent) ? kinds : levels).push(`- ${slot.agent}: ${slot.use}`)
  }
  return { agents, kinds, levels, names: new Set(Object.keys(agents)) }
}

const routingPrompt = ({ kinds, levels }) =>
  `# Subagents (routed)
Every task you delegate with the Agent tool goes to a subagent whose model and reasoning level the user has fixed. Always set subagent_type to the one that fits, and do not set model or effort.${kinds.length ? `\n\nBy kind of work:\n${kinds.join("\n")}` : ""}

${kinds.length ? "Anything else, by complexity" : "By complexity"}:
${levels.join("\n")}`

// ---------------------------------------------------------------------------
// Orchestrator mode (Settings, under Back to Fable; off by default; right-click to set up): the main chat, on its
// own model and variant, plans and delegates the work to subagents and checks what comes back. Which subagents it
// may use: its own model at other reasoning levels, other models at its own level, or both; a pool of models (same
// provider, any provider, or only selected ones, minus exclusions); nothing stronger than itself unless allowed.
// Off, it adds nothing to the context.
// ---------------------------------------------------------------------------

export const ORCH_STRATEGIES = [
  { key: "effort", title: "Same model, other reasoning levels" },
  { key: "model", title: "Same reasoning, other models" },
  { key: "both", title: "Other models and reasoning levels" },
  { key: "any", title: "Any model · any reasoning level" },
]
export const ORCH_POOLS = [
  { key: "same", title: "Same provider" },
  { key: "any", title: "Any provider" },
  { key: "selected", title: "Only selected" },
]
export const ORCH_DELEGATION = [
  { key: "selective", title: "Selective", text: "Delegate only independent, well-bounded tasks when parallel work will materially improve speed or quality. Keep tightly coupled decisions and small checks local. Integrate and verify the results." },
  { key: "mostly", title: "Mostly delegate", text: "Do small, quick things yourself; delegate the rest." },
  { key: "all", title: "Delegate everything", text: "Do not do the work yourself, not even small edits: you plan, delegate, check and integrate." },
  { key: "helps", title: "When it helps", text: "Delegate when a subtask is large, can run in parallel, or would fill your context; otherwise do it yourself." },
]
const MAX_POOL = 10

function availableSlots(rule, sid) {
  if (!rule.enabled || !speakerSlots(sid)) return rule
  return {...rule, full:rule.maxAtOnce===1 || rule.maxPerMessage===1,
    maxAtOnce:Math.max(0,rule.maxAtOnce-1), maxPerMessage:Math.max(0,rule.maxPerMessage-1)}
}

export function orchestrator(engine) {
  const base = config.orchestrator ?? {}
  const own = engine ? { ...base, pool: "same", selected: [], excluded: [], ...base.harnesses?.[engine] } : base
  return {
    enabled: own.enabled === true,
    strategy: ORCH_STRATEGIES.some((item) => item.key === own.strategy) ? own.strategy : "effort",
    higherEffort: own.strategy === "any" || own.higherEffort === true,
    strongerModels: own.strategy === "any" || own.strongerModels === true,
    pool: own.strategy === "any" ? "any" : ORCH_POOLS.some((item) => item.key === own.pool) ? own.pool : "same",
    selected: own.selected ?? [],
    excluded: own.excluded ?? [],
    delegation: ORCH_DELEGATION.some((item) => item.key === own.delegation) ? own.delegation : "mostly",
    // How many subagents may run at once (0: no limit; 1: one at a time — the old "Parallel subagents" off) and how
    // many it may start for one message from the user (0: no limit).
    maxAtOnce: Number.isInteger(own.maxAtOnce) && own.maxAtOnce >= 0 ? own.maxAtOnce : own.parallel === false ? 1 : 0,
    maxPerMessage: Number.isInteger(own.maxPerMessage) && own.maxPerMessage >= 0 ? own.maxPerMessage : 0,
    review: own.review !== false,
  }
}

// The same selectable catalogue as /models, including opaque DeepSeek ids.
// A historical session can still run without reintroducing a retired model.
export function nativeWorkerModels(s) {
  if (!s.engine) return []
  const active = harnessModel(s.model)
  const current = active?.harness.id === s.engine ? active.model : undefined
  return workerModelOptions(s.engine).map(({ id, label, maxContext }) => ({
    value: s.engine + "/" + id, title: label || id, id, current: current === id, maxContext,
  }))
}

export function nativeWorkerPool(s, rule = orchestrator(s.engine)) {
  const policy = subagentPolicy(s.engine)
  if (!policy.enabled) return []
  return nativeWorkerModels(s).filter(({ value, current }) => {
    if (!policy.pick || !policy.models || (rule.enabled && rule.strategy === "effort")) return current
    if (!rule.enabled) return true
    return !rule.excluded.includes(value) && (rule.pool !== "selected" || rule.selected.includes(value)) &&
      (rule.strongerModels || !strongerModel(value, s.model))
  })
}

export function nativeWorkerLevels(s, value) {
  if (value === s.model && s.nativeEfforts?.length) return s.nativeEfforts
  return modelVariants(value) ?? []
}

// Use the same resolution for the settings preview and for the next turn.
export function nativeWorkerRoute(s, slot, pool = nativeWorkerPool(s)) {
  const rule = orchestrator(s.engine)
  const policy = subagentPolicy(s.engine)
  const model = pool.find((entry) => slot.model === "same" ? entry.current : entry.value === slot.model)
  if (!model) return {}
  const levels = nativeWorkerLevels(s, model.current ? s.model : model.value)
  const current = s.effort ?? s.nativeEffort
  const rank = (level) => ["off", "none", "minimal", ...LEVELS].indexOf(level)
  const withinLimit = !rule.enabled || rule.higherEffort || slot.effort === current ||
    (rank(slot.effort) >= 0 && rank(slot.effort) <= rank(current))
  const effort = policy.effort && policy.pick && (!rule.enabled || rule.strategy !== "model") &&
    withinLimit && levels.includes(slot.effort) ? slot.effort : undefined
  return { model, effort }
}

/**
 * Orchestrator mode's limits for one tab: subagents at once (a call over the limit waits for a free place) and per
 * message from the user (a call over it is refused, with the reason). Counted from the hooks: a call is "pending"
 * from its PreToolUse until a subagent starts (or the call fails), then running until that subagent stops; whatever
 * is still pending when the turn ends is dropped, and stale entries let go after a while (a missed stop can't hold
 * the limit for ever).
 */
function makeAgentLimits(sessionID) {
  const pending = new Map()
  const running = new Map()
  let sinceMessage = 0
  const waiters = []
  const wake = () => {
    for (const release of waiters.splice(0)) release()
  }
  const count = () => {
    const now = Date.now()
    for (const [id, since] of pending) if (now - since > 10 * 60_000) pending.delete(id)
    for (const [id, since] of running) if (now - since > 3 * 3_600_000) running.delete(id)
    return pending.size + running.size
  }
  return {
    /** Undefined: go on (after waiting for a place); a string: refused, the reason for the model. */
    async admit(id, signal) {
      const begun = Date.now()
      for (;;) {
        const rule = orchestrator()
        const occupied = speakerSlots(sessionID())
        if (occupied && rule.maxAtOnce === 1) return "The speaker occupies the only available agent slot. Complete this task directly."
        if (rule.maxPerMessage && sinceMessage + occupied >= rule.maxPerMessage)
          return `The user allows at most ${rule.maxPerMessage} subagent${rule.maxPerMessage === 1 ? "" : "s"} per message in orchestrator mode, and this message has used them. Do the rest yourself, or stop and tell the user what is left.`
        if (!rule.maxAtOnce || count() + occupied < rule.maxAtOnce || signal?.aborted || Date.now() - begun > 30 * 60_000) break
        await new Promise((resolve) => {
          waiters.push(resolve)
          setTimeout(resolve, 5000)
        })
      }
      sinceMessage++
      pending.set(id ?? `call-${begun}-${Math.random()}`, Date.now())
      return undefined
    },
    started(agentId) {
      const first = pending.keys().next()
      if (!first.done) pending.delete(first.value)
      if (agentId) running.set(agentId, Date.now())
    },
    stopped(agentId) {
      running.delete(agentId)
      wake()
    },
    finished(toolUseId, refused = false) {
      if (pending.delete(toolUseId)) {
        if (refused) sinceMessage = Math.max(0, sinceMessage - 1)
        wake()
      }
    },
    turnEnded() {
      pending.clear()
      wake()
    },
    userMessage() {
      sinceMessage = 0
    },
    reset() {
      pending.clear()
      running.clear()
      wake()
    },
  }
}

/** The hooks that keep the limits' count (only while orchestrator mode is on in this tab's process). */
function agentLimitHooks(limits, roles) {
  const done = async (input) => {
    if (/^(Agent|Task)$/.test(input.tool_name ?? "")) {
      limits?.finished(input.tool_use_id)
      roles.finished(input.tool_use_id)
    }
    return {}
  }
  return {
    SubagentStart: [{ hooks: [async (input) => (limits?.started(input.agent_id), roles.started(input.agent_id, input.agent_type), {})] }],
    SubagentStop: [{ hooks: [async (input) => (limits?.stopped(input.agent_id), roles.stopped(input.agent_id), {})] }],
    PostToolUse: [{ matcher: "Agent|Task", hooks: [done] }],
    PostToolUseFailure: [{ matcher: "Agent|Task", hooks: [done] }],
  }
}

const FAMILY_RANK = { haiku: 1, sonnet: 2, opus: 3, fable: 4 }
const familyName = (value) => Object.keys(FAMILY_RANK).find((family) => String(value).toLowerCase().includes(family))

/** Whether `value` is a stronger model than `main`: Claude by family, otherwise by output price. */
export function strongerModel(value, main) {
  if (value === main) return false
  const a = familyName(value)
  const b = familyName(main)
  if (!splitModel(value) && !splitModel(main) && a && b) return FAMILY_RANK[a] > FAMILY_RANK[b]
  const pa = modelMeta(value).price?.output
  const pb = modelMeta(main).price?.output
  return pa !== undefined && pb !== undefined && pa > pb
}

/** The reasoning levels a model offers (Claude: Claude Code's list; providers: their variants). */
function modelLevels(value) {
  if (splitModel(value)) return (modelVariants(value) ?? []).filter((level) => LEVELS.includes(level))
  const listed = claudeModels.find((model) => model.value === value)?.supportedEffortLevels
  return (listed?.length ? listed : LEVELS).filter((level) => LEVELS.includes(level))
}

const poolLabel = (value) => (splitModel(value) ? `${splitModel(value).model} (${providerName(value)})` : (claudeModels.find((model) => model.value === value)?.displayName?.replace(/\s*\(.*\)$/, "") ?? value))

/** Every model the pool may draw from: Claude aliases (and any Claude version the user selected), provider models. */
export function orchestratorCandidates(main, rule = orchestrator()) {
  const claude = currentClaudeModels(claudeModels)
    .filter((model) => model.value !== "default" && (CLAUDE_ALIASES.includes(model.value) || rule.selected.includes(model.value)))
    .map((model) => ({ value: model.value, provider: "anthropic" }))
  const external = providers.list.flatMap((provider) =>
    provider.models
      .filter((model) => !model.appOnly)
      .map((model) => ({ value: `${provider.id}/${model.id}`, provider: provider.id }))
      .filter((item) => providerKind(item.value) !== "harness"),
  )
  const home = splitModel(main)?.provider.id ?? "anthropic"
  let list = [...claude, ...external]
  if (rule.pool === "same") list = list.filter((item) => item.provider === home)
  if (rule.pool === "selected") list = list.filter((item) => rule.selected.includes(item.value))
  list = list.filter((item) => !rule.excluded.includes(item.value))
  if (!rule.strongerModels) list = list.filter((item) => !strongerModel(item.value, main))
  return list.map((item) => item.value)
}

/** The subagent types orchestrator mode offers for one Claude Code start (empty while routing decides the models). */
function orchestratorAgents(main, mainEffort, routingOn) {
  const rule = orchestrator()
  if (routingOn) return { rule, types: new Map(), agents: {}, self: undefined }
  const level = mainEffort && LEVELS.includes(mainEffort) ? mainEffort : undefined
  let pool = rule.strategy === "effort" ? [main] : orchestratorCandidates(main, rule)
  // The orchestrator's own model first, then what the user chose, their favourites and recent ones; a short list.
  const rank = (value) =>
    value === main ? 0 : rule.selected.includes(value) ? 1 : (config.favoriteModels ?? []).includes(value) ? 2 : (config.recentModels ?? []).includes(value) ? 3 : 4
  if (!rule.excluded.includes(main) && !pool.includes(main)) pool.unshift(main)
  pool = [...new Set(pool)].sort((a, b) => rank(a) - rank(b)).slice(0, MAX_POOL)
  const types = new Map()
  const agents = {}
  for (const value of pool) {
    let name = value === main ? "orchestrated" : `on-${(splitModel(value)?.model ?? value).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`
    if (types.has(name)) name = `${name}-${(splitModel(value)?.provider.id ?? "claude").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`
    const external = !!splitModel(value)
    // A provider model runs at the orchestrator's level when it has one of that name ("<provider>/<model>#<level>").
    const variant = external && level && modelLevels(value).includes(level) && rule.strategy !== "effort" ? level : undefined
    const meta = modelMeta(value)
    types.set(name, { value, external, levels: modelLevels(value), price: meta.price })
    agents[name] = {
      description: `Subagent on ${poolLabel(value)}${value === main ? " (your own model)" : ""}.`,
      prompt: "You are a capable software engineering agent working for an orchestrator. Complete the subtask you are given using the available tools, then report the result concisely: what you did, what you found, anything left open.",
      model: value === main ? "inherit" : variant ? `${value}#${variant}` : value,
    }
  }
  // Searches and other quick looks go to the cheapest model in the pool.
  const cheapest = [...types].sort((a, b) => (a[1].price?.output ?? 0) - (b[1].price?.output ?? 0))[0]?.[0]
  return { rule, types, agents, self: types.has("orchestrated") ? "orchestrated" : [...types.keys()][0], cheapest, level, main }
}

function orchestratorPrompt(orch, routingOn, sid) {
  const rule = availableSlots(orch.rule,sid)
  if (rule.full) return "The speaker occupies the available worker slot. Complete the task without delegation."
  const lines = [
    "# Orchestrator mode",
    `Understand the goal and follow the selected delegation policy. When delegating, use the Agent tool and verify each result before integrating it. ${ORCH_DELEGATION.find((item) => item.key === rule.delegation).text}${rule.maxAtOnce === 1 ? " Run one subagent at a time." : ` For delegated tasks, run independent work in parallel${rule.maxAtOnce ? `, at most ${rule.maxAtOnce} at once (more wait for a free place)` : ""}.`}${rule.maxPerMessage ? ` Use at most ${rule.maxPerMessage} subagent${rule.maxPerMessage === 1 ? "" : "s"} for each message from the user: plan with that in mind.` : ""}${rule.review ? " Check each result before relying on it, and send the subtask back or redo it when it falls short." : ""} Give every subagent all it needs in its prompt: the goal, the files, the constraints and what to report.`,
  ]
  if (routingOn) {
    lines.push("Which model runs each subtask is fixed by the routed subagent types below.")
    return lines.join("\n")
  }
  const mine = orch.level ?? "default"
  const allowed = (orch.types.get(orch.self)?.levels ?? LEVELS).filter((level) => rule.higherEffort || !orch.level || LEVELS.indexOf(level) <= LEVELS.indexOf(orch.level))
  if (rule.strategy === "effort") {
    lines.push(
      `Every subagent runs on your own model: use subagent_type ${orch.self}. Choose its reasoning with the Agent tool's effort parameter by how hard the subtask is (the lowest that will do it well): ${allowed.join(", ")}${rule.higherEffort ? "" : ` (not above your own, ${mine})`}.`,
    )
    return lines.join("\n")
  }
  const entries = [...orch.types].map(([name, info]) => {
    const price = info.price ? ` · $${info.price.input}/$${info.price.output} per M` : ""
    return `- ${name}: ${poolLabel(info.value)}${info.value === orch.main ? " (your own model)" : ""}${price}`
  })
  lines.push(`Choose the model for each subtask with subagent_type, the cheapest that will do it well:\n${entries.join("\n")}`)
  if (rule.strategy === "model") lines.push(`Subagents run at your reasoning level (${mine}); do not set effort.`)
  else lines.push(`Choose the reasoning of Claude subagents with the effort parameter: ${allowed.join(", ")}${rule.higherEffort ? "" : ` (not above your own, ${mine})`}.`)
  return lines.join("\n")
}

/** The Agent call rewritten for orchestrator mode: one of its types, with an allowed reasoning level. */
function orchestrateCall(orch, next, currentLevel) {
  const type = next.subagent_type || "general-purpose"
  let target = orch.types.has(type) ? type : undefined
  if (!target && type in BUILTIN_ROUTES) target = ["Explore", "claude-code-guide", "statusline-setup", "web-fetch"].includes(type) ? (orch.cheapest ?? orch.self) : orch.self
  delete next.model
  // The user's own agents and forks run as defined; Claude doesn't get to raise their reasoning either.
  if (!target) {
    delete next.effort
    return next
  }
  next.subagent_type = target
  const info = orch.types.get(target)
  if (info.external) {
    delete next.effort
    return next
  }
  const { rule } = orch
  // The orchestrator's reasoning now (it may have changed since the process started).
  const level = LEVELS.includes(currentLevel) ? currentLevel : orch.level
  if (rule.strategy === "model") {
    if (level && info.levels.includes(level)) next.effort = level
    else delete next.effort
    return next
  }
  let wanted = LEVELS.includes(next.effort) ? next.effort : level
  if (!wanted) {
    delete next.effort
    return next
  }
  if (!rule.higherEffort && level && LEVELS.indexOf(wanted) > LEVELS.indexOf(level)) wanted = level
  // The model's own nearest level at or below the wanted one.
  const own = info.levels.filter((item) => LEVELS.indexOf(item) <= LEVELS.indexOf(wanted))
  if (own.length) next.effort = own.at(-1)
  else delete next.effort
  return next
}

// What each session started with, so switching something off can tell the conversation once that it's gone.
// Claude Code records a conversation's system prompt on its first request and sends that record again on every later
// request and resume (until a compaction), whatever a later start passes: a setting changed afterwards would never
// reach the conversation. So Clanker-Code remembers which of its instruction parts each conversation's record holds,
// and when a resumed conversation's differ, it adds one note to the conversation with what changed.
// Parts whose text moves on its own count only as there or not.
const PROMPT_VOLATILE = new Set(["providers"])
const textHash = (text) => {
  let hash = 5381
  for (let i = 0; i < text.length; i++) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0
  return (hash >>> 0).toString(36)
}
const partHeading = (text) => text.split("\n")[0].replace(/^#+\s*/, "").slice(0, 80)

function promptRecord(parts) {
  return Object.fromEntries(parts.map((part) => [part.id, { h: PROMPT_VOLATILE.has(part.id) ? "" : textHash(part.text), title: partHeading(part.text) }]))
}

function rememberPromptParts(sessionId, parts) {
  if (!sessionId) return
  const all = { ...(config.sessionPrompt ?? {}) }
  delete all[sessionId]
  all[sessionId] = promptRecord(parts)
  const keys = Object.keys(all)
  for (const old of keys.slice(0, Math.max(0, keys.length - 300))) delete all[old]
  config.sessionPrompt = all
  saveConfig()
}

/**
 * The note for a resumed conversation whose recorded instructions differ from Clanker-Code's current ones (undefined
 * when they match, or when nothing is known about the conversation yet); remembers the current ones as told.
 */
function promptChange(sessionId, parts, from, baseline) {
  if (!sessionId) return undefined
  const before = baseline ?? config.sessionPrompt?.[sessionId] ?? (from ? config.sessionPrompt?.[from] : undefined)
  if (!before) return undefined
  const now = promptRecord(parts)
  const changed = parts.filter((part) => !before[part.id] || before[part.id].h !== now[part.id].h)
  const removed = Object.keys(before).filter((id) => !now[id])
  if (!changed.length && !removed.length) return undefined
  const lines = ["[Clanker-Code] The following updates replace the corresponding earlier Clanker-Code settings or context."]
  if (changed.some((part) => part.id === "clanker-agents")) lines.push("The working profile below replaces the entire previous profile. Omitted preferences no longer apply.")
  if (changed.length) lines.push("", ...changed.map((part) => part.text))
  if (removed.length) lines.push("", `No longer applies (ignore these parts of your system prompt): ${removed.map((id) => `"${before[id].title || id}"`).join(", ")}.`)
  return lines.join("\n")
}

// Claude Code's reply to a background task's note when there is nothing to say: not shown in the chat.
const NO_REPLY = /^\s*No response requested\.?\s*$/i

/** A background task's failure in a few words ("Agent "Review" failed: 5-hour limit, resets 22:40"). */
function shortFailure(summary) {
  return String(summary)
    .replace(/Agent terminated early due to an API error:\s*/i, "")
    .replace(/\s*\(error type [^)]*\)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200)
}

/** From a <task-notification> note: one short line if the task failed, else nothing. */
function taskFailure(text) {
  const status = text.match(/<status>([^<]*)<\/status>/)?.[1]
  if (!status || status === "completed" || status === "stopped") return undefined
  return shortFailure(text.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] ?? "A background task failed")
}

const PICK_PROMPT =
  "When delegating to subagents (the Agent tool), choose each subagent's model and effort to fit the task: haiku with low effort for searches, file reading and mechanical edits; sonnet for ordinary implementation; opus with higher effort only for hard reasoning. You may set the Agent tool's model and effort parameters for this without being asked."
const providerPrompt = (lines          ) =>
  `Subagents on other models are available as subagent_type values, by kind:\n${lines.join("\n")}\nUse them for routine delegated work (searches, reading, summaries, mechanical edits), the ones marked preferred first; keep Claude models for anything that needs careful judgment. They don't count against the user's Claude limits.`

function subagentHooks(main              , effort                               , routes, orch, limits, onRoute, roles, claudeModelsAvailable, agentModel)                        {
  return [
    {
      matcher: "Agent|Task",
      // A call over orchestrator mode's "at once" limit waits here for a free place.
      timeout: 86_400,
      hooks: [
        async (input     , toolUseId, options) => {
          if (routeExcluded(input.tool_input?.model, config.providers))
            return { hookSpecificOutput: { hookEventName:"PreToolUse", permissionDecision:"deny", permissionDecisionReason:"This worker model is excluded." } }
          const policy = subagentPolicy()
          const next = { ...(input.tool_input ?? {}) }
          const finish = async () => {
            const rerouted = JSON.stringify(next) !== JSON.stringify(input.tool_input ?? {})
            const id = input.tool_use_id ?? toolUseId
            const type = next.subagent_type || "general-purpose"
            const role = configuredRole(config, input.tool_input?.subagent_type || "general-purpose", type)
            const worker = workerOptions(config, role)
            if (orch && limits && orchestrator().enabled) {
              const refused = await limits.admit(id, options?.signal)
              if (refused || options?.signal?.aborted) {
                limits.finished(id, true)
                return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny",
                  permissionDecisionReason: refused || "Worker launch was cancelled." } }
              }
            }
            if (options?.signal?.aborted || !roles.admit(id, role, type, worker.max)) {
              limits?.finished(id, true)
              const reason = options?.signal?.aborted ? "Worker launch was cancelled." :
                `The ${role} role is at its limit of ${worker.max} concurrent workers. Use an existing worker, wait for a result, or do this work yourself.`
              return { hookSpecificOutput: { hookEventName:"PreToolUse", permissionDecision:"deny", permissionDecisionReason:reason } }
            }
            const explicit = worker.model === "same" ? main() : worker.model
            if (claudeModelsAvailable && policy.pick && policy.models && CLAUDE_ALIASES.includes(explicit) &&
                !orch?.rule.excluded.includes(explicit) && (!orch || orch.rule.strongerModels || !strongerModel(explicit, main())) &&
                (!orch || orch.rule.strategy !== "effort" || explicit === main()) &&
                !routeExcluded(explicit, config.providers)) next.model = explicit
            const selectedModel = next.model ?? agentModel(type)
            const model = selectedModel === "inherit" || !selectedModel ? main() : selectedModel
            const level = LEVELS.indexOf(effort())
            const justified = !orch || (orch.rule.strategy !== "model" &&
              (orch.rule.higherEffort || level < 0 || LEVELS.indexOf(worker.effort) <= level))
            if (policy.pick && policy.effort && LEVELS.includes(worker.effort) && !splitModel(model) &&
                justified && modelLevels(model).includes(worker.effort)) next.effort = worker.effort
            onRoute(id, next, role, worker)
            if (JSON.stringify(next) === JSON.stringify(input.tool_input ?? {})) return {}
            return { hookSpecificOutput: { hookEventName: "PreToolUse", ...(rerouted && { permissionDecision: "allow" }), updatedInput: next } }
          }
          // Routing: every delegation goes to one of the user's routed types, with exactly its model and variant.
          if (routes?.size) {
            const type = next.subagent_type || "general-purpose"
            let target = routes.has(type) ? type : BUILTIN_ROUTES[type]
            // web-fetch goes to browsing when that kind is on, else to the simple level.
            if (target && !routes.has(target)) target = "simple-task"
            if (target) next.subagent_type = target
            // Every other type (the user's own agents, fork) keeps its definition, but Claude can't pick a model for it.
            delete next.model
            delete next.effort
            return finish()
          }
          // Orchestrator mode: its own subagent types, reasoning kept within what the user allows.
          if (orch?.types.size) {
            orchestrateCall(orch, next, effort())
            return finish()
          }
          if (!policy.pick) {
            delete next.model
            delete next.effort
          }
          if (!policy.models) {
            // Same model as the session: a Claude alias pins it; provider sessions map every alias to their model.
            if (CLAUDE_ALIASES.includes(main())) next.model = main()
            else delete next.model
          }
          if (!policy.effort) {
            const level = effort() ?? input.effort
            if (level) next.effort = level
            else delete next.effort
          }
          return finish()
        },
      ],
    },
  ]
}

/**
 * The reasoning level stored for a model; undefined is the model's own default.
 * The old single setting (`effort`) becomes the stored level of the model it was used with.
 */
/** The harness a stored conversation belongs to (by the model it was saved with), or undefined for Claude Code. */
export function harnessSession(id                    ) {
  if (!id) return undefined
  const made = canonicalEngine(config.sessionEngines?.[id])
  if (made) return made === "claude" ? undefined : made
  if (id.startsWith("ses_")) return "opencode"
  // Older sessions have no record: one Claude Code wrote a transcript for is Claude Code's, whatever its model now.
  if (claudeTranscriptExists(id)) return undefined
  const stored = harnessSessionEngine(id)
  if (stored) return stored
  return harnessModel(config.sessionModels?.[id])?.harness.id
}

/** Remember which engine made a session ("claude" or a harness id): only that engine can reopen it. */
function rememberSessionEngine(id, engine) {
  if (!id || config.sessionEngines?.[id] === engine) return
  const all = { ...(config.sessionEngines ?? {}), [id]: engine }
  const keys = Object.keys(all)
  for (const old of keys.slice(0, Math.max(0, keys.length - 600))) delete all[old]
  config.sessionEngines = all
  saveConfig()
}

function claudeTranscriptExists(id) {
  try {
    const root = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude"), "projects")
    return readdirSync(root).some((project) => existsSync(path.join(root, project, `${id}.jsonl`)))
  } catch {
    return false
  }
}

/** Whether Claude Code's credentials were written after `time` (a login since). */
function credentialsChangedSince(time) {
  try {
    return statSync(path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude"), ".credentials.json")).mtimeMs > time
  } catch {
    return false
  }
}

/** A harness's answer that it needs a login (Codex: "Authentication required"). */
const HARNESS_AUTH_ERROR = /authentication required|not logged in|unauthori[sz]ed|\b401\b|invalid api key|incorrect api key/i

/** What to do when a harness isn't logged in. */
function harnessLoginHint(harness) {
  if (harness.setup) return `Configure a provider with /login → ${harness.name}. Pending messages wait here until setup completes.`
  if (harness.id === "codex")
    return "Codex isn't logged in. Run /login → Codex (your ChatGPT account), or add an OpenAI API key with /connect. Messages you send meanwhile wait here and go out after the login."
  return `${harness.name} isn't logged in. Run /login (or add its key with /connect). Messages you send meanwhile wait here and go out after the login.`
}

/** An error that means the Claude Code login has to be renewed. */
const LOGIN_ERROR = /authenticat|not logged in|log ?in again|login (has )?expired|time limit and cannot be renewed|oauth token has expired|\b401\b/i

// One tab is one conversation, whatever engine runs it. Switching engine (Claude Code ↔ opencode, DeepSeek Harness,
// Codex) starts a session of that engine; Clanker-Code keeps the earlier part (a copy of its messages) and the chain of
// sessions (config.sessionChains[latest] = earlier ones, oldest first), shows them all in the tab, and gives the
// new engine the conversation so far with the first message. Copies also serve harnesses that can't replay.

/** What the user typed, without Clanker-Code's notes in front of it (the earlier conversation, a mode's rule). */
const HARNESS_INSTRUCTIONS_START = "[Clanker-Code instructions — from the app this chat runs in; follow them like system instructions]"
const HARNESS_INSTRUCTIONS_END = "[End of Clanker-Code instructions]"

export function cleanUserText(text) {
  let value = String(text ?? "")
  value = value.replace(/^\[(?:Clanker-Code|Agent Code) instructions[^\]]*\][\s\S]*?\[End of (?:Clanker-Code|Agent Code) instructions\]\s*/, "")
  value = value.replace(/^\[(?:Clanker-Code|Agent Code) memory\][^\n]*\n[^\n]*\n\[End of (?:Clanker-Code|Agent Code) memory\]\s*/, "")
  value = value.replace(/^\[(?:Clanker-Code|Agent Code)\] This conversation went on with [\s\S]*?\[End of the earlier conversation\.\]\s*/, "")
  // A mode's note can run over several lines; it ends at "]" before the message's blank line.
  value = value.replace(/^(\[Mode "[^"]*": [\s\S]*?\](?:\n\n|\s*$))+/, "")
  return value
}

/** The sessions before this one in the tab's conversation, oldest first. */
export { sessionChain }
const pendingNativeID = id => id?.startsWith("clanker-pending-") || id?.startsWith("acode-pending-")
function linkSessions(previous, next) {
  if (!previous || !next || previous === next) return
  if (!pendingNativeID(previous)) {
    const all = { ...(config.sessionChains ?? {}) }
    all[next] = linkConversation(previous, next)
    config.sessionChains = all
  }
  const limits = config.sessionContextLimits?.[previous]
  if (limits) config.sessionContextLimits = { ...config.sessionContextLimits, [next]: { ...limits, ...config.sessionContextLimits[next] } }
  // What was kept for the old session belongs to the conversation, so to the new session now (held messages would
  // otherwise go out again when the old one is opened).
  const rules = config.stopAfter?.tabs
  if (rules && previous in rules) {
    const moved = { ...rules, [next]: rules[previous] }
    delete moved[previous]
    config.stopAfter = { ...config.stopAfter, tabs: moved }
  }
  for (const key of ["sessionUnsent", "sessionPauses", "sessionDrafts", "sessionAgentMode", "sessionAutoPause", "sessionSchedules", "sessionAgentMix",
    ...(pendingNativeID(previous) ? ["sessionThinking"] : [])]) {
    const record = config[key]
    if (!record || !(previous in record)) continue
    const moved = { ...record, [next]: record[previous] }
    delete moved[previous]
    config[key] = moved
  }
  saveConfig()
}

/** The conversation so far as plain text for a model that wasn't in it (newest part kept when it is long). */
function conversationText(messages, limit = 60_000) {
  const lines = []
  for (const message of messages) {
    if (message.fromChain === "marker" || message.localSpeech) continue
    if (message.type === "user" && !message.unsent) lines.push(`User: ${message.text}`)
    else if (message.type === "assistant") {
      const text = message.parts
        .map((part) => {
          if (part.type === "text") return part.text
          if (part.type === "tool") return `[used ${part.name}${part.input?.file_path ? ` on ${part.input.file_path}` : part.input?.command ? `: ${String(part.input.command).split("\n")[0].slice(0, 120)}` : ""}]`
          return ""
        })
        .filter(Boolean)
        .join("\n")
      if (text.trim()) lines.push(`Assistant: ${text}`)
    }
  }
  let text = lines.join("\n\n")
  if (text.length > limit) text = `[…earlier part left out…]\n\n${text.slice(-limit)}`
  return text
}

/**
 * A harness's own instructions home: AGENTS.md with Clanker-Code's prompt, plus the user's ~/.agents/AGENTS.md (the
 * folder this replaces) when there is one. Returns the folder.
 */
function writeHarnessInstructions(id, text, sessionId) {
  // One folder per conversation: tabs with different agent mixes don't overwrite each other's instructions.
  const root = path.join(stateDir, `${id}-agents`)
  const dir = path.join(root, String(sessionId ?? "new").replace(/[^a-zA-Z0-9_-]/g, "") || "new")
  // Prune first (never this conversation's folder, nor one written in the last day: a running tab may read it), then
  // write; the folder is touched so it counts as recent.
  try {
    const all = readdirSync(root).map((name) => ({ name, time: statSync(path.join(root, name)).mtimeMs })).sort((a, b) => b.time - a.time)
    for (const old of all.slice(60)) if (path.join(root, old.name) !== dir && Date.now() - old.time > 86_400_000) rmSync(path.join(root, old.name), { recursive: true, force: true })
  } catch {}
  mkdirSync(dir, { recursive: true })
  try {
    utimesSync(dir, new Date(), new Date())
  } catch {}
  let own = ""
  try {
    own = readFileSync(path.join(os.homedir(), ".agents", "AGENTS.md"), "utf8").trim()
  } catch {}
  const body = [own, text ? `# From Clanker-Code\n\n${text}` : ""].filter(Boolean).join("\n\n")
  writeFileSync(path.join(dir, "AGENTS.md"), body ? `${body}\n` : "")
  return dir
}

export function storedEffort(model        )                          {
  if (!config.modelEffort) {
    config.modelEffort = config.effort && config.model ? { [config.model]: config.effort } : {}
    saveConfig()
  }
  const value = config.modelEffort[model]
  return !value || value === "default" ? undefined : (value               )
}

export function storeEffort(model        , effort                         ) {
  storedEffort(model)
  config.modelEffort = { ...config.modelEffort, [model]: effort ?? "default" }
  saveConfig()
}

function withoutKey                                   (value   , key        )    {
  const copy = { ...value }
  delete copy[key]
  return copy
}



export function createSession(seed             ) {
  // Orchestrator mode's limits on subagents (at once, per message) for this tab.
  const agentLimits = makeAgentLimits(() => store.sessionID)
  const roleLimits = workerRoleLimits()
  const pendingWorkerRoutes = new Map()
  // Clanker-Code's instructions this tab's Claude Code process started with (recorded again at a compaction).
  let launchExtras = []
  let startedParts = []
  let liveParts = []
  let profileDirty = false

  // Claude's original prompt stays fixed until compaction. Deliver one change
  // with the next ordinary message, without interrupting or starting a turn.
  function refreshLiveProfile() {
    const parts = behaviourParts(launchExtras, { sessionId: store.sessionID, session: api })
    const note = promptChange(store.sessionID, parts, undefined, promptRecord(liveParts))
    if (note) {
      appendContext(note)
      rememberPromptParts(store.sessionID, parts)
    }
    liveParts = parts
    profileDirty = false
  }

  // Open notes travel separately from the memory instructions, including on
  // harnesses without a memory tool bridge. Previewing never marks notes sent.
  function memoryActive() {
    return promptParts.has("clanker-memory-tools") && memoryEnabled(store.sessionID) &&
      !!profilePartMode(currentMix(config, store.sessionID),"clanker-memory-tools")
  }

  function prepareNotes(text) {
    if (!memoryActive()) return
    try {
      if (prepareBoxMemory(store,text)) {
        resetMemoryContext(api)
        profileDirty = true
      }
    } catch (error) { log("memory scope",String(error)) }
  }

  function pendingNotes(preview = false, query = "") {
    if (!memoryActive()) {
      if (!preview) resetMemoryContext(api)
      return
    }
    try { return pendingMemory(api, preview, query) }
    catch (error) { log("memory selection",String(error)) }
  }
  const key = seed.windowKey ?? randomUUID()
  const from = seed.from?.store
  const [store, setStore] = createStore              ({
    cwd: seed.cwd,
    status: "idle",
    booting: false,
    ready: false,
    dormant: false,
    messages: [],
    children: {},
    permissions: [],
    questions: [],
    elicitations: [],
    model: canonicalModel(seed.model ?? config.model ?? DEFAULT_MODEL),
    effort: seed.effort ?? storedEffort(canonicalModel(seed.model ?? config.model ?? DEFAULT_MODEL)),
    mode: seed.mode ?? "default",
    models: from ? [...from.models] : [...claudeModels],
    nativeOptions: [],
    nativeOptionPending: undefined,
    nativeQueued: [],
    commands: from ? [...from.commands] : [],
    agents: from ? [...from.agents] : [],
    skills: from ? [...from.skills] : [],
    plugins: from ? [...from.plugins] : [],
    mcp: from ? [...from.mcp] : [],
    account: from?.account,
    version: from?.version ?? claudeVersion,
    outputStyle: from?.outputStyle,
    cost: 0,
    liveCost: 0,
    livePlanCost: 0,
    historyCost: 0,
    historySubCost: 0,
    thinkingMs: 0,
    thinkingSince: undefined,
    thinkingByProvider: {},
    timingHistory: [],
    timingLegacy: false,
    thinkingEstimated: true,
    thinkingProvider: undefined,
    subThinkingProviders: [],
    elapsedByProvider: {},
    elapsedOpen: undefined,
    workerElapsedOpen: [],
    logParts: {},
    codeMode: false,
    subThinkingMs: 0,
    subThinkingOpen: [],
    subCost: 0,
    liveSubCost: 0,
    todos: [],
    files: {},
    tasks: {},
    compacting: false,
    fast: false,
    lastResultCost: 0,
    branch: from?.branch,
    view: "home",
    promptMode: "normal",
    mods: { attached: false, status: {}, panes: [], shown: null, version: 0 },
    /** Paused: { until?: ms, reason: "user" | "limit", holding?: a turn waits at its next tool call }. */
    pause: undefined,
  })

  // What is typed in the prompt and not sent yet survives a restart too (per session, written a second after typing).
  let draftTimer
  let pendingDraft
  function saveDraft(text) {
    clearTimeout(draftTimer)
    const target = store.sessionID
    pendingDraft = () => {
      pendingDraft = undefined
      const id = store.sessionID
      if (!id || draft.text !== text || (target && target !== id && !sessionChain(id).includes(target))) return
      const all = { ...(config.sessionDrafts ?? {}) }
      if (text.trim()) all[id] = text
      else if (!(id in all)) return
      else delete all[id]
      const keys = Object.keys(all)
      for (const old of keys.slice(0, Math.max(0, keys.length - 200))) delete all[old]
      config.sessionDrafts = all
      saveConfig()
    }
    draftTimer = setTimeout(pendingDraft, 1000)
    draftTimer.unref?.()
  }
  function restoreDraft(id) {
    const saved = config.sessionDrafts?.[id]
    // An empty editor can be a recent clear still waiting for its debounce.
    if (saved && !draft.text && !pendingDraft) {
      draft.text = saved
      // A prompt already on screen takes it now.
      emit("draft", { text: saved })
    }
  }
  /** Prompt draft that survives switching tabs. */
  const draft = {
    voice: createVoiceDraft({
      settings:()=>config.recording,
      destination:()=>({model:store.model,transport:audioTransport()}),
      start:startVoiceRecording, transcribe:transcribeVoiceNote, discard:discardVoiceNote,
      read:() => draft.text,
      write(text) {
        draft.text = text
        saveDraft(text)
        emit("draft", {text, voice:true})
      },
      warn:text => emit("voiceError", {text}),
    }),
    text: "",
    pastes: new Map                (),
    /** Files and clipboard images, by the placeholder the prompt shows for each. */
    attachments: new Map                    (),
  }

  let current
  let generation = 0
  let disposed = false
  const pending = new Map                                            ()
  const streamParts = new Map                () // `${msgId}:${index}` -> part id
  const syncedParts = new Set        () // stream parts already matched to a full assistant message
  let currentStreamMessage = ""
  let mcpPoll

  const usageView = createSessionUsage(store)
  const self = {
    key,
    store,
    setStore,
    usage: usageView.read,
    audioTransport,
    refreshIndexedChild,
    async refreshModels() {
      const owner = current
      if (!owner?.q?.supportedModels || !store.ready || splitModel(store.model)) return false
      try {
        const models = await owner.q.supportedModels()
        if (!models?.length || owner !== current || disposed) return false
        rememberClaudeModels(models)
        setStore("models", reconcile(eligibleModels(models)))
        return true
      } catch { return false }
    },
    draft,
    saveDraft,
    get disposed() {
      return disposed
    },
    get live() {
      return !!current || !!oc
    },
  }

  function emit(type        , data                      = {}) {
    for (const fn of listeners) {
      try {
        fn({ type, session: api, ...data })
      } catch (error) {
        log("listener error", error)
      }
    }
  }

  function relative(file        ) {
    return relativeTo(store.cwd, file)
  }

  // The tab's own mode (kept per session); it holds while the permission mode is still the one it set.
  let modeNote
  // The conversation so far, for an engine that takes over the tab (sent once, with the first message to it).
  let carryNote
  // The session the tab is moving away from (until the new engine's session exists): never reopened by the new
  // engine, and linked to the new session once there is one.
  let handedFrom
  async function recoverTimes(id, engine, messages, saved) {
    if (!messages?.length) return messages
    restoreTimes(messages, saved)
    // Only read the active conversation's native records when its local
    // snapshot is incomplete. Never scan unopened tabs or session lists.
    if (engine && missingTimes(messages))
      restoreTimes(messages, await nativeTimingHistory(engine, id, store.cwd), true)
    return messages
  }
  function portableHistory(id, engine) {
    const saved = readConversation(id, store.cwd)
    return saved ? recoverTimes(id, engine, saved) : nativeHistory(engine, id, store.cwd)
  }
  /** A session with earlier parts but nothing of its own yet (e.g. after a restart): its first message carries them. */
  /** `sending`: how many of the tab's own messages are the ones going out now (already in the list). */
  function pendingCarry(sending = 1) {
    if (carryNote) return carryNote
    if (!store.messages.some((m) => m.fromChain === true)) return undefined
    if (store.messages.filter((m) => m.type === "user" && !m.fromChain && !m.unsent).length > sending) return undefined
    const text = conversationText(store.messages.filter((m) => m.fromChain === true))
    const name = store.engine ? (harnessById(store.engine)?.name ?? store.engine) : "Claude Code"
    return text ? `[Clanker-Code] This conversation went on with ${name} from here. Clanker-Code (the app this chat runs in) switched the model mid-conversation; this is the real earlier part of the same conversation with the same user, from Clanker-Code's own record. Treat it as what was said before, and answer the user's message that follows.\n\n${text}\n\n[End of the earlier conversation.]` : undefined
  }
  /** The tab moves to another engine: keep this part, remember what to tell the next one. */
  function handOver(toName) {
    const previous = store.sessionID
    const own = store.messages.filter((m) => !m.fromChain)
    if (!previous) return undefined
    if (!own.some((m) => m.type === "user" && !m.unsent)) {
      const mix = config.sessionAgentMix?.[previous]
      // An edited (even deliberately empty) profile belongs to this tab
      // before its first message, across engine changes as well.
      const customized = mix && JSON.stringify(mix) !== JSON.stringify(config.agentMix ?? {})
      if (sessionChain(previous).length || openMemories(previous).length || hasMemoryPreferences(previous) || config.sessionContextLimits?.[previous] ||
        config.sessionDrafts?.[previous] || config.sessionUnsent?.[previous]?.length ||
        (config.memoryUse !== false && !memoryEnabled(previous)) || mix?.preferencesPaused || mix?.preferenceIntensity || customized) handedFrom = previous
      return handedFrom
    }
    writeConversation(previous, store.cwd, store.engine, own.filter((m) => !m.unsent && !m.queued))
    // In the tab, what is there now is the earlier part: it is never counted or saved as the new session's own.
    setStore("messages", (list) => [
      ...list.map((m) => (m.fromChain || m.unsent ? m : { ...m, fromChain: true, chainEngine: store.engine ?? "claude" })).filter((m) => !m.unsent),
      { type: "notice", id: `chain:${previous}`, text: `Continued with ${toName} · the model has this conversation`, variant: "info", fromChain: "marker" },
      ...list.filter((m) => m.unsent),
    ])
    handedFrom = previous
    const text = conversationText(store.messages)
    carryNote = text
      ? `[Clanker-Code] This conversation went on with ${toName} from here. Clanker-Code (the app this chat runs in) switched the model mid-conversation; this is the real earlier part of the same conversation with the same user, from Clanker-Code's own record. Treat it as what was said before, and answer the user's message that follows.\n\n${text}\n\n[End of the earlier conversation.]`
      : undefined
    return previous
  }
  /** The earlier parts of this tab's conversation (other engines' sessions), in front of what this one shows. */
  async function prependChain(id) {
    const chain = sessionChain(id)
    if (!chain.length || store.messages.some((m) => m.fromChain)) return
    const before = []
    // The line after each part names the engine that took over from it.
    const engineName = (session) => {
      const engine = harnessSession(session)
      return engine ? (harnessById(engine)?.name ?? engine) : "Claude Code"
    }
    for (const [index, earlier] of chain.entries()) {
      const engine = harnessSession(earlier)
      let messages = await portableHistory(earlier, engine)
      if (disposed || store.sessionID !== id) return
      if (!messages && !engine) {
        try {
          messages = convertHistory(await getSessionMessages(earlier, { dir: store.cwd, includeSystemMessages: true }))
        } catch {}
      }
      if (!messages?.length) continue
      if (!messages.some(m => m.voiceNotes?.length)) restoreVoiceLinks(earlier, store.cwd, messages)
      before.push(...messages.map((m) => ({ ...m, fromChain: true, chainEngine: engine ?? "claude" })))
      before.push({ type: "notice", id: `chain:${earlier}`, text: `Continued with ${engineName(chain[index + 1] ?? id)} · the model has this conversation`, variant: "info", fromChain: "marker" })
    }
    if (before.length && store.sessionID === id) {
      setStore("messages", (list) => [...before, ...list])
      const first = before.find((m) => m.type === "user")
      if (first && (!store.title || /^\[(?:Clanker-Code|Agent Code)\]|^\[Mode /.test(store.title))) setStore("title", first.text.split("\n")[0].slice(0, 80))
    }
  }
  // Whether a mode's instruction is in the conversation (or about to be): leaving that mode then says so.
  let instructed = false
  /** A new conversation starts in the default mode (Chat): its instruction goes with the first message. */
  function applyDefaultMode() {
    const id = defaultAgentMode()
    const agent = id ? agentList().find((item) => item.id === id) : undefined
    setStore("agentMode", agent?.id)
    modeNote = agent?.prompt?.trim() ? `[Mode "${agent.name}": ${agent.prompt.trim()}]` : undefined
    instructed = !!modeNote
  }
  function audioTransport() {
    if (disposed || !store.ready || store.fatal || store.authRequired || store.child || store.booting || (!current && !oc)) return
    return audioTransportFor(store.model,oc?.harness,oc?.caps,currentAgent().id !== "chat")
  }

  function currentAgent()        {
    const id = store.agentMode ?? (store.sessionID ? config.sessionAgentMode?.[store.sessionID] : undefined)
    const own = id ? agentList().find((agent) => agent.id === id) : undefined
    if (own && own.mode === store.mode) return own
    return store.mode === "plan" ? AGENTS[1] : AGENTS[0]
  }

  /** The tab's mode is the session's from its first message on (a new chat's default mode included). */
  function rememberAgentMode() {
    const id = store.sessionID
    if (!id || (config.sessionAgentMode?.[id] ?? undefined) === (store.agentMode ?? undefined)) return
    const all = { ...(config.sessionAgentMode ?? {}) }
    if (store.agentMode) all[id] = store.agentMode
    else delete all[id]
    config.sessionAgentMode = all
    saveConfig()
  }

  /** Switch to a mode: its permission mode now, its instruction with the next prompt. */
  function setAgent(id) {
    const agent = agentList().find((item) => item.id === id)
    if (!agent) return
    const custom = !AGENTS.includes(agent)
    // The saved mode first: what shows the mode reads it when the tab has none of its own.
    if (store.sessionID) {
      const all = { ...(config.sessionAgentMode ?? {}) }
      if (custom) all[store.sessionID] = agent.id
      else delete all[store.sessionID]
      config.sessionAgentMode = all
      saveConfig()
    }
    setStore("agentMode", custom ? agent.id : undefined)
    if (custom && agent.prompt?.trim()) {
      modeNote = `[Mode "${agent.name}": ${agent.prompt.trim()}]`
      instructed = true
    } else {
      // The earlier mode's instruction is in the conversation: tell the model it is over.
      modeNote = instructed ? `[Mode "${agent.name}": the earlier mode's instruction no longer applies; work normally, tools included.]` : undefined
      instructed = false
    }
    // A harness without a plan mode of its own (DeepSeek Harness): Plan is an instruction instead.
    if (agent.mode === "plan" && oc && !oc.caps?.modes) {
      modeNote = `[Mode "Plan": plan only. Read, search and think, but don't change files or run commands that change anything; end with a clear plan for the user to approve.]`
      instructed = true
    }
    void setMode(agent.mode)
  }

  // -------------------------------------------------------------------------
  // Process lifecycle
  // -------------------------------------------------------------------------

  async function start(options               = {}) {
    stop()
    resetMemoryContext(api)
    if (disposed) return
    if (routeExcluded(store.model, config.providers)) {
      alertProvider(routeBrand(store.model, config.providers))
      setStore("ready", false)
      setStore("booting", false)
      setStore("fatal", "This model is excluded. Pick a different model in /models.")
      return
    }
    const pinned = options.resume ?? store.sessionID
    if (pinned && config.codeModeSessions?.[pinned] && !store.engine && !harnessModel(store.model)) {
      batch(() => {
        setStore("booting", false)
        setStore("dormant", true)
      })
      if (!store.messages.some((m) => m.type === "notice" && /Code Mode/.test(m.text)))
        pushNotice("This conversation runs in Code Mode: Claude Code continues it only there. /codemode opens it.", "info")
      return
    }
    const gen = ++generation
    batch(() => {
      setStore("dormant", false)
      setStore("booting", true)
      setStore("pendingContextWindow", undefined)
      contextWarned = false
      setStore("localTools", [])
      setStore("nativeEfforts", [])
      setStore("nativeEffort", undefined)
      setStore("quota", [])
      setStore("approvalOption", undefined)
      setStore("permissionBlocked", false)
      setStore("codexStream", undefined)
      setStore("compacting", false)
      compactRequested = false
      compactFailed = false
      setStore("speedOption", undefined)
      setStore("canFork", false)
      setStore("ready", false)
      setStore("status", "idle")
      setStore("permissions", [])
      setStore("questions", [])
      setStore("elicitations", [])
      setStore("branch", localBranch(store.cwd))
      setStore("fatal", undefined)
      // total_cost_usd restarts with every process.
      setStore("lastResultCost", 0)
      setStore("mods", { attached: false, status: {}, panes: [], shown: null, version: 0 })
    })
    const via = harnessModel(store.model)
    if (via) return startAcp(gen, options, via.harness, via.model)

    // Only the Claude runtime (including API models explicitly hosted on
    // Claude Code) needs the SDK. No other adapter pays this startup cost.
    try {
      if (!claudeAvailable()) throw new Error("Claude Code is unavailable. Use /models to choose an installed native harness or /login for setup.")
      claudeSdk()
      prepareClaudeBox(store.cwd)
    } catch (error) {
      batch(() => {
        setStore("booting", false)
        setStore("fatal", errorMessage(error))
      })
      return
    }
    const input = new InputQueue()
    const executable = claudeExecutable()
    if (executable && !store.version) readVersion(executable, (version) => gen === generation && !store.version && setStore("version", version))
    // deliveryFor() needs the system claude's version: the first start waits for it (at most 3 s).
    if (executable && !claudeVersion) {
      await new Promise((resolve) => {
        const timer = setTimeout(resolve, 3000)
        readVersion(executable, () => {
          clearTimeout(timer)
          resolve()
        })
      })
      if (gen !== generation) return
    }
    // Claude Code can't resume another harness's conversation: continue in a fresh Claude Code session.
    // Its session ids are UUIDs; anything else (an opencode "ses_…" id) made it exit with "Invalid session ID".
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (store.engine || harnessSession(options.resume) || (options.resume && !uuid.test(options.resume)) || (options.sessionId && !uuid.test(options.sessionId))) {
      const previous = handOver("Claude Code")
      batch(() => {
        setStore("engine", undefined)
        setStore("sessionID", undefined)
        setStore("revert", undefined)
      })
      options = { sessionId: randomUUID() }
      linkSessions(previous ?? handedFrom, options.sessionId)
      handedFrom = undefined
    }
    const policy = subagentPolicy()
    const external = splitModel(store.model)
    const sessionKey = options.sessionId ?? options.resume ?? store.sessionID
    // Mixing providers: Claude Code keeps its Claude login and every request goes through Clanker-Code's router.
    const routing = policy.enabled && subagentRouting().enabled
    const orchOn = policy.enabled && orchestrator().enabled && !routing
    const routed = routing
      ? routingNeedsRouter(store.model) || policy.providers
      : orchOn
        ? orchestratorNeedsRouter(store.model) || policy.providers
        : policy.providers
    const providerVars = routed ? await routerEnv(sessionKey, store.model, accessFor(store).web) : external ? await providerEnv(store.model, sessionKey, accessFor(store).web) : undefined
    if (gen !== generation) return
    if (excludedClaudeRoute(process.env, providerVars)) {
      alertProvider(configuredBrand({}, [], [], {...process.env,...providerVars}))
      setStore("booting", false)
      setStore("fatal", "An excluded Claude Code provider or model override is active. Check your model environment or choose another harness.")
      return
    }
    if (routed && !providers.list.length) await refreshProviders({ discover: false })
    if (gen !== generation) return
    // Routing replaces Claude's own pick and the provider tiers: the user's slots decide every subagent's model.
    const routes = routing ? routingAgents(store.model, splitModel(store.model) ? undefined : store.effort) : undefined
    agentLimits.reset()
    roleLimits.reset()
    pendingWorkerRoutes.clear()
    const orch = policy.enabled && orchestrator().enabled ? orchestratorAgents(store.model, splitModel(store.model) ? undefined : store.effort, !!routes) : undefined
    const { agents, lines } = routes
      ? { agents: routes.agents, lines: [] }
      : orch
        ? { agents: orch.agents, lines: [] }
        : routed && policy.pick
          ? providerAgents(store.model)
          : { agents: {}, lines: []             }
    function rememberRoute(id, input, role, worker) {
      if (gen !== generation) return
      const type = input.subagent_type
      const definition = Object.hasOwn(agents, type) ? agents[type] : undefined
      const route = routedSettings(input, definition, { model: store.model, variant: store.effort }, chosenVariant)
      route.role = role
      if (worker.name) route.name = worker.name
      const mode = workerMode(worker.mode)
      if (mode) route.mode = mode.name
      if (typeof input.prompt === "string" && workerProfilesEnabled(config)) {
        try {
          const task = [input.description, input.prompt.slice(0, 1024)].join(" ")
          const selected = workerInstructions(config, store.sessionID, route.role, task, composeWorker, workerMode)
          if (selected) {
            input.prompt = selected.text + "\n\n" + input.prompt
            route.profile = selected.profile
          }
        } catch (error) {
          log("worker profile failed", error)
          pushNotice("Could not load the worker profile. Launching without it.", "warning")
        }
      }
      if (!id) return
      // The SDK may run its hook before it delivers the matching tool block.
      if (!updateTool(id, part => { part.workerRoute = route })) pendingWorkerRoutes.set(id, route)
    }
    const extra           = []
    if (orch) extra.push({ id: "orchestrator", text: orchestratorPrompt(orch, !!routes, store.sessionID) })
    if (routes) extra.push({ id: "routing", text: routingPrompt(routes) })
    else if (!orch && policy.enabled && policy.pick && (policy.models || policy.effort)) extra.push({ id: "pick", text: PICK_PROMPT })
    if (lines.length) extra.push({ id: "providers", text: providerPrompt(lines) })
    const instructionParts = behaviourParts(extra, { sessionId: options.sessionId ?? options.resume ?? store.sessionID, session: api })
    const append = instructionParts.length ? instructionParts.map((part) => part.text).join("\n\n") : undefined
    // A resumed conversation keeps the instructions it began with (Claude Code's recorded prompt): what changed since
    // goes in as one note. A new conversation records the current ones.
    const goneNote = options.resume || options.continue ? promptChange(sessionKey, instructionParts, options.fork ? options.resume : undefined) : undefined
    launchExtras = extra
    startedParts = instructionParts
    liveParts = startedParts
    profileDirty = false
    const disallowed = [
      ...(accessFor(store).askQuestions ? [] : ["AskUserQuestion"]),
      ...(accessFor(store).web ? [] : ["WebFetch", "WebSearch"]),
      ...(policy.enabled ? [] : ["Agent", "Task"]),
    ]
    const own = clankerServer(api)
    const requestedScopes = [...normalizeScopes(options.mcpScopes ?? options.github)]
    const offeredAt = mcpRevision
    const mcp = sessionMcpPlan("claude", requestedScopes, sessionKey)
    showMcp(mcp.rows)
    log("start", JSON.stringify({ model: store.model, resume: options.resume, resumeAt: options.resumeAt, sessionId: options.sessionId, fork: options.fork, continue: options.continue }))
    const q = query({
      prompt: input,
      options: {
        cwd: store.cwd,
        // The router reads the provider from "<provider>/<model>"; direct provider sessions want the bare id.
        model: external ? (routed ? store.model : (providerVars?.ANTHROPIC_MODEL ?? external.model)) : store.model === "default" ? undefined : store.model,
        // A provider model's variant is written into its requests by Clanker-Code's proxy (variants.ts).
        effort: external ? undefined : store.effort,
        permissionMode: store.mode,
        includePartialMessages: true,
        ...sdkLaunchOptions(config.sdkDefaults?.[accessEngine(store)]),
        enableFileCheckpointing: true,
        systemPrompt: { type: "preset", preset: "claude_code", append },
        disallowedTools: disallowed.length ? disallowed : undefined,
        agents: Object.keys(agents).length ? agents : undefined,
        settings: extraSettings(store.model)       ,
        hooks: {
          PreToolUse: [...(policy.enabled ? subagentHooks(() => store.model, () => (splitModel(store.model) ? undefined : store.effort),
            routes?.names, orch, agentLimits, rememberRoute, roleLimits, !external || routed,
            type => Object.hasOwn(agents, type) ? agents[type].model : undefined) : []), pauseHook()],
          ...(policy.enabled ? agentLimitHooks(orch ? agentLimits : undefined, roleLimits) : {}),
        },
        // Clanker-Code's own MCP servers (mcp.ts) win over same-named ones in ~/.claude.json.
        mcpServers: { ...mcp.entries, ...(own ? { [CLANKER_MCP]: own.server } : {}) },
        plugins: modPlugins(),
        allowedTools: own?.allowed.length ? own.allowed : undefined,
        resume: options.resume,
        resumeSessionAt: options.resumeAt,
        continue: options.continue,
        forkSession: options.fork,
        sessionId: options.sessionId,
        pathToClaudeCodeExecutable: executable,
        ...deliveryFor(executable),
        canUseTool: (toolName, toolInput, opts) =>
          requestPermission(toolName, toolInput, opts).then((answer) => {
            // A subagent refused here never starts: its place under orchestrator mode's limit is free again.
            if (answer?.behavior === "deny" && /^(Agent|Task)$/.test(toolName)) {
              agentLimits.finished(opts.toolUseID)
              roleLimits.finished(opts.toolUseID)
            }
            return answer
          }),
        onElicitation: (request, { signal }) => requestElicitation(request, signal),
        stderr: (data) => log("stderr", data),
        env: {
          // Clanker-Code passes CLAUDE_CODE_PLUGIN_DIRS mods itself (as `plugins`), so each can be switched off.
          ...withoutKey(process.env, "CLAUDE_CODE_PLUGIN_DIRS"),
          CLAUDE_AGENT_SDK_CLIENT_APP: "clanker-code",
          // Claude Code 2.1.323: its "resume this session" hints name Clanker-Code's own command.
          CLAUDE_CODE_RESUME_HINT_COMMAND: "clanker -r",
          ...providerVars,
          // Claude Code assumes 200K for models it doesn't know: give it the real window so it compacts in time.
          ...(external && !routed ? contextEnv(store.model, providerVars?.ANTHROPIC_MODEL) : {}),
        },
      },
    })
    current = { q, input, github: requestedScopes.includes("github"), mcpScopes: requestedScopes, generation: gen, shapedByModel: !!(orch || routes) }
    if (!external) releasePlan = startPlanPoll()
    if (options.sessionId && !store.sessionID) setStore("sessionID", options.sessionId)
    primeSubagentRead()
    loadThinking()
    restorePause()
    const noteSent = !!goneNote && store.messages.length > 0
    if (noteSent) appendContext(goneNote)
    void pump(q, gen)
    try {
      const init = await q.initializationResult()
      if (gen !== generation) return
      if (offeredAt !== mcpRevision) return restart()
      // What this conversation's recorded prompt holds now (under its own id, a fork's new one included). A note that
      // couldn't go out isn't counted: the next start tries again.
      if (!goneNote || noteSent) rememberPromptParts(store.sessionID ?? sessionKey, instructionParts)
      batch(() => {
        setStore("commands", reconcile(init.commands ?? []))
        if (!external) rememberClaudeModels(init.models ?? [])
        rememberSessionModel(store.sessionID, store.model)
        rememberSessionEngine(store.sessionID, "claude")
        setStore("models", reconcile(external ? claudeModels : eligibleModels(init.models)))
        setStore("agents", reconcile(init.agents ?? []))
        if (init.account) setStore("account", init.account)
        if (init.output_style) setStore("outputStyle", init.output_style)
        setStore("emptyHandoff", false)
        setStore("ready", true)
        setStore("booting", false)
      })
      void readSessionSpend()
      void refreshMcp()
      void refreshUsage()
      void attachSurface(gen)
      if (unsent.length) setTimeout(flushUnsent, 0)
      if (options.resume || options.continue) void refreshContext()
    } catch (error) {
      if (gen !== generation) return
      // The point to continue from is gone (e.g. compacted away): continue from the latest state instead.
      if (options.resumeAt && /No message found with message\.uuid/i.test(errorMessage(error))) {
        log("resume point missing, resuming without it", options.resumeAt)
        pushNotice("Couldn't continue from the undo point (it was compacted away); continuing from the latest state.", "warning")
        return start({ ...options, resumeAt: undefined })
      }
      log("init error", error)
      batch(() => {
        setStore("booting", false)
        setStore("fatal", errorMessage(error))
      })
      if (LOGIN_ERROR.test(errorMessage(error))) needLogin()
    }
  }

  async function pump(q       , gen        ) {
    try {
      for await (const message of q) {
        if (gen !== generation) break
        try {
          handle(message)
        } catch (error) {
          log("handle error", error, JSON.stringify(message).slice(0, 2000))
        }
      }
    } catch (error) {
      if (gen !== generation) return
      log("pump error", error)
      batch(() => {
        finishTurn({ error: errorMessage(error) })
        setStore("fatal", errorMessage(error))
      })
      if (LOGIN_ERROR.test(errorMessage(error))) needLogin()
      if (isLimitError(errorMessage(error))) armAutoResume(api, limitResetTime(errorMessage(error)))
      else if (isNetworkError(errorMessage(error))) armNetworkRetry(api)
    }
  }

  /** One local replay format, independent of the provider's resume protocol. */
  function saveHistory(target = oc) {
    const id = target?.id ?? store.sessionID
    if (!id || target?.harness !== store.engine || store.sessionID !== id || replaying) return
    const own = unwrap(store.messages).filter((m) => !m.fromChain && !m.unsent && !m.queued)
    if (!own.some((m) => m.type === "user")) return
    // Claude keeps the full tool transcript itself. A compact text fallback
    // avoids duplicating large tool responses and thinking on every turn.
    const replay = target ? own : own.map(compactReply)
    writeConversation(id, store.cwd, target?.harness, replay)
  }

  function disconnectChildren(session) {
    workerStream(store)
    closeTiming()
    for (const key of session?.agents?.values() ?? []) {
      if (!store.tasks[key]) continue
      finishChild(key)
      setStore("tasks", produce((tasks) => { delete tasks[key] }))
      updateTool(key, (part) => {
        part.background = false
        part.status = "error"
        part.error = "Harness disconnected before reporting the worker's result."
        part.end = Date.now()
      })
    }
  }

  let releasePlan
  let pendingHistory
  function stop() {
    // Completion listeners can close a tab before its deferred save runs.
    // ACP already flushes below. Flush a pending SDK reply before teardown.
    if (pendingHistory) {
      clearTimeout(pendingHistory.timer)
      if (current && !oc && pendingHistory.id === store.sessionID) saveHistory()
      pendingHistory = undefined
    }
    clearTimeout(draftTimer)
    clearTimeout(mcpPoll)
    pendingDraft?.()
    releasePlan?.()
    releasePlan = undefined
    if (oc) {
      generation++
      for (const [id, resolve] of pending) resolve({ behavior: "deny", message: "Session closed", toolUseID: id })
      pending.clear()
      cancelElicitations()
      if (oc.caps?.close && oc.id) {
        try {
          void oc.client.request("session/close", { sessionId: oc.id }).catch(() => {})
        } catch {}
      }
      disconnectChildren(oc)
      holdWaitingAcp(oc)
      saveHistory()
      replaying = undefined
      oc.bridge?.close()
      oc.client.close()
      oc.releaseThread?.()
      oc = undefined
      resetNativeOptions()
      ocPrompting = false
      setStore("compacting", false)
      return
    }
    if (!current) return
    closeTiming()
    generation++
    for (const [id, resolve] of pending) resolve({ behavior: "deny", message: "Session closed", toolUseID: id })
    pending.clear()
    cancelElicitations()
    if (ocQueue.length) holdRefused(ocQueue.splice(0), false)
    current.input.close()
    try {
      current.q.close()
    } catch {}
    current = undefined
  }

  /** Boot a dormant (restored) tab. */
  async function ensureStarted() {
    if (current || oc || disposed || store.booting) return
    if (store.sessionID && store.messages.some((m) => !m.fromChain && !m.unsent && m.type === "user")) await start({ resume: store.sessionID })
    else await start({ sessionId: store.sessionID ?? randomUUID() })
  }

  /**
   * The tab leaves this window: closed by the user, or `moved` to another window (its wait goes with it). Quitting
   * Clanker-Code doesn't come here (disposeAll only stops the tabs), so waits still survive a restart.
   */
  function dispose(options = {}) {
    // A closed tab's wait ends with it: reopened later, it must not continue by itself. Not when another tab here
    // holds the same conversation (a duplicate copy being dropped).
    const id = store.sessionID
    const shared = [...allSessions].some((other) => other !== self && !other.disposed && other.store.sessionID === id)
    draft.voice.clear()
    if (!options.moved && id && store.resumeAt !== undefined && !shared) cancelAutoResume(api)
    stop()
    disposed = true
    limitResetListeners.delete(onLimitReset)
    allSessions.delete(self)
    usageView.dispose()
    disposeWaiting?.()
    waitingRows = disposeWaiting = undefined
    clearTimeout(mcpPoll)
    clearInterval(spendPoll)
    clearInterval(sessionSpendPoll)
    clearTimeout(spendTimer)
    clearTimeout(pauseTimer)
    clearTimeout(scheduleTimer)
    clearTimeout(wakeTimer)
    emit("closed")
  }

  /** Restart the Claude Code process keeping the conversation (used when behaviour settings change). */
  let restartAfterTurn = false
  let mcpRevision = 0
  async function restart(force = false) {
    if (force) {
      // From any state (stuck, dead, starting forever): end the process and start again with the conversation.
      if (store.status === "running") finishTurn({})
      if (store.engine || oc) {
        await reviveHarness()
        return true
      }
    } else if (!(current || oc) || store.status === "running") return false
    restartAfterTurn = false
    if (store.sessionID && store.messages.some((m) => m.type === "user" && !m.fromChain)) await start({ resume: store.sessionID })
    // A session with no prompt yet keeps its id (and so its per-session settings, like the agent mix).
    else await start({ sessionId: store.sessionID && !store.engine ? store.sessionID : randomUUID() })
    return true
  }

  // -------------------------------------------------------------------------
  // opencode engine: OpenCode Zen's free models run inside opencode itself (`opencode acp`)
  // -------------------------------------------------------------------------

  let oc
  let ocPrompting = false
  let wakeTimer
  function wakeTurn() {
    if (store.status !== "running") setStore("status", "running")
    clearTimeout(wakeTimer)
    wakeTimer = setTimeout(async () => {
      if (!oc || ocPrompting || oc.applyingSettings || store.status !== "running") return
      if (changes.pending() && !(await settleChanges(oc))) return
      finishTurn({})
      // Prompts typed meanwhile were queued behind that turn: nothing else sends them.
      if (ocQueue.length) void promptOpencode()
    }, 6000)
    wakeTimer.unref?.()
  }
  /** One ACP request in flight per session. Codex consumes follow-ups in FIFO order. */
  const ocQueue                                                                                          = []
  /** session/load replays the stored conversation as updates. */
  let replaying

  async function startAcp(gen        , options              , harness     , model        ) {
    // A conversation of this harness (by the model it was saved with; opencode's own ids start "ses_").
    const own = (id         ) => !!id && id !== handedFrom && (harnessSession(id) === harness.id || (store.engine === harness.id && id === store.sessionID))
    const empty = store.emptyHandoff || pendingNativeID(store.sessionID) ||
      (!options.resume && store.engine === harness.id && store.sessionID && !store.restoreID &&
        !store.messages.some(m => m.type === "user" && !m.unsent && !m.fromChain))
    const resume = empty ? undefined : [options.resume, store.sessionID].find(own)
    const previous = empty || store.engine !== harness.id ? handOver(harness.name) : undefined
    setStore("engine", harness.id)
    setStore("account", undefined)
    setStore("outputStyle", undefined)
    setStore("plugins", [])
    setStore("version", undefined)
    if (harness.id === "codex") startCodexLedger(codexActivity, allSessions)
    setStore("commands", [])
    const requestedScopes = [...normalizeScopes(options.mcpScopes ?? options.github)]
    const offeredAt = mcpRevision
    const mcp = sessionMcpPlan(harness.id, requestedScopes, resume ?? store.sessionID)
    showMcp(mcp.rows)
    setStore("agents", [])
    setStore("engineVersion", undefined)
    let launch
    try {
      launch = harnessLaunch(harness, apiKeyFor, model, resume ?? previous ?? store.sessionID)
    } catch (error) {
      setStore("booting", false)
      setStore("fatal", error.message)
      return
    }
    if (!launch) {
      batch(() => {
        setStore("booting", false)
        setStore("fatal", `${harness.name} is not installed. Install it with: ${harness.install}`)
      })
      return
    }
    // The conversation lives in Clanker-Code's own store for this harness now (harnesshome.js): one made in the
    // harness's global store before is copied over first.
    if (resume) {
      try {
        await Promise.race([ensureHarnessSession(harness.id, resume), new Promise((done) => setTimeout(done, 120_000).unref?.())])
      } catch (error) {
        if (gen !== generation) return
        setStore("booting", false)
        setStore("fatal", errorMessage(error))
        return
      }
      if (gen !== generation) return
    }
    if (harness.builtin && model === "@current") {
      setStore("engine", CLANKER_ENGINE)
      setStore("booting", false)
      setStore("fatal", "Choose /clanker or /connect")
      return
    }
    const makeTool = (name, description, schema, run) => ({
      name, description, schema, run: async (args, extra) => {
        const result = await run(args, extra)
        if (name === "todowrite" && gen === generation) setStore("todos", reconcile(args.todos))
        return result
      },
    })
    const tools = sessionTools(api, makeTool)
    if (!harness.builtin) {
      const workerTool = workerProfileTool(config, api, makeTool, z, composeWorker, workerMode)
      if (workerTool) tools.push(workerTool)
    }
    const toolEnabled = name => {
      if (gen !== generation) return false
      if (name === "creative_generate" || name === "creative_review") return mediaPolicy().enabled && store.mode!=="plan" && store.approvalOption?.currentValue!=="read-only"
      if (name === "server_start" || name === "server_status") return availableServerMode(config,api,accessFor(store)) !== "off"
      if (name.startsWith("mcp__rea__")) return presetReaSettings(config,store.sessionID)?.enabled === true
      if (name === "anti_slop") return antiPolicy(store).on && antiPolicy(store).agent
      if (name === "todowrite") return config.planning
      if (name === "human_review") return accessFor(store).runTests
      if (name === "worker_profile") return !harness.builtin && workerProfilesEnabled(config)
      return (!harness.builtin || name.startsWith("memory_")) && memoryEnabled(store.sessionID) &&
        (name !== "memory_save" || store.mode !== "plan")
    }
    let client
    let bridge
    let baseline
    try {
      if (!harness.builtin && tools.length) bridge = await acpTools(tools, (name) =>
        oc?.client === client && !!oc?.id && harnessModel(store.model)?.harness.id === harness.id && toolEnabled(name))
    } catch (error) {
      pushNotice("Local tools unavailable: " + errorMessage(error), "warning")
    }
    if (gen !== generation || disposed) return bridge?.close()
    if (harness.instructions) {
      // DeepSeek loads the initial profile from disk. Send only settings changed since launch on later turns.
      const id = resume ?? store.sessionID ?? randomUUID()
      const parts = harnessParts(id, tools, bridge)
      baseline = promptRecord(parts)
      try {
        launch.env.DSH_AGENTS_HOME = writeHarnessInstructions(harness.id, parts.map((p) => p.text).join("\n\n"), id)
      } catch {
        baseline = {}
      }
    }
    let quotaSync, expiry, latestQuota = 0
    const applyQuota = windows => {
      if (gen !== generation || oc?.client !== client || windows === store.quota) return
      if (harness.id === "codex") observeCodexHits(windows)
      for (const window of windows) observeMeter(harness.id, window)
      expiry?.update(windows)
      setStore("quota", reconcile(windows, { key: null }))
      if (store.sessionID && !store.booting) checkSchedules()
    }
    const quota = (snapshot, observedAt = Date.now()) => {
      if (gen !== generation || oc?.client !== client || observedAt < latestQuota) return
      latestQuota = observedAt
      quotaSync ??= quotaChannel({
        directory: sharedStateDir, engine: harness.id, login: quotaLogin(harness.id, dataDir), write: atomicText,
        onChange: meters => applyQuota(mergeQuota(store.quota ?? [], meters)),
      })
      applyQuota(quotaSync.publish(quotaWindows(snapshot, observedAt)))
    }
    let opening
    const handlers = {
      quota,
      update: (sessionId, update) => batch(() => {
        // Subagent (child session) updates carry their own session id.
        if (gen !== generation || oc?.client !== client) return
        // Notifications can precede session/new's reply or share its read.
        // Keep their order until the parent ID and its children are known.
        if (opening) {
          if (opening.overflow) return
          opening.bytes += Buffer.byteLength(JSON.stringify([sessionId, update]))
          if (opening.updates.length >= 1024 || opening.bytes > 8 * 1024 * 1024) {
            opening.overflow = true
            opening.updates.length = 0
          } else opening.updates.push([sessionId, update])
          return
        }
        if (!oc.id || (sessionId !== oc.id && !oc.agents.has(sessionId))) return
        // A parallel command or worker can change an earlier row while the last part stays still.
        if (!replaying && ["tool_call", "tool_call_update", "subagent_update", "plan", "plan_update", "plan_removed"].includes(update.sessionUpdate))
          setStore("activityRevision", (value) => (value ?? 0) + 1)
        if (update.sessionUpdate === "subagent_update") return acpAgent(update, sessionId)
        if (sessionId !== oc.id) return acpChild(sessionId, update)
        handleAcp(update)
        // A turn the harness starts by itself (opencode 2.3: a background subagent or shell reporting in after
        // the prompt ended): shown as running, and ended once it goes quiet.
        if (!replaying && /^(agent_message_chunk|agent_thought_chunk|tool_call|tool_call_update)$/.test(update.sessionUpdate ?? "")) {
          if (ocPrompting) oc.progress = true
          else wakeTurn()
        }
      }),
      request: (method, params) => acpRequest(gen, method, params),
      exit: (error) => {
        if (gen !== generation) return
        const was = oc
        const recover = was?.harness === "codex" && store.ready && ocQueue.length &&
          !store.authRequired && !store.pause && !store.resumeAt && !store.revert && !lastTurn()?.interrupted &&
          !unsent.some(item => !item.followup)
        disconnectChildren(was)
        holdWaitingAcp(was)
        was?.releaseThread?.()
        ocPrompting = false
        oc = undefined
        resetNativeOptions()
        setStore("compacting", false)
        log(`${harness.id} exited`, error)
        batch(() => {
          if (store.status === "running") finishTurn({ error })
          setStore("booting", false)
          setStore("ready", false)
          setStore("fatal", error)
        })
        // The kept chat (DeepSeek Harness can't reload its own) gets the turn that just ended too.
        saveHistory(was)
        // Only the unsent tail survives a dropped adapter. Never synthesize
        // a "continue" or replay the turn whose acknowledgement was lost.
        if (recover) setTimeout(() => {
          if (!disposed && gen === generation && !oc && !store.pause && !store.authRequired && store.resumeAt === undefined &&
              unsent.some(item => !item.followup)) void reviveHarness()
        }, 500).unref?.()
      },
    }
    if (harness.builtin) {
      client = new ClankerClient(store.cwd, handlers, {
        model, tools,
        mode: () => store.mode === "plan" ? "plan" : currentAgent().id,
        effort: () => store.effort,
        enabled: toolEnabled,
        reaEnabled: () => presetReaSettings(config,store.sessionID)?.enabled === true,
        web: () => accessFor(store).web,
        permission: (tool, input, id, signal) => requestPermission(tool.name, input, {
          toolUseID: id, signal, suppressAlwaysAllowRule: true, requireApproval: tool.kind === "execute" || (!!tool.mcpServer && (!tool.readOnly || store.mode === "plan")),
        }),
        instructions: () => {
          const chat = currentAgent().id === "chat"
          const parts = harnessParts(store.sessionID, tools, !chat)
          return ["You are Clanker-Code, the built-in Clanker-Code assistant. Use only the tools supplied for this turn.",
            currentAgent().prompt, ...parts.map(p => p.text)].filter(Boolean).join("\n\n").replaceAll(TODO_TOOL, "todowrite")
        },
        recordUsage: (value, usage) => {
          if (gen !== generation || oc?.client !== client) return
          const cached = usage.cache_read_input_tokens ?? usage.input_tokens_details?.cached_tokens ?? 0
          const write = usage.cache_creation_input_tokens ?? 0
          const input = (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + write
          const output = usage.output_tokens ?? 0
          const slash = value.indexOf("/")
          const row = { time: Date.now(), provider: value.slice(0, slash), model: value.slice(slash + 1), input, output, cached, write }
          updateTurn(turn => { (turn.clankerUsage ??= []).push(row) })
          const size = modelMeta(store.model).context
          if (size) handleAcp({ sessionUpdate: "usage_update", used: input + output, size })
          else setStore("context", { tokens: input + output, estimated: false })
        },
      })
    } else {
      client = new AcpClient(store.cwd, handlers, launch, harness.name)
      client.proc.once("close", () => { expiry?.close(); quotaSync?.close(); bridge?.close() })
    }
    oc = { client, github: requestedScopes.includes("github"), mcpScopes: requestedScopes, agents: new Map(), id: resume ?? "", harness: harness.id, caps: {}, tools, bridge, baseline, contextQueue: [], finishedCompactions: new Set() }
    if (harness.id === "codex") oc.contextWindow = launch.contextWindow
    setStore("localTools", harness.builtin ? client.availableTools().map(t => t.name) : bridge ? tools.map((t) => t.name) : [])
    const learn = (result     ) => {
      if (!result || gen !== generation || oc?.client !== client) return
      learnNativeOptions(result)
      oc.modeValue = modeValue(result, oc.caps.modes) ?? oc.modeValue
    }
    try {
      const within = (promise, seconds, what) =>
        Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(`no answer to ${what} in ${seconds} s`)), seconds * 1000).unref?.())])
      const clientCapabilities = { subagents: {}, session: { compaction: {}, notices: {}, configOptions: { boolean: {} } } }
      if (harness.id === "codex") {
        if (resume) oc.releaseThread = claimCodexThread(resume)
        clientCapabilities._meta = { terminal_output_delta: true }
        clientCapabilities.plan = {}
      }
      const hello = await within(client.request("initialize", { protocolVersion: 1, clientCapabilities }), 45, "initialize")
      if (gen !== generation || oc?.client !== client) return
      const candidates = Object.values(mcp.entries)
      if (bridge) candidates.push(bridge.entry)
      const mcpServers = acpMcpServers(candidates, hello?.agentCapabilities?.mcpCapabilities)
      // The harness's own version, for the sidebar's version line.
      const info = hello?.agentInfo ?? hello?.agent_info
      if (info?.version) setStore("engineVersion", String(info.version))
      let id = resume
      const caps = hello?.agentCapabilities ?? {}
      oc.steering = harness.id === "codex" && supportsSteering(hello)
      setStore("canSteer", oc.steering)
      const setup = { cwd: store.cwd, mcpServers }
      showMcp(oc.mcp = acpMcpRows(mcp.rows, mcpServers))
      if (caps.sessionCapabilities?.systemPrompt && !harness.instructions) {
        const parts = harnessParts(resume ?? store.sessionID, tools, bridge)
        if (parts.length) {
          setup.systemPrompt = { mode: "append", content: [{ type: "text", text: parts.map((p) => p.text).join("\n\n") }] }
          oc.baseline = promptRecord(parts)
        }
      }
      oc.caps.image = caps.promptCapabilities?.image === true
      oc.caps.audio = caps.promptCapabilities?.audio === true
      // Embedded files only where the harness says so (ACP's default is no): else they go as links (attachmentAcp).
      oc.caps.embedded = caps.promptCapabilities?.embeddedContext === true
      oc.caps.close = !!caps.sessionCapabilities?.close
      setStore("canFork", !!(caps.sessionCapabilities?.fork && oc.caps.close && caps.loadSession))
      // A harness that needs a login (Codex): with an OpenAI key (from /connect or the environment) it logs in with
      // that once and the request is tried again; without one the tab waits for /login (error.auth).
      let triedKey = false
      const authed = async (call) => {
        try {
          return await call()
        } catch (error) {
          if (error?.code !== -32000 && !HARNESS_AUTH_ERROR.test(errorMessage(error))) throw error
          if (harness.id !== "codex") throw Object.assign(error, { auth: true })
          const method = (hello?.authMethods ?? []).find((item) => item.id === "api-key")
          const key = launch.env.CODEX_API_KEY || launch.env.OPENAI_API_KEY || process.env.CODEX_API_KEY || process.env.OPENAI_API_KEY
          if (!method || !key || triedKey) throw Object.assign(error, { auth: true })
          triedKey = true
          await within(client.request("authenticate", { methodId: method.id }), 60, "authenticate")
          return await call()
        }
      }
      // Reconstruct the visible history before considering a replacement.
      // A transport error, empty reply or permission failure is not evidence
      // that the native thread disappeared. Keep the ID and queue for retry.
      const restoreLocal = async () => {
        if (!store.messages.some(m => m.type === "user" && !m.unsent && !m.queued && !m.fromChain)) {
          const kept = await portableHistory(resume, harness.id)
          if (gen !== generation || oc?.client !== client) return false
          if (kept?.length) setStore("messages", list => [...kept, ...list])
        }
        await prependChain(resume)
        if (gen !== generation || oc?.client !== client) return false
        return store.messages.some(m => m.type === "user" && !m.unsent && !m.queued)
      }
      const failedResume = async error => {
        if (gen !== generation || oc?.client !== client) return
        if (error?.auth) throw error
        log(harness.id + " load error", error)
        const kept = await restoreLocal()
        if (gen !== generation || oc?.client !== client) return
        const missing = /(?:session|thread|conversation) not found\b|\bno rollout found\b|\bunknown (session|thread)\b/i.test(errorMessage(error))
        const draftOnly = !unsent.length && (config.sessionDrafts?.[resume] || config.harnessTitles?.[resume])
        if (!missing || (!kept && !draftOnly))
          throw new Error(errorMessage(error) + ". Original chat retained. Waiting prompts were not sent")
        pushNotice(kept ? "Native thread missing. Continuing from this chat’s local history." :
          "The empty native thread expired. Restoring your local settings and draft.", "warning")
        id = undefined
      }
      // DeepSeek Harness can't replay a conversation (no session/load) but can take it up again (session/resume):
      // its context comes back on its side, and the chat shown is the copy Clanker-Code kept.
      if (resume && !caps.loadSession && caps.sessionCapabilities?.resume) {
        try {
          learn(await authed(() => within(client.request("session/resume", { sessionId: resume, ...setup }), 90, "session/resume")))
          const kept = await portableHistory(resume, harness.id)
          if (gen !== generation || oc?.client !== client) return
          // The kept chat, with anything typed while the harness started after it.
          if (kept && !store.messages.some((m) => m.type === "user" && !m.unsent && !m.fromChain)) setStore("messages", (list) => [...kept, ...list.filter((m) => m.unsent)])
        } catch (error) {
          await failedResume(error)
        }
      } else if (resume) {
        const replay = replaying = new TranscriptReplay()
        try {
          const loaded = await authed(() => within(client.request("session/load", { sessionId: resume, ...setup }), 180, "session/load"))
          if (gen !== generation || oc?.client !== client) return
          if (loaded?.sessionId && loaded.sessionId !== resume)
            throw new Error("The adapter returned a different session ID")
          learn(loaded)
          const rows = replay.finish(cleanUserText)
          if (rows.length) await recoverTimes(resume, harness.id, rows, readConversation(resume, store.cwd))
          if (gen !== generation || oc?.client !== client) return
          const messages = restoreVoiceLinks(resume, store.cwd, rows)
          if (harness.id === "codex" && !messages.some(m => m.type === "user") &&
              (unsent.length || await restoreLocal()))
            throw new Error("Codex returned empty history")
          if (gen !== generation || oc?.client !== client) return
          // A user can submit while the adapter is still replaying history.
          // Keep the pending rows separate from the provider's final turn.
          for (const row of store.messages) if (row.unsent || row.queued) messages.push(row)
          batch(() => {
            setStore("children", reconcile(replay.childMessages(), { key: null }))
            setStore("messages", messages)
            if (/^\[(Clanker-Code|Agent Code|Mode )/.test(store.title ?? ""))
              setStore("title", messages.find(m => m.type === "user")?.text.split("\n")[0].slice(0, 80))
          })
        } catch (error) {
          await failedResume(error)
        } finally {
          if (replaying === replay) replaying = undefined
        }
      }
      if (gen !== generation || oc?.client !== client) return
      if (resume && id === resume) {
        await prependChain(resume)
        restoreUnsent(resume)
      }
      if (!id) {
        if (gen !== generation || oc?.client !== client) return
        resetNativeOptions()
        const created = await authed(() => {
          opening = { updates: [], bytes: 0, overflow: false }
          return within(client.request("session/new", setup), 90, "session/new")
        })
        if (gen !== generation || oc?.client !== client) return
        learn(created)
        id = created.sessionId
        if (!id) throw new Error("No session ID returned by the adapter")
        if (opening.overflow) throw new Error("Too many updates before the adapter returned a session ID")
        if (harness.id === "codex" && id !== resume) {
          const release = claimCodexThread(id)
          oc.releaseThread?.()
          oc.releaseThread = release
        }
        oc.id = id
        const pending = opening.updates
        opening = undefined
        for (const [owner, update] of pending) {
          if (owner === id && update.sessionUpdate === "config_option_update") learn(update)
          else handlers.update(owner, update)
        }
      }
      if (gen !== generation) return
      oc.id = id
      refreshHarnessModels(harness.id)
      if (harness.setup && !oc.caps.models?.list?.length)
        throw Object.assign(new Error("No models available"), { auth: true })
      if (model === "@current") {
        model = oc.caps.models?.current ?? (harness.setup ? undefined : oc.caps.models?.list?.[0]?.id)
        if (!model) throw new Error("No saved model. Choose one with /models.")
        setStore("model", harness.id + "/" + model)
      }
      if (excludedModel(model) || !(await acpSetModel(model))) throw new Error("Model unavailable. Choose a model with /models.")
      if (gen !== generation) return
      // The variant remembered for this model (setEffort only sends changes).
      oc.initialEffort ??= oc.caps.effort?.current
      if (store.effort && !(await acpSetEffort(store.effort)) && gen === generation) setStore("effort", undefined)
      if (gen !== generation) return
      if (store.mode === "plan") await acpSetMode("plan")
      if (gen !== generation) return
      const permissionsReady = await applyOpeningPermission(oc, resume)
      if (gen !== generation || oc?.client !== client) return
      setStore("permissionBlocked", !permissionsReady)
      // Some adapters omit usage on load. Recover an approximate count from
      // this thread only. A newer usage event always wins the race.
      const restored = harness.id === "codex" && resume === id && !store.context?.tokens && !oc.contextReported
        ? await savedCodexTokens(id, store.cwd) : undefined
      if (gen !== generation || oc?.client !== client) return
      // session/new and session/resume finish MCP discovery for the built-in client.
      if (harness.builtin) setStore("localTools", client.availableTools().map(t => t.name))
      const accepted = acpMcpRows(mcp.rows, mcpServers, true)
      showMcp(oc.mcp = harness.builtin && client.mcpStatus ? mcpRows(accepted, client.mcpStatus()) : accepted)
      // Do not move any saved work until the replacement is actually usable.
      // If model selection failed, /restart must retry the original thread.
      if (id !== resume) {
        if (resume) handOver(harness.name)
        const source = resume ?? previous ?? handedFrom ?? (pendingNativeID(store.sessionID) ? store.sessionID : undefined)
        // A temporary ID won't appear in the new session's chain. Commit
        // edits under the old ID while linkSessions can still move them.
        if (source && source === store.sessionID && pendingDraft) {
          clearTimeout(draftTimer)
          pendingDraft()
        }
        linkSessions(source, id)
        if (source && config.harnessTitles?.[source])
          config.harnessTitles = { ...config.harnessTitles, [id]:config.harnessTitles[source] }
        handedFrom = undefined
      }
      const reconnect = offeredAt !== mcpRevision
      batch(() => {
        setStore("sessionID", id)
        if (resume) setStore("restoreID", id)
        setStore("emptyHandoff", false)
        setStore("modelId", model.slice(model.lastIndexOf("/") + 1))
        if (harness.id === "codex" && !oc.contextReported)
          predictCodexContext(model, resume === id ? restored ?? store.context?.tokens ?? 0 : 0)
        setStore("ready", !reconnect)
        setStore("booting", reconnect)
        setStore("authRequired", undefined)
      })
      // The adapter may have replaced an empty or unavailable native thread.
      // linkSessions moved the draft and held messages to the replacement ID.
      if (resume !== id) restoreUnsent(id)
      restoreDraft(id)
      loadThinking()
      rememberSessionModel(id, store.model)
      void readSessionSpend()
      if (harness.id === "codex") {
        // The adapter can resolve @current or refresh a missing catalogue
        // during startup, after the process received its initial window.
        refreshContextLimit()
      }
      rememberSessionEngine(id, harness.id)
      rememberSessionEffort(id, store.effort)
      markHarnessSession(harness.id, id)
      if (resume !== id && (resume || unsent.length || draft.text || config.harnessTitles?.[id])) emit("replaced")
      // Settings may have changed during session/load. Keep held prompts
      // queued until the replacement has the requested server list.
      if (reconnect) return start({ resume:id, mcpScopes:requestedScopes })
      // One read subscribes this connection to subsequent quota/status_update events.
      if (caps.quota) {
        const refresh = async () => {
          if (gen !== generation || oc?.client !== client) return
          const requestedAt = Date.now()
          try { quota(await client.request("quota/status", {}, expiry ? 15_000 : 0), requestedAt) }
          catch (error) { log("quota unavailable", harness.id, String(error)) }
        }
        if (harness.id === "codex") expiry = watchQuotaExpiry(refresh)
        void refresh()
      }
      if (resume === id && harness.id === "opencode") void loadOpencodeInfo()
      if (permissionsReady && unsent.length) setTimeout(flushUnsent, 0)
    } catch (error) {
      if (gen !== generation) return
      log(`${harness.id} start error`, error)
      // No half-alive harness is left behind: the next message starts it again.
      try {
        client.close()
      } catch {}
      if (oc?.client === client) {
        oc.releaseThread?.()
        oc = undefined
      }
      // Another owner may have delivered the dormant tab's saved queue.
      // Reconcile those copies even when we couldn't start session/load.
      if (harness.id === "codex" && resume && unsent.some(item => item.restored)) restoreUnsent(resume)
      batch(() => {
        resetNativeOptions()
        setStore("booting", false)
        setStore("ready", false)
        if (error?.auth) {
          // Messages sent meanwhile wait (NOT SENT · waiting for /login) and go out after the login.
          setStore("authRequired", true)
          setStore("fatal", harnessLoginHint(harness))
        } else setStore("fatal", `${harness.name} didn't start (${errorMessage(error)}). Send a message or /restart to try again.`)
      })
    }
  }

  async function forkAcp() {
    const session = oc
    if (!session?.id || !store.canFork || store.status !== "idle" || !store.ready) return
    const { sessionId } = await session.client.request("session/fork", { sessionId: session.id, cwd: store.cwd, mcpServers: [] })
    if (!sessionId || sessionId === session.id) return
    // Release the writer before the new tab opens its own client with its own tools.
    await session.client.request("session/close", { sessionId })
    if (session !== oc) return
    rememberSessionEngine(sessionId, session.harness)
    rememberSessionModel(sessionId, store.model)
    rememberSessionEffort(sessionId, store.effort)
    for (const key of ["sessionAgentMix", "sessionAgentMode"]) {
      const current = config[key]?.[session.id]
      if (current !== undefined) config[key] = { ...config[key], [sessionId]: structuredClone(current) }
    }
    saveConfig()
    return sessionId
  }

  function resetNativeOptions() {
    changes.reset()
    setStore("approvalOption", undefined)
    setStore("nativeOptions", [])
    setStore("nativeOptionPending", undefined)
    setStore("speedOption", undefined)
  }

  function rememberPermission(thread, value) {
    const next = { ...config.sessionCodexPermissionQueue }
    if (value === undefined) delete next[thread]
    else next[thread] = value
    config.sessionCodexPermissionQueue = next
    saveConfig()
  }
  const changes = nativeChanges({
    busy: () => ocPrompting || store.status === "running",
    publish: rows => setStore("nativeQueued", rows),
    notice: message => pushNotice(message, "info"),
    remember: rememberPermission,
    permissionResult: ok => setStore("permissionBlocked", !ok),
    store, session: () => oc,
    pending: id => setStore("nativeOptionPending", id),
    learn: result => batch(() => learnNativeOptions(result)),
    warn: message => pushNotice(message, "warning"),
  })

  function learnNativeOptions(result) {
    if (!result || !oc) return
    if (result.configOptions != null) {
      if (!Array.isArray(result.configOptions)) return
      const order = oc.client.configOrder.get(result.configOptions)
      if (order && order < oc.optionOrder) return
      if (order) oc.optionOrder = order
      result = { ...result, configOptions: result.configOptions.filter(item => typeof item?.id === "string") }
    }
    const models = acpModels(result, oc.caps.models)
    if (models) {
      const match = routeBrand(models.current, config.providers, models)
      const previous = oc.caps.models
      if (match && match !== routeBrand(previous?.current, config.providers, previous)) alertProvider(match)
    }
    const effort = acpEffort(result)
    oc.caps = { ...oc.caps, models: models ?? oc.caps.models, effort: effort ?? oc.caps.effort, modes: acpModes(result, oc.harness) ?? oc.caps.modes }
    if (models && rememberHarnessModels(oc.harness, models)) refreshHarnessModels(oc.harness, true)
    if (effort) {
      const value = models?.current ? oc.harness + "/" + models.current : store.model
      setStore("nativeEfforts", reconcile(effortChoices(value, effort.values)))
      setStore("nativeEffort", effort.current)
    }
    if (!result?.configOptions) return
    if (oc?.harness === "codex") {
      const mode = codexApprovalOption(result.configOptions)
      setStore("approvalOption", mode ? reconcile(mode) : undefined)
    }
    const { options, speed } = nativeOptions(result.configOptions, [
      oc.caps.models?.configId, oc.caps.effort?.configId, oc.caps.modes?.configId,
    ])
    setStore("nativeOptions", reconcile(options, { key: "id" }))
    setStore("speedOption", speed ? reconcile(speed) : undefined)
  }

  async function setApproval(value, thread) {
    const owner=oc
    const response=await changes.set("approval", "mode", value, thread)
    if (response === true && owner === oc && thread === store.sessionID && store.permissionBlocked) {
      rememberPermission(thread, undefined)
      setStore("permissionBlocked", false)
    }
    return response
  }
  const setSpeed = (value, thread) => changes.set("speed", store.speedOption?.id, value, thread)
  const setNativeOption = (id, value, thread) => changes.set("native", id, value, thread)

  // A new-thread default is distinct from an explicit queued request for a
  // restored thread. The adapter must advertise and confirm either choice.
  async function applyOpeningPermission(session, resume) {
    if (session.harness !== "codex") return true
    syncQueuePreference()
    const value = openingPermission(config, session.harness, resume, session.id)
    if (value === false) {
      pushNotice("Prompts held. Confirm native permissions in /access before sending.", "warning")
      return false
    }
    if (!value) return true
    rememberPermission(session.id, false)
    const request = optionRequest(session.id, store.approvalOption, value)
    if (request && store.approvalOption.currentValue !== value) {
      try {
        const response = await session.client.request("session/set_config_option", request, 15_000)
        if (oc !== session) return false
        if (response?.configOptions) learnNativeOptions(response)
      } catch (error) {
        if (oc === session) pushNotice("Codex permissions unchanged. " + errorMessage(error), "warning")
        return false
      }
    }
    const ok = !!request && store.approvalOption?.currentValue === value
    if (ok) rememberPermission(session.id, undefined)
    else pushNotice("Codex did not confirm the requested permissions. Check /access before sending.", "warning")
    return ok
  }

  // Serialise settings before *any* following prompt, even when the status
  // never becomes idle between queued turns. Preserve the unsent tail on error.
  async function settleChanges(session) {
    session.applyingSettings = true
    try {
      const confirmed = await changes.flush()
      if (oc !== session || disposed) return false
      if ((!confirmed || store.pause) && ocQueue.length) {
        holdRefused(ocQueue.splice(0), false)
        if (!confirmed) pushNotice("Waiting prompts held. Check the settings before sending again.", "warning")
      }
      return true
    } finally {
      session.applyingSettings = false
    }
  }

  /** Switch the harness's model: its `model` config option, ACP's session/set_model, or opencode's option. */
  async function acpSetModel(model        ) {
    const session = oc
    if (!session) return
    const models = session.caps.models
    if (routeExcluded(model, config.providers, models)) return false
    const instant = isSolInstant(session.harness + "/" + model)
    let acknowledged = false
    try {
      if ((instant || harnessById(session.harness)?.setup) && !models?.list?.some(item => item.id === model))
        throw new Error("Model absent from this session’s catalogue")
      if (models?.current === model) {
        if (instant) await confirmInstant(session, session.caps.effort)
        return true
      }
      const response = models?.via === "set_model"
        ? await session.client.request("session/set_model", { sessionId: session.id, modelId: model })
        : await session.client.request("session/set_config_option", { sessionId: session.id, configId: models?.configId ?? "model", value: model })
      if (session !== oc) return false
      acknowledged = true
      learnNativeOptions(response)
      const selected = acpModels(response)?.current
      if (routeExcluded(model, config.providers, session.caps.models)) throw new Error("Model unavailable")
      if ((instant || selected) && selected !== model) throw new Error("Adapter did not confirm the requested model")
      if (instant) await confirmInstant(session, acpEffort(response))
      session.initialEffort = session.caps.effort?.current
      if (session.caps.models) session.caps.models.current = model
      return true
    } catch (error) {
      // The adapter may have changed models before confirmation failed.
      // A stale model label must never authorize the next prompt.
      if (acknowledged && session === oc && store.ready) {
        stop()
        setStore("ready", false)
        setStore("fatal", "Model switch was not confirmed. Choose a model with /models.")
      }
      log(`${session.harness} model error`, error)
      pushNotice(`${harnessById(session.harness)?.name ?? session.harness} did not switch to ${model}: ${errorMessage(error)}`, "warning")
      return false
    }
  }

  async function confirmInstant(session, effort) {
    const value = instantEffort(effort?.values)
    if (!value) throw new Error("Codex did not offer an Instant variant")
    if (effort.current === value) return
    const reply = await session.client.request("session/set_config_option", { sessionId: session.id, configId: effort.configId, value })
    if (session !== oc || acpEffort(reply)?.current !== value)
      throw new Error("Codex did not confirm the Instant variant")
    learnNativeOptions(reply)
  }

  /** The reasoning level, where the harness has an option for it. */
  async function acpSetEffort(value                         ) {
    const session = oc
    if (session?.harness === CLANKER_ENGINE) return true // read directly from this tab on the next turn
    const effort = session?.caps.effort ?? (session?.harness === "opencode" ? { configId: "effort" } : undefined)
    if (!session || !effort) return !value
    const model = harnessModel(store.model)?.model
    const standard = session.harness === "codex" ? codexModels()?.get(model)?.defaultEffort : undefined
    const instant = isSolInstant(store.model)
    const pick = instant ? instantEffort(effort.values) : value ?? (effort.values?.includes("default") ? "default" : standard ?? session.initialEffort)
    if (instant && value && value !== pick) return false
    if (!pick || (effort.values && !effort.values.includes(pick))) {
      pushNotice("Reasoning level unavailable for this model.", "warning")
      return false
    }
    try {
      const result = await session.client.request("session/set_config_option", { sessionId: session.id, configId: effort.configId, value: pick })
      if (session !== oc) return false
      learnNativeOptions(result)
      setStore("nativeEffort", acpEffort(result)?.current ?? pick)
      return true
    } catch (error) {
      pushNotice("Reasoning level unchanged: " + errorMessage(error), "warning")
      return false
    }
  }

  /** Plan mode, where the harness has one (opencode's build/plan, an ACP mode called plan or read-only). */
  async function acpSetMode(mode                ) {
    const session = oc
    if (!session) return
    if (session.harness === CLANKER_ENGINE) {
      setStore("localTools", session.client.availableTools().map(t => t.name))
      return
    }
    const modes = session.caps.modes ?? (session.harness === "opencode" ? { via: "config", configId: "mode", values: ["build", "plan"] } : undefined)
    if (!modes) return
    const plan = modes.values.find((value) => /plan|read.?only/i.test(value))
    if (!plan) return
    if (mode === "plan" && session.modeValue && session.modeValue !== plan) session.beforePlan = session.modeValue
    const normal = session.beforePlan ?? modes.values.find((item) => /^(build|default|agent|ask|auto)$/i.test(item))
    const value = mode === "plan" ? plan : normal
    if (!value) return
    const request =
      modes.via === "set_mode"
        ? session.client.request("session/set_mode", { sessionId: session.id, modeId: value })
        : session.client.request("session/set_config_option", { sessionId: session.id, configId: modes.configId, value })
    await request.then(result => {
      if (session !== oc) return
      if (result?.configOptions) learnNativeOptions(result)
      session.modeValue = value
    }).catch((error) => log(`${session.harness} mode error`, error))
  }

  /** Title and revert state of a reopened opencode conversation. */
  async function loadOpencodeInfo() {
    const session = oc
    if (!session) return
    try {
      const info = await opencodeApi(store.cwd, "GET", `/api/session/${session.id}`)
      if (oc !== session) return
      if (info?.title && !store.title) setStore("title", info.title)
      const point = info?.revert?.messageID
      if (point && store.messages.some((m) => m.id === point)) setStore("revert", { messageID: point, files: (info.revert.files ?? []).map(fileDiff) })
    } catch (error) {
      log("opencode info error", error)
    }
  }

  /** A new part starts: the reasoning or text before it is complete. */
  function settleLastPart(turn, beforeTool = false) {
    const last = turn.parts.at(-1)
    if (last?.type === "reasoning" && last.end === undefined) last.end = replaying ? 0 : Date.now()
    if (last?.type === "text") last.done = true
    // ACP v1 omits the Codex commentary phase. Only fold text once a
    // subsequent tool in this same response identifies it as progress.
    if (beforeTool && oc?.harness === "codex") {
      for (let i = turn.parts.length - 1; i >= 0; i--) {
        const part = turn.parts[i]
        if (part.type === "tool" || part.type === "compaction" || part.plan) break
        if (part.type === "text") part.progress = true
      }
    }
  }

  /** The harness's own plan mode went on or off: the tab follows (other modes, like accepting edits, stay). */
  function followPlan(on) {
    if (on && store.mode !== "plan") setStore("mode", "plan")
    else if (!on && store.mode === "plan") setStore("mode", "default")
  }

  /** The current value of the harness's plan-mode config option in a session result or update, if it has one. */
  function modeValue(result, modes) {
    if (modes?.via !== "config") return undefined
    const value = (result?.configOptions ?? []).find((item) => item.id === modes.configId)?.currentValue
    return value === undefined || value === null ? undefined : String(value)
  }

  function applyAcpTool(part, update) {
    acpToolProgress(part, update)
    const status = update.status
    if (part.status === "pending" && (status === "in_progress" || part.output)) part.status = "running"
    const diff = (update.content ?? []).find((item     ) => item?.type === "diff")
    if (diff)
      part.result = {
        ...part.result,
        type: diff.oldText == null ? "create" : "update",
        structuredPatch: structuredPatch(diff.path, diff.path, diff.oldText ?? "", diff.newText ?? "", "", "", { context: 3 }).hunks,
      }
    const meta = update.rawOutput?.metadata
    if (meta) part.result = { ...part.result, numFiles: meta.count, numMatches: meta.matches }
    if (status === "completed" || status === "failed") {
      part.status = status === "completed" ? "completed" : "error"
      if (status === "failed") part.error = part.output?.slice(-4000) || "Tool failed"
      part.end = replaying ? 0 : Date.now()
    }
  }

  function endWorkerThinking(key) {
    const start = subThinking.get(key)
    if (start === undefined) return
    subThinking.delete(key)
    batch(() => {
      noteThinking(start.provider, "sub", Date.now() - start.at)
      showSubThinking()
    })
    if (store.status === "idle") saveThinking()
  }

  // ACP v1 sends a parent announcement, then updates addressed to the child's own session.
  // Keep the same Agent row and drill-down view used for Claude, including nested workers.
  function acpAgent(update, parent) {
    const id = update.sessionId
    if (!id || id === oc.id) return
    const key = oc.harness === "codex" ? codexChildKey(id) : "acp:" + id
    oc.agents.set(id, key)
    if (!findToolPart(key)) {
      if (!replaying) thinkingEnds()
      updateTurn((turn) => {
        settleLastPart(turn, true)
        const historic = replaying && oc.harness === "codex"
        turn.parts.push({ type: "tool", name: "Agent", id: key, input: {}, raw: "", start: replaying ? 0 : Date.now(),
          status: historic ? "completed" : "running", background: !historic, workerUnknown: historic })
      })
    }
    const state = update.state?.state === "idle" && update.state.background?.length ? "running" : update.state?.state
    if (state === "idle" || state === "requires_action" || state === "unknown") endWorkerThinking(key)
    if (state === "idle" || state === "unknown") {
      workerStream(store, key)
      finishChild(key)
    }
    updateTool(key, (part) => {
      const settings = acpWorkerSettings(update)
      const context = workerContext(update)
      if (context.mode || context.profile) part.workerContext = { ...part.workerContext, ...context }
      if (settings.model || settings.variant) part.workerSettings = mergeWorkerSettings(part.workerSettings, settings)
      if (parent && parent !== oc.id) part.parentAgent = parent
      if (update.title) part.input.subagent_type = update.title
      if (update.description) part.input.description = update.description
      if (state === "idle" || state === "unknown") {
        const reason = update.state.stopReason
        part.background = false
        part.childTitle = undefined
        part.end = replaying ? 0 : Date.now()
        part.status = update.state.error || reason === "error" || reason === "cancelled" ? "error" : "completed"
        part.workerUnknown = state === "unknown"
        part.error = part.status === "error" ? update.state.error?.message ?? reason : undefined
        const messages = (replaying ? replaying.children.get(key)?.messages : store.children[key]) ?? []
        part.output = messages.at(-1)?.parts?.filter((p) => p.type === "text").map((p) => p.text).join("\n")
      } else if (state === "running" || state === "requires_action") {
        part.workerUnknown = false
        if (part.end !== undefined || !part.start && !replaying) part.start = replaying ? 0 : Date.now()
        if (state === "requires_action") part.childTitle = "Waiting for input"
        else if (part.childTitle === "Waiting for input") part.childTitle = undefined
        part.status = "running"
        part.background = true
        part.end = part.error = undefined
      }
    })
    const part = findToolPart(key)
    if (!replaying && state === "running") startWorkerElapsed(key, part?.input?.model)
    if (state === "idle" || state === "unknown") setStore("tasks", produce((tasks) => { delete tasks[key] }))
    else if (part?.background && (!replaying || state === "running" || state === "requires_action")) {
      setStore("tasks", key, {
        toolUseId: key, type: "subagent", start: part.start, background: true,
        description: [part.input.subagent_type || "Agent", part.input.description].filter(Boolean).join(" · "),
      })
    }
  }

  // Markdown plans arrive as successive snapshots. Each proposal gets one
  // transcript part, separate from the task checklist and from later replies.
  function acpPlan(plan, key) {
    if (typeof plan?.content !== "string") return
    if (!plan.content) return key ? undefined : updateTurn(turn => recordPlan(turn, plan))
    const id = "plan:" + (plan.planId ?? "current")
    const apply = (turn) => {
      const previous = turn.parts.find((part) => part.id === id && part.plan)
      if (previous) {
        previous.text = plan.content
        return
      }
      settleLastPart(turn)
      turn.parts.push({ type: "text", id, plan: true, text: plan.content, done: !!replaying })
    }
    if (key) {
      endWorkerThinking(key)
      updateTool(key, (parent) => { parent.childTitle = "Planning" })
      childTurn(key, apply)
    } else {
      if (!replaying) thinkingEnds()
      updateTurn(turn => {
        apply(turn)
        recordPlan(turn, plan)
      })
    }
  }

  function acpChild(id, update) {
    const key = oc.agents.get(id)
    if (!key) return
    const kind = update.sessionUpdate
    if (kind === "current_mode_update" && oc.harness !== "codex" && oc.caps?.modes?.via !== "config") {
      updateTool(key, part => { part.workerContext = { ...part.workerContext, ...workerContext(update) } })
      return
    }
    if (kind === "config_option_update") {
      const settings = acpWorkerSettings(update)
      const context = workerContext(update)
      if (settings.model || settings.variant || context.mode || context.profile) updateTool(key, part => {
        if (context.mode || context.profile) part.workerContext = { ...part.workerContext, ...context }
        part.workerSettings = mergeWorkerSettings(part.workerSettings, settings)
        if (settings.model) part.input.model = settings.model
      })
      return
    }
    if (indexedViews.has(key) && ["agent_message_chunk", "agent_thought_chunk", "tool_call", "tool_call_update", "plan_update"].includes(kind)) {
      // The ACP stream owns the transcript as soon as it is available.
      indexedViews.delete(key)
      if (replaying) replaying.children.delete(key)
      else setStore("children", key, [])
    }
    if (kind === "plan_update" && update.plan?.type === "markdown") return acpPlan(update.plan, key)
    if (kind === "plan" || kind === "plan_update" && update.plan?.type === "items") {
      const active = (update.plan?.entries ?? update.entries ?? []).find((item) => item.status === "in_progress")
      if (active) updateTool(key, (parent) => { parent.childTitle = active.content })
      return
    }
    if (kind === "usage_update" && Number.isFinite(update.used)) {
      workerStream(store, key)
      updateTool(key, (part) => { part.childTokens = update.used })
      return
    }
    if (kind === "agent_message_chunk" || kind === "agent_thought_chunk") {
      const text = update.content?.text
      if (!text) return
      const type = kind === "agent_message_chunk" ? "text" : "reasoning"
      if (!replaying) {
        startWorkerElapsed(key, findToolPart(key)?.input?.model)
        workerStream(store, key, text.length)
        if (type === "text") endWorkerThinking(key)
        else if (!subThinking.has(key)) {
          subThinking.set(key, { at: Date.now(), provider: timingProvider(findToolPart(key)?.input?.model, true) })
          showSubThinking()
        }
      }
      childTurn(key, (turn) => {
        const last = turn.parts.at(-1)
        if (last?.type === type && !last.plan && (replaying || last.end === undefined)) last.text += text
        else {
          settleLastPart(turn)
          turn.parts.push({ type, id: randomUUID(), text, start: replaying ? 0 : Date.now(), done: !!replaying, ...(replaying ? { end: 0 } : {}) })
          updateTool(key, (parent) => { parent.childTitle = type === "text" ? "Responding" : "Thinking" })
          if (!replaying) setStore("activityRevision", (value) => (value ?? 0) + 1)
        }
        if (replaying) recordChunk(turn, turn.parts.at(-1), update)
      })
    } else if (kind === "tool_call" || kind === "tool_call_update") {
      const toolId = update.toolCallId
      if (!toolId) return
      childTurn(key, (turn) => {
        let part = replaying ? replaying.child(key).tools.get(toolId) : turn.parts.findLast(p => p.id === toolId)
        const fresh = !part
        if (fresh) {
          endWorkerThinking(key)
          settleLastPart(turn, true)
          const name = acpToolName(update.name ?? update.title, update.kind)
          part = { type: "tool", name, id: toolId, raw: "", input: {}, status: "running", start: replaying ? 0 : Date.now() }
          turn.parts.push(part)
        }
        applyAcpTool(part, update)
        if (!fresh && !update.status && !update.title) return
        const title = part.title || toolTitle(part.name, part.input)
        updateTool(key, (parent) => {
          // Some ACP adapters preserve MCP metadata. Without it, leave the
          // profile unknown instead of guessing from current preferences.
          const meta = update.rawOutput?._meta
          if (part.status === "completed" && /worker_profile$/i.test(part.name) && typeof meta?.workerRole === "string")
            parent.workerContext = { ...parent.workerContext, role:meta.workerRole.slice(0, 128),
              ...(typeof meta.workerProfile === "string" && { profile:meta.workerProfile.slice(0, 256) }),
              ...(typeof meta.workerName === "string" && { name:meta.workerName.slice(0, 80) }),
              ...(typeof meta.workerMode === "string" && { mode:meta.workerMode.slice(0, 80) }),
            }
          if (fresh) {
            parent.children = (parent.children ?? 0) + 1
            parent.childTitle = title
          }
          const row = { id: toolId, name: part.name, title, status: part.status }
          const log = parent.childLog ?? []
          const index = log.findIndex((entry) => entry.id === toolId)
          if (index >= 0) log[index] = row
          else if (fresh) parent.childLog = [...log.slice(-99), row]
        })
      })
    }
  }

  function handleAcp(update     ) {
    switch (update.sessionUpdate) {
      case "user_message_chunk": {
        if (!replaying) return
        const text = update.content?.type === "text" ? (update.content.text ?? "") : ""
        replaying.user(update.messageId ?? randomUUID(), text, eventTime(update).start)
        if (!store.title && text.trim()) setStore("title", text.split("\n")[0].slice(0, 80))
        return
      }
      case "agent_message_chunk":
      case "agent_thought_chunk": {
        const kind = update.sessionUpdate === "agent_message_chunk" ? "text" : "reasoning"
        const text = update.content?.type === "text" ? (update.content.text ?? "") : ""
        if (!text) return
        if (!liveBase) liveBase = store.context?.tokens ?? 0
        if (!replaying) {
          if (kind === "reasoning") thinkingStarts()
          else thinkingEnds()
          liveTokens(text.length)
        }
        const source = `${update.messageId ?? ""}#`
        updateTurn((turn) => {
          turn.retry = undefined
          const last = turn.parts.at(-1)
          if (last && !last.plan && last.type === kind && last.id.startsWith(source) && (replaying || last.end === undefined)) {
            last.text += text
            if (replaying) recordChunk(turn, last, update)
            return
          }
          settleLastPart(turn)
          const id = `${source}${turn.parts.length}`
          turn.parts.push(
            kind === "text"
              ? { type: "text", id, text, done: !!replaying }
              : { type: "reasoning", id, text, start: replaying ? 0 : Date.now(), ...(replaying ? { end: 0 } : {}) },
          )
          if (replaying) recordChunk(turn, turn.parts.at(-1), update)
        })
        return
      }
      case "tool_call":
      case "tool_call_update": {
        const id = update.toolCallId
        if (!id) return
        if (!findToolPart(id)) {
          if (!replaying) thinkingEnds()
          const name = acpToolName(update.name ?? update.title, update.kind)
          updateTurn((turn) => {
            settleLastPart(turn, true)
            turn.parts.push({ type: "tool", id, name, raw: "", input: {}, status: "pending", start: replaying ? 0 : Date.now() })
          })
        }
        const status = update.status
        updateTool(id, (part) => applyAcpTool(part, update))
        const part = findToolPart(id)
        // Tool results enter the following inference. Count only new content
        // and reconcile against the adapter's next authoritative usage update.
        if (store.engine === "codex" && !replaying && ocPrompting && status === "completed" && part?.output && !part.countedOutput) {
          liveTokens(Math.min(48000, part.output.length), true)
          updateTool(id, (tool) => { tool.countedOutput = true })
        }
        if (status === "completed" && part) trackToolSideEffects(part.name, part.input, part.result)
        return
      }
      case "plan_removed":
        if (replaying) removePlan(replaying.turn, update.planId)
        else if (lastTurn()?.planSnapshot) setStore("messages", store.messages.lastIndexOf(lastTurn()),
          produce(turn => removePlan(turn, update.planId)))
        if (oc && oc.checklistId === update.planId) {
          oc.checklistId = undefined
          setStore("todos", [])
        }
        return
      case "plan_update":
      case "plan": {
        const plan = update.plan ?? update
        if (plan.type === "markdown") return acpPlan(plan)
        if (!Array.isArray(plan.entries)) return
        updateTurn(turn => recordPlan(turn, plan))
        if (oc) oc.checklistId = plan.planId
        setStore(
          "todos",
          reconcile(
            plan.entries.map((entry) => ({
              content: String(entry.content ?? ""),
              status: entry.status === "completed" || entry.status === "in_progress" ? entry.status : "pending",
            })),
          ),
        )
        return
      }
      case "usage_update":
        // Native ACP readings reset the estimate between tool calls.
        if (typeof update.used === "number") {
          liveBase = update.used
          liveInput = liveOutput = 0
          setStore("codexStream", undefined)
        }
        batch(() => {
          if (Number.isFinite(update.used) && update.used >= 0 && Number.isFinite(update.size) && update.size > 0) {
            const reading = { estimated: false, tokens: update.used, percent: Math.round((update.used / update.size) * 100), max: update.size }
            if (oc?.harness === "codex") {
              // ACP reports the usable window. Don't deduct the reserve twice.
              const model = harnessModel(store.model)?.model
              reading.fullMax = codexContext(model).context
              oc.contextReported = !replaying
            }
            setStore("context", reconcile(reading))
          }
          if (Number.isFinite(update.cost?.amount) && update.cost.amount >= 0) {
            if (oc?.harness !== "codex") {
              setStore("cost", update.cost.amount)
              if (!replaying && update.cost.currency?.toUpperCase() === "USD")
                setStore("nativeCharge", { id: store.sessionID, amount: update.cost.amount })
            } else if (!replaying && update.cost.currency?.toUpperCase() === "USD")
              setStore("codexCharge", { id: store.sessionID, amount: update.cost.amount })
          }
        })
        if (!replaying) {
          void readSessionSpend()
          checkContextWarning()
        }
        return
      case "available_commands_update":
        setStore(
          "commands",
          reconcile((update.availableCommands ?? []).map((command     ) => ({ name: command.name, description: command.description ?? "", argumentHint: command.input?.hint ?? "" }))),
        )
        return
      case "current_mode_update":
        // Only where plan is one of the ACP modes: Codex's ACP modes are its approval presets (read-only … full
        // access), its plan mode is a config option (below).
        if (oc?.harness === "codex" || oc?.caps?.modes?.via === "config") return
        followPlan(update.currentModeId === "plan")
        return
      case "compaction_update": {
        if (!oc) return
        const id = update.compactionId ?? (update.status === "in_progress" ? undefined : oc.compaction)
        if (id && oc.finishedCompactions.has(id)) return
        if (replaying) {
          // A historical boundary must not reset live memory or prompt state.
          if (update.status === "completed") {
            if (id) oc.finishedCompactions.add(id)
            replaying.compact(compactionNotice(id))
          }
          return
        }
        if (update.status === "in_progress") {
          oc.compaction = id
          setStore("compacting", true)
          return
        }
        if (id && oc.compaction && id !== oc.compaction) return
        oc.compaction = undefined
        if (id) oc.finishedCompactions.add(id)
        setStore("compacting", false)
        if (update.status === "completed") {
          // A compaction may discard settings previously sent as chat context.
          // Reapply once, on an ordinary turn, even when compaction finished
          // before the in-flight session/prompt response.
          oc.profileRevision = (oc.profileRevision ?? 0) + 1
          oc.baseline = {}
          rememberPromptParts(oc.id, [])
          resetMemoryContext(api)
          markCompacted(compactionNotice(id))
          emit("compacted")
        } else if (update.status === "failed") {
          pushNotice(`Compacting the conversation failed${update.error?.message ? `: ${update.error.message}` : ""}`, "warning")
        }
        return
      }
      case "notice":
        if (update.title || update.description) {
          const text = [update.title, update.description].filter(Boolean).join(": ")
          const variant = update.severity === "error" ? "error" : update.severity === "warning" ? "warning" : "info"
          if (replaying) replaying.messages.push({ type: "notice", id: randomUUID(), text, variant })
          else pushNotice(text, variant)
        }
        return
      case "config_option_update":
        if (oc && update.configOptions) {
          const result = { configOptions: update.configOptions }
          learnNativeOptions(result)
          // The harness changed its own plan mode (Codex's /plan): the tab follows. Only a change counts (every
          // update lists all options, a model switch too).
          const value = modeValue(result, oc.caps.modes)
          if (value !== undefined && oc.modeValue !== undefined && value !== oc.modeValue) followPlan(/plan|read.?only/i.test(value))
          if (value !== undefined) oc.modeValue = value
        }
        return
      case "session_info_update":
        if (update.title && !config.harnessTitles?.[store.sessionID]) setStore("title", update.title)
        return
      default:
        return
    }
  }

  /** opencode asks before a tool runs: same prompt (and auto-allow rules) as Claude Code's. */
  async function acpRequest(gen        , method        , params     ) {
    if (method !== "session/request_permission") throw new Error(`Method not supported: ${method}`)
    if (gen !== generation) return { outcome: { outcome: "cancelled" } }
    const call = params?.toolCall ?? {}
    const id = String(call.toolCallId ?? randomUUID())
    if (call.kind === "fetch" && !accessFor(store).web) return { outcome: { outcome: "cancelled" } }
    const child = oc?.agents?.get(params?.sessionId)
    const known = !child ? findToolPart(id) : replaying ? replaying.children.get(child)?.tools.get(id)
      : store.children[child]?.flatMap(m => m.parts ?? []).find(p => p.id === id)
    const name = known?.name ?? acpToolName(call.name ?? call.title, call.kind)
    const input = call.rawInput && Object.keys(call.rawInput).length ? acpToolInput(name, call.rawInput) : (known?.input ?? {})
    const options        = params?.options ?? []
    const pick = (...kinds          ) => kinds.map((kind) => options.find((option) => option.kind === kind)?.optionId).find(Boolean)
    const result = await requestPermission(name, input, {
      signal: new AbortController().signal, toolUseID: child ? child + "/" + id : id,
      title: call.title, suppressAlwaysAllowRule: !pick("allow_always"),
      suppressOnce: !pick("allow_once"), defaultToNo: !pick("allow_once"),
    })
    if (gen !== generation) return { outcome: { outcome: "cancelled" } }
    const choice =
      result.behavior === "allow"
        ? (result       ).updatedPermissions?.length
          ? pick("allow_always", "allow_once")
          : pick("allow_once")
        : (result       ).interrupt && result.message === "Interrupted by user"
          ? undefined
          : pick("reject_once")
    return choice ? { outcome: { outcome: "selected", optionId: choice } } : { outcome: { outcome: "cancelled" } }
  }

  function nativeCommand(text) {
    return text.trim() === "/compact" || /^\/[\w-]+(?:\s|$)/.test(text) &&
      store.commands.some((command) => command.name === text.split(/\s/)[0].slice(1))
  }

  function settleFollowup(id, state, disconnecting = false) {
    const index = unsent.findIndex((item) => item.id === id && item.followup === "steering")
    if (index < 0) return
    const accepted = state === "steered"
    const { text, extra, solo, retry } = unsent[index]
    const queue = state === "queue"
    if (accepted || queue) unsent.splice(index, 1)
    else unsent[index].followup = state
    if (queue && retry) {
      const source = retry.queued ? ocQueue : unsent
      const next = source.findIndex(item => item.id === retry.next)
      source.splice(next >= 0 ? next : Math.min(retry.index, source.length), 0, retry.item)
    } else if (queue) {
      // The adapter explicitly declined insertion. This message preceded
      // any prompts that arrived while its acknowledgement was pending.
      ocQueue.unshift({ id, text, solo, pastes: extra.pastes, voiceNotes: extra.voiceNotes, images: [], attachments: [] })
    }
    const refusedReason = "Codex did not admit this prompt to the current turn."
    setStore("messages", (m) => m.id === id, queue && retry
      ? { ...retry.status, queueReason: refusedReason }
      : { followup: queue ? undefined : state, unsent: !accepted && !queue, queued: queue, solo: queue && solo,
        queueReason: queue && solo ? refusedReason : undefined })
    saveUnsent()
    if (accepted && extra.voiceNotes?.length) saveVoiceLinks(store.sessionID, store.cwd, unwrap(store.messages))
    if (accepted && ocPrompting) liveTokens(text.length, true)
    if (state === "unknown") pushNotice("Codex did not confirm delivery. Check the conversation before resending.", "warning")
    if (disconnecting || !oc || ocPrompting || !ocQueue.length) return
    // The original turn can finish before the steering response arrives.
    if (store.permissionBlocked || store.pause || store.resumeAt !== undefined || store.authRequired || store.fatal) {
      holdRefused(ocQueue.splice(0), !!store.authRequired)
      return
    }
    setStore("status", "running")
    void promptOpencode()
  }

  function deferFollowup(text, extra) {
    if (oc?.harness !== "codex" || !extra.manual || nativeCommand(text)) return false
    syncQueuePreference()
    const mode = currentFollowupMode()
    if (mode === "queue" || !(ocPrompting || store.status === "running")) return false
    // Never let an injection overtake older waiting messages or run during a
    // native command. Files and unsupported messages follow normal FIFO.
    const steer = mode === "steer" && oc.steering && ocPrompting && !changes.pending() && !oc.command && !store.compacting &&
      !store.pause && !store.revert && !lastTurn()?.interrupted && !ocQueue.length && !unsent.some(item=>item.followup !== "paused") &&
      !extra.images?.length && !extra.attachments?.length && !directRecording(extra.voiceNotes) && !!text.trim() && !text.trimStart().startsWith("/")
    if (mode === "steer" && !steer) return false
    const id = holdUnsent(text, extra, true, steer ? "steering" : "hold")
    if (steer) requestSteer(id, text)
    return true
  }

  function requestSteer(id, text) {
    const session = oc
    void steerText(session, text).then((state) => {
      if (oc === session && !disposed) settleFollowup(id, state)
    })
  }

  function takeFollowups(discard = false, merge = true) {
    if (!discard && unsent.some((item) => item.id === editingPrompt || item.followup === "steering")) return 0
    const items = unsent.filter((item) => item.followup === "hold" || (discard && ["unknown","incomplete"].includes(item.followup)))
    if (!items.length) return 0
    const ids = new Set(items.map((item) => item.id))
    for (let i = unsent.length - 1; i >= 0; i--) if (ids.has(unsent[i].id)) unsent.splice(i, 1)
    if (discard) setStore("messages", (list) => list.filter((m) => !ids.has(m.id)))
    else {
      for (const { id, text, extra } of items)
        ocQueue.push({ id, text, merged: merge, pastes: extra.pastes, voiceNotes: extra.voiceNotes, images: extra.images ?? [], attachments: extra.attachments ?? [] })
      setStore("messages", (m) => ids.has(m.id), { unsent: false, queued: true, followup: undefined })
    }
    saveUnsent()
    return items.length
  }

  // Only an explicit user action can promote held notes. Never resend an
  // injection with a missing acknowledgement, even when changing queue mode.
  function queueHeld() {
    if (oc?.harness !== "codex" || !store.ready || store.permissionBlocked || store.pause || store.authRequired || store.fatal ||
        store.resumeAt !== undefined || store.revert || unsent.some(item => !item.followup)) return 0
    const count = takeFollowups(false, false)
    if (count && !ocPrompting && store.status !== "running") {
      setStore("status", "running")
      emit("status", { status: "running" })
      void promptOpencode()
    }
    return count
  }

  function sendOpencode(text        , extra           ) {
    if (text.trim() === "/compact") {
      if (oc.harness !== "codex" && !store.commands.some((cmd) => cmd.name === "compact"))
        return pushNotice("This harness doesn't advertise a native /compact command.", "warning")
      if (store.compacting || oc.manualCompact || ocQueue.some((item) => item.text === "/compact"))
        return pushNotice("Compaction is already running or queued.", "info")
      text = "/compact"
    }
    if (store.resumeAt !== undefined) cancelAutoResume(api)
    const id = randomUUID()
    const running = ocPrompting || store.status === "running" || unsent.some(item => item.followup === "steering")
    if (!running && oc.harness === "codex" && extra.manual && !nativeCommand(text))
      takeFollowups(false, currentFollowupMode() === "hold")
    const files = [...text.matchAll(/(?:^|\s)@([^\s]+)/g)].map((match) => match[1])
    batch(() => {
      setStore("messages", (list) => [
        ...list,
        {
          type: "user",
          id,
          text,
          files,
          queued: running, solo: running && extra.solo,
          pastes: extra.pastes,
          voiceNotes: extra.voiceNotes,
          time: Date.now(),
          attachments: extra.attachments?.length ? extra.attachments.map(attachmentMeta) : undefined,
        }                      ,
      ])
      setStore("status", "running")
      setStore("suggestion", undefined)
      setStore("view", "session")
      if (!store.title) setStore("title", text.split("\n")[0].slice(0, 80))
    })
    ocQueue.push({ id, text, solo:extra.solo, pastes: extra.pastes, voiceNotes: extra.voiceNotes, images: extra.images ?? [], attachments: extra.attachments ?? [] })
    if (running) saveUnsent()
    emit("sent", { id })
    emit("status", { status: "running" })
    if (!running) void promptOpencode()
  }

  /**
   * Prompts the harness refused before taking them (bad parameters, no login): they stay in the chat marked NOT SENT,
   * with their text and attachments, and go out again in front of the next message (or after /login).
   */
  function holdRefused(items, auth) {
    const hold = oc?.harness === CLANKER_ENGINE ? "hold" : undefined
    const ids = new Set(items.map((item) => item.id))
    const solo = new Set(items.filter(item => item.solo).map(item => item.id))
    batch(() => {
      setStore("messages", (m) => m.type === "user" && ids.has(m.id), produce((m     ) => {
        m.unsent = true
        m.queued = false
        m.solo = solo.has(m.id)
        if (hold) m.followup = hold
        m.unsentNote = auth || hold ? undefined : "NOT SENT · goes out with your next message"
      }))
      if (auth) setStore("authRequired", true)
    })
    for (const item of items) unsent.push({ id: item.id, text: item.text, solo:item.solo, followup: hold, extra: { pastes: item.pastes, voiceNotes: item.voiceNotes, images: item.images, attachments: item.attachments } })
    if (store.pause && unsent.length > items.length) {
      // Cancellation may acknowledge after the next paused submission.
      // Keep older queued prompts ahead of those new arrivals.
      const order=new Map(store.messages.map((row,index)=>[row.id,index]))
      unsent.sort((a,b)=>(order.get(a.id)??Infinity)-(order.get(b.id)??Infinity))
    }
    saveUnsent()
    if (auth) pushNotice(harnessLoginHint(harnessById(oc?.harness ?? store.engine) ?? { id: store.engine, name: store.engine }), "warning")
  }

  function prepareAutomatic(text) {
    if (!text || text.startsWith("/")) return
    const id=store.sessionID
    const mix=config.sessionAgentMix?.[id] ?? config.agentMix
    if (id && config.autoSetupsEnabled && mix?.autoSetup && (!config.agentMixFile || config.agentMixFile==="prompt")) {
      const rows=availableSetups(config)
      const choices=config.autoSetupsAll ? rows : enabledRows(rows,config.activeSetups ?? ["build","video"])
      const selected=localChoice(choices,text,"build")
      if(selected && selected.id!==mix.setupId){
        config.sessionAgentMix={...config.sessionAgentMix,[id]:{...useSetup(mix,selected),autoSetup:true}}
        profileDirty = true
        saveConfig()
      }
    }
    if (config.autoModesEnabled && currentAgent().id==="fullauto") {
      const all=agentList().filter(row=>row.id!=="fullauto" && ["default","plan"].includes(row.mode))
      const mode=localChoice(config.autoModesAll ? all : enabledRows(all,currentModeIds()),text,"build")
      if(mode) {
        const instruction=mode.prompt || (mode.mode==="plan"?"Plan and explain. Do not edit files.":"Carry out the request.")
        modeNote="[Automatic mode · "+mode.name+"] "+instruction
        setStore("automaticMode",mode.name)
      }
    }
  }

  function harnessParts(id, tools, bridge) {
    const skip = new Set()
    if (!bridge || !tools.some((t) => t.name === "memory_list")) {
      skip.add("clanker-memory")
      skip.add("clanker-memory-tools")
    }
    if (!bridge || !tools.some((t) => t.name === "todowrite")) skip.add("planning")
    const reaSettings = presetReaSettings(config, id)
    // The built-in client has a real initialize response. Use it after
    // connection and do not claim access when discovery failed.
    const direct = store.engine === CLANKER_ENGINE && oc?.client?.mcp
    const hasRea = reaSettings?.enabled === true && (direct
      ? direct.statuses().some(row => row.name === "rea" && row.status === "connected")
      : reaServerAvailable(reaSettings))
    const context = {
      sessionId: id, session: api,
      serverAvailable: !!bridge && tools.some(t => t.name === "server_start"),
      reaAvailable: hasRea,
      reaInstructions: hasRea && direct ? direct.instructions().find(row => row.name === "rea")?.instructions : undefined,
      // Shell access is supplied by the active harness, not by a Clanker tool.
      // Built-in Chat skips these prompt parts below.
      reaAnimationAvailable: true,
    }
    if (store.engine === CLANKER_ENGINE) {
      if (!bridge) { // Chat has no tools.
        skip.add("rea")
        skip.add("rea-animation")
        skip.add("rea-video")
      }
      return behaviourParts([], context, skip)
    }
    const policy = subagentPolicy(store.engine)
    const rule = availableSlots(orchestrator(store.engine), store.sessionID)
    const routing = subagentRouting(store.engine)
    const pool = store.ready && (rule.enabled || routing.enabled) ? nativeWorkerPool(store, rule) : []
    const lines = []
    if (!policy.enabled) {
      // The minimal profile has no delegation instructions or worker tools.
      // Keep explicit permissions and the Agent/Task refusal in force.
      if ((presetOption(config,id,"optionalGuidance") ?? config.optionalGuidance) !== false)
        lines.push("Do not start subagents. Do the work yourself.")
    }
    else if (rule.full) lines.push("The speaker occupies the available agent slot. Complete this task directly without spawning other agents.")
    else if (store.ready && (rule.enabled || routing.enabled) && !pool.length) lines.push("No allowed worker model is available. Handle the task directly.")
    else {
      if (bridge && workerProfilesEnabled(config) && tools.some(t => t.name === "worker_profile"))
        lines.push("Ask each delegated worker to call worker_profile once with its role and short task, then follow the returned preferences if available.")
      if (!policy.models || !policy.pick) lines.push("Use the session model for subagents.")
      if (!policy.effort || !policy.pick) lines.push("Use the session reasoning level for subagents.")
      if (rule.enabled) {
        lines.push("When native subagents are available, give each a distinct goal, relevant constraints and a way to verify the result. Integrate their work.", ORCH_DELEGATION.find((item) => item.key === rule.delegation).text)
        if (rule.maxAtOnce) lines.push("Maximum concurrent agents: " + rule.maxAtOnce + ".")
        if (rule.maxAtOnce !== 1 && rule.delegation !== "selective") lines.push("Parallelize independent work and reuse free slots within harness limits.")
        if (rule.strategy === "any") lines.push("Choose any supported worker model and reasoning level, including the same combination as the main session. Respect explicit exclusions.")
        if (rule.strategy === "model") lines.push("Keep the session reasoning level for native workers.")
        if (rule.strategy === "effort") lines.push("Keep the session model for native workers.")
        else if (policy.models && policy.pick && store.ready) {
          if (rule.pool === "selected" || rule.excluded.length || pool.length < nativeWorkerModels(store).length)
            lines.push("Allowed native worker models: " + JSON.stringify(pool.map((item) => item.id)) + ". If none is supported, work directly.")
          else lines.push("Choose a suitable native worker model if the harness supports model selection.")
        }
        lines.push("Wait for delegated results before reporting completion. State clearly if delegation was unavailable.")
        if (rule.maxPerMessage) lines.push("Maximum agents per user message: " + rule.maxPerMessage + ".")
        if (rule.review) lines.push("Check each result against the request and resolve gaps before relying on it.")
        if (!rule.higherEffort) lines.push("Do not exceed the session reasoning level.")
        if (!rule.strongerModels) lines.push("Do not use stronger models than the current model.")
      }
    }
    if (store.ready && pool.length && routing.enabled && policy.pick) {
      const routes = []
      for (const slot of routeSlots(routing)) {
        const { model, effort } = nativeWorkerRoute(store, slot, pool)
        if (!model) continue
        const options = []
        if (policy.models && (!rule.enabled || rule.strategy !== "effort"))
          options.push(model.current ? "session model" : "model " + JSON.stringify(model.id))
        if (effort) options.push("reasoning " + effort)
        if (options.length) routes.push("- " + slot.use + ": " + options.join(", "))
      }
      if (routes.length) lines.push("For delegated work, apply these choices where supported by the native tool. Match task type first, then complexity.\n" + routes.join("\n"))
    }
    if (policy.enabled) {
      const offered = nativeWorkerPool(store, rule)
      const advanced = nativeRoleGuidance(config, store.engine, option =>
        nativeWorkerRoute(store, { model: option.model || "same", effort: option.effort }, offered), workerMode)
      if (advanced.length) lines.push("Respect the user's worker settings when selecting a native role. Use the role name when invoking worker_profile. The harness owns spawning; never claim it applied a field it does not support.\n" +
        advanced.join("\n"))
    }
    const extra = lines.length ? [{ id: "native-agents", text: "# Subagents\n" + lines.join(" ") }] : []
    if (store.ready && store.mode === "plan" && !oc?.caps.modes?.values.some((v) => /plan|read.?only/i.test(v))) {
      extra.push({ id: "native-plan", text: "# Plan mode\nRead and plan only. Do not edit files or run commands that change anything. Present the plan for approval." })
    }
    if (skip.has("clanker-memory-tools") && promptParts.has("clanker-memory-tools") && memoryEnabled(id)) {
      extra.push({ id: "memory-manual", text: "Open notes from this conversation are provided as reference material. The user can manage them in /memories." })
    }
    const parts = behaviourParts(extra, context, skip)
    return parts
  }

  function harnessInstructions(session) {
    const id = session.id
    const parts = harnessParts(id, session.tools, session.bridge)
    const previous = session.baseline ?? config.sessionPrompt?.[id]
    const note = previous ? promptChange(id, parts, undefined, previous) : parts.map((part) => part.text).join("\n\n")
    return { parts, note }
  }

  function holdWaitingAcp(session) {
    clearTimeout(wakeTimer)
    for (const item of unsent) if (item.followup === "steering") settleFollowup(item.id, "unknown", true)
    // Keep only prompts known not to have been admitted. A request that was
    // in progress when the transport died may already have run tools.
    const wait = session?.busyWait
    wait?.cancel()
    const waiting = [...(wait?.items ?? []), ...ocQueue.splice(0)]
    if (waiting.length) holdRefused(waiting, false)
  }

  async function requestAcpPrompt(session, items, prompt, turnId) {
    const delays = [1000, 2000, 4000, 8000, 15000, 30000]
    const stopped = () => oc !== session || lastTurn()?.id !== turnId || lastTurn()?.interrupted
    for (let attempt = 0; ; attempt++) {
      try {
        if (dispatchBlocked(session)) throw new Error("Model excluded. Choose a different model with /models.")
        return await session.client.request("session/prompt", { sessionId: session.id, prompt })
      } catch (failure) {
        // dsh rejects this specific request before admission while a previous
        // turn drains. Keep the queue locked and reuse the exact same prompt.
        const busy = /^(?:invalid params:\s*)?a prompt is already in flight for this session\.?$/i
        if (session.progress || session.harness !== "dsh" || failure?.code !== -32602 ||
            ![failure.message, failure.data].some((text) => typeof text === "string" && busy.test(text.trim()))) throw failure
        if (stopped()) return { stopReason: "cancelled", notAdmitted: true }
        const delay = delays[attempt]
        if (!delay) throw Object.assign(new Error("DeepSeek is still busy. The unsent prompts will go out with your next message."), { code: -32602 })
        const controller = new AbortController()
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, delay)
          timer.unref?.()
          session.busyWait = { items, cancel() {
            clearTimeout(timer)
            controller.abort()
            resolve()
          } }
          setStore("messages", (m) => m.id === turnId, "retry", {
            error: "DeepSeek is finishing the previous prompt", attempt: attempt + 1, max: delays.length, delay,
          })
        })
        if (store.pause && !controller.signal.aborted) await waitWhilePaused(controller.signal)
        session.busyWait = undefined
        if (stopped() || controller.signal.aborted) return { stopReason: "cancelled", notAdmitted: true }
        setStore("messages", (m) => m.id === turnId, "retry", undefined)
      }
    }
  }

  async function promptOpencode() {
    const session = oc
    if (!session || ocPrompting || session.applyingSettings || !ocQueue.length) return
    if (store.permissionBlocked || store.pause) {
      holdRefused(ocQueue.splice(0),false)
      finishTurn({})
      return
    }
    if (changes.pending()) {
      if (!(await settleChanges(session))) return
      if (!ocQueue.length) return finishTurn({})
      return promptOpencode()
    }
    if (session.harness === "codex" && unsent.some(item => item.followup === "steering")) return
    // Keep native commands separate from neighbouring messages and deferred
    // instructions. Codex recognizes /compact before its command list arrives.
    const { native, count } = nextPromptBatch(ocQueue, session.harness, nativeCommand, queuePolicy(store))
    if (editingPrompt && ocQueue.slice(0,count).some(item => item.id === editingPrompt)) {
      session.awaitingEdit = true
      return
    }
    session.awaitingEdit = false
    session.command = native
    const compact = ocQueue[0].text === "/compact"
    const items = dequeue(count)
    session.manualCompact = compact
    session.progress = false
    ocPrompting = true
    const dispatch = { submitted: false }
    try {
      await dispatchAcp(session, items, native, compact, dispatch)
    } catch (failure) {
      if (oc !== session) return
      // Attachment decoding, prompt preparation or a local hook may throw
      // before ACP sees the request. Release the lock and preserve the batch.
      ocPrompting = session.manualCompact = false
      setStore("compacting", false)
      const waiting = [...(dispatch.submitted ? [] : items), ...ocQueue.splice(0)]
      if (waiting.length) holdRefused(waiting, false)
      if (changes.pending() && !(await settleChanges(session))) return
      finishTurn({ error: errorMessage(failure) })
      if (ocQueue.length) void promptOpencode()
    }
  }

  async function dispatchAcp(session, items, native, compact, dispatch) {
    const prompt        = []
    const harnessName = harnessById(session.harness)?.name ?? "This harness"
    for (const item of items) {
      if (session.caps?.image === false && item.images.length) pushNotice(`${harnessName} can't take images with this model: they were left out.`, "warning")
      else for (const image of item.images) prompt.push({ type: "image", mimeType: image.mime, data: image.data })
      if (directRecording(item.voiceNotes))
        prompt.push(...recordingBlocks(item.voiceNotes,store.model,audioTransport(),voiceNoteWav))
      const { blocks, left } = attachmentAcp(item.attachments, session.caps)
      prompt.push(...blocks)
      if (left.length) pushNotice(`${harnessName} can't take ${left.join(", ")} (no file to point it to): left out.`, "warning")
    }
    // A native slash command must be the first text block. Keep deferred context for the next chat turn.
    const memoryQuery = native ? "" : items.map(i=>i.text).join(" ")
    if (!native) {
      prepareAutomatic(memoryQuery)
      prepareNotes(memoryQuery)
    }
    const profileRevision = session.profileRevision
    const { parts, note } = native || session.harness === CLANKER_ENGINE ? {} : harnessInstructions(session)
    const queued = native ? 0 : session.contextQueue.length
    const instructions = [note, ...inspectionReminders(config, parts, note, store.sessionID), ...session.contextQueue.slice(0, queued)].filter(Boolean).join("\n\n")
    if (instructions) prompt.push({ type: "text", text: HARNESS_INSTRUCTIONS_START + "\n\n" + instructions + "\n\n" + HARNESS_INSTRUCTIONS_END })
    const memory = !native && pendingNotes(false,memoryQuery)
    if (memory?.text) prompt.push({ type: "text", text: memory.text })
    const carry = native ? undefined : pendingCarry(items.length)
    if (carry) prompt.push({ type: "text", text: carry })
    const pendingMode = native || (session.harness === CLANKER_ENGINE && !modeNote?.startsWith("[Automatic mode")) ? undefined : modeNote
    prompt.push({ type: "text", text: [pendingMode, queuedText(items, queuePolicy(store))].filter(Boolean).join("\n\n") })
    if (!native) {
      carryNote = undefined
      modeNote = undefined
      rememberAgentMode()
    }
    const gen = generation
    const previousContext = store.context && { ...store.context }
    liveInput = liveOutput = 0
    liveBase = store.context?.tokens ?? 0
    const turn = ensureTurn(new Set(items.map((item) => item.id)))
    if (items.some(item => item.voiceNotes?.length)) saveVoiceLinks(store.sessionID, store.cwd, unwrap(store.messages))
    let result
    let error
    let refused
    try {
      if (!native && (liveBase || session.harness === "codex")) liveTokens(prompt.reduce((n, item) => n + (item.type === "text" ? item.text?.length ?? 0 : 0), 0), true)
      dispatch.submitted = true
      result = await requestAcpPrompt(session, items, prompt, turn.id)
      if (gen !== generation || session !== oc) return
      const accepted = result?.stopReason !== "refusal" && result?.stopReason !== "cancelled"
      if (memory && accepted) memory.accept()
      if (accepted) session.contextQueue.splice(0, queued)
      if (note && accepted && profileRevision === session.profileRevision) {
        session.baseline = promptRecord(parts)
        rememberPromptParts(session.id, parts)
      }
    } catch (failure) {
      error = errorMessage(failure)
      // Refused before the harness took it (JSON-RPC invalid request/params, unknown method) or for want of a login.
      if (session.harness === CLANKER_ENGINE) {
        if (/HTTP (401|403)/.test(error)) error += ". Check this provider in /connect."
      } else if (!session.progress && (failure?.code === -32000 || HARNESS_AUTH_ERROR.test(error))) refused = "auth"
      else if (!dispatch.submitted || failure?.notSent || (!session.progress && [-32600, -32601, -32602].includes(failure?.code))) refused = "params"
    } finally {
      session.manualCompact = false
      if (gen === generation) ocPrompting = false
    }
    if (gen !== generation || session !== oc) return
    if (refused || result?.notAdmitted) {
      setStore("context", reconcile(previousContext))
      modeNote ??= pendingMode
      carryNote ??= carry
      if (refused) holdRefused([...items, ...ocQueue.splice(0)], refused === "auth")
    }
    if (result?.stopReason === "refusal") error = "The model refused to answer"
    if (result?.stopReason === "max_tokens") error = "Response hit the maximum output tokens"
    if (typeof result?.usage?.outputTokens === "number") {
      const turn = lastTurn()
      if (turn && turn.end === undefined) setStore("messages", (m) => m.id === turn.id, produce((m     ) => (m.outputTokens = result.usage.outputTokens)))
    }
    const interrupted = lastTurn()?.interrupted
    if (compact || interrupted || error) setStore("compacting", false)
    // A disconnected or rate-limited harness would immediately reject every
    // waiting turn. Only keep requests that have not yet been submitted.
    const backoff = session.harness === CLANKER_ENGINE ? interrupted || error :
      error && !interrupted && (isLimitError(error) || isNetworkError(error))
    if (changes.pending() && !(await settleChanges(session))) return
    if ((store.pause || backoff) && ocQueue.length) holdRefused(ocQueue.splice(0), false)
    finishTurn({ error: error && !interrupted ? error : undefined })
    // A retry prompt such as "continue" cannot reproduce a native command.
    const resumable = !native && !interrupted && session.harness !== CLANKER_ENGINE
    if (resumable && isLimitError(error)) armAutoResume(api, limitResetTime(error))
    else if (resumable && error && isNetworkError(error)) armNetworkRetry(api)
    // A turn that went through: the limit and network try counts start again (as for Claude's result).
    else if (!error) resumeSucceeded(api)
    if (session.harness === "opencode") void syncOpencodeIds()
    if (ocQueue.length) void promptOpencode()
  }

  /** Give prompts sent from Clanker-Code the ids opencode stored them under (revert and fork need those). */
  async function syncOpencodeIds() {
    const session = oc
    if (!session?.id) return
    try {
      const list        = (await opencodeApi(store.cwd, "GET", `/api/session/${session.id}/message`)) ?? []
      if (oc !== session) return
      const theirs = list.filter((m) => m?.type === "user" && typeof m.id === "string").reverse()
      const textOf = (m     ) => String(m.text ?? "").trim()
      let last = -1
      for (const mine of store.messages.filter((m)                   => m.type === "user")) {
        const want = mine.text.trim()
        let k = theirs.findIndex((m, i) => i > last && (m.id === mine.id || textOf(m).includes(want)))
        // Queued prompts went out together as one opencode message.
        if (k < 0 && last >= 0 && textOf(theirs[last]).length > want.length && textOf(theirs[last]).includes(want)) k = last
        if (k < 0) continue
        last = k
        const target = theirs[k].id
        if (mine.id !== target) setStore("messages", (m) => m.type === "user" && m.id === mine.id, produce((m     ) => (m.id = target)))
      }
    } catch (error) {
      log("opencode ids error", error)
    }
  }

  async function opencodeMessageId(id        ) {
    if (id.startsWith("msg_")) return id
    const index = store.messages.findIndex((m) => m.id === id)
    await syncOpencodeIds()
    const now = store.messages[index]?.id
    return now?.startsWith("msg_") ? now : undefined
  }

  // -------------------------------------------------------------------------
  // Unsent prompts: kept while Claude Code is down or its login has to be renewed, sent once it runs again
  // -------------------------------------------------------------------------

  const unsent = []
  let scheduleTimer
  let editingPrompt
  function lockWaiting(id) {
    if (!queuedItem(id) || editingPrompt) return false
    editingPrompt = id
    return true
  }
  function unlockWaiting(id) {
    if (editingPrompt !== id) return
    editingPrompt = undefined
    armScheduled()
    if (disposed || store.pause || store.authRequired || store.fatal || store.resumeAt || store.revert) return
    if (oc && !ocPrompting && ocQueue.length && oc.awaitingEdit) {
      oc.awaitingEdit = false
      void promptOpencode()
    } else if (current && sdkWaitingEdit) deliverSdkQueue()
    if (unsent.some(item=>!item.followup) && store.status==="idle") flushUnsent()
  }
  let sdkWaitingEdit = false
  // Only entries still owned locally can be changed. Do not edit an in-flight
  // RPC, steering request, pending retry, or an ambiguous delivery.
  let waitingRows, disposeWaiting
  function waitingItems() {
    if (disposed) return []
    // Keep the index across composer and sidebar remounts. Never expose the
    // memo's array to the queue's reorder and edit operations.
    waitingRows ??= createRoot(dispose => {
      disposeWaiting = dispose
      return createMemo(() => store.messages.filter(waitingPrompt))
    }, null)
    return waitingRows().slice()
  }
  function queuedItem(id) {
    return ocQueue.find(item => item.id === id) ??
      unsent.find(item => item.id === id && (!item.followup || ["hold", "scheduled", "paused"].includes(item.followup)))
  }
  function armScheduled() {
    clearTimeout(scheduleTimer)
    if (disposed) return
    const times = unsent.filter(item => item.id !== editingPrompt && item.followup === "scheduled" && Number.isFinite(item.at)).map(item => item.at)
    if (!times.length) return
    const blocked = () => store.child || store.permissionBlocked || store.dormant || store.pause ||
      store.revert || store.authRequired || store.resumeAt || store.booting || store.fatal
    const delay = Math.min(60_000, Math.max(0, Math.min(...times) - Date.now()))
    scheduleTimer = setTimeout(() => {
      if (disposed) return
      if (!blocked()) {
        const now = Date.now()
        releaseReady(unsent.filter(item => item.id !== editingPrompt && item.followup === "scheduled" &&
          Number.isFinite(item.at) && item.at <= now))
      }
      armScheduled()
    }, delay || (blocked() ? 5000 : 1))
    scheduleTimer.unref?.()
  }
  // Claim exactly one local row. Bypass batching and hold mode, never the
  // engine's single-turn constraint or an outstanding steering acknowledgement.
  function waitingDelivery(id) {
    const item = queuedItem(id)
    const row = store.messages.find(m => m.id === id && waitingPrompt(m))
    if (!item || !row) return
    let blocked
    if (item.followup === "paused") blocked = "Resume this prompt before sending."
    else if (store.pause) blocked = "Resume this session before sending."
    else if (editingPrompt === id) blocked = "Finish editing this prompt first."
    else if (store.permissionBlocked || store.revert || dispatchBlocked(oc)) blocked = "Check this session’s permissions and current mode."
    else if (disposed || store.child || store.authRequired || store.fatal ||
        store.resumeAt !== undefined || store.routing || store.booting || !store.ready || (!oc && !current))
      blocked = "Wait for the session to reconnect and become ready."
    const {images, attachments, voiceNotes} = item.extra ?? item
    const reason = blocked ?? (directRecording(voiceNotes) ? "Audio prompts must wait for their own turn." : undefined) ?? waitingSteerReason({engine: oc?.harness, supported: oc?.steering,
      active: ocPrompting, admitting: !!oc?.busyWait, pending: unsent.some(entry => entry.followup === "steering"),
      busy: changes.pending() || oc?.command || store.compacting || lastTurn()?.interrupted,
      text: item.text, images, attachments})
    return {item, row, blocked, reason, retry: !!item.solo && !reason}
  }

  function sendWaiting(id, revision = 0, currentOnly = false) {
    const delivery = waitingDelivery(id)
    if (!delivery || delivery.blocked || (delivery.row.queueRevision ?? 0) !== revision ||
        (currentOnly ? !delivery.retry : delivery.item.solo)) return false
    const {item, row, reason} = delivery
    const { text } = item
    const { images = [], attachments = [], pastes, voiceNotes } = item.extra ?? item
    if (text.trim() === "/compact" && (images.length || attachments.length || pastes?.length || store.compacting ||
        oc?.manualCompact || ocQueue.some(other => other !== item && other.text === "/compact") ||
        (oc && oc.harness !== "codex" && !store.commands.some(cmd => cmd.name === "compact")))) return false
    const steering = unsent.some(entry => entry.followup === "steering")
    const steer = !reason
    const source = ocQueue.includes(item) ? ocQueue : unsent
    const index = source.indexOf(item)
    const retry = currentOnly ? {item, index, next: source[index + 1]?.id, queued: source === ocQueue,
      status: {queued:row.queued, unsent:row.unsent, solo:row.solo, followup:row.followup, scheduledAt:row.scheduledAt,
        unsentNote:row.unsentNote}} : undefined
    source.splice(index, 1)
    if (steer) unsent.push({ id, text, solo: true, extra: { pastes, voiceNotes }, followup: "steering", retry })
    else {
      const next = ocQueue.findIndex(entry => !entry.solo)
      ocQueue.splice(next < 0 ? ocQueue.length : next, 0, { id, text, images, attachments, pastes, voiceNotes, solo: true })
    }
    saveUnsent()
    armScheduled()
    // An old scheduled row can precede many completed turns. Keep the
    // selected prompt next to its actual reply, in dispatch order.
    setStore("messages", list => {
      const nextRow = { ...row, queued: !steer, unsent: !!steer, queueRevision: revision + 1,
        solo: !steer, followup: steer ? "steering" : undefined, scheduledAt: undefined, unsentNote: undefined,
        queueReason: steer ? undefined : reason }
      if (currentOnly) return list.map(m => m.id === id ? nextRow : m)
      const rows = list.filter(m => m.id !== id)
      const next = rows.findIndex(m => m.queued && (steer || !m.solo))
      rows.splice(next < 0 ? rows.length : next, 0, nextRow)
      return rows
    })
    if (steer) {
      requestSteer(id, text)
      return "steering"
    }
    if (ocPrompting || steering || store.status === "running") return "next"
    setStore("status", "running")
    emit("status", { status: "running" })
    if (oc) void promptOpencode()
    else deliverSdkQueue()
    return "sending"
  }

  function mergeWaiting(choices, all = false) {
    if (disposed || store.child) return false
    const rows = mergeRows(waitingItems().filter(row => row.followup !== "paused"), choices, all, sdkCommand)
    if (!rows || rows.some(row => row.id === editingPrompt)) return false
    const items = rows.map(row => queuedItem(row.id))
    const [first, ...others] = items
    if (!first) return false
    const queued = ocQueue.includes(first)
    const source = queued ? ocQueue : unsent
    if (others.some(item => !item || !source.includes(item) || item.followup !== first.followup ||
        item.at !== first.at || !!item.merged !== !!first.merged)) return false
    const { text, ...payload } = combineQueued(items.map(item => ({ ...(item.extra ?? item), text: item.text })))
    const solo = items.some(item => item.solo)
    const removed = new Set(others.map(item => item.id))
    const files = rows.flatMap(row => row.files ?? [])
    const attachments = rows.flatMap(row => row.attachments ?? [])
    Object.assign(first, {text, solo})
    if (queued) Object.assign(first, payload)
    else first.extra = {...first.extra, ...payload}
    for (let i = source.length - 1; i >= 0; i--) if (removed.has(source[i].id)) source.splice(i, 1)
    setStore("messages", list => list.filter(row => !removed.has(row.id)).map(row =>
      row.id === first.id ? { ...row, text, solo, files, attachments, pastes: payload.pastes,
        voiceNotes: payload.voiceNotes, queueRevision: (row.queueRevision ?? 0) + 1 } : row))
    saveUnsent()
    armScheduled()
    return true
  }

  function requestedServers(text,extra) {
    return requestedMcpScopes(store.mcp, text, !!extra.pastes?.length)
  }

  function changeWaiting(id, action, arg, before) {
    const item = queuedItem(id) ?? (action === "remove" && unsent.find(row => row.id === id && row.followup === "incomplete"))
    if (!item || disposed || store.child || (before !== undefined && before !== item.text)) return false
    if (action === "merge") {
      return mergeWaiting(waitingItems().filter(row => row.id === id || row.id === arg)
        .map(row => ({id: row.id, revision: row.queueRevision ?? 0})))
    }
    const index = ocQueue.indexOf(item)
    const source = index >= 0 ? ocQueue : unsent
    const extra = index >= 0 ? {images:item.images, attachments:item.attachments, pastes:item.pastes, voiceNotes:item.voiceNotes} : item.extra
    if (item.followup === "paused" && !["resume","move","edit","remove"].includes(action)) return false
    if (action === "pause" || action === "resume") {
      const resume = action === "resume"
      if (editingPrompt === id || (resume && (store.permissionBlocked || store.pause || store.revert ||
          store.authRequired || store.resumeAt || store.fatal || store.routing || store.booting || dispatchBlocked(oc)))) return false
      if (resume && item.text.trim() === "/compact" &&
          (store.compacting || oc?.manualCompact || ocQueue.some(other => other.text === "/compact"))) return false
      const running = store.status === "running" || ocPrompting || unsent.some(entry => entry.followup === "steering")
      // A paused prompt may have been edited or restored. Re-evaluate only
      // on explicit Resume and never attach it to a different tool scope.
      if (resume && item.followup === "paused" && !item.at) {
        const scopes = requestedServers(item.text,extra)
        item.extra = { ...extra, mcpScopes:scopes, github:scopes.includes("github") }
      }
      const adapter = oc || current
      const ordinary = !adapter?.mcpScopes?.length && !adapter?.github
      const state = setPromptPaused(item, !resume, ocQueue, unsent, waitingItems(), running && ordinary)
      if (!state) return false
      setStore("messages", m=>m.id===id, m=>({...state, queueRevision:(m.queueRevision ?? 0)+1}))
      if (state.queued) {
        // A pinned row may now predate completed turns. Return it alongside
        // the other queued rows so the eventual answer follows its prompt.
        setStore("messages", list => [...list.filter(m=>!waitingPrompt(m)), ...list.filter(waitingPrompt)])
      } else if (resume && !state.followup) {
        releaseReady([item])
        return true
      }
    } else if (action === "move") {
      const target = queuedItem(arg)
      if (!target || target === item) return false
      const rows = [...waitingItems()]
      if (!moveWaiting(rows, id, arg)) return false
      const byId = new Map(rows.map((x,i) => [x.id,i]))
      // Preserve eligibility. A timer or a held message never changes status
      // simply because the user dragged it past another message.
      for (const items of [ocQueue, unsent]) {
        const ordered = items.filter(x=>byId.has(x.id)).sort((a,b)=>byId.get(a.id)-byId.get(b.id))
        let i=0
        for (let j=0;j<items.length;j++) if (byId.has(items[j].id)) items[j]=ordered[i++]
      }
      let i=0
      setStore("messages", list => list.map(row => byId.has(row.id) ? rows[i++] : row))
    } else if (action === "edit") {
      if (localRecordCommand(arg) || !editWaiting(item, arg, before, oc ? nativeCommand : sdkCommand)) return false
      // Removed or rewritten pasted text must not survive in SDK inline_pastes.
      const payload = item.extra ?? item
      payload.pastes = payload.pastes?.filter(paste => arg.includes(paste))
      setStore("messages", m=>m.id===id, m => ({
        text:arg, pastes:payload.pastes, queueRevision:(m.queueRevision ?? 0)+1,
        files:[...arg.matchAll(/(?:^|\s)@([^\s]+)/g)].map(match=>match[1]),
      }))
    } else if (action === "schedule") {
      if (!Number.isSafeInteger(arg) || arg <= Date.now() || extra?.images?.length || extra?.attachments?.some(a=>!a.path)) return false
      if (index >= 0) {
        ocQueue.splice(index,1)
        unsent.push({id,text:item.text,extra,followup:"scheduled",at:arg})
      } else Object.assign(item,{followup:"scheduled",at:arg})
      setStore("messages",m=>m.id===id,m=>({
        queued:false,solo:false,unsent:true,followup:"scheduled",scheduledAt:arg,
        queueRevision:(m.queueRevision ?? 0)+1,
      }))
    } else if (action === "release" || action === "remove") {
      if (action === "release" && (store.permissionBlocked || store.pause || store.revert || store.authRequired || store.resumeAt || store.fatal)) return false
      source.splice(source.indexOf(item),1)
      setStore("messages",list=>list.filter(m=>m.id!==id))
      saveUnsent()
      if (action === "release") send(item.text,{...extra,manual:false})
      else for (const note of extra.voiceNotes ?? []) discardVoiceNote(note.file)
    } else return false
    saveUnsent()
    armScheduled()
    return true
  }
  function schedulePrompt(text, at) {
    if (!text?.trim() || localRecordCommand(text) || !Number.isSafeInteger(at) || at <= Date.now() || disposed || store.child) return false
    const id = holdUnsent(text, {}, true, "scheduled")
    return changeWaiting(id, "schedule", at)
  }

  /** The login expired or was refused: say so once, and hold prompts until /login. */
  let loginNeededAt = 0
  function needLogin() {
    // Another provider's refused key is not Claude Code's login.
    if (store.authRequired || splitModel(store.model) || oc) return
    loginNeededAt = Date.now()
    setStore("authRequired", true)
    pushNotice("Claude Code's login has expired or was refused. Run /login — prompts you send meanwhile wait here and go out after you log in.", "warning")
    emit("attention", { kind: "login" })
  }

  // Persist the waiting tail even if the process never reaches stop().
  // Remove a batch from disk before handing it to a provider. The turn in
  // flight may already have run tools and must never be replayed as queued.
  function dequeue(count) {
    const items = ocQueue.splice(0, count)
    if (config.sessionUnsent?.[store.sessionID]?.some(row => items.some(item => item.id === row.id))) saveUnsent()
    flushConfig()
    return items
  }

  function saveUnsent() {
    const id = store.sessionID
    if (!id) return
    const all = { ...(config.sessionUnsent ?? {}) }
    if (unsent.length || ocQueue.length) {
      const pending = [...ocQueue, ...unsent]
      const rows = new Map(waitingItems().map((row, i) => [row.id, {i, revision:row.queueRevision}]))
      if (pending.some(item => item.followup === "paused"))
        pending.sort((a,b) => (rows.get(a.id)?.i ?? Infinity) - (rows.get(b.id)?.i ?? Infinity))
      all[id] = pending.map(item => {
        const { pastes, attachments = [], images, voiceNotes } = item.extra ?? item
        let followup = item.followup === "steering" ? "unknown" : item.followup
        if (!followup && !item.extra && store.engine === CLANKER_ENGINE) followup = "hold"
        // Never submit a partial request if clipboard bytes cannot be restored.
        if (followup !== "unknown" && (images?.length || attachments.some(file => !file.path))) followup = "incomplete"
        return {
          id: item.id, text: item.text, pastes, voiceNotes, at: item.at, followup, solo:item.solo,
          queueRevision: rows.get(item.id)?.revision,
          attachments: attachments.filter(file => file.path).map(({ data, ...rest }) => rest),
        }
      })
    } else delete all[id]
    config.sessionUnsent = all
    saveConfig()
    // The usual debounce loses prompts if the process exits immediately.
    flushConfig()
  }
  function restoreUnsent(id) {
    syncSavedQueue(id)
    const saved = config.sessionUnsent?.[id] ?? []
    // A second load can follow a dormant restore. Discard only stale copies,
    // never a new prompt or attachment entered during startup.
    // Another window may have paused or edited a row under the same ID.
    // Replace the restored group together to retain its saved ordering.
    const live = new Map(saved.map(item => [item.id, item]))
    const restored = unsent.filter(item => item.restored)
    const changed = restored.some(item => {
      const row = live.get(item.id)
      return row && (row.followup !== item.followup || row.text !== item.text || row.at !== item.at)
    })
    const stale = new Set(restored.filter(item => changed || !live.has(item.id)).map(item => item.id))
    if (stale.size) {
      for (let i=unsent.length-1;i>=0;i--) if (stale.has(unsent[i].id)) unsent.splice(i,1)
      setStore("messages", list => list.filter(m => !m.unsent || !stale.has(m.id)))
    }
    if (!saved.length) return
    // A native session/load can replace the visible transcript even when
    // its unsent backlog is still in memory. Restore each local row once.
    const listed = new Set(store.messages.map((m) => m.id))
    for (const item of saved) {
      if (ocQueue.some(m => m.id === item.id)) continue
      if (!unsent.some((m) => m.id === item.id))
        unsent.push({ id: item.id, text: item.text, followup: item.followup, at: item.at, restored:true, solo:item.solo, extra: { pastes: item.pastes, voiceNotes: item.voiceNotes, attachments: item.attachments ?? [] } })
      if (!listed.has(item.id)) setStore("messages", (list) => [...list, {
        type: "user", id: item.id, text: item.text, files: [], unsent: true, solo: item.solo, queueRevision:item.queueRevision, followup: item.followup, scheduledAt: item.at,
        pastes: item.pastes, voiceNotes: item.voiceNotes, attachments: item.attachments?.map(attachmentMeta), time: Date.now(),
      }])
    }
    armScheduled()
    // Sent as soon as the engine is up.
    if (current && store.ready) setTimeout(flushUnsent, 0)
  }

  /** Bring a harness tab's process back (after it died, hung or failed to start), keeping the conversation. */
  let reviving = false
  async function reviveHarness() {
    if (reviving || disposed) return
    reviving = true
    try {
      if (oc) stop()
      const started = store.messages.some((m) => m.type === "user" && !m.unsent && !m.fromChain)
      await start(store.sessionID && started ? { resume: store.sessionID } : {})
    } finally {
      reviving = false
    }
  }

  function holdUnsent(text, extra, harness = false, followup) {
    // The composer accepts prompts before session/new returns an ID. Bind
    // them to this tab until we can commit the provider ID after startup.
    if (!store.sessionID && store.engine) {
      const local = "clanker-pending-" + randomUUID()
      setStore("sessionID", local)
      rememberSessionEngine(local, store.engine)
      rememberSessionModel(local, store.model)
      rememberSessionEffort(local, store.effort)
      if (store.pause) rememberPause()
    }
    const id = randomUUID()
    batch(() => {
      setStore("messages", (list) => [
        ...list,
        {
          type: "user",
          id,
          text,
          files: [...text.matchAll(/(?:^|\s)@([^\s]+)/g)].map((match) => match[1]),
          unsent: true,
          followup,
          pastes: extra.pastes,
          voiceNotes: extra.voiceNotes,
          time: Date.now(),
          attachments: extra.attachments?.length ? extra.attachments.map(attachmentMeta) : undefined,
        },
      ])
      setStore("view", "session")
      if (!store.title) setStore("title", text.split("\n")[0].slice(0, 80))
    })
    unsent.push({ id, text, extra, followup })
    saveUnsent()
    emit("sent", { id })
    if (harness) return id
    // Logged in again outside Clanker-Code (claude auth login in a terminal): the credentials changed, so go on.
    if (store.authRequired && credentialsChangedSince(loginNeededAt)) return void loggedIn()
    // Bring the process back (unless the login has to be renewed first).
    if (!store.authRequired && !store.booting) void revive()
  }

  /** Start Claude Code again for this tab: resume its conversation, or begin it. */
  async function revive(requested = false) {
    const mcpScopes = [...normalizeScopes(requested)]
    const started = store.messages.some((m) => m.type === "user" && !m.unsent && !m.fromChain)
    if (store.sessionID && started) await start({ resume: store.sessionID, github: mcpScopes.includes("github"), mcpScopes })
    else await start({ sessionId: store.sessionID ?? randomUUID(), github: mcpScopes.includes("github"), mcpScopes })
  }

  /** Send what waited, in order, now that the process runs. */
  function flushUnsent() {
    if (store.permissionBlocked || store.pause) return
    if ((!current && !(oc && store.ready)) || store.fatal || store.authRequired || !unsent.length) return
    if (unsent.some(item=>item.id===editingPrompt && !item.followup)) return
    releaseReady(unsent.filter(item => !item.followup))
  }

  function releaseReady(items) {
    if (!items.length) return
    // Claim only what is about to leave. A crash during the first dispatch
    // must not erase the remainder of a restored queue.
    function claim(rows) {
      const ids = new Set(rows.map(item => item.id))
      for (let i = unsent.length - 1; i >= 0; i--) if (ids.has(unsent[i].id)) unsent.splice(i, 1)
      setStore("messages", list => list.filter(m => !ids.has(m.id)))
      saveUnsent()
    }
    // The first idle send starts synchronously. Group the ready prefix before
    // sending it, or the first message would escape a simultaneous release.
    // Once busy, leave each subsequent row editable until normal dispatch.
    const privateTurn = items.findIndex(item => item.extra?.mcpScopes?.length || item.extra?.github)
    if (privateTurn >= 0) items = items.slice(0, Math.max(1, privateTurn))
    if (items.length > 1 && store.status === "idle" && !ocQueue.length && !ocPrompting) {
      const { count } = nextPromptBatch(items, oc?.harness ?? store.engine ?? "claude",
        oc ? nativeCommand : sdkCommand, queuePolicy(store))
      if (count > 1) {
        const batch = items.splice(0, count)
        claim(batch)
        const { text, ...extra } = combineQueued(batch.map(item => ({ ...item.extra, text:item.text })), queuePolicy(store))
        send(text, { ...extra, manual: false, releasing: true })
      }
    }
    for (const item of items) {
      claim([item])
      send(item.text, { ...item.extra, manual:false, releasing:true, solo:item.solo })
    }
  }

  /** After /login: clear the hold, bring the process back and send what waited. */
  async function loggedIn() {
    if (oc) return
    setStore("authRequired", undefined)
    if (current && !store.fatal && store.status === "idle") await restart()
    else if (!current || store.fatal) await revive()
    flushUnsent()
  }

  // -------------------------------------------------------------------------
  // Pause: the work stops at its next tool call and goes on from there, so pausing and resuming send nothing
  // and cost nothing (a PreToolUse hook holds the call). Harnesses without hooks stop the turn instead and get
  // a short "continue" on resume.
  // -------------------------------------------------------------------------

  let pauseWaiters = []
  let pauseTimer
  // A 5-hour reset was used: a pause before that window is over (not one for the weekly or a model's limit).
  const onLimitReset = () =>
    (store.pause?.reason === "limit" || store.pause?.reason === "stop") && store.pause.windows?.some((w) => w.key === "fiveHour") && resume(true)
  limitResetListeners.add(onLimitReset)
  allSessions.add(self)
  // A new tab starts in the default mode (Chat); a restored one takes its session's own in load().
  applyDefaultMode()

  // Node fires timers longer than ~24.8 days at once: a far pause end waits in steps.
  function armPause(at) {
    clearTimeout(pauseTimer)
    const wait = at - Date.now()
    pauseTimer = wait > 2_000_000_000 ? setTimeout(() => armPause(at), 2_000_000_000) : setTimeout(() => resume(true), Math.max(1000, wait))
  }
  /** Pause until `until` (ms; undefined = until resumed by hand). */
  function pause(until, reason = "user", windows, group) {
    clearTimeout(pauseTimer)
    // A prompt waiting for admission can pause in place. It needs no
    // session/cancel or synthetic "continue" on resume.
    const stopped = !!oc && !oc.busyWait && store.status === "running"
    log("pause", store.sessionID, reason, until ? new Date(until).toISOString() : "until resumed")
    setStore("pause", { until, reason, windows, group, since: Date.now(), holding: false, interrupted: stopped || store.pause?.interrupted })
    if (until) armPause(until)
    rememberPause()
    if (stopped) void interrupt()
    emit("pause", { until, reason })
  }

  /** Let a paused turn go on (or, for a harness that was stopped, continue it with one short message). */
  /** `auto`: the pause's own end (its time, a limit's reset), not the user nor a planned resume. */
  function resume(auto = false) {
    clearTimeout(pauseTimer)
    const was = store.pause
    if (!was) return
    // An automatic end waits for a resume planned later (once): planned resumes only delay, never come earlier.
    const hold = auto && was.reason !== "break" && !was.held ? resumeHold(store.sessionID) : undefined
    if (hold && hold > Date.now() + 1000) {
      setStore("pause", { ...was, until: hold, held: true })
      rememberPause()
      armPause(hold)
      log("pause held by a planned resume", store.sessionID, new Date(hold).toISOString())
      return
    }
    log("resume", store.sessionID, was.reason)
    setStore("pause", undefined)
    // A break that ends (at its time or by hand): what is left of it in the schedule goes too.
    if (was.group && store.sessionID) setSchedule(store.sessionID, scheduleOf(store.sessionID).filter((entry) => entry.weekly || entry.group !== was.group))
    rememberPause()
    // Resumed by hand before the reset: the user chose to go on up to 100 % of these windows.
    if (was.reason === "limit" && (!was.until || Date.now() < was.until - 30_000)) {
      for (const w of was.windows ?? []) waivePause(w)
      if (was.windows?.length) pushNotice("Going on up to 100% of the limit: no more pauses before this window resets.", "info")
    }
    for (const release of pauseWaiters.splice(0)) release()
    emit("pause", { resumed: true })
    armScheduled()
    if (unsent.some((item) => !item.followup)) {
      if (!store.authRequired && !store.permissionBlocked && !store.booting && ((!oc && !current) || store.fatal)) {
        // A dormant or cancelled adapter has no process to flush to. Its
        // normal startup path delivers the pending rows once it is ready.
        if (store.engine) void reviveHarness()
        else void revive()
      } else flushUnsent()
    } else if (was.interrupted && oc && !ocQueue.length) {
      if (oc.harness === CLANKER_ENGINE) pushNotice("Clanker-Code is ready. Send a message to continue the interrupted task.", "info")
      else send("Continue where you stopped.")
    }
  }

  // A pause outlives Clanker-Code: kept per session in the config, put back when the session opens again.
  function rememberPause() {
    const id = store.sessionID
    if (!id) return
    const all = { ...(config.sessionPauses ?? {}) }
    const p = store.pause
    // Plain copies (the store's own objects are proxies).
    if (p) all[id] = { until: p.until, reason: p.reason, group: p.group, held: p.held, windows: p.windows?.map((w) => ({ key: w.key, resetsAt: w.resetsAt })), since: p.since, interrupted: !!p.interrupted }
    else delete all[id]
    config.sessionPauses = all
    saveConfig()
  }
  function restorePause() {
    const id = store.sessionID
    const saved = id ? config.sessionPauses?.[id] : undefined
    if (!saved || store.pause) return
    // Its time ran out while Clanker-Code was closed: the pause is over.
    if (saved.until && saved.until <= Date.now()) {
      const all = { ...(config.sessionPauses ?? {}) }
      delete all[id]
      config.sessionPauses = all
      saveConfig()
      return
    }
    setStore("pause", { ...saved, holding: false })
    if (saved.until) armPause(saved.until)
  }

  function waitWhilePaused(signal) {
    if (!store.pause) return Promise.resolve()
    return new Promise((resolve) => {
      pauseWaiters.push(resolve)
      signal?.addEventListener("abort", () => resolve(), { once: true })
    })
  }

  /**
   * "Pause before a limit": Anthropic refuses a request that would go past the plan limit, which costs a failed
   * request and a "continue" later. Near the limit (pauseAt %, default 95, a setting) the work pauses until the window
   * resets. Resuming by hand goes on up to 100 %: that window doesn't pause again until it resets.
   */
  function pauseNearLimit() {
    const rule = guardFor(store.sessionID)
    if (!rule.on || store.engine || splitModel(store.model) || store.pause) return
    const at = rule.at
    const own = (limits.scoped ?? []).filter((w) => onModel(store, w.name))
    const windows = [
      limits.fiveHour && { key: "fiveHour", ...limits.fiveHour },
      limits.week && { key: "week", ...limits.week },
      ...own.map((w) => ({ ...w, key: `scoped:${w.name}` })),
    ].filter((w) => w && w.resetsAt && w.resetsAt > Date.now() && w.utilization >= at && !waivedPause(w))
    if (!windows.length) return
    // Only the Fable window is near its end and Fable fallback is on: switch model instead of pausing.
    if (fableFallback().enabled && windows.every((w) => /^scoped:fable/i.test(w.key)) && familyOf(store) === "fable") {
      void fallBackFromFable(api)
      return
    }
    const until = Math.max(...windows.map((w) => w.resetsAt)) + 30_000
    pause(until, "limit", windows.map((w) => ({ key: w.key, resetsAt: w.resetsAt })))
    const top = windows.reduce((a, b) => (b.utilization > a.utilization ? b : a))
    const name = top.key === "fiveHour" ? "5-hour" : top.key === "week" ? "weekly" : top.key.replace(/^scoped:/, "")
    pushNotice(
      `Stopped at ${Math.round(top.utilization)}% of the ${name} limit (Stop after: any limit at ${at}%). Goes on by itself ${whenText(until)}, with nothing extra sent; resume to go on up to 100%.`,
      "info",
    )
  }

  function mediaPolicy() {
    const mix=currentMix(config,store.sessionID)
    return mix.preferencesPaused ? {enabled:false} : creatorState(mix)
  }
  function checkMediaTool(name,input) {
    if (!/image|video|creative_generate/i.test(name)) return
    return generationDenial(mediaPolicy(),name,input,accessFor(store).web)
  }

  /** The PreToolUse hook that holds a tool call while the tab is paused. */
  function pauseHook() {
    return {
      timeout: 7 * 86_400,
      hooks: [
        async (_input, _id, options) => {
          pauseNearLimit()
          if (store.pause) {
            setStore("pause", "holding", true)
            await waitWhilePaused(options?.signal)
          }
          const reason=checkMediaTool(_input?.tool_name,_input?.tool_input)
          if (reason) return {hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"deny",permissionDecisionReason:reason}}
          return {}
        },
      ],
    }
  }

  // -------------------------------------------------------------------------
  // Sending
  // -------------------------------------------------------------------------

  function dispatchBlocked(session) {
    const models = session?.caps?.models
    return !!activeBrand(store,config.providers,models) || routeExcluded(store.model, config.providers) || routeExcluded(models?.current, config.providers, models)
  }

  const selectedBrand = () => activeBrand(store,config.providers,oc?.caps?.models)
  function send(text        , extra            = {}) {
    if (directRecording(extra.voiceNotes)) {
      if (text.trimStart().startsWith("/") || extra.voiceNotes.some(note => note.mode === "audio" &&
          !acceptsRecording(note, store.model, audioTransport()))) {
        pushNotice("The recording target changed. Return to the recorded model before sending the queued audio prompt.", "warning")
        return holdUnsent(text,extra,true,"hold")
      }
    }
    // This local command precedes queues, model selection, permissions and
    // startup. Only a display notice is created, never a user turn.
    if (localRecordCommand(text)) {
      batch(() => {
        setStore("messages", list => [...list, { ...recordNotice(), id:randomUUID() }])
        setStore("view", "session")
      })
      return
    }
    // These local actions may be unavailable in a stripped-down client.
    // Never dispatch them to a provider, including a scheduled or restored prompt.
    if (/^\/(?:preset|present|restore|restoreall|openutau|game|game-compact|game-visualisation|game-visualization|cleanvoice|cleanprojekts?|push-all|release-all|devupdate|newline|talk|talk-settings|speaker|speak)$/i.test(text.trim())) {
      pushNotice("Open "+text.trim()+" in a local Clanker-Code window.", "info")
      return
    }
    if (extra.manual) {
      alertProvider(selectedBrand())
      // Keep on-request grants tied to this user turn, never to the thread,
      // an automatic continuation, pasted instructions or a Git timer.
      const allowed = requestedServers(text,extra)
      if (allowed.length) extra = { ...extra, mcpScopes: allowed, github: allowed.includes("github") }
    }
    if (dispatchBlocked(oc)) {
      pushNotice("Prompt held. Choose an allowed model in /models.", "warning")
      return holdUnsent(text, extra, true)
    }
    if (store.permissionBlocked && oc) {
      pushNotice("Prompt held. Confirm native permissions in /access before sending.", "warning")
      return holdUnsent(text, extra, true)
    }
    const compact = text.trim() === "/compact"
    if (compact && (extra.images?.length || extra.attachments?.length || extra.pastes?.length))
      return pushNotice("Send files or pasted content separately from /compact.", "warning")
    if (compact && store.pause) return pushNotice("Resume this session before compacting it.", "info")
    // Hold before Codex steering, changing a revert, or starting a provider.
    // Local commands remain usable and the original pause timer stays armed.
    if (store.pause) {
      if (!extra.manual && [NETWORK_PROMPT, RESUME_PROMPT, FABLE_RESUME_PROMPT, "Continue where you stopped."].includes(text)) return
      return holdUnsent(text, extra, true)
    }
    // ACP adapters receive their MCP list on session/new or session/load.
    // Wait for the active turn before changing that list. Never steer an
    // unrelated prompt into a turn which has access to a private server.
    const adapter = oc || current
    const wantScopes = [...normalizeScopes(extra.mcpScopes ?? extra.github)]
    const haveScopes = [...normalizeScopes(adapter?.mcpScopes ?? adapter?.github)]
    if (adapter && store.ready && !store.fatal && !store.authRequired && !store.revert &&
        (!sameScopes(wantScopes, haveScopes) || (haveScopes.length > 0 && store.status === "running"))) {
      holdUnsent(text, extra, true)
      if (store.status === "idle") void revive(wantScopes)
      return
    }
    if (deferFollowup(text, extra)) return
    // A message from the user: orchestrator mode's per-message count starts again.
    if (!compact && text !== "Continue where you stopped." && text !== RESUME_PROMPT && text !== NETWORK_PROMPT) {
      agentLimits.userMessage()
      if (compactFailed) compactRequested = compactFailed = false
    }
    // Like opencode: a new prompt deletes the reverted messages for good.
    if (store.revert) {
      void commitRevert().then(() => send(text, extra))
      return
    }
    if (!extra.releasing && !extra.solo && current && !store.fatal && !store.authRequired && unsent.some(item=>!item.followup)) {
      if (unsent.some(item=>item.id===editingPrompt)) return holdUnsent(text,extra,true)
      flushUnsent()
      if (text===NETWORK_PROMPT || text===RESUME_PROMPT) return
    }
    if (oc && store.ready && !store.fatal) {
      // Prompts the harness refused earlier (holdRefused) go first, with their attachments.
      if (!extra.releasing && unsent.some(item => !item.followup)) {
        if (unsent.some(item=>item.id===editingPrompt)) return holdUnsent(text,extra,true)
        flushUnsent()
        if (text === NETWORK_PROMPT || text === RESUME_PROMPT) return
      }
      return sendOpencode(text, extra)
    }
    // A harness tab that is still starting, or whose process died or never came up: hold the message, bring the
    // harness back, send when it is ready.
    if (oc || (store.engine && !current)) {
      holdUnsent(text, extra, true)
      if (!store.booting && (store.fatal || !oc)) void reviveHarness()
      return
    }
    if (!current && store.dormant && !store.authRequired) {
      void ensureStarted().then(() => send(text, extra))
      return
    }
    // The process is down (a failed login, a crash) or the login has to be renewed: the prompt stays in the chat,
    // marked unsent, and goes out once Claude Code runs again — it used to be dropped without a trace.
    if (!current || store.fatal || store.authRequired) return holdUnsent(text, extra)
    const voiceFiles = []
    if (directRecording(extra.voiceNotes)) {
      try {
        for (const note of extra.voiceNotes) if (note.mode === "audio") {
          const wav = voiceNoteWav(note.file)
          voiceFiles.push({kind:"audio",name:"recording.wav",path:note.file,mime:"audio/wav",size:wav.length})
        }
      } catch {
        pushNotice("Recording unavailable. The audio prompt was held.", "warning")
        return holdUnsent(text,extra,false,"incomplete")
      }
    }
    if (store.resumeAt !== undefined) cancelAutoResume(api)
    const id = randomUUID()
    const running = store.status === "running" && !extra.dequeued
    const files = [...text.matchAll(/(?:^|\s)@([^\s]+)/g)].map((match) => match[1])
    batch(() => {
      setStore("messages", (list) => [
        ...list,
        {
          type: "user",
          id,
          text,
          files,
          queued: running,
          pastes: extra.pastes,
          voiceNotes: extra.voiceNotes,
          time: Date.now(),
          attachments: extra.attachments?.length ? extra.attachments.map(attachmentMeta) : undefined,
        }                      ,
      ])
      setStore("status", "running")
      setStore("suggestion", undefined)
      setStore("view", "session")
      if (!store.title) setStore("title", text.split("\n")[0].slice(0, 80))
    })
    if (running) {
      ocQueue.push({id, text, solo:extra.solo, pastes:extra.pastes, voiceNotes:extra.voiceNotes, images:extra.images ?? [], attachments:extra.attachments ?? []})
      saveUnsent()
      emit("sent", { id })
      return
    }
    const content        = []
    for (const image of extra.images ?? [])
      content.push({ type: "image", source: { type: "base64", media_type: image.mime, data: image.data } })
    content.push(...attachmentBlocks([...(extra.attachments ?? []), ...voiceFiles]))
    // A mode's instruction goes to the model once, with the first prompt after switching to it.
    if (compact) compactRequested = true
    lastWork = Date.now()
    // The earlier conversation goes as a block of its own, before the message.
    const ordinary = !compact && !/^\/[\w-]+(?:\s|$)/.test(text)
    if (ordinary) {
      prepareAutomatic(text)
      prepareNotes(text)
    }
    if (ordinary && profileDirty) refreshLiveProfile()
    const rea = ordinary && inspectionReminders(config, liveParts, undefined, store.sessionID).join("\n\n")
    if (rea)
      content.push({type:"text", text: HARNESS_INSTRUCTIONS_START + "\n\n" + rea + "\n\n" + HARNESS_INSTRUCTIONS_END})
    const memory = ordinary && pendingNotes(false,text)
    if (memory?.text) content.push({ type: "text", text: memory.text })
    const carry = compact ? undefined : pendingCarry(1)
    if (carry) content.push({ type: "text", text: carry })
    const forModel = compact ? "/compact" : [modeNote, text].filter(Boolean).join("\n\n")
    if (!compact) {
      carryNote = undefined
      modeNote = undefined
      rememberAgentMode()
    }
    content.push({ type: "text", text: forModel })
    current.input.push({
      type: "user",
      uuid: id       ,
      message: { role: "user", content: content.length === 1 ? forModel : content },
      parent_tool_use_id: null,
      inline_pastes: extra.pastes?.length ? extra.pastes : undefined,
    })
    if (memory) memory.accept()
    if (extra.voiceNotes?.length) saveVoiceLinks(store.sessionID, store.cwd, unwrap(store.messages))
    emit("sent", { id })
    emit("status", { status: "running" })
  }

  function deliverSdkQueue() {
    sdkWaitingEdit = false
    if (oc || !ocQueue.length || disposed) return
    if (editingPrompt && ocQueue.some(item=>item.id===editingPrompt)) {
      sdkWaitingEdit = true
      return
    }
    if (!current || store.pause || store.resumeAt || store.fatal || store.authRequired) {
      holdRefused(ocQueue.splice(0), !!store.authRequired)
      setStore("status", "idle")
      return
    }
    const {count} = nextPromptBatch(ocQueue, "claude", sdkCommand, queuePolicy(store))
    const items = dequeue(count)
    const ids = new Set(items.map(item=>item.id))
    setStore("messages",list=>list.filter(row=>!ids.has(row.id)))
    const { text, ...extra } = combineQueued(items, queuePolicy(store))
    send(text, { ...extra, dequeued:true, solo: items[0].solo })
  }

  /** Inject context without triggering a turn (used by shell mode, like Claude Code's `!` prefix). */
  function appendContext(text        ) {
    if (oc) {
      oc.contextQueue.push(text)
      return
    }
    if (!current) return
    current.input.push({
      type: "user",
      message: { role: "user", content: text },
      parent_tool_use_id: null,
      shouldQuery: false,
    })
  }

  async function interrupt() {
    if (!current && !oc) return
    for (const [id, resolve] of pending) resolve({ behavior: "deny", message: "Interrupted by user", interrupt: true, toolUseID: id })
    pending.clear()
    setStore("permissions", [])
    setStore("questions", [])
    try {
      if (oc) {
        if (oc.busyWait) oc.busyWait.cancel()
        else oc.client.notify("session/cancel", { sessionId: oc.id })
        const session = oc
        const turnGen = generation
        const stopped = lastTurn()?.id
        setTimeout(() => {
          // Only the turn that was stopped, still open: a turn started since then is left alone.
          const open = lastTurn()
          if (oc !== session || generation !== turnGen || store.status !== "running" || open?.id !== stopped || open?.end !== undefined) return
          log(`${session.harness} didn't stop after cancel: ending the turn here`)
          generation++
          try {
            session.client.close()
          } catch {}
          session.releaseThread?.()
          oc = undefined
          resetNativeOptions()
          ocPrompting = false
          setStore("compacting", false)
          // Prompts that were waiting go out once the harness runs again (shown as not sent yet).
          holdWaitingAcp(session)
          batch(() => {
            finishTurn({})
            saveHistory(session)
            setStore("ready", false)
            setStore("dormant", true)
          })
          pushNotice("The harness didn't answer the stop, so its process was ended. Your next message starts it again with this conversation.", "info")
        }, 8000).unref?.()
      } else await current .q.interrupt()
    } catch (error) {
      log("interrupt error", error)
    }
    const turn = lastTurn()
    if (turn && turn.end === undefined) {
      setStore(
        "messages",
        (m) => m.id === turn.id,
        produce((m     ) => {
          m.interrupted = true
        }),
      )
    }
  }

  async function backgroundTasks() {
    try {
      return await current?.q.backgroundTasks()
    } catch (error) {
      log("background error", error)
      return false
    }
  }

  async function stopTask(taskId        ) {
    try {
      if (!current) return false
      await current.q.stopTask(taskId)
      return true
    } catch (error) {
      log("stopTask error", error)
      return false
    }
  }

  // -------------------------------------------------------------------------
  // Settings
  // -------------------------------------------------------------------------

  let switchingModel = false
  async function setModel(value) {
    value = canonicalModel(value)
    if (disposed) return false
    if (routeExcluded(value, config.providers)) {
      alertProvider(routeBrand(value, config.providers))
      return false
    }
    const via = harnessModel(value)
    const crossing = value !== store.model && !(via && oc?.harness === via.harness.id) &&
      (!!splitModel(value) || !!splitModel(store.model))
    if (crossing && store.permissionBlocked && unsent.length) {
      pushNotice("Confirm the current permissions or remove the waiting prompts before switching engines.", "warning")
      return false
    }
    // Do not publish a new endpoint while its predecessor can still take
    // queued messages, receive steering or finish a settings write.
    if (switchingModel || (crossing && (store.booting || store.status !== "idle" || store.compacting ||
        store.routing || ocPrompting || ocQueue.length || changes.pending() || pending.size ||
        unsent.some(item => item.followup === "steering")))) {
      pushNotice("Wait until this tab is idle before changing models.", "warning")
      return false
    }
    switchingModel = true
    try {
      return await applyModel(value, via, crossing)
    } finally {
      switchingModel = false
    }
  }

  async function applyModel(value, via, crossing) {
    if (value !== store.model) resetMemoryContext(api)
    // Between opencode models the running opencode session just switches.
    // Each model comes back with the reasoning level last chosen for it.
    const effort = storedEffort(value)
    if (via && !oc && store.engine === via.harness.id && store.fatal) {
      // Recover directly from /models after a stale saved model prevented startup.
      setStore("model", value)
      setStore("effort", effort)
      await reviveHarness()
      return store.ready && store.model === value
    }
    if (via && oc && oc.harness === via.harness.id) {
      if (!store.ready) {
        pushNotice("Wait for startup to finish before switching models.", "warning")
        return false
      }
      const changed = store.model !== value
      if (!(await acpSetModel(via.model))) return false
      setStore("model", value)
      rememberSessionModel(store.sessionID, value)
      setStore("modelId", via.model.slice(via.model.lastIndexOf("/") + 1))
      if (changed) adoptModelLimits(value)
      if ((effort || effort !== store.effort) && (await setEffort(effort)) === false) {
        setStore("effort", undefined)
        rememberSessionEffort(store.sessionID, undefined)
      }
      if (changed) refreshContextLimit()
      return
    }
    const previous = store.model
    setStore("model", value)
    // The footer's limits (context window, price tier) follow the new model right away, not its first reply.
    adoptModelLimits(value)
    const effortChanged = effort !== store.effort
    // A restart below starts the new process with it; otherwise it is applied after the switch.
    setStore("effort", effort)
    // Same engine: the session's model is this one now. Another engine: that engine's own new session gets it.
    if (via?.harness.id === harnessModel(previous)?.harness.id) rememberSessionModel(store.sessionID, value)
    // Another provider means another endpoint: the Claude Code process has to restart.
    if (!current && !oc && !store.booting && store.fatal) {
      await start(store.sessionID ? { resume: store.sessionID } : { sessionId: randomUUID() })
      return store.ready
    }
    if (crossing) {
      // Dormant tabs start their selected engine on focus. A live tab must
      // finish the switch now, before the picker remembers this selection.
      if (!current && !oc) return
      return await restart() && !disposed && store.ready && !store.fatal && store.engine === via?.harness.id
    }
    try {
      await current?.q.setModel(value === "default" ? undefined : value)
    } catch (error) {
      log("setModel error", error)
    }
    // Orchestrator mode and routing build their subagents from the tab's model: they are rebuilt with it.
    if (current?.shapedByModel && previous !== value && !(await restart())) restartAfterTurn = true
    if (effortChanged) await setEffort(effort)
    // Claude Code knows the new model's window: ask it for the real numbers.
    if (!splitModel(value)) void refreshContext()
  }

  function predictCodexContext(model, tokens) {
    // If the catalogue arrived after launch, the thread started without
    // a large-window override. Predict the default until ACP reports it.
    const requested = oc?.harness === "codex" ? oc.contextWindow ?? codexModels()?.get(model)?.context : undefined
    const { context: fullMax, effectiveContext: max } = codexContext(model, requested)
    if (!max && !tokens) return setStore("context", undefined)
    setStore("context", reconcile({
      tokens, estimated: true, max, fullMax, maxEstimated: true,
      percent: max ? Math.round(tokens / max * 100) : undefined,
    }))
  }

  /**
   * Point the session's model facts at `value`: the resolved id (until the new model's first reply carries
   * its own) and the context gauge's window, so nothing shows the previous model's limits.
   */
  function adoptModelLimits(value        ) {
    const split = splitModel(value)
    const info = store.models.find((model) => model.value === value)
    // A Claude alias without a resolved id stays unresolved: the catalogue maps the alias itself.
    const id = split ? split.model : info?.resolvedModel
    const meta = modelMeta(value, id)
    batch(() => {
      setStore("modelId", id)
      if (split?.provider.id === "codex") {
        predictCodexContext(id, store.engine === "codex" ? store.context?.tokens ?? 0 : 0)
        return
      }
      if (store.engine === "codex") return setStore("context", undefined)
      if (store.context && meta.context) {
        const tokens = store.context.tokens
        setStore("context", { tokens, max: meta.context, percent: Math.round((tokens / meta.context) * 100) })
      }
    })
  }

  async function setEffort(value                         ) {
    if (oc && store.ready && !(await acpSetEffort(value))) return false
    setStore("effort", value)
    rememberSessionEffort(store.sessionID, value)
    if (oc) return true
    // Provider models: Clanker-Code's proxy reads the stored variant on every request.
    if (splitModel(store.model)) return
    try {
      await current?.q.applyFlagSettings({ effortLevel: value ?? null }       )
    } catch (error) {
      log("setEffort error", error)
    }
  }

  async function setFast(value         ) {
    setStore("fast", value)
    try {
      await current?.q.applyFlagSettings({ fastMode: value }       )
    } catch (error) {
      log("setFast error", error)
    }
  }

  async function setMode(mode                ) {
    setStore("mode", mode)
    // The tab's own mode (Chat, a custom one) holds only with its permission mode: a different one means Build or
    // Plan now, and the earlier mode's pending instruction is dropped.
    const own = store.agentMode ? agentList().find((agent) => agent.id === store.agentMode) : undefined
    if (own && own.mode !== mode) {
      setStore("agentMode", undefined)
      modeNote = instructed && !modeNote ? `[Mode "${mode === "plan" ? "Plan" : "Build"}": the earlier mode's instruction no longer applies; work normally, tools included.]` : undefined
      instructed = false
      rememberAgentMode()
    }
    if (oc) return acpSetMode(mode)
    try {
      // SDK 0.3.332: the answer names the mode now in effect (a managed policy can refuse e.g. bypassPermissions).
      const answer = await current?.q.setPermissionMode(mode)
      if (answer?.mode && answer.mode !== mode && store.mode === mode) {
        log("setMode: Claude Code kept", answer.mode, "instead of", mode)
        setStore("mode", answer.mode)
      }
    } catch (error) {
      log("setMode error", error)
    }
  }

  function cycleAgent(direction = 1) {
    const list = enabledRows(agentList(),currentModeIds())
    if(!list.length)return
    const index = list.findIndex(item=>item.id===currentAgent().id)
    // Leaving plan restores the default mode; entering plan switches Claude Code into plan mode.
    setAgent(list[(index + direction + list.length) % list.length].id)
  }

  function currentModel() {
    return store.models.find((model) => model.value === store.model)
  }

  function modelLabel(value = store.model) {
    if (value === CLANKER_MODEL_PREFIX + "@current") return "Select model"
    const external = splitModel(value)
    // Clanker-Code's own providers read as their model id; a harness as the name it lists for that id.
    if (external) return harnessModelName(external.model, external.provider.id) ?? external.model
    const info = store.models.find((model) => model.value === value)
    if (value === store.model && store.modelId && (value === "default" || !info)) return prettyModel(store.modelId)
    if (info?.resolvedModel) return prettyModel(info.resolvedModel)
    if (info) return "Claude " + info.displayName.replace(/\s*\(.*\)$/, "")
    return prettyModel(value)
  }

  // ACP has no equivalent of Claude's mcpServerStatus. Track only what
  // was actually offered to this adapter, independently of saved choices.
  function showMcp(rows) {
    // Solid reconciles by mutating the old objects in place. Keep the
    // immutable plan and adapter report independent of that UI state.
    setStore("mcp", reconcile(rows.map(row => ({...row})), { key:"name" }))
  }

  async function refreshMcp() {
    const source = current
    const activeScopes = normalizeScopes((oc || source)?.mcpScopes ?? (oc || source)?.github)
    const saved = sessionMcpPlan(store.engine, activeScopes, store.sessionID).rows
    if (!source) {
      const offered = new Set(saved.filter(row => row.status === "configured").map(row => row.name))
      const reported = oc?.mcp?.filter(row => offered.has(row.name) &&
        ["connected","failed","needs-auth","shared","pending","unsupported"].includes(row.status)) ?? []
      showMcp(mcpRows(saved, reported))
      return
    }
    try {
      const list = await source.q.mcpServerStatus()
      if (disposed || source !== current) return
      showMcp(mcpRows(saved, list))
      clearTimeout(mcpPoll)
      if (list?.some(server => server.status === "pending")) mcpPoll = setTimeout(() => void refreshMcp(), 1500)
    } catch (error) {
      log("mcp error", error)
    }
  }

  // Reconnect only the affected harness. A running task must finish with
  // its current tool list, even if a different tab changed the settings.
  function reloadMcp() {
    if (store.booting) { mcpRevision++; return }
    if (!current && !oc) return refreshMcp()
    if (store.status === "running") { restartAfterTurn = true; return }
    if (store.pause || store.authRequired || store.fatal) return refreshMcp()
    return restart()
  }

  async function toggleMcp(name, enabled) {
    const server = store.mcp.find(item => item.name === name)
    if (!server || server.rea) return
    if (server.managed) {
      const engine = store.engine || "claude"
      const selected = {...config.mcpAccess?.[engine]}
      if (enabled === null) delete selected[name]
      else selected[name] = enabled
      config.mcpAccess = { ...config.mcpAccess, [engine]:selected }
      saveConfig()
      for (const tab of allSessions) {
        if (tab.disposed || (tab.store.engine || "claude") !== engine) continue
        void tab.reloadMcp()
      }
      return
    }
    try {
      await current?.q.toggleMcpServer(name, enabled)
    } catch (error) {
      log("toggleMcp error", error)
    }
    await refreshMcp()
  }

  async function reconnectMcp(name) {
    if (store.mcp.some(row => row.name === name && row.managed)) return reloadMcp()
    try {
      await current?.q.reconnectMcpServer(name)
    } catch (error) {
      log("reconnectMcp error", error)
    }
    await refreshMcp()
  }

  async function refreshUsage(force = false) {
    if (!current || splitModel(store.model) || usageInflight) return
    if (!force && Date.now() - usageLast < 30_000) return
    usageInflight = true
    usageLast = Date.now()
    try {
      if (await pollPlanUsage()) return
      const usage = await (current.q       ).usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET?.({ skipBehaviors: true })
      updateLimitsFromUsage(usage)
    } catch (error) {
      log("usage error", error)
    } finally {
      usageInflight = false
    }
  }

  // -------------------------------------------------------------------------
  // Mods: Clanker-Code is a remote surface of the engine (as Claude Code Desktop is)
  // -------------------------------------------------------------------------

  const SURFACE = { surface: "desktop", client_id: CLANKER_ENGINE }
  const viewport = () => ({ columns: process.stdout.columns || 100, rows: process.stdout.rows || 40, isFullscreen: true })

  async function modRequest(request                         )               {
    const live = current
    if (!live) return undefined
    try {
      return (await (live.q       ).request(request))?.response
    } catch (error) {
      log("mod request error", request.subtype, String(error).slice(0, 300))
      return undefined
    }
  }

  /** Join the engine's roster of surfaces once the mods have loaded, so their UI pushes reach Clanker-Code. */
  async function attachSurface(gen        ) {
    if (!modPlugins().length) return
    const attached = await modRequest({ subtype: "ui_attach", ...SURFACE, viewport: viewport() })
    if (gen !== generation || !attached) return
    setStore("mods", "attached", true)
    const roster = await modRequest({ subtype: "ui_panes", client_id: SURFACE.client_id })
    if (gen !== generation || !roster) return
    batch(() => {
      setStore("mods", "panes", reconcile(roster.panes ?? []))
      setStore("mods", "shown", roster.shown_id ?? null)
    })
  }

  /** Ask the mods to draw one site: `{ tree, hooked }`, or undefined when nothing could be asked. */
  function modRender(component                        , instanceId        , props                         ) {
    return modRequest({ subtype: "ui_render", ...SURFACE, component, instance_id: instanceId, props, viewport: viewport() })


  }

  function modPress(press          , key         , href         ) {
    return modRequest({ subtype: "ui_press", plugin: press.plugin, handle: press.handle, key, href, ...SURFACE })
  }

  function modInput(press          , kind                     , value        , at                                                         ) {
    return modRequest({ subtype: "ui_input", plugin: press.plugin, handle: press.handle, kind, value, key: at.key, component: at.component, instance_id: at.instanceId, ...SURFACE })
  }

  function modSelect(press          , value        , at                                                         ) {
    return modRequest({ subtype: "ui_select", plugin: press.plugin, handle: press.handle, value, key: at.key, component: at.component, instance_id: at.instanceId, ...SURFACE })
  }

  function modPaneShow(id        ) {
    return modRequest({ subtype: "ui_pane_show", id, ...SURFACE })
  }

  /** The person's close; a mod may keep the pane open (then the roster stays as it is). */
  function modPaneClose(id        ) {
    return modRequest({ subtype: "ui_close", id, client_id: SURFACE.client_id })
  }

  // -------------------------------------------------------------------------
  // Session navigation
  // -------------------------------------------------------------------------

  function resetTranscript() {
    draft.voice.clear()
    resetMemoryContext(api)
    indexedViews.clear()
    clearTimeout(scheduleTimer)
    editingPrompt = undefined
    sdkWaitingEdit = false
    // saveUnsent/restoreUnsent own each session's backlog across navigation.
    unsent.length = 0
    carryNote = undefined
    handedFrom = undefined
    streamParts.clear()
    syncedParts.clear()
    applyDefaultMode()
    batch(() => {
      setStore("messages", [])
      setStore("children", {})
      setStore("emptyHandoff", false)
      setStore("restoreID", undefined)
      setStore("sessionID", undefined)
      setStore("title", undefined)
      setStore("cost", 0)
      setStore("nativeCharge", undefined)
      setStore("codexCharge", undefined)
      setStore("lastResultCost", 0)
      resetSpend()
      setStore("context", undefined)
      setStore("todos", [])
      setStore("files", {})
      setStore("tasks", {})
      setStore("suggestion", undefined)
      setStore("status", "idle")
      setStore("child", undefined)
      setStore("goal", undefined)
      setStore("revert", undefined)
      setStore("engine", undefined)
    })
    snapshot = new Map()
  }

  /** Load a stored session's transcript; `boot` also starts its Claude Code process. */
  async function load(id, title, boot = true, withModel) {
    if (current || oc) stop()
    if (config.memoryUse !== false && config.sessionMemories?.[id]) migrateSelection(id, sessionStore(store))
    // Native harnesses replay their conversations on first activation.
    const engine = harnessSession(id)
    const target = withModel && harnessModel(withModel)?.harness.id
    if (engine) {
      resetTranscript()
      title = config.harnessTitles?.[id] ?? title
      const used = canonicalModel(config.sessionModels?.[id])
      const indexed = !used && engine === "codex" ? codexStats(id, store.cwd) : undefined
      modeNote = undefined
      instructed = !!config.sessionAgentMode?.[id]
      batch(() => {
        setStore("agentMode", config.sessionAgentMode?.[id])
        setStore("sessionID", id)
        setStore("restoreID", id)
        setStore("title", title)
        setStore("view", "session")
        setStore("engine", engine)
        // Never resume an unindexed DeepSeek or Codex session through a different harness.
        const fallback = engine + "/" + (indexed?.model || "@current")
        setStore("model", harnessModel(used)?.harness.id === engine ? used : fallback)
        setStore("effort", config.sessionEffort?.[id] === undefined && indexed?.reasoning_effort ? indexed.reasoning_effort : sessionEffort(id, store.model))
      })
      restorePause()
      // The editor is usable before session/load completes, even if it fails.
      restoreDraft(id)
      // A prompt typed during any adapter's startup must not overwrite the saved backlog.
      if (!withModel || target === engine) restoreUnsent(id)
      // A tab restored in the background starts its harness (and replays its history) when it is opened.
      if (!boot) {
        loadThinking()
        // Codex scans the rollout and its workers. Wait for the normal
        // ready-time read instead of scanning every saved tab at startup.
        if (engine !== "codex") void readSessionSpend(true)
        setStore("dormant", true)
        return !disposed
      }
      if (withModel && target !== engine) {
        const messages = await portableHistory(id, engine)
        if (disposed || store.sessionID !== id) return false
        if (messages?.length) {
          setStore("messages", messages)
          await prependChain(id)
          if (disposed || store.sessionID !== id) return false
          setStore("model", withModel)
          setStore("effort", storedEffort(withModel))
          await start({ resume: id })
          return !disposed
        }
      }
      await start({ resume: id })
      if (withModel && store.ready && store.model !== withModel) await setModel(withModel)
      return !disposed && store.messages.length > 0
    }
    resetTranscript()
    batch(() => {
      setStore("sessionID", id)
      setStore("title", title)
      // A Claude transcript without a model must not inherit the previous
      // tab's native engine. A deliberate "use current model" is applied below.
      setStore("model", canonicalModel(config.sessionModels?.[id]) ?? "default")
      setStore("view", "session")
      // An existing conversation keeps its own mode (none saved: Build).
      setStore("agentMode", config.sessionAgentMode?.[id])
    })
    modeNote = undefined
    instructed = !!config.sessionAgentMode?.[id]
    loadThinking()
    restorePause()
    // What the session cost before this window opened it (its subagents too): counted from its transcripts as they
    // are now; whatever it spends from here on is counted live.
    const snapshot = spendSnapshot(store.cwd, id)
    void sessionSpend(store.cwd, id, snapshot)
      .then((spent) => {
        if (disposed || store.sessionID !== id) return
        batch(() => {
          setStore("historyCost", spent.main + spent.sub)
          setStore("historySubCost", spent.sub)
        })
      })
      .catch((error) => log("session spend", error))
    try {
      const history = await getSessionMessages(id, { dir: store.cwd, includeSystemMessages: true })
      if (disposed || store.sessionID !== id) return false
      const saved = readConversation(id, store.cwd)
      const rows = convertHistory(history)
      restoreTimes(rows, saved)
      setStore("messages", rows.length ? restoreVoiceLinks(id, store.cwd, rows) : saved ?? [])
      const used = savedModel(id, history         )
      if (used) setStore("model", used)
      setStore("effort", sessionEffort(id, store.model, history))
      // The model is the session's own from now on, too (an older one only had it in its transcript).
      if (used) rememberSessionModel(id, used)
      recomputeDerived()
      loadRevert()
    } catch (error) {
      log("history error", error)
      if (disposed || store.sessionID !== id) return false
      const kept = readConversation(id, store.cwd)
      if (kept) setStore("messages", kept)
      else if (!boot) return false
    }
    await prependChain(id)
    restoreUnsent(id)
    restoreDraft(id)
    if (!title && !store.title) {
      const first = store.messages.find((m)                   => m.type === "user")
      if (first) setStore("title", first.text.split("\n")[0].slice(0, 80))
    }
    if (withModel && store.messages.some((m) => m.type === "user" && !m.unsent)) {
      setStore("model", withModel)
      setStore("effort", storedEffort(withModel))
      if (!target) rememberSessionModel(id, withModel)
    }
    if (boot) await start({ resume: id })
    else {
      setStore("dormant", true)
      void readSessionSpend(true)
    }
    restoreAutoResume(api, id)
    return true
  }

  // -------------------------------------------------------------------------
  // Revert: opencode's way of deleting messages (/undo, /redo, message actions)
  // -------------------------------------------------------------------------

  /** Contents files had before a Claude Code revert changed them (null = didn't exist); /redo writes them back. */
  let snapshot = new Map                       ()

  function revertFile() {
    return store.sessionID ? path.join(stateDir, "reverts", `${store.sessionID}.json`) : undefined
  }

  function saveRevert() {
    const file = revertFile()
    if (!file) return
    try {
      if (!store.revert) {
        rmSync(file, { force: true })
        return
      }
      mkdirSync(path.dirname(file), { recursive: true })
      writeFileSync(file, JSON.stringify({ revert: store.revert, snapshot: Object.fromEntries(snapshot) }))
    } catch (error) {
      log("revert save error", error)
    }
  }

  /** A Claude Code tab reverted before Clanker-Code quit comes back reverted. */
  function loadRevert() {
    const file = revertFile()
    if (!file || !existsSync(file)) return
    try {
      const saved = JSON.parse(readFileSync(file, "utf8"))
      if (!store.messages.some((m) => m.id === saved.revert?.messageID)) return
      snapshot = new Map(Object.entries(saved.snapshot ?? {}))
      setStore("revert", saved.revert)
    } catch (error) {
      log("revert load error", error)
    }
  }

  function readOrNull(file        ) {
    try {
      return existsSync(file) ? readFileSync(file, "utf8") : null
    } catch {
      return null
    }
  }

  function restoreSnapshot() {
    for (const [file, content] of snapshot) {
      try {
        if (content === null) rmSync(file, { force: true })
        else {
          mkdirSync(path.dirname(file), { recursive: true })
          writeFileSync(file, content)
        }
      } catch (error) {
        log("restore error", file, error)
      }
    }
    snapshot = new Map()
  }

  function countChanges(before        , after        ) {
    let additions = 0
    let deletions = 0
    for (const change of diffLines(before, after)) {
      if (change.added) additions += change.count ?? 0
      else if (change.removed) deletions += change.count ?? 0
    }
    return { additions, deletions }
  }

  const fileDiff = (item     )             => ({
    file: relative(String(item?.file ?? item?.path ?? "")),
    additions: Number(item?.additions ?? 0),
    deletions: Number(item?.deletions ?? 0),
  })

  /** Revert to just before the prompt `messageID`: hide it and everything after, undo their file changes. */
  async function revert(messageID        ) {
    if (!store.messages.some((m) => m.type === "user" && m.id === messageID)) return false
    if (store.status === "running") await interrupt()
    if (store.dormant) await ensureStarted()
    if (store.engine && store.engine !== "opencode") {
      emit("toast", { message: `${harnessById(store.engine)?.name ?? store.engine} can't revert messages; fork or start a new session instead.`, variant: "warning" })
      return false
    }
    if (store.engine === "opencode") {
      if (!oc) return false
      const target = await opencodeMessageId(messageID)
      if (!target) return false
      try {
        const result = await opencodeApi(store.cwd, "POST", `/api/session/${oc.id}/revert/stage`, { messageID: target })
        setStore("revert", { messageID: target, files: (result?.files ?? []).map(fileDiff) })
        return true
      } catch (error) {
        log("opencode revert error", error)
        emit("toast", { message: `Revert failed: ${errorMessage(error)}`, variant: "error" })
        return false
      }
    }
    if (!current) return false
    // Claude Code can only continue from messages after the latest compaction (older ones were summarized).
    const at = store.messages.findIndex((m) => m.type === "user" && m.id === messageID)
    if (store.messages.slice(at).some(hasCompaction)) {
      emit("toast", { message: "Can't undo past a compaction: the conversation before it was summarized.", variant: "warning" })
      return false
    }
    // Moving the revert point: start again from the files as they were before any revert.
    restoreSnapshot()
    try {
      const dry = await current.q.rewindFiles(messageID, { dryRun: true })
      const files = (dry.filesChanged ?? []).map((file) => path.resolve(store.cwd, file))
      const before = new Map(files.map((file) => [file, readOrNull(file)]         ))
      if (dry.canRewind && files.length) await current.q.rewindFiles(messageID)
      snapshot = before
    } catch (error) {
      log("rewind error", error)
    }
    const files = [...snapshot].map(([file, before]) => ({ file: relative(file), ...countChanges(before ?? "", readOrNull(file) ?? "") }))
    setStore("revert", { messageID, files: files.filter((file) => file.additions || file.deletions) })
    saveRevert()
    return true
  }

  /** Bring back everything the revert hid, files included. */
  async function unrevert() {
    if (!store.revert) return
    if (store.engine === "opencode") {
      if (oc) await opencodeApi(store.cwd, "DELETE", `/api/session/${oc.id}/revert`).catch((error) => log("opencode unrevert error", error))
    } else restoreSnapshot()
    setStore("revert", undefined)
    saveRevert()
  }

  /** opencode's /redo: move the revert point to the next prompt; past the last one, undo the revert. */
  async function redo() {
    const point = store.revert?.messageID
    if (!point) return undefined
    const index = store.messages.findIndex((m) => m.id === point)
    const next = store.messages.slice(index + 1).find((m) => m.type === "user")
    if (next) await revert(next.id)
    else await unrevert()
    return { restored: !next }
  }

  /** /undo: revert the last prompt before the current revert point; returns its text for the prompt box. */
  async function undo() {
    const point = store.revert ? store.messages.findIndex((m) => m.id === store.revert .messageID) : store.messages.length
    const user = store.messages.slice(0, point < 0 ? store.messages.length : point).findLast((m)                   => m.type === "user")
    if (!user) return undefined
    if (!(await revert(user.id))) return undefined
    return { text: user.text }
  }

  /** Delete the reverted messages for good (opencode does this when the next prompt is sent). */
  async function commitRevert() {
    const point = store.revert?.messageID
    if (!point) return
    const index = store.messages.findIndex((m) => m.id === point)
    if (store.engine === "opencode" && oc)
      await opencodeApi(store.cwd, "POST", `/api/session/${oc.id}/revert/commit`).catch((error) => log("opencode commit error", error))
    const kept = index < 0 ? [...store.messages] : store.messages.slice(0, index)
    snapshot = new Map()
    batch(() => {
      setStore("revert", undefined)
      setStore("messages", kept)
    })
    saveRevert()
    recomputeDerived()
    if (store.engine === "opencode" || index < 0) return
    // Claude Code continues from the last reply before the deleted prompt (a fresh conversation if there is none).
    const before = kept.findLast((m)                        => m.type === "assistant" && !!m.sdkUuid)
    if (before && store.sessionID) await start({ resume: store.sessionID, resumeAt: before.sdkUuid })
    else {
      resetTranscript()
      await start({ sessionId: randomUUID() })
    }
  }

  function rename(title        ) {
    renameUsage(store.sessionID, title)
    setStore("title", title)
  }

  // -------------------------------------------------------------------------
  // Permissions & questions
  // -------------------------------------------------------------------------

  function requestPermission(
    toolName        ,
    input                         ,
    opts                                                                                            ,
  )                            {
    const access = accessFor(store)
    const mediaBlock=checkMediaTool(toolName,input)
    if (mediaBlock) return Promise.resolve({behavior:"deny",message:mediaBlock,toolUseID:opts.toolUseID})
    if (config.subagents === false && (isSubagentTool(toolName) || /^spawn[_ -]?agent$/i.test(toolName))) {
      return Promise.resolve({ behavior: "deny", message: "Subagents are disabled for this session.", toolUseID: opts.toolUseID })
    }
    if (!access.web && (/^(web_?fetch|web_?search|fetch|websearch)$/i.test(String(toolName)) || /^mcp__.+__(fetch|web_?search|browse|scrape|crawl)/i.test(String(toolName)))) {
      return Promise.resolve({ behavior: "deny", message: "The user has turned web access off for this harness.", toolUseID: opts.toolUseID })
    }
    if (toolName === "AskUserQuestion" && !access.askQuestions) {
      return Promise.resolve({
        behavior: "deny",
        message: "The user has turned off clarifying questions. Make a reasonable assumption and continue.",
        toolUseID: opts.toolUseID,
      })
    }
    if (!opts.requireApproval && !opts.suppressOnce && store.approvalOption?.currentValue !== "read-only" && store.mode !== "plan" && [...autoAllows.values()].some((check) => check(toolName, input))) {
      return Promise.resolve({ behavior: "allow", updatedInput: input, toolUseID: opts.toolUseID })
    }
    // "Allow everything" setting: approve every tool except the ones that need the user (questions, leaving plan mode).
    if (!opts.requireApproval && !opts.suppressOnce && access.autoAllow && store.approvalOption?.currentValue !== "read-only" && toolName !== "AskUserQuestion" && toolName !== "ExitPlanMode" && store.mode !== "plan") {
      return Promise.resolve({ behavior: "allow", updatedInput: input, toolUseID: opts.toolUseID })
    }
    return new Promise((resolve) => {
      const id = opts.toolUseID
      pending.set(id, resolve)
      opts.signal.addEventListener("abort", () => {
        if (!pending.has(id)) return
        pending.delete(id)
        setStore("permissions", (list) => list.filter((item) => item.id !== id))
        setStore("questions", (list) => list.filter((item) => item.id !== id))
        resolve({ behavior: "deny", message: "Aborted", toolUseID: id })
      })
      if (toolName === "AskUserQuestion") {
        setStore("questions", (list) => [
          ...list,
          { id, questions: (input.questions                                ) ?? [], input: input                        },
        ])
        emit("attention", { kind: "question" })
        return
      }
      setStore("permissions", (list) => [
        ...list,
        {
          id,
          tool: toolName,
          input: input                       ,
          title: opts.title,
          displayName: opts.displayName,
          description: opts.description,
          decisionReason: opts.decisionReason,
          blockedPath: opts.blockedPath,
          suggestions: opts.suggestions,
          defaultToNo: opts.defaultToNo,
          previewServer: opts.previewServer,
          suppressAlways: opts.suppressAlwaysAllowRule,
          suppressOnce: opts.suppressOnce,
          agentID: opts.agentID,
        },
      ])
      emit("attention", { kind: "permission" })
    })
  }

  /** Rules to remember when the user picks "Always allow" and Claude Code didn't suggest any. */
  function alwaysRules(request                   )                     {
    if (request.suggestions?.length) return request.suggestions
    const input = request.input
    let ruleContent
    if (request.tool === "Bash" && typeof input.command === "string") {
      const words = input.command.trim().split(/\s+/)
      ruleContent = words.length > 1 ? `${words[0]} ${words[1]}:*` : `${words[0]}:*`
    } else if (request.tool === "WebFetch" && typeof input.url === "string") {
      try {
        ruleContent = `domain:${new URL(input.url).hostname}`
      } catch {}
    }
    return [
      {
        type: "addRules",
        rules: [{ toolName: request.tool, ruleContent }],
        behavior: "allow",
        destination: "session",
      },
    ]
  }

  function replyPermission(
    id        ,
    decision                              ,
    options                                              = {},
  ) {
    const request = store.permissions.find((item) => item.id === id)
    const resolve = pending.get(id)
    pending.delete(id)
    setStore("permissions", (list) => list.filter((item) => item.id !== id))
    if (!resolve || !request) return
    emit("permission.replied", { id, decision })
    if (decision === "reject") {
      resolve({
        behavior: "deny",
        message: options.message ? `The user rejected this tool use and said: ${options.message}` : REJECT_MESSAGE,
        interrupt: !options.message,
        toolUseID: id,
      })
      return
    }
    const updates                     = []
    if (decision === "always") updates.push(...alwaysRules(request))
    if (options.mode) updates.push({ type: "setMode", mode: options.mode, destination: "session" })
    resolve({
      behavior: "allow",
      updatedInput: request.input,
      updatedPermissions: updates.length ? updates : undefined,
      toolUseID: id,
    })
    if (options.mode) setStore("mode", options.mode)
  }

  // MCP elicitation (a server asks for input mid tool call): queued for ElicitationPrompt, answered there.
  const elicitPending = new Map                                             ()
  function requestElicitation(request                    , signal             )                             {
    return new Promise((resolve) => {
      const id = randomUUID()
      elicitPending.set(id, resolve)
      setStore("elicitations", (list) => [...list, { id, request }])
      emit("elicitation", { id })
      signal.addEventListener("abort", () => replyElicitation(id, { action: "cancel" }), { once: true })
    })
  }
  function replyElicitation(id        , result                   ) {
    const resolve = elicitPending.get(id)
    elicitPending.delete(id)
    setStore("elicitations", (list) => list.filter((item) => item.id !== id))
    resolve?.(result)
  }
  function cancelElicitations() {
    for (const id of [...elicitPending.keys()]) replyElicitation(id, { action: "cancel" })
  }

  function replyQuestion(id        , answers                                    ) {
    const request = store.questions.find((item) => item.id === id)
    const resolve = pending.get(id)
    pending.delete(id)
    setStore("questions", (list) => list.filter((item) => item.id !== id))
    if (!resolve || !request) return
    emit("question.replied", { id })
    if (!answers) {
      resolve({ behavior: "deny", message: "The user dismissed the questions without answering.", toolUseID: id })
      return
    }
    resolve({ behavior: "allow", updatedInput: { ...request.input, answers }, toolUseID: id })
  }

  // -------------------------------------------------------------------------
  // Message handling
  // -------------------------------------------------------------------------

  function lastTurn()                               {
    const last = store.messages.findLast((m) => (m.type === "assistant" && !m.localSpeech) || (m.type === "user" && !(m.queued || m.unsent || m.followup === "steered")))
    return last?.type === "assistant" ? last : undefined
  }

  function ensureTurn(delivered) {
    const existing = lastTurn()
    // Replayed turns have an end, even if unknown (zero). A held message
    // released after restore needs a new turn and must clear its queued flag.
    if (existing && existing.end === undefined) return existing
    // The level this conversation runs on stays its own from here on.
    rememberSessionEffort(store.sessionID, store.effort)
    const last = store.messages.findLast((m) => (m.type === "user" && !m.unsent && (!m.queued || delivered?.has(m.id))) || m.type === "assistant")
    const user = last?.type === "user" ? last : undefined
    const turn                   = {
      type: "assistant",
      id: randomUUID(),
      parts: [],
      agent: currentAgent().id,
      model: store.modelId ?? store.model,
      effort: store.effort,
      // Measure from the prompt being sent (or dequeued), like opencode's turn duration.
      start: user?.time && !user.queued ? Math.min(user.time, Date.now()) : Date.now(),
    }
    if (!store.elapsedOpen) setStore("elapsedOpen", { at: turn.start, provider: timingProvider(turn.model) })
    batch(() => {
      // Unsolicited ACP updates cannot acknowledge queued user messages.
      setStore("messages", (m) => m.type === "user" && !!m.queued && (delivered ? delivered.has(m.id) : !store.engine && !ocQueue.some(item=>item.id===m.id)), produce((m     ) => {
        m.queued = false
        m.solo = false
        m.time = Date.now()
      }))
      // Keep later queued messages below the reply that precedes them. This
      // also preserves the transcript order when several FIFO turns finish.
      setStore("messages", (list) => {
        if (!delivered && !ocQueue.length) return [...list, turn]
        const waiting = list.filter(m => m.type === "user" && m.queued)
        if (!waiting.length) return [...list, turn]
        return [...list.filter(m => m.type !== "user" || !m.queued), turn, ...waiting]
      })
    })
    return turn
  }

  function updateTurn(fn) {
    if (replaying) {
      replaying.update(() => ({
        type: "assistant", id: randomUUID(), parts: [], agent: currentAgent().id,
        model: store.modelId ?? store.model, effort: store.effort, start: 0,
      }), fn)
      return
    }
    const turn = ensureTurn()
    const index = store.messages.findLastIndex(m => m.id === turn.id)
    if (index >= 0) setStore("messages", index, produce(fn))
  }

  // Tool output often arrives in many chunks. Validate the last location
  // on every hit because queues, rewind and handover can move messages.
  let recentTool
  function findTool(id) {
    if (recentTool && recentTool.id === id) {
      const part = store.messages[recentTool.row]?.parts?.[recentTool.index]
      if (part?.type === "tool" && part.id === id) return recentTool
    }
    for (let row = store.messages.length - 1; row >= 0; row--) {
      const message = store.messages[row]
      if (message.type !== "assistant") continue
      const index = message.parts.findLastIndex(part => part.type === "tool" && part.id === id)
      if (index >= 0) return recentTool = { id, row, index }
    }
  }

  function findToolPart(id) {
    if (replaying) return replaying.tools.get(id)
    const found = findTool(id)
    if (found) return store.messages[found.row].parts[found.index]
  }

  function updateTool(id, fn) {
    if (replaying) {
      const part = replaying.tools.get(id)
      if (part) fn(part)
      return !!part
    }
    const found = findTool(id)
    if (!found) return false
    setStore("messages", found.row, "parts", found.index, produce(fn))
    return true
  }

  const indexedViews = new Map()
  function refreshIndexedChild(id = store.child) {
    if (!id?.startsWith("acp:") || store.engine !== "codex" || (!indexedViews.has(id) && store.children[id]?.length)) return
    const row = indexedChildren(store).find(child => codexChildKey(child.id) === codexChildKey(id))
    if (!row) return
    const stamp = [row.revision, row.running, row.failed, row.model, row.variant].join("/")
    if (indexedViews.get(id) === stamp && store.children[id]?.length) return
    indexedViews.set(id, stamp)
    const saved = workerTranscript(row)
    setStore("children", id, reconcile(saved))
    if (!findToolPart(id)) setStore("logParts", id, {
      type: "tool", name: "Agent", id, input: { subagent_type: row.agent_role || "Codex", description: row.agent_nickname },
      workerSettings: workerSettings(row),
      status: row.running ? "running" : row.failed ? "error" : "completed", childTitle: row.activity,
      start: row.start, end: row.end, children: row.tools,
      output: saved.length || row.running ? undefined : "No local transcript available.",
    })
  }

  /** Open a subagent in this tab's subagent view; one whose conversation isn't in memory comes from its saved log. */
  function openSubagent(id) {
    if (id) refreshIndexedChild(id)
    if (id && !id.startsWith("acp:") && !store.children[id]?.length && store.sessionID) {
      const log = subagentLogs(store.cwd, store.sessionID).find((item) => item.toolUseId === id)
      if (log) return showSubagentLog(log)
    }
    batch(() => {
      setStore("child", id)
      if (id) setStore("view", "session")
    })
  }

  /** Show a subagent's saved log in this tab's subagent view (it replaces a live view only once that has ended). */
  function showSubagentLog(log) {
    const key = log.toolUseId ?? `agent:${log.agentId}`
    const live = Object.values(store.tasks ?? {}).some((task) => task.toolUseId === key)
    if (!live || !store.children[key]?.length) {
      const entries = []
      try {
        for (const line of readFileSync(log.file, "utf8").split("\n")) {
          if (!line.trim()) continue
          try {
            const entry = JSON.parse(line)
            if (entry.type === "user" || entry.type === "assistant") entries.push(entry)
          } catch {}
        }
      } catch (error) {
        pushNotice(`Could not read the subagent log: ${errorMessage(error)}`, "warning")
        return
      }
      setStore("children", key, convertHistory(entries))
    }
    if (!live) updateTool(key, part => { part.workerSettings = mergeWorkerSettings(part.workerSettings, workerSettings(log)) })
    // A stand-in for the subagent's tool row when the conversation no longer has it (compacted, or older).
    if (!findToolPart(key))
      setStore("logParts", key, {
        type: "tool",
        id: key,
        name: "Agent",
        input: { description: log.description, subagent_type: log.type },
        workerSettings: workerSettings(log),
        status: log.finished ? "completed" : "running",
        children: log.tools,
        start: log.start,
        end: log.end,
      })
    batch(() => {
      setStore("child", key)
      setStore("view", "session")
    })
  }

  function finishTurn(info                     = {}) {
    setStore("codexStream", undefined)
    if (oc?.harness !== CLANKER_ENGINE) void readSessionSpend()
    const atEnd = generation
    clearTimeout(pendingHistory?.timer)
    const timer = setTimeout(() => {
      pendingHistory = undefined
      if (atEnd === generation && !disposed && (current || oc)) {
        saveHistory()
        if (oc?.harness === CLANKER_ENGINE) void readSessionSpend()
      }
    }, 0)
    pendingHistory = { id: store.sessionID, timer }
    thinkingEnds()
    endMainElapsed(info.elapsedMs)
    saveThinking()
    const turn = lastTurn()
    const finishedPrompt = turn && turn.end === undefined && !turn.interrupted && !info.error
    batch(() => {
      if (turn && turn.end === undefined) {
        setStore(
          "messages",
          (m) => m.id === turn.id,
          produce((m     ) => {
            m.end = Date.now()
            if (info.error) m.error = info.error
            m.retry = undefined
            for (const part of m.parts) {
              if (part.type === "reasoning" && part.end === undefined) part.end = Date.now()
              if (part.type === "text") part.done = true
              if (part.type === "tool" && (part.status === "pending" || part.status === "running") && !part.background) {
                part.status = "error"
                part.error = m.interrupted ? "Interrupted" : "Tool execution was not completed"
              }
            }
          }),
        )
      } else if (info.error) {
        setStore("messages", (list) => [
          ...list,
          { type: "notice", id: randomUUID(), text: info.error , variant: "error" }                        ,
        ])
      }
      const queued = store.engine ? ocQueue.length > 0 : store.messages.some((m) => m.type === "user" && m.queued)
      setStore("status", queued ? "running" : "idle")
    })
    if (finishedPrompt) emit("prompt.completed", { id:turn.id })
    if (store.status === "idle") {
      emit("idle", { error: info.error })
      emit("status", { status: "idle" })
      const nextReady = unsent.find(item => !item.followup)?.extra
      if (!info.error && (nextReady?.mcpScopes?.length || nextReady?.github)) {
        queueMicrotask(() => { if (!disposed && atEnd === generation && store.status === "idle") flushUnsent() })
      }
      if (restartAfterTurn || (oc || current)?.mcpScopes?.length || (oc || current)?.github) {
        restartAfterTurn = false
        void restart()
        return
      }
    }
    void refreshContext(!info.error && !turn?.interrupted)
    void refreshUsage()
  }

  async function refreshContext(allowCompaction = false) {
    const source = current
    if (!source || store.engine) return
    try {
      const usage = await source.q.getContextUsage()
      if (source !== current || !usage?.totalTokens) return
      setStore("context", { estimated: false, tokens: usage.totalTokens, percent: Math.round(usage.percentage), max: usage.maxTokens })
    } catch (error) {
      log("context error", error)
      return
    }
    if (allowCompaction) maybeCompact()
  }

  // ACP does not have a general runtime context-size command. For Codex
  // request the window on its next safe thread resume. Other adapters get
  // a local warning only, never a synthetic message sent to the model.
  let contextWarned = false
  function checkContextWarning() {
    if (!store.engine || store.engine === "codex") return
    const limit = effectiveLimit("warning", limitChoice(store.model, store.sessionID).value, store.context?.max)
    if (!limit || !(store.context?.tokens >= limit)) {
      contextWarned = false
      return
    }
    if (!contextWarned) {
      contextWarned = true
      pushNotice(`Context reached ${formatLimit(limit)} tokens. The harness manages compaction.`, "warning")
    }
  }

  function refreshContextLimit() {
    contextWarned = false
    if (store.engine !== "codex") return checkContextWarning()
    if (!oc || !store.ready) return
    const max = modelMeta(store.model).context
    const requested = effectiveLimit("window", limitChoice(store.model, store.sessionID).value, max)
    setStore("pendingContextWindow", max && requested !== oc.contextWindow ? requested : undefined)
  }

  function applyPendingWindow() {
    if (!store.pendingContextWindow || !oc || disposed || !store.ready || store.engine !== "codex") return
    if (api.updateBlocker() || indexedChildren(store).some((row) => row.running)) return
    refreshContextLimit()
    if (!store.pendingContextWindow) return
    // Let a new or resumed thread take the setting. No prompt or /compact.
    void start({ resume: store.sessionID }).catch((error) => log("context window", error))
  }

  /** Claude Code: compact after an ordinary turn at the requested threshold. */
  let compactRequested = false
  let compactFailed = false
  function maybeCompact() {
    if (store.engine || oc) return
    const selected = limitChoice(store.model, store.sessionID).value
    const limit = effectiveLimit("compact", selected, store.context?.max)
    if (!limit) return
    const tokens = store.context?.tokens ?? 0
    if (tokens < limit) {
      compactRequested = false
      return
    }
    if (compactRequested || store.status !== "idle" || store.compacting || !current) return
    if (store.pause || store.resumeAt || store.authRequired || store.fatal || unsent.length || Object.keys(store.tasks).length) return
    compactRequested = true
    pushNotice(`Context passed ${formatLimit(limit)} tokens · compacting (${selected ? "context limit" : "small sessions"})`, "info")
    send("/compact")
  }

  function handle(message            ) {
    switch (message.type) {
      // Claude Code's /goal: the condition it keeps working toward (null once met or cleared).
      case "active_goal":
        setStore("goal", message.value ?? undefined)
        return
      case "system":
        return handleSystem(message       )
      case "stream_event":
        if (message.parent_tool_use_id) return childStream(message.parent_tool_use_id, message.event)
        return handleStream(message.event       )
      case "assistant":
        lastWork = Date.now()
        return handleAssistant(message)
      case "user":
        return handleUser(message       )
      case "result":
        return handleResult(message)
      case "tool_progress":
        updateTool(message.tool_use_id, (part) => {
          part.elapsed = message.elapsed_time_seconds
          if (part.status === "pending") part.status = "running"
        })
        return
      case "prompt_suggestion":
        setStore("suggestion", message.suggestion)
        return
      case "rate_limit_event"       : {
        if (splitModel(store.model)) return
        lastWork = Date.now()
        const info = (message       ).rate_limit_info
        if (!info) return
        const resetsAt = info.resetsAt ? info.resetsAt * (info.resetsAt < 1e12 ? 1000 : 1) : undefined
        if (info.status === "rejected" && !info.isUsingOverage) {
          limitResetsAt = resetsAt
          // The Fable limit (a share of the weekly one) is its own window: the other meters are untouched.
          if (isFableLimit(info.rateLimitType)) {
            fableRefused = true
            return markFableHit(resetsAt)
          }
          const hit = markLimitHit(info.rateLimitType, resetsAt)
          // Keep the named per-model window separate for auto-resume.
          limitWindow = windowKey(info.rateLimitType) ? hit : info.rateLimitType || undefined
          return
        }
        const key = windowKey(info.rateLimitType)
        if (key && typeof info.utilization === "number") {
          // Fractional provider readings can correct an earlier estimate or rounded header.
          const value = percent(info.utilization)
          const current = limits[key                       ]
          // A different reset date is a new window (after a reset): take it even though it reads lower.
          const moved = !!resetsAt && !!current?.resetsAt && Math.abs(resetsAt - current.resetsAt) > 60_000
          const precise = Math.abs(value - Math.round(value)) > 1e-8
          if (!current || current.hit || moved || precise || value >= current.utilization || !planExact) {
            // The window object is replaced, not merged: a new (lower) window must not keep the old one's `hit`.
            setLimits(key                       , reconcile(keepHit(current, { utilization: value, observedAt: Date.now(), resetsAt: resetsAt ?? current?.resetsAt })))
            shareLimits()
          }
          setLimits("available", true)
        }
        if (releasePlan && planExact) void pollPlanUsage()
        return
      }
      default:
        return
    }
  }

  function handleSystem(message     ) {
    if (message.session_id && message.session_id !== store.sessionID) {
      setStore("sessionID", message.session_id)
      rememberSessionModel(message.session_id, store.model)
    }
    switch (message.subtype) {
      case "init":
        batch(() => {
          setStore("modelId", message.model)
          setStore("mode", message.permissionMode)
          setStore("version", message.claude_code_version)
          if (message.output_style) setStore("outputStyle", message.output_style)
          // Provider models' variants are Clanker-Code's own (applied by its proxy), not Claude Code's effort.
          // A session with its own level keeps it (Claude Code would report its global setting for "default").
          const ownLevel = store.sessionID ? config.sessionEffort?.[store.sessionID] : undefined
          if (message.effort !== undefined && message.effort !== null && !splitModel(store.model) && ownLevel === undefined) setStore("effort", message.effort)
          if (message.fast_mode_state) setStore("fast", message.fast_mode_state === "on" || message.fast_mode_state === "enabled")
          setStore("skills", reconcile(message.skills ?? []))
          setStore("plugins", reconcile(message.plugins ?? []))
          // Plugins that did not load (Claude Code 2.1.323 reports them to hosts): say so once per start.
          const pluginErrors = JSON.stringify(message.plugin_errors ?? [])
          if (message.plugin_errors?.length && current && current.pluginErrors !== pluginErrors && (current.pluginErrors = pluginErrors))
            pushNotice(`Plugins that did not load: ${message.plugin_errors.map((item) => `${item.plugin} (${item.message || item.type})`).join("; ")}`, "warning")
          showMcp(mcpRows(store.mcp.filter(row => row.managed), message.mcp_servers))
        })
        void refreshMcp()
        return
      case "status":
        batch(() => {
          setStore("compacting", message.status === "compacting")
          if (message.permissionMode) setStore("mode", message.permissionMode)
        })
        if (message.compact_result === "failed") {
          compactRequested = compactFailed = true
          pushNotice(`Compaction failed${message.compact_error ? `: ${message.compact_error}` : ""}`, "error")
        }
        return
      case "session_writes_lost":
        // Claude Code could not save (the disk or its quota is full): say so, the chat on screen is all there is.
        pushNotice(
          `Claude Code could not save ${(message.lost ?? []).map((item) => (item === "transcript" ? "this conversation" : "its settings")).join(" and ") || "to disk"}: the disk ${message.error_code === "EDQUOT" ? "quota" : ""} is full. Free some space; what is on screen is not lost until you close the tab.`,
          "error",
        )
        return
      case "compact_boundary": {
        resetMemoryContext(api)
        compactFailed = false
        compactRequested = true
        markCompacted(compactionNotice(message.uuid, message.compact_metadata ?? message.compactMetadata))
        setStore("compacting", false)
        // A compaction records the system prompt again, from this process's instructions.
        rememberPromptParts(store.sessionID, startedParts)
        liveParts = startedParts
        profileDirty = true
        emit("compacted")
        return
      }
      case "local_command_output":
        pushNotice(stripAnsi(message.content ?? ""), "command", true)
        return
      case "informational":
        pushNotice(message.content ?? "", message.level === "warning" ? "warning" : "info")
        return
      case "api_retry": {
        // SDK 0.3.348: unattended retry mode (CLAUDE_CODE_RETRY_WATCHDOG) waits for a usage limit to reset.
        const wait = message.usage_limit
        const until = wait?.resets_at ? wait.resets_at * (wait.resets_at < 1e12 ? 1000 : 1) : undefined
        if (until && !splitModel(store.model) && !isFableLimit(wait.rate_limit_type)) markLimitHit(wait.rate_limit_type, until)
        updateTurn((turn) => {
          turn.retry = {
            attempt: message.attempt,
            max: message.max_retries,
            delay: message.retry_delay_ms,
            error: until
              ? `Usage limit reached · waiting for the reset at ${new Date(until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
              : String(message.error ?? message.error_status ?? "error"),
          }
        })
        return
      }
      case "task_started":
        if (message.tool_use_id && (message.subagent_type || /agent/i.test(message.task_type ?? "")))
          startWorkerElapsed(message.tool_use_id, workerSettings(message).model)
        setStore("tasks", message.task_id, {
          description: message.description,
          type: message.subagent_type ?? message.task_type,
          worker: !!message.subagent_type || /agent/i.test(message.task_type ?? ""),
          ...workerSettings(message),
          background: message.is_backgrounded,
          toolUseId: message.tool_use_id,
          start: Date.now(),
        })
        if (message.tool_use_id) {
          const settings = workerSettings(message)
          if (message.is_backgrounded || settings.model || settings.variant) updateTool(message.tool_use_id, part => {
            if (message.is_backgrounded) {
              part.background = true
              part.wasBackground = true
            }
            if (isSubagentTool(part.name) && (settings.model || settings.variant))
              part.workerSettings = mergeWorkerSettings(part.workerSettings, settings)
          })
        }
        return
      case "task_progress":
        if (message.tool_use_id && message.summary)
          updateTool(message.tool_use_id, (part) => {
            part.childTitle = message.summary
          })
        return
      case "task_notification":
        if (message.reason !== "unfinished_at_resume") {
          const worker = message.tool_use_id ?? store.tasks[message.task_id]?.toolUseId
          if (worker) endWorkerTiming(worker)
        }
        setStore(
          "tasks",
          produce((tasks     ) => {
            delete tasks[message.task_id]
          }),
        )
        if (message.tool_use_id)
          updateTool(message.tool_use_id, (part) => {
            if (part.background) {
              part.status = message.status === "completed" ? "completed" : "error"
              part.taskSummary = message.summary
              part.end = Date.now()
              part.background = false
            }
          })
        // SDK 0.3.337: a resumed process closes tasks an earlier one left unfinished ("failed" or "stopped"): not a
        // new failure, so no warning on every resume.
        if (message.status && message.status !== "completed" && message.status !== "stopped" && message.reason !== "unfinished_at_resume") pushNotice(shortFailure(message.summary ?? "A background task failed"), "warning")
        return
      case "notification":
        emit("toast", { message: message.text, variant: message.priority === "high" ? "warning" : "info" })
        return
      case "permission_denied":
        updateTool(message.tool_use_id, (part) => {
          part.denied = true
        })
        return
      case "ui_toast":
        if (modsShows("toasts")) emit("toast", { message: `${message.plugin}: ${message.text}`, variant: "info", duration: message.timeout_ms })
        return
      case "ui_status":
        setStore("mods", "status", produce((status                        ) => {
          if (message.text === null || message.text === undefined || message.text === "") delete status[message.plugin]
          else status[message.plugin] = String(message.text)
        }))
        return
      case "ui_log":
        if (modsShows("logs")) pushNotice(`${message.plugin}: ${message.text}`, "info")
        return
      case "ui_panes":
        batch(() => {
          setStore("mods", "panes", reconcile(message.panes ?? []))
          setStore("mods", "shown", message.shown_id ?? null)
        })
        return
      case "ui_invalidate":
        setStore("mods", "version", (value) => value + 1)
        return
      case "commands_changed":
        current?.q
          .supportedCommands()
          .then((commands) => setStore("commands", reconcile(commands)))
          .catch(() => {})
        return
      default:
        return
    }
  }

  function markCompacted(notice) {
    if (memoryActive()) compactMemories(api,notice.id)
    const turn = lastTurn()
    if (turn && turn.end === undefined) {
      thinkingEnds()
      updateTurn(m => appendCompaction(m, notice, Date.now()))
    } else {
      setStore("messages", messages => insertCompaction(messages, notice))
    }
    setStore("activityRevision", value => (value ?? 0) + 1)
  }

  function pushNotice(text        , variant                          , markdown = false) {
    if (!text.trim()) return
    // A limit refusal said again (a background subagent reporting in) since the user last wrote: once is enough.
    if (isLimitError(text) && limitShownSince(store.messages)) return
    setStore("messages", (list) => [...list, { type: "notice", id: randomUUID(), text, variant, markdown }])
  }

  // Live context while a reply streams: the request's input tokens (message_start) plus an estimate of the
  // output so far (~4 characters a token). The exact numbers replace it when the step ends.
  let liveBase = 0
  let liveInput = 0
  let liveOutput = 0
  let liveShown = 0

  // Live spend, counted like the tokens: every API reply of this session so far (the main agent's as it streams,
  // each subagent's, background ones read from their transcripts) priced per model from the catalog. Claude Code's
  // own total (the result's total_cost_usd, subagents included) replaces the estimate at the end of every turn.
  const spend = new Map()
  const counted = new Set()
  let spendShown = 0
  let spendTimer
  function resetSpend() {
    spend.clear()
    counted.clear()
    setStore("ledger", undefined)
    setStore("pendingUsage", [])
    setStore("liveCost", 0)
    setStore("livePlanCost", 0)
    setStore("liveSubCost", 0)
    setStore("subCost", 0)
    setStore("historyCost", 0)
    setStore("historySubCost", 0)
  }
  function priceOf(model, sub) {
    if (sub) {
      const value = String(model ?? "").split("#")[0]
      return modelMeta(value || store.model).price
    }
    return modelMeta(store.model, model && model !== "<synthetic>" ? model : undefined).price
  }
  function noteSpend(id, model, usage, sub = false) {
    if (!id || !usage || counted.has(id)) return
    const before = spend.get(id)
    const merged = { ...(before?.usage ?? {}) }
    for (const [key, value] of Object.entries(usage)) if (typeof value === "number") merged[key] = value
    const price = priceOf(model ?? before?.model, sub)
    const cost = price
      ? ((merged.input_tokens ?? 0) * price.input +
          (merged.output_tokens ?? 0) * price.output +
          (merged.cache_read_input_tokens ?? 0) * (price.cacheRead ?? price.input * 0.1) +
          (merged.cache_creation_input_tokens ?? 0) * (price.cacheWrite ?? price.input * 1.25)) /
        1e6
      : 0
    // Claude models count toward the plan; provider models (a provider tab, routed subagents) don't.
    const plan = !splitModel(sub ? String(model ?? before?.model ?? "").split("#")[0] : store.model)
    const source = sub ? String(model ?? before?.model ?? store.model).split("#")[0] : store.model
    spend.set(id, { usage: merged, model: model ?? before?.model, provider: providerKey(undefined, source), cost, priced: !!price, sub, plan })
    showSpend()
  }
  function showSpend(force = false) {
    // At most a few updates a second.
    if (!force && Date.now() - spendShown < 300) {
      clearTimeout(spendTimer)
      spendTimer = setTimeout(() => showSpend(true), 320)
      return
    }
    spendShown = Date.now()
    let all = 0
    let sub = 0
    let plan = 0
    for (const item of spend.values()) {
      all += item.cost
      if (item.sub) sub += item.cost
      if (item.plan) plan += item.cost
    }
    batch(() => {
      // Copy only the live usage counters. The durable ledger deduplicates
      // these by Claude message id as the matching transcript lines arrive.
      setStore("pendingUsage", [...spend].map(([id, item]) => ({
        id, provider: item.provider, model: item.model, sub: item.sub,
        cost: item.cost, priced: item.priced, usage: { ...item.usage },
      })))
      setStore("liveCost", all)
      setStore("liveSubCost", sub)
      setStore("livePlanCost", plan)
    })
  }
  /** A turn's result arrived: its total includes everything seen so far, so the estimates are settled. */
  function settleSpend() {
    let sub = 0
    let plan = 0
    for (const [id, item] of spend) {
      if (item.sub) sub += item.cost
      if (item.plan) plan += item.cost
      counted.add(id)
    }
    spend.clear()
    batch(() => {
      setStore("pendingUsage", [])
      setStore("subCost", (value) => value + sub)
      setStore("liveCost", 0)
      setStore("liveSubCost", 0)
      setStore("livePlanCost", 0)
    })
  }
  // Subagents' replies as they stream (foreground ones; background ones come from their transcripts below).
  const childStreams = new Map()
  // Messages whose thinking time the stream already counted: their transcript entries don't count it again.
  const streamedMessages = new Set()
  function childStream(parent, event) {
    if (event?.type === "message_start") {
      const id = event.message?.id
      if (!id) return
      observeWorker(parent, event.message)
      startWorkerElapsed(parent, event.message.model)
      childStreams.set(parent, { id, model: event.message.model, chars: 0 })
      streamedMessages.add(id)
      noteSpend(id, event.message.model, event.message.usage, true)
      return
    }
    const now = childStreams.get(parent)
    if (!now) return
    if (event.type === "content_block_start" && /thinking/.test(event.content_block?.type ?? "")) {
      subThinking.set(`${parent}:${event.index}`, { at: Date.now(), provider: timingProvider(now.model, true) })
      showSubThinking()
      return
    }
    if (event.type === "content_block_stop" && subThinking.has(`${parent}:${event.index}`)) {
      endWorkerThinking(`${parent}:${event.index}`)
      return
    }
    if (event.type === "content_block_delta") {
      const delta = event.delta ?? {}
      now.chars += (delta.text?.length ?? 0) + (delta.thinking?.length ?? 0) + (delta.partial_json?.length ?? 0)
      noteSpend(now.id, now.model, { output_tokens: Math.round(now.chars / 4) }, true)
    } else if (event.type === "message_delta" && event.usage) noteSpend(now.id, now.model, event.usage, true)
    else if (event.type === "message_stop") {
      childStreams.delete(parent)
      // A block left open (an interrupted subagent) ends with its message.
      for (const key of subThinking.keys()) if (key.startsWith(`${parent}:`)) endWorkerThinking(key)
    }
  }

  // Thinking time, live (sidebar → Context): the main agent's blocks and, apart, the subagents' (those that stream;
  // background subagents don't). Kept per session in the config, so it survives restarts.
  const subThinking = new Map()
  const workerElapsed = new Map()
  function timingProvider(model, worker = false) {
    if (store.engine === "codex") return ":codex"
    if (model && (model === store.modelId || model === store.model) || !model && !worker)
      return providerKey(store.engine, store.model)
    if (typeof model === "string" && (model.includes("/") || model.startsWith("["))) return providerKey(store.engine, model)
    if (!store.engine && !splitModel(store.model)) return "anthropic"
    return worker ? "unattributed" : providerKey(store.engine, store.model)
  }
  function noteTimed(field, provider, role, ms, estimated) {
    if (!Number.isFinite(ms) || ms < 0) return
    const key = provider ?? "unattributed"
    batch(() => {
      if (field === "thinkingByProvider") setStore(role === "main" ? "thinkingMs" : "subThinkingMs", value => value + ms)
      setStore(field, key, prior => ({
        ...prior, [role]: (prior?.[role] ?? 0) + ms, ...(estimated ? { [role + "Estimated"]: true } : {}),
      }))
    })
  }
  function noteThinking(provider, role, ms, estimated = true) {
    noteTimed("thinkingByProvider", provider, role, ms, estimated)
  }
  function startWorkerElapsed(key, model) {
    if (!key || workerElapsed.has(key)) return
    workerElapsed.set(key, { at: Date.now(), provider: timingProvider(model, true) })
    setStore("workerElapsedOpen", [...workerElapsed.values()])
  }
  function endWorkerTiming(key) {
    for (const id of subThinking.keys()) if (id === key || id.startsWith(`${key}:`)) endWorkerThinking(id)
    const active = workerElapsed.get(key)
    if (!active) return
    workerElapsed.delete(key)
    noteTimed("elapsedByProvider", active.provider, "sub", Math.max(0, Date.now() - active.at), true)
    setStore("workerElapsedOpen", [...workerElapsed.values()])
    if (store.status === "idle") saveThinking()
  }
  function endMainElapsed(duration) {
    const active = store.elapsedOpen
    if (!active) return
    const reported = Number.isFinite(duration) && duration >= 0
    noteTimed("elapsedByProvider", active.provider, "main", reported ? duration : Math.max(0, Date.now() - active.at), !reported)
    setStore("elapsedOpen", undefined)
  }
  function closeTiming() {
    thinkingEnds()
    endMainElapsed()
    for (const key of workerElapsed.keys()) endWorkerTiming(key)
    for (const key of subThinking.keys()) endWorkerThinking(key)
    saveThinking()
  }
  function showSubThinking() {
    const entries = [...subThinking.values()]
    batch(() => {
      setStore("subThinkingOpen", entries.map(item => item.at))
      setStore("subThinkingProviders", entries.map(item => item.provider))
    })
  }
  function thinkingStarts(model) {
    if (store.thinkingSince === undefined) batch(() => {
      setStore("thinkingProvider", timingProvider(model))
      setStore("thinkingSince", Date.now())
    })
  }
  function thinkingEnds() {
    const since = store.thinkingSince
    if (since === undefined) return
    batch(() => {
      noteThinking(store.thinkingProvider, "main", Date.now() - since)
      setStore("thinkingSince", undefined)
      setStore("thinkingProvider", undefined)
    })
  }
  let thinkingSaved = ""
  function saveThinking() {
    const id = store.sessionID
    if (!id || (!Object.keys(store.thinkingByProvider).length && !Object.keys(store.elapsedByProvider).length)) return
    const value = { version: 2, main: Math.round(store.thinkingMs), sub: Math.round(store.subThinkingMs),
      providers: store.thinkingByProvider, elapsed: store.elapsedByProvider, legacy: store.timingLegacy }
    const text = JSON.stringify(value)
    if (text === thinkingSaved) return
    thinkingSaved = text
    const all = { ...(config.sessionThinking ?? {}), [id]: JSON.parse(text) }
    const keys = Object.keys(all)
    for (const old of keys.slice(0, Math.max(0, keys.length - 300))) delete all[old]
    config.sessionThinking = all
    saveConfig()
  }
  function loadThinking() {
    const saved = store.sessionID ? config.sessionThinking?.[store.sessionID] : undefined
    thinkingSaved = saved ? JSON.stringify(saved) : ""
    batch(() => {
      subThinking.clear()
      showSubThinking()
      workerElapsed.clear()
      setStore("workerElapsedOpen", [])
      setStore("elapsedOpen", undefined)
      setStore("elapsedByProvider", reconcile(structuredClone(saved?.elapsed ?? {})))
      setStore("timingLegacy", !!saved && (saved.version !== 2 || !!saved.legacy))
      const history = store.sessionID ? [...new Set(sessionChain(store.sessionID))] : []
      setStore("timingHistory", history.filter(id => id !== store.sessionID && config.sessionThinking?.[id]).map(id => {
        const row = structuredClone(config.sessionThinking[id])
        return { ...row, id, legacy: row.version !== 2 || !!row.legacy }
      }))
      setStore("thinkingProvider", undefined)
      setStore("thinkingByProvider", reconcile(structuredClone(saved?.providers ?? {})))
      setStore("thinkingMs", saved?.main ?? 0)
      setStore("subThinkingMs", saved?.sub ?? 0)
      setStore("thinkingSince", undefined)
    })
  }
  // Subagents' own transcripts (<project>/<session>/subagents/*.jsonl): read as they grow, while anything runs.
  const subagentRead = new Map()
  const subagentLastAt = new Map()
  let readingSubagents = false
  async function readSubagentSpend(liveUsage = true) {
    const id = store.sessionID
    const gen = generation
    const resultCost = store.lastResultCost
    const turn = lastTurn()?.id
    if (!id || splitModel(store.model) || readingSubagents) return
    readingSubagents = true
    const dir = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude"), "projects", store.cwd.replace(/[^a-zA-Z0-9]/g, "-"), id, "subagents")
    const valid = () => gen === generation && store.sessionID === id && !disposed
    try {
      const files = await readdirAsync(dir).catch(() => [])
      for (const name of files) {
        if (!valid()) return
        if (!name.endsWith(".jsonl")) continue
        const file = path.join(dir, name)
        try {
          const { size } = await statAsync(file)
          const from = subagentRead.get(file) ?? 0
          if (size <= from) continue
          // The shared transcript reader yields between chunks and retains
          // only timing and usage fields, never worker messages or tool data.
          const { offset, rows } = await portableRead(file, from, size, false, (bytes, out) => {
            if (bytes.length > 256 * 1024) return // Durable usage has its own reader.
            try {
              const entry = JSON.parse(bytes.toString("utf8"))
              const assistant = entry.type === "assistant" ? entry.message : undefined
              const time = Date.parse(entry.timestamp)
              if (!Number.isFinite(time) && !assistant?.usage) return
              out.push({ time, uuid: entry.uuid, parent: entry.parentUuid, id: assistant?.id,
                model: assistant?.model, usage: assistant?.usage,
                thinking: assistant?.content?.some?.(block => /thinking/.test(block?.type ?? "")) })
            } catch {}
          })
          if (!valid()) return
          subagentRead.set(file, offset)
          let before = subagentLastAt.get(file)
          const creditUsage = liveUsage && store.status === "running" && store.lastResultCost === resultCost && lastTurn()?.id === turn
          for (const entry of rows) {
            if (creditUsage && entry.id && entry.usage)
              noteSpend(entry.id, entry.model, entry.usage, true)
            // A linked neighboring event bounds the observed gap. Long gaps
            // may include scheduling or idle time and are left unavailable.
            const gap = entry.time - before?.time
            if (entry.thinking && entry.id && !streamedMessages.has(entry.id) && entry.parent &&
                entry.parent === before?.uuid && gap > 0 && gap <= 60_000)
              noteThinking(timingProvider(entry.model, true), "sub", gap, true)
            if (Number.isFinite(entry.time)) before = entry
          }
          subagentLastAt.set(file, before)
        } catch {}
      }
      if (valid()) saveThinking()
    } finally { readingSubagents = false }
  }
  /** Start reading subagent transcripts from their current ends (what is there was counted before). */
  function primeSubagentRead() {
    subagentRead.clear()
    subagentLastAt.clear()
    streamedMessages.clear()
    if (!store.sessionID) return
    const dir = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude"), "projects", store.cwd.replace(/[^a-zA-Z0-9]/g, "-"), store.sessionID, "subagents")
    try {
      for (const name of readdirSync(dir)) if (name.endsWith(".jsonl")) subagentRead.set(path.join(dir, name), statSync(path.join(dir, name)).size)
    } catch {}
  }
  const spendPoll = setInterval(() => {
    applyPendingWindow()
    // Subagents (background ones too) are work: the plan meters keep the quick pace while they run, not only while
    // the main chat is mid-turn (their requests don't send the main chat's live rate-limit events).
    const tasks = Object.keys(store.tasks).length
    if (tasks && releasePlan) lastWork = Date.now()
    if (!store.engine && (store.status === "running" || tasks)) void readSubagentSpend()
  }, 2000)
  spendPoll.unref?.()

  // Local reads only. A single scan per tab may be in flight, even when ACP
  // sends several usage updates together. Give late transcript writes time.
  let readingCost = false
  let nextCostRead = 0
  async function readSessionSpend(historical = false) {
    const id = store.sessionID
    const gen = generation
    if (!id || disposed || (!historical && !store.ready)) return
    if (readingCost) {
      nextCostRead = 0
      return
    }
    readingCost = true
    nextCostRead = Date.now() + 1000
    try {
      const { engine, model } = store
      const title = store.title
      const activity = new Map()
      const sample = await cumulativeSpend(id, store.cwd, engine, model, harnessSession, [...spend.keys()], (state, worker) => {
        const key = worker && codexChildKey(worker)
        if (!key || (store.children[key]?.length && !indexedViews.has(key))) activity.set(key, state)
      }, historical ? undefined : segment => recordUsage(segment, config.harnessTitles?.[segment.id] ??
        (segment.id === id ? store.sessionID === id ? store.title : title : undefined)))
      if (sample && !disposed && gen === generation && store.sessionID === id && store.engine === engine && store.model === model) {
        setStore("ledger", reconcile(sample, { key: null }))
        if (engine === "codex" && !replaying)
          for (const [worker, state] of activity) updateReasoningActivity(state, worker)
      }
    } catch (error) {
      log("Session usage", errorMessage(error))
    } finally {
      readingCost = false
    }
  }
  const activityStamps = new WeakMap()
  function updateReasoningActivity(state, worker) {
    const messages = worker ? store.children[worker] : store.messages
    if (!messages?.length || (worker && indexedViews.has(worker))) return
    const stamp = [generation, state.ino, state.offset, messages.length, messages.at(-1)?.parts?.length].join("/")
    if (stamp === activityStamps.get(messages)) return
    activityStamps.set(messages, stamp)
    const path = worker ? ["children", worker] : ["messages"]
    let changed = false
    batch(() => {
      for (let i = messages.length - 1; i >= 0; i--) {
        const turn = messages[i]
        if (turn.type !== "assistant" || turn.fromChain) continue
        const counts = reasoningForTurn(state, turn)
        const previous = turn.reasoningActivity
        if (!counts?.reasoning || (previous?.reasoningTokens === counts.reasoning && previous.output === counts.output &&
            (counts.thoughtMs === undefined || previous.durationMs === counts.thoughtMs))) continue
        setStore(...path, i, "reasoningActivity", reasoningActivity(turn.id, counts))
        changed = true
      }
      if (changed) setStore("activityRevision", value => (value ?? 0) + 1)
    })
  }
  const sessionSpendPoll = setInterval(() => {
    if (!store.ready || readingCost || disposed) return
    const busy = store.status === "running" || Object.keys(store.tasks).length || indexedChildren(store).some((row) => row.running)
    if (busy || Date.now() >= nextCostRead) {
      if (store.engine === "codex") {
        for (const item of displayQuota(store)) if (item.estimated) observeMeter("codex", item)
      } else if (!store.engine && !splitModel(store.model)) {
        for (const key of ["fiveHour", "week"]) {
          const item = liveWindow(limits[key], key)
          if (item?.estimated) observeMeter("claude", item, key)
        }
      }
      void readSessionSpend()
      if (!busy) nextCostRead = Date.now() + 30_000
    }
  }, 1000)
  sessionSpendPoll.unref?.()

  function liveTokens(chars, input = false) {
    if (!chars) return
    if (input) liveInput += chars / 4
    else liveOutput += chars / 4
    if (currentStreamMessage) noteSpend(currentStreamMessage, store.modelId, { output_tokens: Math.round(liveOutput) })
    // At most a few updates a second.
    if (Date.now() - liveShown < (store.engine ? 80 : 250)) return
    liveShown = Date.now()
    if (store.engine === "codex" && !replaying && ocPrompting) {
      const incoming = Math.round(liveInput)
      const outgoing = Math.round(liveOutput)
      setStore("codexStream", {
        since: store.codexStream?.since ?? liveShown, tokens: incoming + outgoing, units: liveInput + liveOutput * 5,
        input: incoming, output: outgoing, dollars: codexDollars(store.model, incoming, 0, outgoing, liveBase + incoming),
      })
    }
    if (!liveBase && !(store.engine === "codex" && ocPrompting)) return
    const tokens = Math.round(liveBase + liveInput + liveOutput)
    setStore("context", (prev) => ({ ...prev, tokens, estimated: true, percent: prev?.max ? Math.round((tokens / prev.max) * 100) : 0, max: prev?.max ?? 0 }))
  }

  let streamFirst = 0
  let streamModel
  function handleStream(event     ) {
    switch (event.type) {
      case "message_start": {
        currentStreamMessage = event.message?.id ?? randomUUID()
        streamModel = event.message?.model
        streamFirst = 0
        ensureTurn()
        if (streamModel && store.elapsedOpen) {
          const current = store.elapsedOpen
          const provider = timingProvider(streamModel)
          setStore("elapsedOpen", { ...current, observed: true,
            provider: !current.observed || current.provider === provider ? provider : "unattributed" })
        }
        const usage = event.message?.usage
        noteSpend(currentStreamMessage, event.message?.model, usage)
        const input = (usage?.input_tokens ?? 0) + (usage?.cache_read_input_tokens ?? 0) + (usage?.cache_creation_input_tokens ?? 0)
        liveInput = liveOutput = 0
        if (input > 0) {
          liveBase = input
          setStore("context", (prev) => ({ estimated: false, tokens: input, percent: prev?.max ? Math.round((input / prev.max) * 100) : 0, max: prev?.max ?? 0 }))
        } else liveBase = store.context?.tokens ?? 0
        return
      }
      case "message_delta": {
        // Same measure as opencode's Zen gateway: output tokens / (last byte − first byte).
        const output = event.usage?.output_tokens
        if (currentStreamMessage && event.usage) noteSpend(currentStreamMessage, undefined, event.usage)
        if (typeof output !== "number" || !streamFirst) return
        const ms = Date.now() - streamFirst
        streamFirst = 0
        updateTurn((turn) => {
          turn.outputTokens = (turn.outputTokens ?? 0) + output
          turn.streamMs = (turn.streamMs ?? 0) + ms
        })
        return
      }
      case "content_block_start": {
        const block = event.content_block
        const key = `${currentStreamMessage}:${event.index}`
        if (block.type === "text") {
          const id = key
          streamParts.set(key, id)
          updateTurn((turn) => {
            turn.retry = undefined
            turn.parts.push({ type: "text", id, text: block.text ?? "", done: false })
          })
        } else if (block.type === "thinking" || block.type === "redacted_thinking") {
          const id = key
          streamParts.set(key, id)
          updateTurn((turn) => {
            turn.retry = undefined
            turn.parts.push({ type: "reasoning", id, text: block.thinking ?? "", start: Date.now() })
            thinkingStarts(streamModel)
          })
        } else if (block.type === "tool_use" || block.type === "server_tool_use" || block.type === "mcp_tool_use") {
          streamParts.set(key, block.id)
          updateTurn((turn) => {
            turn.retry = undefined
            turn.parts.push({
              type: "tool",
              id: block.id,
              name: block.name,
              raw: "",
              input: {},
              status: "pending",
              start: Date.now(),
            })
          })
        }
        return
      }
      case "content_block_delta": {
        if (!streamFirst) streamFirst = Date.now()
        liveTokens((event.delta?.text ?? event.delta?.thinking ?? event.delta?.partial_json ?? "").length)
        const id = streamParts.get(`${currentStreamMessage}:${event.index}`)
        if (!id) return
        const delta = event.delta
        updateTurn((turn) => {
          const part = turn.parts.find((item) => item.id === id)
          if (!part) return
          if (delta.type === "text_delta" && part.type === "text") part.text += delta.text
          else if (delta.type === "thinking_delta" && part.type === "reasoning") part.text += delta.thinking
          else if (delta.type === "input_json_delta" && part.type === "tool") {
            part.raw += delta.partial_json
            const parsed = parseJson(part.raw)
            if (parsed) part.input = parsed
          }
        })
        return
      }
      case "content_block_stop": {
        const id = streamParts.get(`${currentStreamMessage}:${event.index}`)
        if (!id) return
        updateTurn((turn) => {
          const part = turn.parts.find((item) => item.id === id)
          if (!part) return
          if (part.type === "text") part.done = true
          if (part.type === "reasoning") {
            part.end = Date.now()
            thinkingEnds()
          }
          if (part.type === "tool") {
            const parsed = parseJson(part.raw)
            if (parsed) part.input = parsed
            if (part.status === "pending") part.status = "running"
          }
        })
        return
      }
      default:
        return
    }
  }

  // -------------------------------------------------------------------------
  // Subagent transcripts
  // -------------------------------------------------------------------------

  function childTurn(parent, fn) {
    if (replaying) {
      replaying.child(parent).update(() => ({
        type: "assistant", id: randomUUID(), parts: [], agent: "build",
        model: store.modelId ?? store.model, start: 0,
      }), fn)
      return
    }
    batch(() => {
      if (!store.children[parent]) setStore("children", parent, [])
      const list = store.children[parent]
      const last = list.at(-1)
      if (!last || last.type !== "assistant" || last.end !== undefined) {
        const parentPart = findToolPart(parent)
        setStore("children", parent, (items) => [
          ...items,
          {
            type: "assistant",
            id: randomUUID(),
            parts: [],
            agent: "build",
            model: store.modelId ?? store.model,
            start: Date.now(),
            ...(parentPart?.input.subagent_type ? { agent: "build" } : {}),
          }                           ,
        ])
      }
      setStore("children", parent, store.children[parent].length - 1, produce(fn       ))
    })
  }

  function observeWorker(parent, msg, effort) {
    if (!msg || msg.model === "<synthetic>") return
    const observed = workerSettings({model: msg.model, effort: effort ?? msg.effort ?? msg.reasoning_effort})
    if (observed.model || observed.variant) updateTool(parent, part => {
      part.workerSettings = mergeWorkerSettings(part.workerSettings, observed)
    })
  }

  function childAssistant(parent        , message     ) {
    const msg = message.message
    observeWorker(parent, msg, message.perTurnEffort ?? message.effort)
    if (msg?.id && msg.usage && msg.model !== "<synthetic>") noteSpend(msg.id, msg.model, msg.usage, true)
    const blocks = msg?.content ?? []
    childTurn(parent, (turn) => {
      if (msg?.model && msg.model !== "<synthetic>") turn.model = msg.model
      for (const block of blocks) {
        if (block.type === "text" && block.text?.trim()) turn.parts.push({ type: "text", id: randomUUID(), text: block.text, done: true })
        else if (block.type === "thinking" && block.thinking?.trim())
          turn.parts.push({ type: "reasoning", id: randomUUID(), text: block.thinking, start: Date.now(), end: Date.now() })
        else if (block.type === "tool_use" || block.type === "server_tool_use" || block.type === "mcp_tool_use")
          turn.parts.push({ type: "tool", id: block.id, name: block.name, raw: "", input: block.input ?? {}, status: "running", start: Date.now() })
      }
    })
    // Keep the one-line summary on the parent tool row.
    for (const block of blocks) {
      if (block.type === "text" && block.text?.trim()) {
        updateTool(parent, (part) => {
          part.childLog = [...(part.childLog ?? []), { id: randomUUID(), name: "text", title: "", status: "completed", text: block.text }]
        })
      }
      if (block.type !== "tool_use") continue
      updateTool(parent, (part) => {
        part.children = (part.children ?? 0) + 1
        part.childTitle = toolTitle(block.name, block.input ?? {})
        part.childLog = [
          ...(part.childLog ?? []),
          { id: block.id, name: block.name, title: toolTitle(block.name, block.input ?? {}), status: "running" },
        ]
      })
    }
  }

  function childUser(parent        , message     ) {
    const content = message.message?.content
    if (typeof content === "string" || (Array.isArray(content) && !content.some((block     ) => block.type === "tool_result"))) {
      const text = typeof content === "string" ? content : content.filter((b     ) => b.type === "text").map((b     ) => b.text).join("\n")
      if (!text.trim()) return
      batch(() => {
        if (!store.children[parent]) setStore("children", parent, [])
        setStore("children", parent, (items) => [...items, { type: "user", id: randomUUID(), text, files: [], time: Date.now() }                      ])
      })
      return
    }
    if (!Array.isArray(content)) return
    for (const block of content) {
      if (block.type !== "tool_result") continue
      const text = toolResultText(block.content)
      updateTool(parent, (part) => {
        const child = part.childLog?.find((entry) => entry.id === block.tool_use_id)
        if (child) child.status = block.is_error ? "error" : "completed"
      })
      const list = store.children[parent]
      if (!list) continue
      const index = list.findLastIndex((m) => m.type === "assistant" && m.parts.some((p) => p.type === "tool" && p.id === block.tool_use_id))
      if (index < 0) continue
      setStore(
        "children",
        parent,
        index,
        produce((m     ) => {
          const part = m.parts.find((p     ) => p.type === "tool" && p.id === block.tool_use_id)
          if (!part) return
          part.output = text
          part.result = message.tool_use_result
          part.end = Date.now()
          part.status = block.is_error ? "error" : "completed"
          if (block.is_error) part.error = text.replace(/^<tool_use_error>|<\/tool_use_error>$/g, "").trim()
        }),
      )
    }
  }

  function finishChild(parent) {
    if (replaying) {
      const child = replaying.children.get(parent)
      if (!child?.turn) return
      for (const part of child.turn.parts) {
        if (part.type === "tool" && (part.status === "running" || part.status === "pending")) part.status = "completed"
      }
      child.closeTurn()
      return
    }
    endWorkerTiming(parent)
    const list = store.children[parent]
    if (!list?.length) return
    setStore(
      "children",
      parent,
      produce((items       ) => {
        for (const m of items) {
          if (m.type !== "assistant" || m.end !== undefined) continue
          m.end = Date.now()
          settleLastPart(m)
          for (const part of m.parts) {
            if (part.type === "tool" && (part.status === "running" || part.status === "pending")) part.status = "completed"
          }
        }
      }),
    )
  }

  function handleAssistant(message     ) {
    const msg = message.message
    if (message.parent_tool_use_id) {
      childAssistant(message.parent_tool_use_id, message)
      return
    }
    if (msg?.id && msg.usage && msg.model !== "<synthetic>") noteSpend(msg.id, msg.model, msg.usage)
    if (message.context_usage) {
      const usage = message.context_usage
      setStore("context", { estimated: false, tokens: usage.total_tokens, percent: usage.percentage, max: usage.raw_max_tokens })
    } else if (msg.usage) {
      const u = msg.usage
      const tokens = (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.output_tokens ?? 0)
      if (tokens > 0) setStore("context", (prev) => ({ estimated: false, tokens, percent: prev?.max ? Math.round((tokens / prev.max) * 100) : 0, max: prev?.max ?? 0 }))
    }
    if (msg.model && msg.model !== "<synthetic>") setStore("modelId", msg.model)
    updateTurn((turn) => {
      turn.sdkUuid = message.uuid
      if (msg.model && msg.model !== "<synthetic>") turn.model = msg.model
      if (message.error) turn.error = assistantError(message.error, msg)
      if (message.error === "authentication_failed") needLogin()
      if (message.error === "rate_limit") limitRefusal = turn.error
      // The same refusal again for each background subagent that reports in (each report starts a turn): shown once.
      if (turn.error && isLimitError(turn.error) && !turn.repeat && refusalOnly(turn)) {
        const index = store.messages.findIndex((item) => item.id === turn.id)
        if (limitShownSince(store.messages, index)) turn.repeat = true
      }
      // Claude Code's stand-in reply when a request fails (e.g. a usage limit): show it once, as the error.
      if (msg.model === "<synthetic>") {
        const text = syntheticText(msg)
        if (text && !turn.error) turn.error = text
        if (turn.error && isLimitError(turn.error) && !turn.repeat && !hasCompaction(turn) && limitShownSince(store.messages, store.messages.findIndex((item) => item.id === turn.id))) turn.repeat = true
        return
      }
      const used = syncedParts
      for (const block of msg.content ?? []) {
        if (block.type === "tool_use" || block.type === "server_tool_use" || block.type === "mcp_tool_use") {
          let part = turn.parts.find((item) => item.type === "tool" && item.id === block.id)
          if (!part) {
            part = { type: "tool", id: block.id, name: block.name, raw: "", input: {}, status: "running", start: Date.now() }
            turn.parts.push(part)
          }
          if (pendingWorkerRoutes.has(block.id)) {
            part.workerRoute = pendingWorkerRoutes.get(block.id)
            pendingWorkerRoutes.delete(block.id)
          }
          part.input = block.input ?? part.input
          if (part.status === "pending") part.status = "running"
          continue
        }
        if (block.type === "text" || block.type === "thinking" || block.type === "redacted_thinking") {
          const kind = block.type === "text" ? "text" : "reasoning"
          const value = block.type === "text" ? block.text : (block.thinking ?? "")
          let part = turn.parts.find(
            (item) => item.type === kind && item.id.startsWith(`${msg.id}:`) && !used.has(item.id),
          )
          if (!part) {
            // Message without streaming (e.g. replayed or synthetic): create it whole.
            if (kind === "text" && (!value?.trim() || NO_REPLY.test(value))) continue
            part =
              kind === "text"
                ? { type: "text", id: `${msg.id}:${randomUUID()}`, text: value, done: true }
                : { type: "reasoning", id: `${msg.id}:${randomUUID()}`, text: value, start: Date.now(), end: Date.now() }
            turn.parts.push(part)
          } else if (value && value.length >= part.text.length) {
            part.text = value
          }
          used.add(part.id)
          if (part.type === "text") part.done = true
          if (part.type === "reasoning" && part.end === undefined) part.end = Date.now()
        }
      }
    })
  }

  function handleUser(message     ) {
    if (message.isReplay) return
    if (message.parent_tool_use_id) {
      childUser(message.parent_tool_use_id, message)
      return
    }
    const content = message.message?.content
    if (!Array.isArray(content)) return
    for (const block of content) {
      if (block.type !== "tool_result") continue
      const text = toolResultText(block.content)
      const result = message.tool_use_result
      let tool
      updateTool(block.tool_use_id, (part) => {
        tool = part
        part.output = text
        part.result = result
        part.end = Date.now()
        if (block.is_error) {
          part.status = "error"
          part.error = text.replace(/^<tool_use_error>|<\/tool_use_error>$/g, "").trim()
        } else {
          part.status = "completed"
        }
      })
      if (tool && isSubagentTool(tool.name) && !tool.background) finishChild(block.tool_use_id)
      if (!tool || block.is_error) continue
      trackToolSideEffects(tool.name, tool.input, result)
    }
  }

  function trackToolSideEffects(name        , input                     , result     ) {
    if (isTodoTool(name) && Array.isArray(input.todos)) setStore("todos", reconcile(input.todos))
    if ((name === "Edit" || name === "Write" || name === "MultiEdit" || name === "NotebookEdit") && input.file_path) {
      const diff = countDiff(result)
      if (name === "Write" && result?.type === "create" && !diff.additions)
        diff.additions = String(input.content ?? "").split("\n").length
      setStore(
        "files",
        produce((files     ) => {
          const key = relative(input.file_path ?? input.notebook_path)
          const prev = files[key] ?? { additions: 0, deletions: 0 }
          files[key] = { additions: prev.additions + diff.additions, deletions: prev.deletions + diff.deletions }
        }),
      )
    }
  }

  // What this turn learned about a limit refusal; the result message doesn't always carry it.
  let limitRefusal
  let limitResetsAt
  // The window the rate-limit event named as refusing (auto-resume wakes on a 5-hour reset only for that one).
  let limitWindow
  let fableRefused = false

  function handleResult(message     ) {
    agentLimits.turnEnded()
    roleLimits.turnEnded()
    const error =
      message.subtype !== "success"
        ? (message.errors?.join("\n") ?? message.subtype)
        : message.is_error && message.result
          ? message.result
          : undefined
    const interrupted = lastTurn()?.interrupted
    if (error || interrupted) resetMemoryContext(api)
    const refusal = isLimitError(error) || /fable limit/i.test(error ?? "") ? error : limitRefusal
    const resetsAt = limitResetsAt ?? limitResetTime(refusal)
    if (ocQueue.length && (refusal || error || interrupted || store.pause)) holdRefused(ocQueue.splice(0), false)
    const fable = !!refusal && !splitModel(store.model) && (fableRefused || /fable limit/i.test(refusal))
    const refusedBy = limitWindow
    limitRefusal = limitResetsAt = limitWindow = undefined
    fableRefused = false
    batch(() => {
      if (typeof message.total_cost_usd === "number") {
        // total_cost_usd is cumulative for the process; carry over costs from earlier processes.
        const delta =
          message.total_cost_usd >= store.lastResultCost ? message.total_cost_usd - store.lastResultCost : message.total_cost_usd
        setStore("cost", (cost) => cost + delta)
        setStore("lastResultCost", message.total_cost_usd)
        // Refresh the workers independently. The provider total settles the active turn.
        void readSubagentSpend(false)
        settleSpend()
      }
      finishTurn({ error: error && !interrupted ? error : undefined, elapsedMs: message.duration_ms })
      setStore("compacting", false)
    })
    // The Fable limit: with Fable fallback on, the work goes on at once on the fallback model; otherwise it waits.
    if (fable) {
      markFableHit(resetsAt)
      if (interrupted) return
      void fallBackFromFable(api).then((moved) => {
        if (moved) send(FABLE_RESUME_PROMPT)
        else armAutoResume(api, resetsAt, "fable")
      })
      return
    }
    // Only Claude's own refusals count against the Claude plan (other providers answer 429 too).
    let refusedKey = refusedBy
    if (refusal && !refusedBy && !splitModel(store.model)) {
      const type = /weekly|7.?day/i.test(refusal) ? "seven_day" : /session|5.?hour/i.test(refusal) ? "five_hour" : undefined
      const shown = markLimitHit(type, resetsAt)
      // Only a window the text names: a guess is left to the reset time (see waitsForFiveHour).
      if (type) refusedKey = refusedKey ?? shown
    }
    if (refusal && !interrupted) armAutoResume(api, resetsAt, refusedKey)
    else if (error && !interrupted && isNetworkError(error)) armNetworkRetry(api)
    else {
      if (!error) resumeSucceeded(api)
      if (releasePlan) void pollPlanUsage()
    }
    if (ocQueue.length) deliverSdkQueue()
  }

  function recomputeDerived() {
    const files                        = {}
    let todos         = []
    for (const message of store.messages) {
      if (message.type !== "assistant") continue
      for (const part of message.parts) {
        if (part.type !== "tool" || part.status !== "completed") continue
        if (isTodoTool(part.name) && Array.isArray(part.input.todos)) todos = part.input.todos
        if ((part.name === "Edit" || part.name === "Write") && part.input.file_path) {
          const diff = countDiff(part.result)
          const key = relative(part.input.file_path)
          const prev = files[key] ?? { additions: 0, deletions: 0 }
          files[key] = { additions: prev.additions + diff.additions, deletions: prev.deletions + diff.deletions }
        }
      }
    }
    setStore("files", files)
    setStore("todos", todos)
  }

  const api = Object.assign(self, {
    selectedBrand,
    workerPreview(entry) {
      if (!entry) {
        const mode = currentAgent()
        const configured = api.previewContext().map(part => part.text)
        const profile = composeWorker(currentMix(config, store.sessionID), store.sessionID)
        return [
          `Mode: ${mode.name} · Profile: ${mainProfile(config, store.sessionID)}`,
          ...new Set([mode.prompt, ...configured, profile, projectInstructions(store.cwd)].filter(Boolean)),
        ].join("\n\n")
      }
      const childParts = entry.childId && store.children?.[entry.childId]
      const local = entry.toolId && childParts?.flatMap(message => message.parts ?? []).find(part => part.id === entry.toolId)
      const id = entry.part ?? entry.toolId
      const part = local || id && findToolPart(id)
      const worker = isWorker(entry) || entry.seat
      const role = entry.role || part?.workerRoute?.role || part?.input?.subagent_type || "general-purpose"
      const options = worker ? workerOptions(config, role, store.engine) : {}
      const configured = worker && workerInstructions(config, store.sessionID, role, part?.input?.description ?? entry.title, composeWorker, workerMode)
      const input = part?.input
      const paths = [input?.file_path, input?.filePath, input?.path, input?.cwd]
        .filter(value => typeof value === "string" && value.trim())
      return [
        worker && `Role: ${role}${entry.seat ? " · Idle seat" : ""}`,
        worker && [options.name, options.model && "Model preference: " + options.model,
          options.effort && "Reasoning: " + options.effort, options.max && "Concurrent limit: " + options.max,
          configured?.mode && "Mode: " + configured.mode, configured?.profile && "Setup: " + configured.profile].filter(Boolean).join(" · "),
        worker && store.engine && "Native adapter: these are configured preferences. Actual launch settings depend on the adapter.",
        configured?.text && "Configured instructions for future assignments\n\n" + configured.text,
        worker && typeof input?.prompt === "string" && input.prompt.trim() && "Recorded assignment\n\n" + input.prompt,
        paths.length && "File or working directory\n\n" + [...new Set(paths)].map(name => assignmentFile(store.cwd,name)).join("\n\n"),
        !worker && (entry.detail || entry.title),
      ].filter(Boolean).join("\n\n") || "No instructions or file information recorded."
    },
    costInventory() {
      const tools = oc?.harness === CLANKER_ENGINE ? oc.client.availableTools() :
        oc ? (oc.bridge ? oc.tools : []) : sessionTools(api, (name, description, schema) => ({name,description,schema}))
      const schemas = tools.map(({ name, description, input_schema, schema }) => {
        let input = input_schema
        if (!input && schema) try { input = z.toJSONSchema(z.object(schema), { io:"input" }) } catch {}
        return { name, description, input_schema: input }
      })
      const notes = pendingNotes(true)
      return { tools:schemas, pending:[notes?.text, ...(oc?.contextQueue ?? []), carryNote], draft,
        queue:waitingItems().map(row => {
          const item = queuedItem(row.id)
          const payload = item?.extra ?? item
          return { text:item?.text ?? row.text, followup:row.followup, attachments:payload?.attachments ?? row.attachments }
        }) }
    },
    previewContext() {
      if (oc?.id) return harnessParts(oc.id,oc.tools,oc.harness === CLANKER_ENGINE ? currentAgent().id !== "chat" : oc.bridge)
      return behaviourParts(launchExtras, { sessionId: store.sessionID, session: api })
    },
    refreshContextLimit,
    refreshProfile({ memory = false, sharedFile = false } = {}) {
      if (memory) resetMemoryContext(api)
      if (sharedFile && (current || oc)) {
        if (store.status === "idle" && !store.booting) void restart()
        else restartAfterTurn = true
      } else if (current || store.booting) profileDirty = true
      // ACP recalculates harnessInstructions for each ordinary turn.
    },
    updateBlocker() {
      if (changes.pending()) return "pending harness settings"
      if (store.booting || store.compacting || store.status !== "idle" || ocPrompting || ocQueue.length) return "the current turn"
      if (store.pause || store.resumeAt || store.authRequired || unsent.length) return "paused or unsent work"
      if (pending.size || store.permissions.length || store.questions.length || store.elicitations.length) return "pending input"
      if (Object.keys(store.tasks).length || store.subThinkingOpen?.length) return "background tasks"
      if (draft.text || draft.pendingAttachments || draft.attachments.size || draft.pastes.size || draft.voice.state()) return "prompt drafts"
      if (store.messages.some((m) => m.type === "user" && (m.queued || m.unsent))) return "queued messages"
      if (!store.sessionID && store.messages.some((m) => m.type === "user")) return "the session to be saved"
    },
    removeMissingVoiceNotes(validate) {
      let changed=false
      batch(()=>{
        for (const [index,row] of unwrap(store.messages).entries()) {
          if (!row.voiceNotes?.length) continue
          const keep=row.voiceNotes.filter(n=>validate(n.file))
          if (keep.length!==row.voiceNotes.length) {
            changed=true
            setStore("messages",index,"voiceNotes",keep)
          }
        }
        if(changed) setStore("activityRevision", r=>(r??0)+1)
      })
      if(changed) emit("voice")
    },
    saveVoiceAnswer(sid, text, note) {
      if (disposed || sid!==store.sessionID || !text?.trim() || !note?.file) return false
      const answer=spokenAnswer("speech:"+randomUUID(),Date.now(),text)
      answer.voiceNotes=[note]
      setStore("messages", list=>[...list,answer])
      saveVoiceLinks(sid, store.cwd, unwrap(store.messages))
      emit("voice")
      return true
    },
    attachVoiceReply(sid, turnID, note) {
      if (!sid || disposed || store.sessionID !== sid || !turnID || !note?.file) return false
      const i = store.messages.findLastIndex(row=>row.type==="assistant" && row.id===turnID && !row.fromChain && row.end!=null)
      if (i<0) return false
      const notes = store.messages[i].voiceNotes ?? []
      if (notes.some(saved=>saved.file===note.file)) return true
      batch(()=>{
        setStore("messages", i, "voiceNotes", [...notes,note])
        setStore("activityRevision", r=>(r??0)+1)
      })
      saveVoiceLinks(sid, store.cwd, unwrap(store.messages))
      saveHistory()
      emit("voice")
      return true
    },
    notice: pushNotice,
    discardFollowups: () => takeFollowups(true),
    queueHeld, waitingItems, waitingDelivery, sendWaiting, mergeWaiting, changeWaiting, schedulePrompt, lockWaiting, unlockWaiting,
    start,
    stop,
    ensureStarted,
    dispose,
    restart,
    send,
    appendContext,
    interrupt,
    backgroundTasks,
    stopTask,
    setModel,
    setEffort,
    setFast,
    setSpeed,
    setNativeOption,
    setApproval,
    acceptCurrentPermissions(thread) {
      if (!thread || thread !== store.sessionID || oc?.id !== thread || oc.harness !== "codex" ||
          store.approvalOption || !store.permissionBlocked || store.child || !store.ready) return
      rememberPermission(thread, undefined)
      setStore("permissionBlocked", false)
    },
    forkAcp,
    setMode,
    cycleAgent,
    setAgent,
    currentAgent,
    currentModel,
    modelLabel,
    async approveServer(plan,signal) {
      if (disposed || signal.aborted || availableServerMode(config,api,accessFor(store)) === "off") return false
      const gen = generation
      const display = [plan.command, ...plan.args].map(word => /^[a-zA-Z0-9_./:=+-]+$/.test(word) ? word : JSON.stringify(word)).join(" ")
      const decision = await requestPermission("Bash", {
        command:display, description:"Start preview server · port " + plan.port + " · " + plan.cwd,
      }, {toolUseID:randomUUID(),signal,requireApproval:true,suppressAlwaysAllowRule:true,previewServer:true})
      return !disposed && gen === generation && decision.behavior === "allow"
    },
    async approveGeneration(plan,signal) {
      const paid = plan.method!=="comfy"
      const title = "Generate "+plan.kind+" · "+plan.source+" · "+plan.model+(paid ? " · may incur charges" : " · local")
      const decision = await requestPermission("GenerateMedia",plan,{
        toolUseID:randomUUID(),signal,title,requireApproval:paid,suppressAlwaysAllowRule:true,defaultToNo:paid,
      })
      return decision.behavior==="allow"
    },
    refreshMcp,
    reloadMcp,
    toggleMcp,
    reconnectMcp,
    refreshUsage,
    refreshContext,
    resetTranscript,
    load,
    undo,
    redo,
    revert,
    unrevert,
    rename,
    replyPermission,
    replyQuestion,
    replyElicitation,
    relative,
    findToolPart,
    showSubagentLog,
    openSubagent,
    pause,
    resume,
    loggedIn,
    modRender,
    modPress,
    modInput,
    modSelect,
    modPaneShow,
    modPaneClose,
  })
















































  return api
}

// ---------------------------------------------------------------------------
// History conversion (resume)
// ---------------------------------------------------------------------------

function userText(content     )                     {
  if (typeof content === "string") return content
  if (!Array.isArray(content)) return undefined
  if (content.some((block) => block.type === "tool_result")) return undefined
  return content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n")
}

/** The text of a `<synthetic>` assistant message (Claude Code writes these for failed requests). */
function syntheticText(msg     )         {
  return (Array.isArray(msg?.content) ? msg.content : [])
    .filter((block     ) => block?.type === "text")
    .map((block     ) => String(block.text ?? ""))
    .join("\n")
    .trim()
}

/**
 * The subagent logs Claude Code keeps for a session (<project>/<session>/subagents/agent-<id>.jsonl, with a .meta.json
 * beside each): what each was asked, its type and model, when it ran, how many replies and tool calls, and roughly
 * how long it thought. Newest first.
 */
export function subagentLogs(cwd, sessionId) {
  const dir = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), ".claude"), "projects", cwd.replace(/[^a-zA-Z0-9]/g, "-"), sessionId, "subagents")
  let names
  try {
    names = readdirSync(dir).filter((name) => /^agent-.*\.jsonl$/.test(name))
  } catch {
    return []
  }
  const out = []
  for (const name of names) {
    const file = path.join(dir, name)
    let meta = {}
    try {
      meta = JSON.parse(readFileSync(file.replace(/\.jsonl$/, ".meta.json"), "utf8"))
    } catch {}
    let start = 0
    let end = 0
    let prompt = ""
    let model = "", variant
    let thinkingMs = 0
    let last = 0
    const replies = new Set()
    const tools = new Set()
    try {
      for (const line of readFileSync(file, "utf8").split("\n")) {
        if (!line.trim()) continue
        let entry
        try {
          entry = JSON.parse(line)
        } catch {
          continue
        }
        const at = Date.parse(entry.timestamp ?? "")
        if (Number.isFinite(at)) {
          if (!start) start = at
          end = at
        }
        const content = entry.message?.content
        if (entry.type === "user" && !prompt) prompt = typeof content === "string" ? content : (content?.find?.((block) => block.type === "text")?.text ?? "")
        if (entry.type === "assistant") {
          if (entry.message?.id) replies.add(entry.message.id)
          if (entry.message?.model && entry.message.model !== "<synthetic>") {
            if (model !== entry.message.model) variant = undefined
            model = entry.message.model
            variant = entry.perTurnEffort ?? entry.effort ?? entry.message.effort ?? variant
          }
          for (const block of Array.isArray(content) ? content : []) {
            if (block.type === "tool_use") tools.add(block.id)
            if (/thinking/.test(block.type ?? "") && last && at > last) thinkingMs += Math.min(at - last, 15 * 60_000)
          }
        }
        if (Number.isFinite(at)) last = at
      }
    } catch {
      continue
    }
    out.push({
      file,
      agentId: meta.agentId ?? name.replace(/^agent-|\.jsonl$/g, ""),
      toolUseId: meta.toolUseId,
      description: meta.description || prompt.replace(/\s+/g, " ").slice(0, 80) || "Subagent",
      type: meta.agentType ?? "general-purpose",
      model: model || meta.pickedEffortModel || meta.model || "",
      variant: variant ?? meta.effort,
      background: meta.requestShape === "background",
      finished: meta.finished !== false,
      start,
      end,
      replies: replies.size,
      tools: tools.size,
      thinkingMs,
    })
  }
  return out.sort((a, b) => b.start - a.start)
}


/** A message that is nothing but a usage-limit refusal (no reply text, no steps). */
function refusalOnly(message) {
  if (message.type === "notice") return isLimitError(message.text)
  if (message.type !== "assistant" || !message.error || !isLimitError(message.error)) return false
  return !(message.parts ?? []).some((part) => part.type === "tool" || part.type === "compaction" || (part.type === "text" && String(part.text ?? "").trim()))
}

/** Whether a limit refusal is already shown since the user last wrote (before `before`, an index into the list). */
function limitShownSince(list, before = list.length) {
  for (let i = (before < 0 ? list.length : before) - 1; i >= 0; i--) {
    const message = list[i]
    if (message.type === "user") return false
    if (!message.repeat && refusalOnly(message)) return true
  }
  return false
}

/**
 * When the plan limit is hit, every background subagent fails, each failure is reported to the conversation, and
 * each report starts a turn that is refused again: the same "You've hit your limit" many times. From the second
 * until the user writes again, they are marked `repeat` (not shown).
 */
function markLimitRepeats(list) {
  let shown = false
  for (const message of list) {
    if (message.type === "user") shown = false
    else if (refusalOnly(message)) {
      if (shown) message.repeat = true
      shown = true
    }
  }
  return list
}

function convertHistory(history                                                )            {
  const out            = []
  let turn
  const tools = new Map                  ()
  for (const entry of history         ) {
    if (entry.parent_tool_use_id) continue
    const msg = entry.message
    if ((entry.type === "system" && entry.subtype === "compact_boundary") || (entry.type === "user" && entry.isCompactSummary)) {
      // The boundary and its synthetic summary represent the same event.
      if (turn) turn.end = turn.end ?? turn.start
      turn = undefined
      if (out.at(-1)?.variant !== "compaction")
        out.push(compactionNotice(entry.uuid, entry.compact_metadata ?? entry.compactMetadata))
      continue
    }
    if (entry.type === "user") {
      const content = msg?.content
      if (Array.isArray(content) && content.some((block     ) => block.type === "tool_result")) {
        for (const block of content) {
          if (block.type !== "tool_result") continue
          const part = tools.get(block.tool_use_id)
          if (!part) continue
          const text = toolResultText(block.content)
          part.output = text
          part.status = block.is_error ? "error" : "completed"
          if (block.is_error) part.error = text
          part.result = entry.toolUseResult ?? entry.tool_use_result
        }
        continue
      }
      const attachments = Array.isArray(content) ? attachmentsFromHistory(content) : []
      const text = userText(Array.isArray(content) ? content.filter((block) =>
        !(block?.type === "text" && (String(block.text).startsWith("<attachment ") || /^\[(?:Clanker-Code|Agent Code) memory\]/.test(String(block.text))))) : content)
      if (text === undefined || (!text.trim() && !attachments.length)) continue
      if (entry.isMeta) continue
      // Clanker-Code's own note about changed settings (sent into the conversation for the model): not the user's.
      if (/^\[(?:Clanker-Code|Agent Code)\] The user changed /.test(text)) continue
      // Claude Code's own notes about background tasks are not the user's messages: not shown, except a failure as
      // one short line. The reply that follows is a turn of its own.
      if (entry.origin?.kind === "task-notification" || text.startsWith("<task-notification>")) {
        if (turn) turn.end = turn.end ?? turn.start
        turn = undefined
        const failed = taskFailure(text)
        if (failed) out.push({ type: "notice", id: entry.uuid ?? randomUUID(), text: failed, variant: "warning" })
        continue
      }
      const command = text.match(/<command-name>(.*?)<\/command-name>/)
      if (command) {
        const args = text.match(/<command-args>([\s\S]*?)<\/command-args>/)?.[1]
        if (turn) turn.end = turn.end ?? turn.start
        turn = undefined
        out.push({ type: "user", id: entry.uuid, text: `${command[1]}${args ? " " + args : ""}`, files: [], time: recordedTime(entry.timestamp) })
        continue
      }
      const stdout = text.match(/<local-command-stdout>([\s\S]*?)<\/local-command-stdout>/)
      if (stdout) {
        if (stdout[1].trim()) out.push({ type: "notice", id: entry.uuid, text: stripAnsi(stdout[1]), variant: "command", markdown: true })
        continue
      }
      if (text.startsWith("<bash-input>") || text.startsWith("<bash-stdout>")) continue
      if (text.startsWith("<local-command-caveat>")) continue
      if (turn) turn.end = turn.end ?? turn.start
      turn = undefined
      out.push({ type: "user", id: entry.uuid, text: cleanUserText(text), files: [], attachments: attachments.length ? attachments : undefined, time: recordedTime(entry.timestamp) })
      continue
    }
    if (entry.type === "assistant") {
      const at = recordedTime(entry.timestamp)
      if (!turn) {
        turn = { type: "assistant", id: randomUUID(), parts: [], agent: "build", model: msg?.model && msg.model !== "<synthetic>" ? msg.model : "", start: at ?? 0, end: at ?? 0 }
        out.push(turn)
      }
      turn.sdkUuid = entry.uuid
      // The reply's last entry is when it ended.
      if (at && !turn.start) turn.start = at
      turn.end = at ?? turn.end
      if (msg?.model === "<synthetic>") {
        // Claude Code's stand-in reply for a failed request (usage limit, API error): it is the turn's error.
        const text = syntheticText(msg)
        if (text && !turn.error) turn.error = text
        continue
      }
      if (msg?.model) turn.model = msg.model
      for (const block of msg?.content ?? []) {
        if (block.type === "text" && block.text?.trim() && !NO_REPLY.test(block.text))
          turn.parts.push({ type: "text", id: randomUUID(), text: block.text, done: true })
        else if (block.type === "thinking" && block.thinking?.trim()) {
          const clock = eventTime(block)
          turn.parts.push({ type: "reasoning", id: randomUUID(), text: block.thinking,
            start: clock.start ?? at ?? 0, end: clock.end ?? at ?? 0, durationMs: clock.durationMs })
        } else if (block.type === "tool_use") {
          const part           = {
            type: "tool",
            id: block.id,
            name: block.name,
            raw: "",
            input: block.input ?? {},
            status: "completed",
            start: 0,
            end: 0,
          }
          tools.set(block.id, part)
          turn.parts.push(part)
        }
      }
    }
  }
  return markLimitRepeats(out)
}
