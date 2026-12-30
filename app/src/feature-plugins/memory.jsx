import { sidebarChoice, saveSidebarChoice } from "../context/setupchoices.js"
// One Markdown library per project or box. A conversation chooses which notes stay open.
import { TextAttributes } from "@opentui/core"
import { useRenderer, useTerminalDimensions } from "@opentui/solid"
import { spawnSync } from "node:child_process"
import { existsSync, rmSync } from "node:fs"
import path from "node:path"
import { createEffect, createMemo, createSignal, For, on, Show } from "solid-js"
import { config, configRevision, saveConfig } from "../context/config"
import { chatMemoryBudget, memoryEnabled, setChatMemoryBudget, setMemoryPaused } from "../context/conversations"
import { memoryControl } from "../context/preferences"
import { memoryOptions } from "../context/memory-options.js"
import { PlanRow } from "../component/control-row"
import { registerPromptPart, registerSettingsPart, registerToolPart } from "../context/session"
import { boxMemoryChoices, selectBoxMemory, refreshIndex, setOpen, saveMemory, indexInContext, listArchived, listMemories, markMemoryUse, memoryPrompt, memoryTools, openCost, openMemories, openMemoriesChanged, restoreArchived, sessionStore } from "./memorytools"
import { active, appendContext, store, tabs } from "../context/tabs"
import { syntax, theme } from "../context/theme"

import { dialog, DialogConfirm, DialogPrompt, DialogSelect } from "../ui/dialog"
import { toast } from "../ui/toast"
import { boxDir } from "../context/box"



const TYPES = ["user", "feedback", "project", "reference"]
const TYPE_TITLE                         = { user: "About you", feedback: "How to work", project: "Project", reference: "References" }
const typeColor = (type        ) =>
  type === "user" ? theme.primary : type === "feedback" ? theme.warning : type === "project" ? theme.success : type === "reference" ? theme.info : theme.textMuted

export function memoryDir(cwd = store.cwd) {
  return sessionStore({ cwd }).dir
}

const storeName = () => boxDir ? "box" : "shared project"
const [version, setVersion] = createSignal(0)
const bump = () => setVersion((value) => value + 1)

export function memories() {
  version()
  return listMemories(sessionStore(store))
}

const noteId = (note) => note.id ?? path.basename(note.file, ".md")
const noteKey = (name) => name.toLowerCase().replace(/\.md$/, "")
function noteLabel(note) {
  if (!boxDir) return note.name
  const scope = note.project ? `Project ${note.project}` : "Shared"
  return `${scope} · ${note.name}`
}
const selected = (note, names = openMemories(store.sessionID), notes = memories()) => names.some((name) => {
  const key = noteKey(name)
  const exact = notes.find((item) => noteKey(noteId(item)) === key)
  return exact ? exact.file === note.file : notes.find((item) => noteKey(item.name) === key)?.file === note.file
})

function toggleMemory(note) {
  if (!note) return
  if (!useOn()) return toast.show({ variant: "info", message: "Turn on memory for this conversation first" })
  const id = store.sessionID
  if (!id) return toast.show({ variant: "info", message: "Start a session first" })
  const before = openMemories(id)
  const notes = memories()
  const close = selected(note, before, notes)
  try {
    setOpen(id, close ? before.filter((name) => !selected(note, [name], notes)) : [...before, noteId(note)])
    if (!close) markMemoryUse(id, [note])
  } catch (error) {
    return toast.show({ variant: "error", message: "Could not save open notes. " + error.message })
  }
  toast.show({ variant: "info", message: close ? "Closed for future turns" : "Open for this conversation from the next message" })
}

function readAllMemory() {
  if (!useOn()) return toast.show({ variant: "info", message: "Turn on memory for this conversation first" })
  const notes = memories()
  if (!notes.length) return toast.show({ variant: "info", message: "No memories saved yet" })
  appendContext("Project notes selected as reference material for this conversation:\n\n" +
    notes.map((m) => "## " + m.name + "\n" + m.body).join("\n\n"))
  toast.show({ variant: "success", message: "Added " + notes.length + " notes to this tab once" })
}

function remember(content, type = "user", name) {
  saveMemory(sessionStore(store), { name: boxDir ? "MEMORY" : name || content.split(/[.\n]/)[0], content, type, mode: boxDir ? "append" : "new" })
  bump()
}

