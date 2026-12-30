import { helpRef } from "../component/hover-help"
import { VoiceNotePlayer } from "../component/voicenote"
import { IncidentLog } from "../component/incidentlog"
import { agentIdentity } from "../../phone/tree.js"
import { clankerToolId, formatClankerTool } from "../../phone/tool-names.js"
import { indexedChildren } from "../context/codexusage"
import { TabView } from "../context/tabview.js"
import { subagentTitle, taskEntries as collectTasks } from "../context/tasklist"
import { movePrompt, sendPromptNow, promptActions, scheduleWaiting, selectedPrompt, selectForMerge } from "../component/queue"
import { waitingPrompt, queueDate } from "../context/promptqueue"
import { followupNotes } from "../context/followups"
import { activityStatus, foldedHistory, transcriptRows, visibleTranscriptParts } from "../context/transcriptrows"
export { TASK_KINDS, subagentTitle, titlecase } from "../context/tasklist"
import { MarkdownRenderable, TextAttributes } from "@opentui/core"
import { spawn } from "node:child_process"
import { useRenderer, useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createRenderEffect, createSignal, For, Match, on, onCleanup, onMount, Show, Switch, useContext } from "solid-js"
import { actions, refs, dockedSidebarWidth, showScrollbar, showThinking, expandedThinking, thinkingOpen, transcriptDetail } from "../context/app"
import { allCommands, shortcut, shortcutHints } from "../context/keymap"
import { dialog } from "../ui/dialog"
import { active, store } from "../context/tabs"
import { agentIndex, prettyModel, agentName } from "../context/session"
import { agentColor, alpha, mutedSyntax, syntax, theme } from "../context/theme"
import { Prompt, WorkSummary } from "../component/prompt"
import { Elapsed, Spinner } from "../component/spinner"
import { SplitBorder } from "../ui/border"
import { ShellDisplay, ToolView } from "./tools"
import { AttachmentPreview } from "../component/attachment"
import { ModBand, ModPanes, ModStatus, modPanesVisible } from "../component/mods"
import { GoalStatus } from "../component/goal"
import { Sidebars } from "./sidebar"
import { ElicitationPrompt, PermissionPrompt, QuestionPrompt } from "./permission"
import { Slot } from "../plugin/slots"
import { CodeModeView } from "../component/codeterm"
import { openCommand } from "../context/platform"
import { isLocalFileHref } from "../../web/markdown.js"
import { isRemoteLinkInput, openLinkedFile } from "../context/filelinks.js"

const chatTime = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" })
const chatWeekday = new Intl.DateTimeFormat(undefined, { weekday: "short" })
const chatDate = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" })

/** When a message was sent: "14:32" today, "Wed 14:32" this week, "19 Nov 14:32" before. */
export function messageTime(ms) {
  if (!ms) return ""
  const date = new Date(ms)
  if (!Number.isFinite(date.getTime())) return ""
  const now = new Date()
  const clock = chatTime.format(date)
  if (date.toDateString() === now.toDateString()) return clock
  if (now.getTime() - date.getTime() < 6 * 86_400_000) return `${chatWeekday.format(date)} ${clock}`
  return `${chatDate.format(date)} ${clock}`
}

export function duration(ms        ) {
  if (ms < 1000) return `${ms}ms`
  const seconds = ms / 1000
  if (seconds < 60) return `${seconds.toFixed(1)}s`
  const minutes = Math.floor(seconds / 60)
  return `${minutes}m ${Math.round(seconds % 60)}s`
}

// Commands follow the active view. The feed itself belongs to one concrete tab.
// Commands can also run from Home, where there is no mounted subscriber.
let focusedFeed
export const taskEntries = () => focusedFeed?.entries() ?? collectTasks(store, indexedChildren(store))
export const currentPlan = () => focusedFeed?.plan()

// Include indexed Codex threads even when the adapter replayed no Agent tool.
// A worker changing state should not change its position while cycling.
export function subagentParts(entries = taskEntries()) {
  return entries.filter((entry) => entry.part).sort((a, b) => a.order - b.order).map((entry) => ({ id: entry.part }))
}

/** Subagent result text without Claude Code's hand-back framing and trailing agent id. */
export function subagentResult(output        ) {
  let text = output.replace(/agentId:[\s\S]*$/, "")
  const marker = text.indexOf("The report follows:")
  if (marker >= 0) {
    text = text
      .slice(marker + "The report follows:".length)
      .split("\n")
      .map((line) => line.replace(/^ {2}/, ""))
      .join("\n")
  }
  return text.replace(/<usage>[\s\S]*?<\/usage>/g, "").trim()
}

export function openChild(id                    ) {
  active().openSubagent(id)
}

export function cycleChild(direction        ) {
  const list = subagentParts()
  if (!list.length) return
  const index = list.findIndex((part) => part.id === store.child)
  const next = index < 0 ? (direction === 1 ? 0 : list.length - 1) : (index + direction + list.length) % list.length
  openChild(list[next].id)
}

const MOD_PANE_WIDTH = 46
/**
 * Messages drawn at once. Every drawn message stays a live renderable that the renderer re-styles on each
 * frame (syntax highlighting), so a day-long transcript made Clanker-Code crawl. Older ones load when scrolled to.
 */
const TRANSCRIPT_WINDOW = 30
const HISTORY_PAGE = 6

