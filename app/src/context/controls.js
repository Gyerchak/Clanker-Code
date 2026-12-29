import { antiControl } from "./anti-slop"
import { briefFor } from "./brief"
import { matchLevels, negativeModes } from "../../tools/studio/brief.mjs"
import { videoInspection } from "./rea-animation-policy.js"
import { currentMix } from "./workerprofiles.js"
import { creatorState } from "../../tools/studio/creative.mjs"
import { allowedSources } from "../../tools/studio/generation-policy.mjs"
import { botControl } from "./botstatus.js"
import { sidebarChoice, presetReaSettings } from "./setupchoices.js"
import { mcpSummary } from "./mcp-routing.js"
import { breakEnd } from "./weekly"
// The control rows of a tab, as data: the terminal's sidebar draws them, the web app's side panel too, so both show
// and do the same. Each row: { id, icon, label, extra, on, highlight, click, right, ctrl, hint } — click / right /
// ctrl are command ids (a click, a right click, ctrl+click).
import { accessEngineName } from "./access"
import { catalog } from "./catalog"
import { preferenceControl, studioControl, memoryControl } from "./preferences"
import { config } from "./config"
import { currentFollowupMode, queueOrganized, queueTogether } from "./queueconfig"
import { providerKind } from "./providers"
import { applicableSchedule, describeEntry, fableFallback, fableUpgrade, orchestrator, scheduleOf, subagentRouting, untilText, whenText } from "./session"

const nextOf = (list) => list.filter((entry) => entry.at).sort((a, b) => a.at - b.at)[0]

// Mirrors freezeKind: either click opens the planner when nothing exists.
function scheduleAction(entries, empty, right) {
  if (!entries.length) return empty
  const left = entries.some(entry => !entry.frozen) ? "freeze" : "enable"
  return `Left ${left} · Right ${right}`
}

/** Schedules, Resume at, Stop at and Break of a tab (its store). */
export function scheduleControls(s) {
  const planned = scheduleOf(s.sessionID).filter((entry) => applicableSchedule(entry, s))
  const live = planned.filter((entry) => !entry.frozen)
  const count = new Set(live.map((entry) => entry.group ?? entry.id)).size
  const frozen = new Set(planned.filter((entry) => entry.frozen).map((entry) => entry.group ?? entry.id)).size
  const resumes = planned.filter((entry) => entry.kind === "resume" && !entry.group)
  const nextResume = nextOf(resumes.filter((entry) => !entry.frozen))
  const stops = planned.filter((entry) => entry.kind === "stop" && !entry.group)
  const liveStops = stops.filter((entry) => !entry.frozen)
  const firstStop = nextOf(liveStops) ?? liveStops.find((entry) => entry.window) ?? liveStops.find((entry) => entry.guard)
  const guard = liveStops.find((entry) => entry.guard)
  const breaks = live.filter((entry) => entry.group)
  const breakStop = nextOf(breaks.filter((entry) => entry.kind === "stop"))
  const breakBack = breakStop?.weekly ? { at: breakEnd(breakStop) } : breakStop && breaks.find((entry) => entry.group === breakStop.group && entry.kind === "resume")
  const pause = s.pause
  return [
    {
      id: "schedules",
      icon: "☰",
      on: count > 0,
      color: "primary",
      label: `Schedules · ${count ? `${count} planned` : "none"}`,
      extra: frozen ? ` · ${frozen} frozen` : "",
      shortLabel: `Plans · ${count} on · ${frozen} off`,
      action: scheduleAction(planned, "Click to plan a schedule", "list"),
      hint: "right click for schedules",
      click: "schedule.freeze.all",
      right: "schedules",
    },
    {
      id: "resume",
      icon: "⏵",
      on: !!nextResume,
      color: "success",
      label: nextResume ? `Resume at ${whenText(nextResume.at)}` : resumes.length ? "Resume at: frozen" : "Resume at: none",
      extra: nextResume ? ` · ${untilText(nextResume.at)}` : "",
      action: scheduleAction(resumes, "Click to set resume time", "plan"),
      hint: "right click to plan",
      click: "schedule.freeze.resume",
      right: "schedule.resume",
    },
    {
      id: "stop",
      icon: "⏹",
      on: !!firstStop,
      color: "warning",
      label: firstStop ? describeEntry(firstStop) : stops.length ? "Stop at: frozen" : "Stop at: none",
      shortLabel: firstStop?.at ? `Stop at ${whenText(firstStop.at)}` : firstStop?.guard ? `Stop · any limit ${firstStop.guard}%` : undefined,
      action: scheduleAction(stops, "Click to plan a stop", "plan"),
      extra: firstStop?.at
        ? ` · ${untilText(firstStop.at)}${guard ? ` · any ${guard.guard}%` : ""}`
        : firstStop && !firstStop.guard && guard
          ? ` · any ${guard.guard}%`
          : "",
      hint: "right click to plan",
      click: "schedule.freeze.stop",
      right: "schedule.stop",
    },
    {
      id: "break",
      icon: pause ? "▶" : "⏸",
      on: !!pause,
      highlight: !!pause,
      color: "warning",
      label: pause
        ? `${pause.reason === "break" ? "On break" : pause.reason === "limit" || pause.reason === "stop" ? "Stopped" : "Paused"} · ${pause.until ? `until ${whenText(pause.until)}` : "until you resume"}`
        : "Break",
      extra: !pause && breakStop ? ` · ${whenText(breakStop.at)} → ${breakBack ? whenText(breakBack.at) : "until resumed"}` : "",
      shortLabel: pause ? pause.until ? `Paused to ${whenText(pause.until)}` : "Paused · manual resume"
        : breakStop ? `Break ${whenText(breakStop.at)}` : undefined,
      action: pause ? "Left resume · Right plan" : "Left pause · Right plan",
      hint: "left click to pause or resume · right click to plan",
      click: "pause.toggle",
      ctrl: "schedule.freeze.break",
      right: "schedule.break",
    },
  ]
}