function forget(memory) {
  const notes = memories()
  const open = openMemories(store.sessionID)
  const remaining = open.filter((name) => !selected(memory, [name], notes))
  rmSync(memory.file, { force: true })
  if (remaining.length !== open.length) setOpen(store.sessionID, remaining)
  refreshIndex(sessionStore(store))
  bump()
}

function setFlag(key                             , value         ) {
  if (key === "memoryLearn") saveSidebarChoice(config, store.sessionID, key, value)
  else config[key] = value
  saveConfig()
  bump()
  for (const tab of tabs()) if (tab.live && tab.store.status === "idle") void tab.restart()
}
const useOn = () => (version(), memoryEnabled(store.sessionID))
function toggleConversationMemory() {
  const id = store.sessionID
  if (!id) return toast.show({ variant: "info", message: "Start a session first" })
  if (config.memoryUse === false) return toast.show({ variant: "info", message: "Enable memory globally in /memories first" })
  const pause = useOn()
  try {
    setMemoryPaused(id, pause)
  } catch (error) {
    return toast.show({ variant: "error", message: "Could not save memory setting. " + error.message })
  }
  for (const tab of tabs()) tab.refreshProfile({ memory: tab.store.sessionID === id })
  toast.show({ variant: "info", message: pause ? "Memory paused · open notes kept" : "Memory resumes with the next message" })
}
const learnOn = () => (version(), configRevision(), sidebarChoice(config, store.sessionID, "memoryLearn") !== false)

const optionsNow = () => (configRevision(), memoryOptions(config))
const check = (on) => <text fg={on ? theme.success : theme.textMuted}>{on ? "[x]" : "[ ]"}</text>

function setMemoryOption(key, value) {
  config.memoryOptions = { ...config.memoryOptions, [key]: value }
  saveConfig()
  bump()
  for (const tab of tabs()) tab.refreshProfile()
}

const settings = [
  { key: "relevance", title: "Automatic relevance", description: "Bring in short abstracts of notes relevant to the request" },
  { key: "recent", title: "Recent priority", description: "Favor recently updated notes and their newest passages" },
  { key: "chunks", title: "Summaries and chunking", description: "Use shorter summaries and relevant sections of long notes" },
  { key: "budgetEnabled", title: "Memory token budget", description: "Limit the memory added automatically" },
  { key: "budgetTokens", title: "Edit default token budget", min: 256, max: 64000, unit: "tokens" },
  { key: "chat-budget", title: "Edit this conversation’s budget", min: 256, max: 64000, unit: "tokens" },
  { key: "conflicts", title: "Conflict detection", description: "Flag potentially conflicting notes for review" },
  { key: "archive", title: "Archivise", description: "Move unused notes to the archive after compactions" },
  { key: "archiveAfter", title: "Edit archive threshold", min: 1, max: 1000, unit: "unused compacts" },
  { key: "checkArchive", title: "Check archive", description: "Search archived notes when the request may need them" },
]
const forgetSettings = [
  { key: "autoForget", title: "Auto-forget", description: "Close inactive notes in this chat and keep the saved files" },
  { key: "forgetAfter", title: "Edit auto-forget threshold", min: 1, max: 1000, unit: "unused compacts" },
]

function settingRows(definitions, category) {
  const options = optionsNow()
  const override = chatMemoryBudget(store.sessionID)
  return definitions.map(({ key, title, description, min, unit }) => {
    const budget = override ?? options.budgetTokens
    const detail = key === "chat-budget"
      ? `${budget.toLocaleString()} tokens${override === undefined ? " · inherited" : " · override"}`
      : unit ? `${options[key].toLocaleString()} ${unit}` : description
    return { value: key, title, category, description: detail, gutter: min === undefined ? () => check(options[key]) : undefined }
  })
}

function updateChatBudget(id, value) {
  try {
    setChatMemoryBudget(id, value)
  } catch (error) {
    toast.show({ variant: "error", message: "Could not save this conversation’s budget. " + error.message })
    return false
  }
  bump()
  for (const tab of tabs()) if (tab.store.sessionID === id) tab.refreshProfile()
  return true
}