export function Session(props) {
  const dimensions = useTerminalDimensions()
  const tab = active()
  const store = tab.store
  const view = props.views.visit(tab)
  const {feed, work} = view
  // Release orphaned replies after history replacement, edits or rewind.
  onMount(view.replies.clear)
  focusedFeed = feed
  onCleanup(() => { if (focusedFeed === feed) focusedFeed = undefined })
  const entries = feed.entries
  const selectedWorker = createMemo(() => store.child && entries().find((entry) => entry.part === store.child))
  const dockWidth = createMemo(() => dockedSidebarWidth(dimensions().width))
  const dockMods = createMemo(() => modPanesVisible() && dimensions().width >= 120 &&
    dimensions().width - dockWidth() - MOD_PANE_WIDTH >= 50)
  const [awayFromBottom, setAwayFromBottom] = createSignal(false)
  let scroll
  // A subagent opened from its saved log may have no row in the conversation any more: its stand-in then.
  const childPart = createMemo(() => (store.child ? (active().findToolPart(store.child) ?? store.logParts?.[store.child]) : undefined))
  const transcript = createMemo(() => (store.child ? (store.children[store.child] ?? []) : store.messages))
  const pausedPrompts = () => store.child ? [] : view.paused()
  const childResult = createMemo(() => {
    const part = childPart()
    if (!part?.output || part.status !== "completed" || selectedWorker()?.running) return
    // ACP echoes the last worker message as the tool result.
    if (part.id.startsWith("acp:")) {
      const last = transcript().at(-1)?.parts?.filter((p) => p.type === "text").map((p) => p.text).join("\n")
      if (last === part.output) return
      return part.output
    }
    return subagentResult(part.output)
  })
  // Pin the first mounted message while reading history. Appending a new
  // reply must not silently unmount a row above the reader and shift the view.
  let saved = view.position
  view.position = undefined
  if (saved && (saved.id !== store.sessionID || saved.child !== store.child ||
      transcript()[saved.start] !== saved.first)) saved = undefined
  const [pinnedStart, setPinnedStart] = createSignal(saved?.start)
  const windowStart = createMemo(() => Math.max(0, Math.min(pinnedStart() ?? Infinity, transcript().length - TRANSCRIPT_WINDOW)))
  const windowed = createMemo(() => transcript().slice(windowStart()))
  createEffect(on([() => store.child, () => store.sessionID], () => setPinnedStart(undefined), { defer: true }))
  onCleanup(() => {
    if (refs.scroll === scroll) refs.scroll = undefined
    if (!scroll || scroll.isDestroyed || tab.disposed || !awayFromBottom()) return
    const row = scroll.getChildren().find(item => item.id?.startsWith("msg-") && item.y + item.height > scroll.viewport.y)
    if (row) view.position = {id:store.sessionID, child:store.child, start:windowStart(),
      first:transcript()[windowStart()], anchor:row.id, offset:scroll.viewport.y-row.y}
  })
  // Long local reports open on their first line. Only a new report moves the reader.
  createEffect(on(()=>transcript().at(-1)?.id,id=>{
    if(saved || !id || transcript().at(-1)?.variant!=="local-record")return
    const box=scroll
    box?.afterLayout(()=>{
      if(box.isDestroyed || scroll!==box || transcript().at(-1)?.id!==id)return
      const row=box.getChildren().find(child=>child.id==="msg-"+id)
      if(row)box.scrollTo(Math.max(0,box.scrollTop+row.y-box.viewport.y))
    })
  }))
  // Jumping to a message: draw history back to it first if it is older than the drawn window.
  actions.reveal = (id        , highlight = false) => {
    const index = transcript().findIndex((m) => m.id === id)
    if (index >= 0 && index < windowStart()) setPinnedStart(Math.max(0, index - 5))
    const target = scroll
    setTimeout(() => { if (target && refs.scroll === target && !target.isDestroyed) target.scrollChildIntoView(`msg-${id}`) }, 0)
    // A found message lights up for a moment, like a match in a text editor.
    if (highlight) {
      setHighlighted(id)
      setTimeout(() => highlighted() === id && setHighlighted(undefined), 2500)
    }
  }
  // Wheel bursts and scrollbar callbacks can hit the top several times in
  // one frame. Mount a small page once, then restore the reading position
  // after OpenTUI has measured the new rows, before they are painted.
  let loadingHistory
  const showEarlier = () => {
    const box = scroll
    if (!box || loadingHistory === box || !windowStart()) return
    // Measure against a real row. While the older page is being mounted a
    // streaming answer can grow below it or a new message can replace the
    // array. Neither change should move the reader through the transcript.
    const first = box.getChildren().find(child => child.id?.startsWith("msg-"))
    const release = first && box.anchor(first)
    loadingHistory = box
    setPinnedStart(Math.max(0, windowStart() - HISTORY_PAGE))
    box.afterLayout(() => {
      release?.()
      if (box === loadingHistory) loadingHistory = undefined
    })
  }
  /** Cells across the transcript column (what a mod's band is laid out in). */
  const mainColumns = createMemo(
    () =>
      dimensions().width -
      dockWidth() -
      (dockMods() ? MOD_PANE_WIDTH : 0) -
      (dimensions().width < 44 ? 2 : 4),
  )
  // opencode's revert: the reverted prompt becomes a banner and everything after it is hidden.
  const revertIndex = createMemo(() => {
    const point = store.revert?.messageID
    return point && !store.child ? store.messages.findIndex((m) => m.id === point) : -1
  })

  // A revert to a prompt older than the drawn window: draw back to it, or its banner (restore with /redo) never shows.
  createEffect(() => {
    const index = revertIndex()
    if (index >= 0 && index < windowStart()) setPinnedStart(Math.max(0, index - 5))
  })

  const updateAway = () => {
    if (!scroll || saved) return
    const away = scroll.scrollTop + scroll.viewport.height < scroll.scrollHeight - 2
    setAwayFromBottom(away)
    if (scroll.scrollTop <= 0 && windowStart() > 0) showEarlier()
    else if (away && pinnedStart() == null) setPinnedStart(windowStart())
    else if (!away) setPinnedStart(undefined)
  }

  return (
    <TabView.Provider value={view}>
    <Sidebars entries={entries()}>
      <Show when={store.codeMode}>
        <CodeModeView
          session={active()}
          onExit={(id) => {
            const tab = active()
            tab.setStore("codeMode", false)
            // What happened in Code Mode is in the transcript: show it here.
            const conversation = id ?? tab.store.sessionID
            if (conversation) void tab.load(conversation, tab.store.title, false)
          }}
        />
      </Show>
      {/* The chat (its prompt included) is gone while Code Mode has the tab, so nothing else takes the keys. */}
      <Show when={!store.codeMode}>
      <box
        flexGrow={1}
        minWidth={0}
        minHeight={0}
        paddingBottom={1}
        paddingLeft={dimensions().width < 44 ? 1 : 2}
        paddingRight={dimensions().width < 44 ? 1 : 2}
      >
        <box flexGrow={1} minHeight={0} position="relative">
          <scrollbox
            ref={(r                     ) => {
              scroll = r
              refs.scroll = r
              if (saved) r.afterLayout(() => {
                if (r.isDestroyed || refs.scroll !== r || !saved) return
                const row = r.getChildren().find(item => item.id === saved.anchor)
                if (row) r.scrollTo(Math.max(0, r.scrollTop + row.y - r.viewport.y + saved.offset))
                saved = undefined
                updateAway()
              })
              r.verticalScrollBar.on("change", updateAway)
              // Content that shrinks under the reader (a folded activity row) scrolls nothing, so no scroll event
              // would take "Jump to latest" away (opencode 2.4.3).
              r.content?.on?.("resize", () => {
                if (awayFromBottom() && !r.isDestroyed) setAwayFromBottom(r.scrollTop + r.viewport.height < r.scrollHeight - 2)
              })
            }}
            viewportOptions={{ paddingRight: showScrollbar() ? 1 : 0 }}
            verticalScrollbarOptions={{
              paddingLeft: 1,
              visible: showScrollbar(),
              trackOptions: { backgroundColor: theme.backgroundElement, foregroundColor: theme.border },
            }}
            stickyScroll={true}
            stickyStart="bottom"
            flexGrow={1}
            onMouseScroll={updateAway}
          >
            <Show when={childPart()}>
              {(part) => <ChildHeader part={part()} entry={selectedWorker()} />}
            </Show>
            <Show when={windowStart() > 0}>
              <box flexShrink={0} paddingBottom={1} onMouseUp={() => showEarlier()}>
                <text fg={theme.textMuted}>
                  ▲ {windowStart()} earlier message{windowStart() === 1 ? "" : "s"} · scroll up or click to show
                </text>
              </box>
            </Show>
            <For each={windowed()}>
              {(message, index) => (
                <Switch>
                  <Match when={revertIndex() >= 0 && index() + windowStart() === revertIndex()}>
                    <RevertBanner />
                  </Match>
                  <Match when={revertIndex() >= 0 && index() + windowStart() > revertIndex()}>
                    <></>
                  </Match>
                  <Match when={message.repeat || (!store.child && message.followup === "paused" && waitingPrompt(message))}>
                    <></>
                  </Match>
                  <Match when={true}>
                    <MessageView message={message} />
                  </Match>
                </Switch>
              )}
            </For>
            <Show when={childResult()}>
              <box marginTop={1} paddingLeft={3} flexShrink={0}>
                <box border={["left"]} customBorderChars={SplitBorder.customBorderChars} borderColor={theme.success} paddingLeft={2}>
                  <text fg={theme.textMuted}>Result</text>
                  <markdown
                    syntaxStyle={syntax()}
                    content={childResult()}
                    fg={theme.markdownText}
                    bg={theme.background}
                    conceal={true}
                  />
                </box>
              </box>
            </Show>
            <Show when={!store.child && store.compacting}>
              <box marginTop={1}>
                <Divider color={theme.textMuted} label="Compacting" spinner />
              </box>
            </Show>
          </scrollbox>
        </box>
        <box height={1} flexShrink={0} flexDirection="row" justifyContent="flex-end">
          <Show when={awayFromBottom()}>
            <box
              paddingLeft={1}
              onMouseUp={() => {
                scroll?.scrollTo(scroll.scrollHeight)
                setAwayFromBottom(false)
              }}
            >
              <text fg={theme.textMuted}>Jump to latest ↓</text>
            </box>
          </Show>
        </box>
        <Show when={pausedPrompts().length}>
          <scrollbox height={Math.min(3, pausedPrompts().length)} flexShrink={0} scrollX={false}>
            <For each={pausedPrompts()}>{message => <UserMessageView message={message} pinned />}</For>
          </scrollbox>
        </Show>
        <box flexShrink={0}>
          <Switch>
            <Match when={store.questions[0]}>{(request           ) => <QuestionPrompt request={request()} />}</Match>
            <Match when={store.elicitations[0]}>{(entry           ) => <ElicitationPrompt entry={entry()} />}</Match>
            <Match when={store.permissions[0]}>{(request           ) => <PermissionPrompt request={request()} />}</Match>
            <Match when={childPart()}>
              {(part) => <SubagentFooter part={part()} entries={entries()} entry={selectedWorker()} />}
            </Match>
            <Match when={true}>
              <Show when={modPanesVisible() && !dockMods()}>
                <ModPanes placement="inline" columns={mainColumns()} />
              </Show>
              <ModBand columns={mainColumns()} />
              <Slot name="session_prompt" mode="replace" session_id={store.sessionID ?? ""}>
                <Prompt work={work()} right={<Slot name="session_prompt_right" session_id={store.sessionID ?? ""} />} />
              </Slot>
              <ModStatus />
              <GoalStatus />
            </Match>
          </Switch>
          <Show when={work() && (store.questions[0] || store.elicitations[0] || store.permissions[0] || childPart())}>
            <box flexDirection="row" justifyContent="flex-end">
              <WorkSummary counts={work()} columns={mainColumns()} />
            </box>
          </Show>
        </box>
      </box>
      </Show>
      <Show when={dockMods()}>
        <box flexShrink={0} width={MOD_PANE_WIDTH} paddingBottom={1}>
          <ModPanes placement="dock" columns={MOD_PANE_WIDTH} />
        </box>
      </Show>
    </Sidebars>
    </TabView.Provider>
  )
}