// The Claude subscription belongs to direct Claude tabs only, even when another provider offers Claude models.
export function showFableControls(s) {
  return !s.engine && !!s.model && !s.model.includes("/") && providerKind(s.model) === "anthropic" &&
    (catalog.plan === "max" || catalog.plan === "ultra")
}

// Keep the quick switch between immediate guidance and ordered delivery.
// Holding messages is always an explicit choice in the menu.
export function followupControl(s) {
  if (s.engine ? s.engine !== "codex" : !s.model?.startsWith("codex/")) return
  const mode = currentFollowupMode()
  const quick = s.ready && s.canSteer
  const steer = mode === "steer"
  const hold = mode === "hold"
  const next = mode === "queue" ? "steer" : "queue"
  const action = quick ? `Left ${next} · Right menu` : "Click for delivery modes"
  return {
    id: "followups", on: true, together: queueTogether(s), organized: queueOrganized(s), color: hold ? "warning" : steer && quick ? "secondary" : "success",
    icon: hold ? "Ⅱ" : steer && quick ? "↗" : "≡",
    label: "Follow-ups · " + (hold ? "Hold" : steer && quick ? "Steer" : "Queue"),
    extra: steer && !quick ? " · steer unavailable" : "",
    action, click: quick ? "codex.queue.toggle" : "codex.queue", right: "codex.queue",
  }
}

export function harnessControl() {
  return { id: "harness", icon: "≡", on: true, color: "primary", label: "Harness settings",
    action: "Configure · Ctrl+click details", click: "harness.settings", right: "harness.settings", ctrl: "harness.status" }
}

export function accessControl(s) {
  return { id: "access", icon: "⚙", on: true, color: "primary", label: "Access · " + accessEngineName(s),
    action: "Left access · Right harness", click: "access.settings", right: "harness.settings", ctrl: "access.sync" }
}

export const creatorSwitches = [
  { id: "negative-prompts", key: "negativePrompts", label: "Negative prompts", options: negativeModes },
  { id: "image-match", key: "imageMatch", label: "Image match", options: matchLevels },
  { id: "video-match", key: "videoMatch", label: "Video match", options: matchLevels },
]

function settingControl(id, label, value) {
  const on = value !== "off"
  const status = value === "always" ? "on" : value
  return { id, label, on, icon: on ? "◉" : "○", extra: " · " + status, shortLabel: label + " " + status,
    click: id + ".toggle", right: id + ".settings", action: "Toggle · Right settings" }
}

export function creatorControl({ id, label, key }, state) {
  return settingControl(id, label, state[key])
}

export function generationControl(state,kind) {
  const count=allowedSources(state,kind).length
  const id=kind+"-sources"
  return {id, label:kind==="image" ? "Picture generation" : "Video generation",
    on:!!count, icon:"◇", color:"primary", extra:" · "+(count || "none"),
    action:"Select sources · Right-click for advanced options",click:id,right:id+".advanced"}
}

export function briefControl(store) {
  const { enabled, level } = briefFor(store)
  return settingControl("brief", "Follow brief", enabled ? level : "off")
}