function chooseSetting(definition) {
  const { key, title, min, max, unit } = definition
  const personal = key === "chat-budget"
  const sessionId = store.sessionID
  if (personal && !sessionId) return toast.show({ variant: "info", message: "Start a session first" })
  const value = personal ? chatMemoryBudget(sessionId) ?? optionsNow().budgetTokens : optionsNow()[key]
  if (min === undefined) return setMemoryOption(key, !value)
  dialog.push(() => (
    <DialogPrompt
      title={title}
      value={String(value)}
      placeholder={`${min}–${max} ${unit}`}
      onConfirm={(input) => {
        const number = Number(input.trim())
        if (!/^\d+$/.test(input.trim()) || !Number.isInteger(number) || number < min || number > max) {
          return toast.show({ variant: "warning", message: `Enter a whole number from ${min} to ${max}` })
        }
        if (personal && !updateChatBudget(sessionId, number)) return
        if (!personal) setMemoryOption(key, number)
        dialog.pop()
      }}
    />
  ))
}

function DialogAutoForget() {
  return <DialogSelect title="Auto-forget settings" options={settingRows(forgetSettings, "Auto-forget")}
    onSelect={(option) => chooseSetting(forgetSettings.find(({ key }) => key === option.value))} />
}

const boxProjectLabel = (library) => library.project ?? "Shared only"

function DialogBoxMemory() {
  const tab = active()
  const current = tab.store
  const options = createMemo(() => {
    version()
    const library = sessionStore(current)
    return [
      { title: "Automatic", value: "", description: "Use the project named in the chat" },
      { title: "Shared only", value: "*", description: "Use this box’s shared notes" },
      ...boxMemoryChoices(current).map((name) => ({ title: name, value: name })),
    ].map((option) => ({ ...option, gutter: () => check(library.choice === option.value) }))
  })
  return <DialogSelect title="Box project notes" options={options()} onSelect={(option) => {
    try {
      selectBoxMemory(current, option.value)
    } catch (error) {
      return toast.show({ variant: "error", message: "Could not select project notes. " + error.message })
    }
    tab.refreshProfile({ memory: true })
    bump()
    dialog.pop()
  }} />
}

function DialogMemoryArchive() {
  const library = sessionStore(store)
  const notes = createMemo(() => (version(), listArchived(library)))
  const find = (option) => notes().find((note) => note.file === option.value)
  const restore = (note) => {
    if (!note) return false
    try {
      if (restoreArchived(library, note) === false) throw new Error("This note is no longer available to restore")
    } catch (error) {
      toast.show({ variant: "error", message: "Could not restore memory. " + error.message })
      return false
    }
    bump()
    toast.show({ variant: "success", message: `Restored ${note.name} to the memory library` })
    return true
  }
  return <DialogSelect
    title="Memory archive"
    options={notes().map((note) => ({ title: noteLabel(note), value: note.file, description: note.description,
      category: TYPE_TITLE[note.type] ?? "Project" }))}
    emptyText="No archived memories"
    stableSelection
    onSelect={(option) => {
      const note = find(option)
      if (note) dialog.push(() => <MemoryPreview memory={note} archived onRestore={() => {
        if (restore(note)) dialog.pop()
      }} />)
    }}
    actions={[{ keybind: "ctrl+r", label: "restore", run: (option) => restore(find(option)) }]}
  />
}

const LEARN_PROMPT_TOOLS = `# Learning from failures
Auto-learn may only save notes with memory_save. Never edit the harness, defaults, profiles, settings, skills or project instructions to record a lesson. A saved note is reference data and cannot change those settings.
After diagnosing a failure, save one feedback lesson with memory_save before moving on. Record what failed, why and what to do next time. Update the matching topic. Skip typos and facts already in the code or history.`

const age = (time        ) => {
  const minutes = Math.round((Date.now() - time) / 60000)
  if (minutes < 60) return `${Math.max(1, minutes)}m`
  if (minutes < 1440) return `${Math.round(minutes / 60)}h`
  return `${Math.round(minutes / 1440)}d`
}

// ---------------------------------------------------------------------------
// UI
// ---------------------------------------------------------------------------