function ChildHeader(props) {
  const status = () => {
    const item = props.entry
    if (!item) return props.part.background ? "running" : props.part.status
    return item.running ? "running" : item.failed ? "failed" : item.indexed && !item.end ? "saved" : "completed"
  }
  return (
    <box marginTop={1} flexShrink={0} border={["left"]} customBorderChars={SplitBorder.customBorderChars} borderColor={theme.secondary}>
      <box paddingLeft={2} paddingTop={1} paddingBottom={1} backgroundColor={theme.backgroundPanel}>
        <text fg={theme.text} attributes={TextAttributes.BOLD}>
          {props.entry?.title ?? subagentTitle(props.part)}
        </text>
        <text fg={theme.textMuted}>
          {[status(), agentIdentity(props.entry)?.label, props.entry?.detail].filter(Boolean).join(" · ")}
        </text>
        <Show when={props.part.error}><text fg={theme.error}>{props.part.error}</text></Show>
      </box>
    </box>
  )
}

/** Footer shown instead of the prompt while viewing a subagent (port of opencode's subagent-footer). */
function SubagentFooter(props) {
  const list = createMemo(() => subagentParts(props.entries))
  const index = createMemo(() => list().findIndex((part) => part.id === props.part.id))
  const running = () => props.entry?.running ?? (props.part.status === "running" || props.part.status === "pending" || !!props.part.background)
  const failed = () => props.entry?.failed ?? (props.part.status === "error")
  const saved = () => props.entry?.indexed && !props.entry.end
  return (
    <box border={["left"]} borderColor={theme.secondary} customBorderChars={SplitBorder.customBorderChars}>
      <box paddingLeft={2} paddingRight={2} paddingTop={1} paddingBottom={1} backgroundColor={theme.backgroundElement} gap={1}>
        <box flexDirection="row" gap={1}>
          <Show when={running()} fallback={<text fg={failed() ? theme.error : saved() ? theme.textMuted : theme.success}>{failed() ? "✗" : saved() ? "◇" : "✓"}</text>}>
            <Spinner color={theme.secondary} />
          </Show>
          <text fg={theme.text} wrapMode="none" truncate flexShrink={1}>
            {props.entry?.title ?? subagentTitle(props.part)}
          </text>
          <text fg={theme.textMuted} flexShrink={0}>
            {index() >= 0 ? (index() + 1) + "/" + list().length : ""}
          </text>
        </box>
        <box flexDirection="row" gap={3}>
          <text fg={theme.text} onMouseUp={() => openChild(undefined)}>
            {shortcut("session.parent")} <span style={{ fg: theme.textMuted }}>Parent</span>
          </text>
          <Show when={list().length > 1}>
            <text fg={theme.text} onMouseUp={() => cycleChild(-1)}>
              {shortcut("session.child.prev")} <span style={{ fg: theme.textMuted }}>Prev</span>
            </text>
            <text fg={theme.text} onMouseUp={() => cycleChild(1)}>
              {shortcut("session.child.next")} <span style={{ fg: theme.textMuted }}>Next</span>
            </text>
          </Show>
        </box>
      </box>
    </box>
  )
}

/** Port of opencode's reverted-messages banner: click (or /redo) to bring them back. */
function RevertBanner() {
  const [hover, setHover] = createSignal(false)
  const reverted = createMemo(() => {
    const index = store.messages.findIndex((m) => m.id === store.revert?.messageID)
    return index < 0 ? 0 : store.messages.slice(index).filter((m) => m.type === "user").length
  })
  return (
    <box
      onMouseOver={() => setHover(true)}
      onMouseOut={() => setHover(false)}
      onMouseUp={() => actions.redo()}
      marginTop={1}
      flexShrink={0}
      border={["left"]}
      customBorderChars={SplitBorder.customBorderChars}
      borderColor={theme.backgroundPanel}
    >
      <box paddingTop={1} paddingBottom={1} paddingLeft={2} backgroundColor={hover() ? theme.backgroundElement : theme.backgroundPanel}>
        <text fg={theme.textMuted}>{reverted()} message reverted</text>
        <text fg={theme.textMuted}>
          <span style={{ fg: theme.text }}>{shortcut("session.redo")}</span> or /redo to restore
        </text>
        <Show when={store.revert?.files.length}>
          <box marginTop={1}>
            <For each={store.revert?.files ?? []}>
              {(file) => (
                <text fg={theme.text}>
                  {file.file}
                  <Show when={file.additions > 0}>
                    <span style={{ fg: theme.diffAdded }}> +{file.additions}</span>
                  </Show>
                  <Show when={file.deletions > 0}>
                    <span style={{ fg: theme.diffRemoved }}> -{file.deletions}</span>
                  </Show>
                </text>
              )}
            </For>
          </box>
        </Show>
      </box>
    </box>
  )
}