/** Session, workspace and connection controls shared with the web client. */
export function controlRows(s, phone) {
  const fallback = fableFallback()
  const back = fableUpgrade()
  const orch = config.subagents !== false && orchestrator().enabled
  const routing = config.subagents !== false && subagentRouting().enabled
  const resumeOn = config.autoResume !== false
  const mix = currentMix(config, s.sessionID)
  const creative = creatorState(mix)
  const inspection = videoInspection(config, s.sessionID)
  const inspectFiles = presetReaSettings(config,s.sessionID)?.enabled === true
  const delivery = followupControl(s)
  const schedules = scheduleControls(s)
  const mcp = mcpSummary(s.mcp)
  return [
    { id:"thinking", icon:sidebarChoice(config, s.sessionID, "thinking") === "hide"?"○":"◉", on:sidebarChoice(config, s.sessionID, "thinking") !== "hide", label:"Thinking summaries", click:"session.toggle.thinking", right:"session.expand.thinking" },
    { id:"thinking-expanded", icon:"▾", on:sidebarChoice(config, s.sessionID, "thinkingExpanded") ?? sidebarChoice(config, s.sessionID, "transcriptDetail")==="high", label:"Expand summaries", click:"session.expand.thinking" },
    ...schedules.filter(row => row.id !== "break"),
    ...[preferenceControl(s), studioControl(s)].filter((row) => row.available),
    { id:"styles", icon:"◈", on:!!mix.creativeStyle?.length, label:"Styles", extra:mix.creativeStyle?.length ? " · "+mix.creativeStyle.length : "", click:"preferences.styles" },
    { id:"creative",icon:creative.enabled?"◉":"○",on:creative.enabled,label:"Creative mode",click:"creative.toggle",right:"creative.settings" },
    ...(creative.enabled ? [
      { id:"video",icon:creative.video?"◉":"○",on:creative.video,label:"Video Creator",click:"video.toggle",right:"video.settings" },
      ...["image","video"].map(kind=>generationControl(creative,kind)),
      ...creatorSwitches.map(control => creatorControl(control, creative)),
    ] : []),
    antiControl(s),
    { id:"rea",icon:inspectFiles?"◉":"○",on:inspectFiles,label:"REA",click:"rea.toggle",right:"rea.settings" },
    { id:"rea-animation",icon:inspection.enabled?"◉":"○",on:!!inspection.enabled,label:"REA-Animation",extra:inspection.automatic?" · VideoCreator":"",click:"rea-animation.toggle",right:"rea-animation.settings" },
    briefControl(s),
    ...[memoryControl(s)].filter((row) => row.available),
    { id:"auto-learn", icon:"◉", on:sidebarChoice(config, s.sessionID, "memoryLearn")!==false, label:"Auto-learn", click:"memory.learn", right:"memory.list" },
    { id:"mcp", icon:"⊙", on:!!mcp.active, color:mcp.failed?"warning":"success", label:"MCP servers", extra:" · "+mcp.label, click:"mcp.list", right:"mcp.settings" },
    { id:"promptqueue", icon:"≡", on:true, label:"Prompt queue", click:"prompts.queue", right:"prompts.schedule" },
    ...(delivery ? [
      delivery,
      { id:"together", icon:"≡", on:delivery.together, label:"Together · " + (delivery.together ? "Yes" : "No"), click:"codex.queue.together", right:"codex.queue" },
      { id:"organized", icon:"№", on:delivery.organized, label:"Organized · " + (delivery.organized ? "Yes" : "No"), click:"codex.queue.organized", right:"codex.queue", action:"Send ready prompts together as numbered requests" },
    ] : []),
    ...(showFableControls(s) ? [
      { id: "fallback", icon: fallback.enabled ? "◉" : "○", on: fallback.enabled, color: "success", label: fallback.enabled ? "Fable fallback on" : "Fable fallback off", click: "fable.fallback.toggle", right: "fable.fallback.settings" },
      { id: "backtofable", icon: back.enabled ? "◉" : "○", on: back.enabled, color: "success", label: back.enabled ? "Back to Fable on" : "Back to Fable off", click: "fable.upgrade.toggle", right: "fable.upgrade.settings" },
    ] : []),
    {
      id: "orchestrator",
      icon: orch ? "◉" : "○",
      on: orch,
      color: "success",
      label: `Orchestrator mode ${orch ? "on" : "off"}${routing ? " · routing on" : ""}`,
      hint: "right click for options",
      click: "orchestrator.toggle",
      right: "orchestrator.settings",
    },
    {
      id: "autoresume",
      icon: resumeOn ? "◉" : "○",
      on: resumeOn,
      color: "success",
      label: resumeOn ? `Auto-resume on · ${config.autoResumeMode === "one" ? "one at a time" : "all tabs"}` : "Auto-resume off",
      click: "auto.resume.toggle",
      right: "auto.resume.mode",
    },
    ...schedules.filter(row => row.id === "break"),
    ...(phone
      ? [
          { id: "remote", icon: phone.running ? "◉" : "○", on: phone.running, color: "success", label: phone.running ? `Remote server · ${phone.clients} connected` : "Remote server off", hint: "right click: settings", click: "remote.toggle", right: "remote.settings" },
          { id: "remoteconnect", icon: "⇄", on: false, color: "primary", label: "Remote connect", click: "remote.connect", right: "remote.connect" },
          botControl("discord"),
          botControl("app"),
        ]
      : []),
    accessControl(s), harnessControl(),
    {id:"sessioncost",icon:"≈",on:true,label:"Session Token Costs .md",click:"setup.context"},
  ]
}