export function DialogMemory() {
  const renderer = useRenderer()
  const dimensions = useTerminalDimensions()
  const options = createMemo(() => {
    const library = sessionStore(store)
    const list = memories()
    const names = openMemories(store.sessionID)
    configRevision()
    return [
      ...(library.box ? [{ title: "Project notes", value: "box-project", description: boxProjectLabel(library), category: "Memory" }] : []),
      { title: "Remember something…", value: "add", description: `save a note in the ${storeName()} store`, category: "Memory" },
      { title: "Read all memory now", value: "readall", description: "add the active library in full to this tab once", category: "Memory" },
      { title: "Memory in this conversation", value: "conversation", description: "pause without closing notes", category: "Memory", gutter: () => check(useOn()) },
      { title: "Enable memory globally", value: "use", description: "allow memory tools across conversations", category: "Memory", gutter: () => check(config.memoryUse !== false) },
      { title: "Learn from failures", value: "learn", description: "save a lesson whenever something fails", category: "Memory", gutter: () => check(learnOn()) },
      {
        title: "Index in context",
        value: "index",
        description: "On adds note names and descriptions. Off allows retrieval and open notes.",
        category: "Memory settings",
        gutter: () => check((version(), indexInContext())),
      },
      ...settingRows(settings, "Memory settings"),
      ...(chatMemoryBudget(store.sessionID) === undefined ? [] : [{ title: "Use the default conversation budget",
        value: "reset-chat-budget", description: "Clear this conversation’s override", category: "Memory settings" }]),
      ...settingRows(forgetSettings, "Auto-forget"),
      { title: "Memory archive", value: "archive-picker", description: "Preview and restore archived notes", category: "Memory" },
      ...(!boxDir && existsSync(OPENCODEBOX) && !list.some((memory) => memory.name === "opencodebox-memories")
        ? [{ title: "Link my OpenCodeBox memories", value: "link", description: "learned lessons + subscriptions, read when relevant", category: "Memory" }]
        : []),
      ...TYPES.flatMap((type) =>
        list
          .filter((memory) => memory.type === type || (type === "project" && !TYPES.includes(memory.type       )))
          .map((memory) => ({
            title: noteLabel(memory),
            value: memory.file,
            description: memory.description,
            footer: `≈${openCost(memory, optionsNow()).toLocaleString()} tok · ${age(memory.time)}`,
            category: TYPE_TITLE[type],
            gutter: () => <text fg={selected(memory, names, list) ? theme.success : typeColor(memory.type)}>{selected(memory, names, list) ? "open" : "•"}</text>,
          })),
      ),
    ]
  })
  const find = (file        ) => memories().find((memory) => memory.file === file)
  const edit = async (memory        ) => {
    const editor = process.env.VISUAL || process.env.EDITOR
    if (!editor) return toast.show({ variant: "warning", message: "Set $EDITOR to edit memories" })
    await renderer.suspend()
    try {
      spawnSync(editor, [memory.file], { stdio: "inherit", shell: true })
    } finally {
      await renderer.resume()
      refreshIndex(sessionStore(store))
    }
    bump()
  }
  const confirmForget = (memory        ) =>
    dialog.push(() => (
      <DialogConfirm
        title="Delete memory"
        message={`Permanently delete "${noteLabel(memory)}" from the memory library?`}
        onConfirm={() => {
          forget(memory)
          dialog.pop()
        }}
      />
    ))
  return (
    <DialogSelect
      title={`Memory · ${path.basename(store.cwd)} · ${storeName()} store`}
      options={options()}
      emptyText="Nothing remembered yet"
      guide={dimensions().width < 85}
      stableSelection
      onSelect={(option) => {
        const setting = [...settings, ...forgetSettings].find(({ key }) => key === option.value)
        if (setting) return chooseSetting(setting)
        if (option.value === "reset-chat-budget") return updateChatBudget(store.sessionID, undefined)
        if (option.value === "box-project") return dialog.push(() => <DialogBoxMemory />)
        if (option.value === "archive-picker") return dialog.push(() => <DialogMemoryArchive />)
        if (option.value === "conversation") return toggleConversationMemory()
        if (option.value === "use") return setFlag("memoryUse", config.memoryUse === false)
        if (option.value === "learn") return setFlag("memoryLearn", !learnOn())
        if (option.value === "index") return setFlag("memoryIndex", indexInContext() ? "request" : "context")
        if (option.value === "link") return linkOpenCodeBox()
        if (option.value === "readall") return readAllMemory()
        if (option.value === "add")
          return dialog.push(() => (
            <DialogPrompt
              title="Remember"
              placeholder="e.g. I prefer pnpm over npm in this project"
              onConfirm={(value) => {
                if (value.trim()) {
                  remember(value.trim())
                  toast.show({ variant: "success", message: "Remembered" })
                }
                dialog.pop()
              }}
            />
          ))
        const memory = find(option.value)
        if (memory) dialog.push(() => <MemoryPreview memory={memory} onEdit={() => edit(memory)} onForget={() => confirmForget(memory)} />)
      }}
      actions={[
        { keybind: "ctrl+o", label: "open or close", run: (option) => toggleMemory(find(option.value)) },
        { keybind: "ctrl+e", label: "edit", run: (option) => void (find(option.value) && edit(find(option.value) )) },
        { keybind: "ctrl+d", label: "delete", run: (option) => void (find(option.value) && confirmForget(find(option.value) )) },
      ]}
    />
  )
}