function Divider(props                                                   ) {
  return (
    <box flexDirection="row" alignItems="center">
      <box border={["top"]} borderColor={props.color} flexGrow={1} />
      <box flexDirection="row" gap={1} paddingLeft={1} paddingRight={1}>
        <Show when={props.spinner} fallback={<text fg={props.color}>◇</text>}>
          <Spinner color={props.color} />
        </Show>
        <text fg={props.color}>{props.label}</text>
      </box>
      <box border={["top"]} borderColor={props.color} flexGrow={1} />
    </box>
  )
}

/** The message a search jumped to (shown highlighted for a moment). */
const [highlighted, setHighlighted] = createSignal()

function MessageView(props                      ) {
  return (
    <Switch>
      <Match when={props.message.type === "user"}>
        <box marginTop={1} flexShrink={0} id={`msg-${props.message.id}`} backgroundColor={highlighted() === props.message.id ? theme.accent : undefined}>
          <UserMessageView message={props.message               } />
        </box>
      </Match>
      {/* A finished reply with nothing in it (Claude Code's "No response requested." to a background note) is not drawn. */}
      <Match when={props.message.type === "assistant" && !(props.message.end !== undefined && !props.message.parts.length && !props.message.error && !props.message.retry)}>
        <box flexShrink={0} id={`msg-${props.message.id}`} backgroundColor={highlighted() === props.message.id ? theme.backgroundElement : undefined}>
          <AssistantView message={props.message                    } />
        </box>
      </Match>
      <Match when={props.message.type === "notice"}>
        <box marginTop={1} flexShrink={0} id={`msg-${props.message.id}`}>
          <NoticeView message={props.message                 } />
        </box>
      </Match>
      <Match when={props.message.type === "shell"}>
        <box marginTop={1} flexShrink={0} id={`msg-${props.message.id}`}>
          <ShellMessageView message={props.message                } />
        </box>
      </Match>
    </Switch>
  )
}

/** The prompt's text split around what was pasted collapsed, so each paste can show as its placeholder. */
function pasteSegments(text        , pastes           = [])                                     {
  let segments                                     = [{ text }]
  for (const paste of pastes) {
    if (!paste.trim()) continue
    const next                  = []
    let done = false
    for (const segment of segments) {
      const at = done || segment.paste !== undefined ? -1 : segment.text.indexOf(paste)
      if (at < 0) {
        next.push(segment)
        continue
      }
      done = true
      next.push({ text: segment.text.slice(0, at) }, { text: "", paste }, { text: segment.text.slice(at + paste.length) })
    }
    segments = next
  }
  return segments.filter((segment) => segment.paste !== undefined || segment.text)
}

/** A pasted block, collapsed to "[Pasted ~N lines]" like in the prompt; a click expands or collapses it. */
function PasteBlock(props                  ) {
  const renderer = useRenderer()
  const [open, setOpen] = createSignal(false)
  const lines = () => props.text.split("\n").length
  return (
    <box
      flexShrink={0}
      onMouseUp={(event            ) => {
        // The message's own click opens its actions; a click here only folds the paste.
        event.stopPropagation()
        if (renderer.getSelection()?.getSelectedText()) return
        setOpen((value) => !value)
      }}
    >
      <text fg={theme.text} wrapMode="none">
        {/* The same highlighted chip as in the prompt (opencode's "extmark.paste" look). */}
        <span style={{ bg: theme.warning, fg: theme.background, bold: true }}>[Pasted ~{lines()} lines]</span>
        <span style={{ fg: theme.textMuted }}> {open() ? "▾ click to collapse" : "▸ click to expand"}</span>
      </text>
      <Show when={open()}>
        <box marginTop={1} paddingLeft={1} border={["left"]} customBorderChars={SplitBorder.customBorderChars} borderColor={theme.border}>
          <text fg={theme.text}>{props.text}</text>
        </box>
      </Show>
    </box>
  )
}

// Bare http(s) URLs in a prompt, cut like opencode's urlRanges: trailing punctuation is not part of the link.
function urlParts(text        ) {
  const parts = []
  let at = 0
  for (const match of text.matchAll(/https?:\/\/[^\s<>"'`]+/g)) {
    const href = match[0].replace(/[),.;:!?\]]+$/, "")
    if (!URL.canParse(href)) continue
    if (match.index > at) parts.push({ text: text.slice(at, match.index) })
    parts.push({ text: href, href })
    at = match.index + href.length
  }
  if (at < text.length) parts.push({ text: text.slice(at) })
  return parts
}

/** A prompt's text with its bare URLs drawn as links (the terminal knows them too: OSC 8). */
function LinkedText(props                  ) {
  const parts = createMemo(() => urlParts(props.text))
  return (
    <Show when={parts().some((part) => part.href)} fallback={<text fg={theme.text}>{props.text}</text>}>
      <text fg={theme.text}>
        <For each={parts()}>
          {(part) =>
            part.href ? (
              <a href={part.href} style={{ fg: theme.markdownLink, attributes: TextAttributes.UNDERLINE }}>
                {part.text}
              </a>
            ) : (
              <span>{part.text}</span>
            )
          }
        </For>
      </text>
    </Show>
  )
}

