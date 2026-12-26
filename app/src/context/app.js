import { sidebarChoice, saveSidebarChoice } from "./setupchoices.js"
import { createSignal } from "solid-js"
import { config, configRevision, saveConfig } from "./config"
import { active } from "./tabs"
import { panelLayout } from "./sidebar-layout.js"

// Route and prompt mode belong to the focused tab.
export const route = () => active().store.view
export const setRoute = (view                    ) => active().setStore("view", view)
export const promptMode = () => active().store.promptMode
export const setPromptMode = (mode                    ) => active().setStore("promptMode", mode)

/** Coarse clock for countdowns (usage reset timers). */
export const [clock, setClock] = createSignal(Date.now())
setInterval(() => setClock(Date.now()), 30_000).unref()

const [overlayOpen, setOverlayOpen] = createSignal(false)
export const dismissSidebars = () => setOverlayOpen(false)

function viewSetting(key) {
  configRevision()
  return sidebarChoice(config, active().store.sessionID, key)
}
export const showThinking = () => viewSetting("thinking") !== "hide"
export const [showDetails, setShowDetails] = createSignal(config.showDetails !== false)
export const [showScrollbar, setShowScrollbar] = createSignal(config.scrollbar === true)

export function sidebarPlacement() {
  configRevision()
  return ["left", "right"].includes(config.sidebarPlacement) ? config.sidebarPlacement : "both"
}

export function sidebarLayout(columns) {
  return panelLayout(columns, sidebarPlacement())
}

export function sidebarShown(columns) {
  configRevision()
  return sidebarLayout(columns).docked ? config.sidebarMode !== "hide" : overlayOpen()
}

// A temporary overlay does not change the user's normal desktop layout.
export function toggleSidebars(columns) {
  if (!sidebarLayout(columns).docked) return setOverlayOpen(value => !value)
  config.sidebarMode = sidebarShown(columns) ? "hide" : "auto"
  saveConfig()
}

export function chooseSidebars(columns, placement) {
  if (placement !== "hide") config.sidebarPlacement = placement
  config.sidebarMode = placement === "hide" ? "hide" : "auto"
  setOverlayOpen(placement !== "hide" && !sidebarLayout(columns).docked)
  saveConfig()
}

// The composer, transcript, mod panes and file previews all use the same sum.
export function dockedSidebarWidth(columns) {
  return sidebarShown(columns) ? sidebarLayout(columns).reserved : 0
}

export const expandedThinking = () => viewSetting("thinkingExpanded")
export const thinkingOpen = () => expandedThinking() ?? transcriptDetail() === "high"
export function toggleExpandedThinking() {
  saveSidebarChoice(config, active().store.sessionID, "thinkingExpanded", !thinkingOpen())
  saveConfig()
}

export function toggleThinking() {
  const next = !showThinking()
  saveSidebarChoice(config, active().store.sessionID, "thinking", next ? "show" : "hide")
  saveConfig()
}

/**
 * Low groups completed tools. Medium lists each step. High also opens details.
 * Thinking rows remain individually accessible unless explicitly hidden.
 */
export const transcriptDetail = () => {
  const detail = viewSetting("transcriptDetail")
  return ["low", "medium", "high"].includes(detail) ? detail : "low"
}
export function cycleTranscriptDetail() {
  const next = { low: "medium", medium: "high", high: "low" }[transcriptDetail()]
  saveSidebarChoice(config, active().store.sessionID, "transcriptDetail", next)
  saveConfig()
  return next
}

export function toggleDetails() {
  const next = !showDetails()
  setShowDetails(next)
  config.showDetails = next
  saveConfig()
}

export function toggleScrollbar() {
  const next = !showScrollbar()
  setShowScrollbar(next)
  config.scrollbar = next
  saveConfig()
}

/** Transcript → app hooks (app.tsx fills them in; it owns the dialogs and the prompt). */
export const actions = {
  task: (_entry) => {},
  /** opencode's "Message Actions" for a user message: Revert / Copy / Fork. */
  message: (_id        ) => {},
  /** Choose how long to pause the focused tab. */
  pause: () => {},
  /** Ask, then restore what a revert hid (click on the "reverted" banner). */
  redo: () => {},
  /** Scroll the transcript to a message, drawing older history first if it isn't drawn (session.tsx). */
  reveal: (id        , _highlight = false) => void refs.scroll?.scrollChildIntoView(`msg-${id}`),
}

export const refs = {
  prompt: undefined                                  ,
  scroll: undefined                                   ,
}

/** Prompt draft of the focused tab (kept per tab so switching doesn't lose unsent text). */
export const draft = new Proxy({}                                      , {
  get: (_, key) => (active().draft       )[key],
  set: (_, key, value) => {
    ;(active().draft       )[key] = value
    return true
  },
})

export function focusPrompt() {
  const input = refs.prompt
  if (input && !input.isDestroyed) input.focus()
}

let exitHandler
export function setExitHandler(fn                         ) {
  exitHandler = fn
}
/** Quit Agent Code (`code` 75 inside an acode-box: the launcher starts it again). */
export function exit(code         ) {
  exitHandler?.(code)
}