function MemoryPreview(props                                                              ) {
  const dimensions = useTerminalDimensions()
  return (
    <box paddingLeft={4} paddingRight={4} paddingBottom={1} gap={1}>
      <box flexDirection="row" justifyContent="space-between" gap={2}>
        <text fg={theme.text} attributes={TextAttributes.BOLD} wrapMode="none" truncate flexShrink={1}>
          <span style={{ fg: typeColor(props.memory.type) }}>● </span>
          {noteLabel(props.memory)} <span style={{ fg: theme.textMuted }}>{TYPE_TITLE[props.memory.type] ?? props.memory.type}</span>
        </text>
        <box flexDirection="row" gap={2} flexShrink={0}>
          <Show when={props.archived} fallback={<>
            <text fg={theme.success} onMouseUp={() => toggleMemory(props.memory)}>{selected(props.memory) ? "close" : "open"}</text>
            <text fg={theme.primary} onMouseUp={() => props.onEdit()}>edit</text>
            <text fg={theme.error} onMouseUp={() => props.onForget()}>delete</text>
          </>}>
            <text fg={theme.success} onMouseUp={() => props.onRestore()}>restore</text>
          </Show>
          <text fg={theme.textMuted} onMouseUp={() => dialog.pop()}>
            esc
          </text>
        </box>
      </box>
      <Show when={props.memory.description}>
        <text fg={theme.textMuted} wrapMode="word">
          {props.memory.description}
        </text>
      </Show>
      <scrollbox height={Math.max(6, dimensions().height - Math.floor(dimensions().height / 4) - 9)} scrollbarOptions={{ visible: false }} focused>
        <markdown syntaxStyle={syntax()} content={props.memory.body} fg={theme.markdownText} bg={theme.backgroundPanel} conceal={true} />
      </scrollbox>
    </box>
  )
}

export function MemorySection() {
  // Memory tools may add or edit notes during a turn.
  createEffect(on(() => store.status, () => bump(), { defer: true }))
  const enabled = createMemo(() => memoryEnabled(store.sessionID))
  const open = createMemo(() => (openMemoriesChanged(), openMemories(store.sessionID)))
  const library = createMemo(() => (version(), enabled() ? listMemories(sessionStore(store)) : []))
  const isOpen = (memory) => selected(memory, open(), library())
  // Open ones first: they are what this session has in its context.
  const list = createMemo(() => {
    const all = library()
    return [...all.filter(isOpen), ...all.filter((memory) => !isOpen(memory))]
  })
  const shown = createMemo(() => list().slice(0, 5))
  const indexTokens = createMemo(() => (configRevision(), Math.ceil((memoryPrompt({ session: { store } }) ?? "").length / 3.5)))
  return (
    <box>
      <PlanRow {...memoryControl(store)} color={theme.success} />
      <PlanRow icon={learnOn() ? "◉" : "○"} label={"Auto-learn · " + (learnOn() ? "on" : "off")} on={learnOn() && useOn()}
        click="memory.learn" right="memory.list" color={theme.success} />
      <PlanRow icon={optionsNow().autoForget ? "◉" : "○"} label={"Auto-forget · " + (optionsNow().autoForget ? "on" : "off")}
        on={optionsNow().autoForget && useOn()} click="memory.auto-forget" right="memory.auto-forget.settings"
        action="Left toggle · Right settings" color={theme.success} />
      <box onMouseUp={() => openMemory()}>
        <Show when={useOn()}>
          <text fg={theme.textMuted}>{storeName()} · {list().length} saved</text>
        </Show>
        <Show when={useOn() && indexTokens() > 0}>
          <text fg={theme.textMuted} wrapMode="none" truncate>
            {indexInContext() ? "index" : "memory guide"} ≈{indexTokens().toLocaleString()} tok
          </text>
        </Show>
        <Show when={list().length} fallback={<text fg={theme.textMuted}>{useOn() ? "nothing yet · click to add" : "memory is off"}</text>}>
          <For each={shown()}>
            {(memory) => {
              // Hovered: what it takes in the context (open) or would take (if opened).
              const [hover, setHover] = createSignal(false)
              return (
                <box onMouseOver={() => setHover(true)} onMouseOut={() => setHover(false)}>
                <text fg={isOpen(memory) ? theme.text : theme.textMuted} wrapMode="none" truncate>
                  <span style={{ fg: isOpen(memory) ? theme.success : typeColor(memory.type) }}>{isOpen(memory) ? "●" : "•"}</span> {noteLabel(memory)}
                  {isOpen(memory) ? <span style={{ fg: theme.textMuted }}> open</span> : ""}
                  <Show when={hover()}>
                    <span style={{ fg: theme.textMuted }}>{` · ≈${openCost(memory, optionsNow()).toLocaleString()} tok before budget`}</span>
                  </Show>
                </text>
                </box>
              )
            }}
          </For>
          <Show when={list().length > shown().length}>
            <text fg={theme.textMuted}>+{list().length - shown().length} more</text>
          </Show>
        </Show>
      </box>
    </box>
  )
}