function openLink(url        ) {
  if (!/^https?:\/\//i.test(url)) return
  try {
    const [command, args] = openCommand(url)
    const child = spawn(command, args, { detached: true, stdio: "ignore", windowsHide: true })
    child.on("error", () => {})
    child.unref()
  } catch {}
}

let draggingPrompt
function UserMessageView(props                          ) {
  const renderer = useRenderer()
  const queueClick = (run, fastRemove=false) => {
    let pressed
    return {
      onMouseDown: e => {
        const ctrl=!!e.modifiers?.ctrl
        pressed = e.button===0 && (!ctrl || fastRemove) ?
          {tab:active(),id:props.message.id,revision:props.message.queueRevision,ctrl} : undefined
      },
      onMouseDrag: () => { pressed = undefined },
      onMouseUp: e => {
        const down=pressed
        pressed=undefined
        if (!down || e.button!==0 || dialog.open || renderer.getSelection()?.getSelectedText() ||
            down.tab!==active() || down.id!==props.message.id || down.revision!==props.message.queueRevision) return
        e.stopPropagation()
        if (fastRemove && down.ctrl && e.modifiers?.ctrl) return promptActions(down.tab,down.id,"removeNow")
        run(down.tab,down.id)
      },
    }
  }
  if (props.pinned) return (
    <box flexDirection="row" height={1} flexShrink={0} gap={1} backgroundColor={theme.backgroundPanel}>
      <text fg={theme.warning}>Paused</text>
      <text fg={theme.text} flexGrow={1} flexShrink={1} wrapMode="none" truncate
        {...queueClick(promptActions)}>{props.message.text.replace(/\s+/g," ").trim() || "Attached files"}</text>
      <text fg={theme.success} selectable={false} {...queueClick((tab,id)=>promptActions(tab,id,"resume"))}>Resume</text>
      <text fg={theme.primary} selectable={false} {...queueClick(promptActions)}>Options</text>
    </box>
  )
  const [hover, setHover] = createSignal(false)
  const color = createMemo(() => agentColor(agentIndex(store.mode === "plan" ? "plan" : "build")))
  return (
    <Show when={props.message.text.trim() || props.message.attachments?.length || props.message.voiceNotes?.length}>
      <box
        border={["left"]}
        borderColor={props.message.queued ? theme.border : color()}
        customBorderChars={SplitBorder.customBorderChars}
        backgroundColor={theme.backgroundPanel}
      >
        <box
          onMouseOver={() => setHover(true)}
          onMouseOut={() => setHover(false)}
          onMouseUp={(event) => {
            // Like opencode: a click opens the message actions, unless it ended a text selection.
            // Queued (not yet delivered) messages open it too, with the actions that apply to them.
            if (store.child || dialog.open) return
            // Ctrl can extend an old terminal selection even on a simple click.
            if (event.button === 0 && event.modifiers?.ctrl && waitingPrompt(props.message)) {
              renderer.clearSelection?.()
              return selectForMerge(active(), props.message.id)
            }
            if (renderer.getSelection()?.getSelectedText()) return
            // A click on a link in the message opens the link instead (opencode 2.4.3).
            const href = event && renderer.getLinkAt?.(event.x, event.y)
            if (href) return openLink(href)
            if (event.button===2 && waitingPrompt(props.message)) return scheduleWaiting(active(),props.message.id)
            actions.message(props.message.id)
          }}
          paddingTop={1}
          paddingBottom={1}
          paddingLeft={2}
          backgroundColor={hover() ? theme.backgroundElement : theme.backgroundPanel}
          flexShrink={0}
        >
          <For each={props.message.voiceNotes}>{note => <VoiceNotePlayer note={note} />}</For>
          <Show when={props.message.text.trim()}>
            <For each={pasteSegments(props.message.text, props.message.pastes)}>
              {(segment) => (
                <Show when={segment.paste !== undefined} fallback={<Show when={segment.text.trim()}><LinkedText text={segment.text.replace(/^\n+|\n+$/g, "")} /></Show>}>
                  <PasteBlock text={segment.paste } />
                </Show>
              )}
            </For>
          </Show>
          <Show when={props.message.attachments?.length}>
            <box flexDirection="column" gap={1} paddingTop={props.message.text.trim() ? 1 : 0}>
              <For each={props.message.attachments ?? []}>{(item) => <AttachmentPreview item={item} background={hover() ? theme.backgroundElement : theme.backgroundPanel} />}</For>
            </box>
          </Show>
          <Show when={props.message.time}>
            <text fg={theme.textMuted} wrapMode="none">
              {messageTime(props.message.time)}
            </text>
          </Show>
          <Show when={props.message.files.length || props.message.queued || props.message.unsent || props.message.followup}>
            <box flexDirection="row" paddingTop={1} gap={1} flexWrap="wrap">
              <Show when={props.message.followup}>
                <text fg={["unknown","incomplete"].includes(props.message.followup) ? theme.warning : theme.secondary}>{props.message.scheduledAt ? "Scheduled · "+queueDate(props.message.scheduledAt) : followupNotes[props.message.followup]}</text>
                <Show when={props.message.followup === "incomplete" && !store.child}>
                  <text fg={theme.textMuted} onMouseUp={() => active().changeWaiting(props.message.id,"remove")}>Dismiss</text>
                </Show>
              </Show>
              <Show when={props.message.unsent && !props.message.followup}>
                <text fg={theme.background}>
                  <span style={{ bg: store.pause ? theme.warning : theme.error, fg: theme.background, bold: true }}> {store.pause ? "PAUSED · waiting for Resume" : store.authRequired ? "NOT SENT · waiting for /login" : (props.message.unsentNote ?? "NOT SENT · reconnecting")} </span>
                </text>
              </Show>
              <Show when={props.message.queued}>
                <text fg={theme.background}>
                  <span style={{ bg: theme.warning, fg: theme.background, bold: true }}> QUEUED </span>
                </text>
              </Show>
              <Show when={waitingPrompt(props.message) && !store.child}>
                <box flexDirection="row" flexWrap="wrap" gap={1}
                  onMouseUp={e=>{ e.stopPropagation(); if (e.button===2) scheduleWaiting(active(),props.message.id) }}>
                  <Show when={props.message.solo}>
                    <text fg={theme.success}>Next · separate turn</text>
                  </Show>
                  <text bg={theme.primary} fg={theme.selectedListItemText}
                      ref={helpRef("Send waiting prompt", "Ask the harness to send this waiting prompt now. Some turns must wait for the current one to finish.")}
                      {...queueClick((tab,id) => sendPromptNow(tab,id,props.message.queueRevision,!!props.message.solo))}>{props.message.solo ? " Retry current turn " : " Send now "}</text>
                  <text fg={theme.warning} selectable={false} {...queueClick((tab,id)=>promptActions(tab,id,"pause"))}>Pause</text>
                  <Show when={props.message.solo && (active().waitingDelivery(props.message.id)?.reason ?? props.message.queueReason)}>
                    {reason => <text fg={theme.textMuted}>{reason()}</text>}
                  </Show>
                  <Show when={selectedPrompt(active(),props.message.id)}>
                    <text fg={theme.success}>Selected for merge · /prompts</text>
                  </Show>
                  <text fg={theme.primary} ref={helpRef("Reorder waiting prompt", "Drag this handle to another waiting prompt to move it in the queue.")} onMouseDown={e=>{if(e.button===0)draggingPrompt={tab:active(),id:props.message.id}}}
                    onMouseUp={e=>{if(draggingPrompt?.tab===active())active().changeWaiting(draggingPrompt.id,"move",props.message.id);draggingPrompt=undefined}}>≡</text>
                  <text fg={theme.primary} onMouseUp={e=>{if(!e.button)movePrompt(active(),props.message.id,e.modifiers?.ctrl?"first":-1)}}>↑</text>
                  <text fg={theme.primary} onMouseUp={e=>{if(!e.button)movePrompt(active(),props.message.id,e.modifiers?.ctrl?"last":1)}}>↓</text>
                  <text fg={theme.primary} ref={helpRef("Edit waiting prompt", "Change text while keeping position and attachments.")} {...queueClick((tab,id) => promptActions(tab,id,"edit"))}>Edit</text>
                  <text selectable={false} fg={theme.error} ref={helpRef("Remove waiting prompt", "Click to confirm. Ctrl+click to remove immediately.")} {...queueClick((tab,id) => promptActions(tab,id,"remove"),true)}>Remove</text>
                  <text fg={theme.primary} ref={helpRef("Prompt options", "All actions for this waiting prompt.")} {...queueClick(promptActions)}>⚙ Options</text>
                </box>
              </Show>
              <For each={props.message.files}>
                {(file) => (
                  <text fg={theme.text}>
                    <span style={{ bg: theme.accent, fg: theme.backgroundPanel, bold: true }}>
                      {file.endsWith("/") ? " dir " : " file "}
                    </span>
                    <span style={{ bg: theme.backgroundElement, fg: theme.textMuted }}> {file} </span>
                  </text>
                )}
              </For>
            </box>
          </Show>
        </box>
      </box>
    </Show>
  )
}

/** Steps drawn at once inside one reply (an hours-long turn can hold hundreds of tool calls). */
const PART_WINDOW = 80

function AssistantView(props                               ) {
  const allParts = visibleTranscriptParts(() => props.message, showThinking)
  const display = createMemo(() => transcriptRows(allParts(), transcriptDetail()))
  const rows = () => display().rows
  const [expanded, setExpanded] = createSignal(false)
  // Window after grouping so an append never splits a run or moves its header.
  const pinned = () => rows()[0]?.reasoningTokens ? 1 : 0
  const hiddenParts = createMemo(() => expanded() ? 0 : Math.max(0, rows().length - pinned() - PART_WINDOW))
  const history = createMemo(() => foldedHistory(rows(), pinned(), hiddenParts()))
  const visibleRows = createMemo(() => {
    if (!hiddenParts()) return rows()
    const tail = rows().slice(-PART_WINDOW)
    return pinned() ? [rows()[0], ...tail] : tail
  })
  const live = () => store.status === "running" && !store.child && props.message.end === undefined &&
    !props.message.retry && !store.permissions.length && !store.pause && !store.compacting
  return (
    <>
      <For each={history()}>
        {item => typeof item === "number" ? (
          <box marginTop={1} flexShrink={0} paddingLeft={3} ref={helpRef("Earlier steps", "Show the older steps in this reply that were folded to keep the view responsive.")} onMouseUp={() => setExpanded(true)}>
            <text fg={theme.textMuted}>▲ {item} earlier step{item === 1 ? "" : "s"} in this reply · click to show</text>
          </box>
        ) : (
          <box marginTop={1} flexShrink={0}>
            <Divider color={theme.textMuted} label={item.text} />
          </box>
        )}
      </For>
      <For each={visibleRows()}>
        {(part) => (
          <box marginTop={1} flexShrink={0}>
            <Show when={display().groups.get(part)} fallback={<PartView part={part} message={props.message} />}>
              {run => <ActivityRow parts={run()} live={live() && rows().at(-1) === part} message={props.message} />}
            </Show>
          </box>
        )}
      </For>
      <Show when={store.engine && live() && !display().groups.has(rows().at(-1)) &&
        !allParts().some((part) => part.type === "tool" ? !part.background && ["pending", "running"].includes(part.status)
          : part.type === "reasoning" ? part.end === undefined : part.type === "text" && !part.done)}>
        <box flexDirection="row" gap={1} paddingLeft={3} marginTop={1}>
          <Spinner>Working</Spinner>
          <Elapsed start={props.message.start} />
        </box>
      </Show>
      <Show when={props.message.retry}>
        {(retry                                              ) => (
          <box marginTop={1} paddingLeft={3}>
            <text fg={theme.error}>
              {retry().error} · retrying in {Math.round(retry().delay / 1000)}s (attempt {retry().attempt}/{retry().max})
            </text>
          </box>
        )}
      </Show>
      <Show when={props.message.end !== undefined}>
        <Show when={props.message.voiceNotes?.length}>
          <box paddingLeft={3} marginTop={1} flexShrink={0}>
            <text fg={theme.textMuted}>Spoken reply</text>
            <For each={props.message.voiceNotes}>{note => <VoiceNotePlayer note={note} reply />}</For>
          </box>
        </Show>
        <box marginTop={1} flexShrink={0}>
          <AssistantFooter message={props.message} />
        </box>
      </Show>
    </>
  )
}

const stepName = (part) => {
  const mcp = part.name.match(/^mcp__(.+?)__(.+)$/)
  if (["clanker","acode"].includes(mcp?.[1]) && mcp[2].startsWith("memory_")) return "Memory"
  const builtIn = clankerToolId(part)
  if (builtIn) return formatClankerTool(builtIn)
  return mcp ? mcp[2] : part.name
}

function ActivityRow(props) {
  const renderer = useRenderer()
  const status = createMemo(() => activityStatus(props.parts))
  const [toggle, setToggle] = createSignal()
  const [showAll, setShowAll] = createSignal(false)
  createEffect(on(expandedThinking, () => setToggle(undefined), { defer: true }))
  const open = () => toggle() ?? (status().thoughts > 0 && thinkingOpen())
  const busy = () => !!(props.live || status().running || status().thinking)
  const recent = () => status().running ?? (props.live && status().last)
  const backgroundKey = createMemo(() => {
    if (!props.live || !status().running || !shortcutHints()) return
    const command = allCommands().find(item => item.id === "session.background")
    if (command?.enabled?.()) return shortcut(command.id)
  })
  const hidden = () => showAll() ? 0 : Math.max(0, props.parts.length - PART_WINDOW)
  let header
  function fold(event) {
    if (event.button !== 0 || renderer.getSelection()?.getSelectedText()) return
    const scroll = refs.scroll
    const release = scroll?.anchor(header)
    setToggle(!open())
    scroll?.afterLayout(release)
  }
  return (
    <box flexShrink={0} gap={1}>
      <Show when={recent()}>{part => <RecentCommand part={part()} />}</Show>
      <box ref={el => { header = el }} paddingLeft={3} flexDirection="row" gap={1} onMouseUp={fold}>
        <Show when={!open() && busy()} fallback={<text selectable={false} fg={theme.textMuted}>{open() ? "−" : "+"}</text>}>
          <Spinner />
        </Show>
        <text selectable={false} fg={theme.textMuted} wrapMode="none" truncate ref={helpRef("Activity", "Show or hide these commands and available summaries.")}>
          {status().label}
          <Show when={status().failed}><span style={{ fg: theme.error }}> · {status().failed} failed</span></Show>
          <Show when={status().background}><span> · {status().background} Background</span></Show>
        </text>
      </box>
      <Show when={open()}>
        <Show when={hidden()}>
          <text fg={theme.textMuted} onMouseUp={() => setShowAll(true)}>   ▲ {hidden()} earlier steps · click to show</text>
        </Show>
        <For each={hidden() ? props.parts.slice(hidden()) : props.parts}>
          {part => <PartView part={part} message={props.message} grouped />}
        </For>
      </Show>
      <Show when={backgroundKey()}>
        <box paddingLeft={3}>
          <text fg={theme.textMuted}>Press <span style={{ fg: theme.text }}>{backgroundKey()}</span> to move running work to the background</text>
        </box>
      </Show>
    </box>
  )
}

function RecentCommand(props) {
  const shell = () => props.part.name === "Bash" && !clankerToolId(props.part)
  const label = () => shell() ? "Shell" : stepName(props.part)
  const state = () => {
    const part = props.part
    if (part.status === "error" || part.result?.exitCode) return "failed"
    if (part.background || part.input?.run_in_background) return "background"
    return part.status === "completed" ? "finished" : part.status
  }
  const description = createMemo(() => {
    const part = props.part
    const text = (shell() && (part.input?.command || part.input?.cmd)) || part.title || part.input?.description
    return typeof text === "string" ? text.slice(0, 512).replace(/\s+/g, " ").trim() : ""
  })
  return (
    <box paddingLeft={3}>
      <text fg={theme.textMuted} wrapMode="none" truncate>
        <span style={{ fg: state() === "failed" ? theme.error : theme.primary }}>↳ {label()} {state()}</span>
        <Show when={description()}><span> · {description()}</span></Show>
      </text>
    </box>
  )
}

/** A reply's steps as Code Mode-style JavaScript: Code steps as written, other tool calls as the call they were. */
export function stepsAsCode(parts) {
  const lines = []
  const short = (value) => {
    const text = JSON.stringify(value, (key, item) => (typeof item === "string" && item.length > 240 ? item.slice(0, 237) + "…" : item))
    return text && text.length > 400 ? text.slice(0, 397) + "…" : text
  }
  for (const part of parts) {
    if (part.type === "reasoning" && showThinking()) {
      const first = part.text.trim().split("\n")[0]
      if (first) lines.push(`// thinking: ${first.slice(0, 110)}`)
    } else if (part.type === "tool") {
      if (/^(REPL|Eval)$/.test(part.name)) {
        const code = typeof part.input?.code === "string" ? part.input.code : Object.values(part.input ?? {}).find((value) => typeof value === "string") ?? ""
        lines.push("// Code (Code Mode)", code.trimEnd())
      } else {
        const builtIn = clankerToolId(part)
        const name = builtIn ? `clanker.${builtIn}` : part.name.replace(/^mcp__(.+?)__/, "$1.")
        lines.push(`await ${name}(${short(part.input ?? {})})`)
      }
      const output = String(part.output ?? part.error ?? "").trim().split("\n")[0]
      if (part.status === "error") lines.push(`// ✗ ${output.slice(0, 110)}`)
      else if (output) lines.push(`// → ${output.slice(0, 110)}`)
    }
  }
  return lines.join("\n")
}

function AssistantFooter(props                               ) {
  const dimensions = useTerminalDimensions()
  // "</>": this reply's steps as code (Code Mode's own code, or the calls as Code Mode would write them).
  const [codeOpen, setCodeOpen] = createSignal(false)
  const hasSteps = createMemo(() => props.message.parts.some((part) => part.type === "tool"))
  const elapsed = createMemo(() => (props.message.end && props.message.start ? props.message.end - props.message.start : 0))
  const name = () => agentName(props.message.agent)
  // tok/s over the time tokens were actually streaming (tools and waiting excluded), like opencode's Zen meter.
  const speed = createMemo(() => {
    const tokens = props.message.outputTokens ?? 0
    const ms = props.message.streamMs ?? 0
    if (!props.message.end || tokens < 20 || ms < 200) return undefined
    const tps = (tokens / ms) * 1000
    return `${tokens.toLocaleString()} tok · ${tps >= 100 ? Math.round(tps) : tps.toFixed(1)} tok/s`
  })
  return (
    <>
      <Show when={props.message.error && !props.message.interrupted}>
        <box paddingLeft={3} marginBottom={1}>
          <text fg={theme.error}>Error: {props.message.error}</text>
        </box>
      </Show>
      <Show when={codeOpen()}>
        <box marginBottom={1}>
          <PartView part={{ type: "text", id: `${props.message.id}:code`, text: "```js\n" + stepsAsCode(props.message.parts) + "\n```", done: true }} message={props.message} />
        </box>
      </Show>
      <box paddingLeft={3} flexDirection="row" gap={1}>
        <Show when={hasSteps()}>
          <text fg={codeOpen() ? theme.primary : theme.textMuted} flexShrink={0} onMouseUp={() => setCodeOpen((open) => !open)}>
            {"</>"}
          </text>
        </Show>
        <text>
          <span style={{ fg: props.message.error ? theme.textMuted : agentColor(agentIndex(props.message.agent)) }}>{name()}</span>
          <Show when={dimensions().width >= 28 && props.message.model}>
            <span style={{ fg: theme.textMuted }}> · {prettyModel(props.message.model)}</span>
            <Show when={props.message.effort}>
              <span style={{ fg: theme.textMuted }}> · {props.message.effort}</span>
            </Show>
          </Show>
          <Show when={elapsed() > 0 && (dimensions().width < 28 || dimensions().width >= 36)}>
            <span style={{ fg: theme.textMuted }}> · {duration(elapsed())}</span>
          </Show>
          <Show when={speed() && dimensions().width >= 60}>
            <span style={{ fg: theme.textMuted }}> · {speed()}</span>
          </Show>
          <Show when={(props.message.end || props.message.start) && dimensions().width >= 44}>
            <span style={{ fg: theme.textMuted }}> · {messageTime(props.message.end || props.message.start)}</span>
          </Show>
          <Show when={props.message.interrupted}>
            <span style={{ fg: theme.textMuted }}> · interrupted</span>
          </Show>
        </text>
      </box>
    </>
  )
}

function PartView(props                                           ) {
  return (
    <Switch>
      <Match when={props.part.type === "compaction"}>
        <Divider color={theme.textMuted} label={props.part.text} />
      </Match>
      <Match when={props.part.type === "text" && props.part.progress && !props.part.plan}>
        <ProgressView part={props.part} />
      </Match>
      <Match when={props.part.type === "text"}>
        <TextPartView part={props.part            } />
      </Match>
      <Match when={props.part.type === "reasoning"}>
        <ReasoningView part={props.part} grouped={props.grouped} />
      </Match>
      <Match when={props.part.type === "tool"}>
        <ToolView part={props.part} grouped={props.grouped} />
      </Match>
    </Switch>
  )
}

function ProgressView(props) {
  const renderer = useRenderer()
  const [toggle, setToggle] = createSignal()
  const open = () => toggle() ?? transcriptDetail() !== "low"
  return (
    <box flexShrink={0}>
      <box paddingLeft={3} onMouseUp={(event) => {
        if (event.button === 0 && !renderer.getSelection()?.getSelectedText()) setToggle(!open())
      }}>
        <text fg={theme.textMuted} wrapMode="none" truncate>
          {open() ? "▾ Progress" : "▸ Progress · " + reasoningTitle(props.part.text)}
        </text>
      </box>
      <Show when={open()}><TextPartView part={props.part} /></Show>
    </box>
  )
}

// OpenTUI owns the Markdown tree while attached. On a tab switch detach
// completed text before its parent is destroyed. Links and click state live
// on the fresh parent, so no input handlers outlive the focused tab.
function ReplyMarkdown(props) {
  const cache = useContext(TabView)?.replies
  const tab = active()
  let host, node
  const element = <box ref={el => { host = el }} flexShrink={0} />
  createRenderEffect(() => {
    const part = props.part
    const content = part.text.trim()
    const style = syntax()
    const fg = theme.markdownText, bg = theme.background, border = theme.border
    if (!node) {
      node = cache?.take(part,host,style) ?? new MarkdownRenderable(host.ctx, {
        syntaxStyle:style, content, streaming:!part.done, internalBlockMode:"top-level",
        tableOptions:{style:"grid",cellPaddingX:1,borderColor:border}, conceal:true, fg, bg,
      })
      host.add(node)
    } else {
      if (node.syntaxStyle !== style) {
        node.syntaxStyle = style
        node.fg = fg
        node.bg = bg
        node.tableOptions = {style:"grid",cellPaddingX:1,borderColor:border}
      }
      if (node.content !== content) node.content = content
      if (node.streaming !== !part.done) node.streaming = !part.done
    }
  })
  onCleanup(() => {
    if (node && !tab.disposed && active() !== tab) cache?.keep(props.part,host,node)
  })
  return element
}

function TextPartView(props                    ) {
  const renderer = useRenderer()
  let pressed
  const linkAt = (event) => renderer.getLinkAt?.(event.x, event.y)
  return (
    <box paddingLeft={3} flexShrink={0}
      onMouseDown={(event) => {
        pressed = undefined
        if (![0, 2].includes(event.button) || event.modifiers?.ctrl || event.modifiers?.shift || dialog.open || isRemoteLinkInput()) return
        const href = linkAt(event)
        if (href && (isLocalFileHref(href) || /^https?:\/\//i.test(href))) {
          pressed = { href, button: event.button, x: event.x, y: event.y }
        }
      }}
      onMouseDrag={() => { pressed = undefined }}
      onMouseUp={(event) => {
        const click = pressed
        pressed = undefined
        if (!click || click.button !== event.button || click.x !== event.x || click.y !== event.y ||
          dialog.open || isRemoteLinkInput() || renderer.getSelection()?.getSelectedText() || click.href !== linkAt(event)) return
        if (isLocalFileHref(click.href)) {
          event.stopPropagation()
          void openLinkedFile(click.href, store.cwd, event.button === 2 ? "file" : "directory")
        } else if (event.button === 0) {
          event.stopPropagation()
          openLink(click.href)
        }
      }}
    >
      <Show when={props.part.plan}>
        <text fg={theme.textMuted}>Proposed plan</text>
      </Show>
      <ReplyMarkdown part={props.part} />
    </box>
  )
}

function reasoningTitle(text        ) {
  const heading = text.match(/^\s*\*\*(.+?)\*\*/)
  if (heading) return heading[1]
  const first = text.trim().split("\n", 1)[0]
  return first.length > 60 ? first.slice(0, 59) + "…" : first
}

function ReasoningView(props                         ) {
  const renderer = useRenderer()
  const [toggled, setToggled] = createSignal()
  createEffect(on(thinkingOpen, () => setToggled(undefined), {defer:true}))
  const expanded = () => toggled() ?? thinkingOpen()
  const done = () => props.part.end !== undefined
  const content = createMemo(() => (props.part.text ?? "").replaceAll("[REDACTED]", "").trim())
  const fg = () => (expanded() ? alpha(theme.warning, 0.6) : theme.warning)
  // No length when it isn't known: reopened conversations (and whole thinking blocks) get start = end, not "0ms".
  const elapsed = () => (props.part.end && props.part.start && props.part.end > props.part.start ? duration(props.part.end - props.part.start) : undefined)
  if (props.grouped) return (
    <box marginLeft={2} paddingLeft={1} paddingRight={1} border={["left"]} borderColor={theme.border} flexShrink={0}>
      <box flexDirection="row" gap={1}>
        <Show when={!done()}><Spinner color={theme.warning} /></Show>
        <text fg={theme.warning} onMouseUp={event => {
          if (!event.button && !renderer.getSelection()?.getSelectedText()) setToggled(!(toggled() ?? true))
        }}>
          {done() ? elapsed() ? "Thought: " + elapsed() : "Thought" : "Thinking"}
          <Show when={toggled() === false}><span> +</span></Show>
        </text>
        <Show when={!done()}><Elapsed start={props.part.start} /></Show>
      </box>
      <Show when={toggled() !== false && content()}><text fg={theme.textMuted}>{content()}</text></Show>
    </box>
  )
  return (
    <box paddingLeft={3} paddingRight={1} flexDirection="column" flexShrink={0} overflow="hidden">
      <box flexDirection="row" gap={1} onMouseUp={(event) => {
        if (event.button === 0 && content() && !renderer.getSelection()?.getSelectedText()) setToggled(!expanded())
      }}>
        <Show when={content()}><text fg={fg()} flexShrink={0}>{expanded() ? "▾" : "▸"}</text></Show>
        <Show when={!done()}><Spinner color={fg()} /></Show>
        <text fg={fg()} wrapMode="none" truncate flexShrink={1}>
          <span>{props.part.reasoningTokens ? `Thinking · ${props.part.reasoningTokens.toLocaleString()} tokens` : done() ? "Thought" : "Thinking"}</span>
          <Show when={done() && (props.part.start || props.part.end)}>
            <span style={{ fg: theme.textMuted }}> {messageTime(props.part.start || props.part.end)}</span>
          </Show>
          <Show when={!expanded() && content() && !props.part.reasoningTokens}>
            <span> · {reasoningTitle(content())}</span>
          </Show>
        </text>
        <Show when={!done()}><Elapsed start={props.part.start} /></Show>
        <Show when={elapsed()}><text fg={theme.textMuted} flexShrink={0}>{elapsed()}</text></Show>
      </box>
      <Show when={expanded() && content()}>
        <box marginTop={1}>
          <box border={["left"]} customBorderChars={SplitBorder.customBorderChars} borderColor={theme.backgroundElement} paddingLeft={1}>
            <code
              filetype="markdown"
              drawUnstyledText={false}
              streaming={!done()}
              syntaxStyle={mutedSyntax()}
              content={content()}
              conceal={true}
              fg={theme.textMuted}
            />
          </box>
        </box>
      </Show>
    </box>
  )
}

function NoticeView(props                            ) {
  return (
    <Switch>
      <Match when={props.message.variant === "local-record"}><IncidentLog /></Match>
      <Match when={props.message.variant === "compaction"}>
        <Divider color={theme.textMuted} label={props.message.text} />
      </Match>
      <Match when={props.message.variant === "command"}>
        <box
          border={["left"]}
          customBorderChars={SplitBorder.customBorderChars}
          borderColor={theme.background}
          backgroundColor={theme.backgroundPanel}
          paddingTop={1}
          paddingBottom={1}
          paddingLeft={2}
          paddingRight={2}
        >
          <markdown syntaxStyle={syntax()} content={props.message.text.trim()} fg={theme.markdownText} bg={theme.backgroundPanel} conceal={true} />
        </box>
      </Match>
      <Match when={true}>
        <ClampedNotice message={props.message} />
      </Match>
    </Switch>
  )
}

/** A notice longer than three lines shows its first three; a click shows the rest (and folds it again). */
function ClampedNotice(props) {
  const [open, setOpen] = createSignal(false)
  const lines = createMemo(() => String(props.message.text ?? "").split("\n"))
  const long = () => lines().length > 3
  return (
    <box paddingLeft={3} paddingRight={1} onMouseUp={() => long() && setOpen((value) => !value)}>
      <text fg={props.message.variant === "error" ? theme.error : props.message.variant === "warning" ? theme.warning : theme.textMuted}>
        {props.message.variant === "error" ? "Error: " : ""}
        {long() && !open() ? lines().slice(0, 3).join("\n") : props.message.text}
      </text>
      <Show when={long()}>
        <text fg={theme.textMuted}>{open() ? "▲ click to fold" : `▼ ${lines().length - 3} more lines · click to expand`}</text>
      </Show>
    </box>
  )
}

function ShellMessageView(props                           ) {
  return (
    <ShellDisplay
      command={props.message.command}
      running={props.message.running}
      output={props.message.output}
      error={
        !props.message.running && props.message.exitCode !== null && props.message.exitCode !== 0
          ? `Command exited with code ${props.message.exitCode}`
          : undefined
      }
    />
  )
}

export function useRendererSafe() {
  return useRenderer()
}

export { TextAttributes }