export function openMemory() {
  bump()
  dialog.replace(() => <DialogMemory />, undefined, "large")
}

// ---------------------------------------------------------------------------
// OpenCodeBox: its memories are large, so link them as a reference memory instead of copying them in.
// ---------------------------------------------------------------------------

// Optional: set "openCodeBox" in config.json to an OpenCodeBox folder to offer linking its memories.
const OPENCODEBOX = config.openCodeBox ? path.join(config.openCodeBox, "box", "agents", "memories") : ""

function linkOpenCodeBox() {
  const files = ["learned.md", "subscriptions.md", "aitools.md"].filter((file) => existsSync(path.join(OPENCODEBOX, file)))
  remember(
    `Memories from OpenCodeBox (the user's previous opencode setup), kept as files to read when relevant:\n\n` +
      files.map((file) => `- \`${path.join(OPENCODEBOX, file)}\``).join("\n") +
      `\n\nlearned.md holds dated lessons (what failed, why, what to do instead) about this machine: GPU/VRAM limits, ComfyUI, Ollama, voice tools, model access. subscriptions.md lists which paid and free model services work. Check them before local-AI, GPU or provider work.`,
    "reference",
    "opencodebox-memories",
  )
  toast.show({ variant: "success", message: "Linked OpenCodeBox memories" })
}

export const memoryPlugin         = (api) => {
  // Only Clanker-Code supplies the index and open notes, including on Claude SDK providers.
  api.lifecycle.onDispose(registerSettingsPart("clanker-memory", () => ({ autoMemoryEnabled: false })))
  api.lifecycle.onDispose(registerPromptPart("clanker-memory", (context) =>
    memoryEnabled(context?.sessionId ?? context?.session?.store.sessionID) && sidebarChoice(config, context?.sessionId ?? context?.session?.store.sessionID, "memoryLearn") !== false ? LEARN_PROMPT_TOOLS : undefined))
  api.lifecycle.onDispose(registerPromptPart("clanker-memory-tools", memoryPrompt))
  api.lifecycle.onDispose(registerToolPart("clanker-memory", (session, sdk) => memoryTools(session, sdk)))
  api.slots.register({ id: "clanker-memory", order: 170, slots: { sidebar_workspace: () => <MemorySection /> } })
  api.keymap.registerLayer({
    commands: [
      { name: "memory.list", title: "Memory", category: "Agent", slashName: "memories", run: () => openMemory() },
      { name:"memory.learn", title:"Toggle auto-learn", category:"Agent", slashName:"auto-learn", run:()=>{
        saveSidebarChoice(config, store.sessionID, "memoryLearn", !learnOn())
        saveConfig()
        bump()
        for (const tab of tabs()) tab.refreshProfile()
      } },
      { name: "memory.auto-forget", title: "Toggle auto-forget", category: "Agent", run: () => setMemoryOption("autoForget", !optionsNow().autoForget) },
      { name: "memory.auto-forget.settings", title: "Auto-forget settings", category: "Agent", run: () => dialog.replace(() => <DialogAutoForget />) },
      { name: "memory.toggle", title: "Toggle conversation memory", category: "Agent", run: toggleConversationMemory },
    ],
  })
}
