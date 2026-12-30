import { newlineRange } from "../../phone/newline.js"
import { githubRequest, isGithub } from "../context/mcp-routing.js"
import { commandHelp, helpRef } from "./hover-help"
import { isRemoteLinkInput } from "../context/filelinks.js"
import { VoiceNotePlayer } from "./voicenote"
import { openRecordingSettings } from "./recording-settings"
import { audioMessage } from "../context/voiceprompt.js"
import { voiceTime } from "../context/voicenote-player.js"
import { draftTokens, draftWarning } from "../context/draftbudget.js"
import { localRecordCommand } from "../context/localrecord.js"
import { alertProvider } from "../context/provideralerts.js"
import { setupName } from "./setups"
import { insertEditText } from "../context/editkeys.js"
import { beforeCursor, completeMention, pasteMarks, replacePromptRange } from "../context/transcriptedit.js"
import { appendPastPrompt, promptRecallOptions } from "../context/promptrecall.js"
import { quotaValue, quotaReset } from "../../phone/quota.js"
import { workLabels, workLayout } from "../context/footerlayout"
import { shownContext } from "../context/meter-motion"
import { amountText } from "../context/apivalue"
import { RGBA, TextAttributes } from "@opentui/core"
import { displayQuota } from "../context/codexusage"
import { isWindows } from "../context/platform"
import os from "node:os"
import { providerKind, providerName, providers, splitModel } from "../context/providers"
import { modelVariants } from "../context/variants"
import { catalog, modelMeta } from "../context/catalog"
import { local, pollLocal } from "../context/local"
import { useTerminalDimensions } from "@opentui/solid"
import { createEffect, createMemo, createSignal, For, Index, Match, on, onCleanup, Show, Switch } from "solid-js"
import { createStore } from "solid-js/store"
import { spawn } from "node:child_process"
import { randomUUID } from "node:crypto"
import { config, configRevision, saveConfig } from "../context/config"
import { clock, draft, exit, focusPrompt, dockedSidebarWidth, promptMode, refs, setPromptMode, setRoute, showDetails } from "../context/app"
import { allCommands, leaderActive, matchesId, runCommand, shortcut, useLayer } from "../context/keymap"
import { agentIndex, limits, liveWindow, onModel, onSessionEvent, stripAnsi } from "../context/session"
import { active, currentAgent, interrupt, modelLabel, pickModel, store } from "../context/tabs"
import { autoModelEligible } from "../context/startup"
import { agentColor, syntax, theme, tint } from "../context/theme"
import { listFiles, rankFiles } from "../context/files"
import { clipboardProblem, readClipboard } from "../context/clipboard"
import { harnessById } from "../context/harnesses"
import { attachmentToken, clipboardImage, pastedPaths, readAttachment, textWithPaths } from "../context/attachments"
import { AttachmentChip } from "./attachment"
import { EmptyBorder, SplitBorder } from "../ui/border"
import { dialog, DialogSelect } from "../ui/dialog"
import { toast } from "../ui/toast"
import { Scanner } from "./spinner"

const placeholders = {
  normal: ["Fix a TODO in the codebase", "What is the tech stack of this project?", "Fix broken tests"],
  shell: ["ls -la", "git status", "pwd"],
}
const promptOwners = new WeakMap()





/** The engine the focused tab runs on: Claude Code or another harness (opencode, DeepSeek Harness, Codex). */
const engineName = () => harnessById(store.engine ?? store.model?.split("/")[0])?.name ?? store.engine ?? "Claude Code"

function WorkLink(props) {
  const [hover, setHover] = createSignal(false)
  return (
    <text
      fg={hover() ? theme.primary : props.running ? theme.secondary : theme.textMuted}
      attributes={hover() ? TextAttributes.UNDERLINE : 0} wrapMode="none" flexShrink={0}
      ref={commandHelp(() => props.command)}
      onMouseOver={() => setHover(true)} onMouseOut={() => setHover(false)}
      onMouseUp={event => {
        if (event.button === 0) runCommand(props.command)
        if (event.button === 2) runCommand("tasks.all")
      }}
    >{props.children}</text>
  )
}

export function WorkSummary(props) {
  const labels = () => props.labels ?? workLabels(props.counts, props.columns < 36 ? "tiny" : "full")
  return (
    <box flexDirection="row" gap={props.gap ?? 2} flexShrink={0}>
      <box flexDirection="row" gap={1} flexShrink={0}>
        <Show when={props.counts.workers.total > 0}>
          <WorkLink command="session.child.first" running={props.counts.workers.running}>↓</WorkLink>
        </Show>
        <WorkLink command="tasks.workers" running={props.counts.workers.running}>{labels()[0]}</WorkLink>
      </box>
      <WorkLink command="tasks.other" running={props.counts.tasks.running}>{labels()[1]}</WorkLink>
      <WorkLink command="tasks.all">All</WorkLink>
      <WorkLink command="tasks.workflow" running={props.counts.workers.running || props.counts.tasks.running}>Map</WorkLink>
    </box>
  )
}

export function Prompt(props                                         ) {
  // The tab this prompt belongs to (the prompt remounts when the focused tab changes).
  const session = active()
  const draft = session.draft
  const capture = session.draft.voice
  const voice = capture.state
  const recording = () => voice()?.phase === "recording"
  const audioFile = () => voice()?.note?.mode === "audio"
  const fileMode = () => (configRevision(), config.recording?.mode === "audio")
  const [recordingTime, setRecordingTime] = createSignal("0:00")
  createEffect(() => {
    if (!recording()) return
    const started = voice().started
    setRecordingTime("0:00")
    const timer = setInterval(() => setRecordingTime(voiceTime((Date.now() - started) / 1000)), 250)
    onCleanup(() => clearInterval(timer))
  })
  function toggleRecording(event) {
    if (dialog.open || session.disposed || active() !== session || store.child || isRemoteLinkInput()) return
    if (event.button === 2) {
      event.stopPropagation()
      return openRecordingSettings(session.audioTransport())
    }
    if (event.button !== 0) return
    event.stopPropagation()
    if (recording()) capture.stop()
    else if (voice()?.phase === "failed" && !input.plainText.trim()) void capture.retry()
    else if (voice()?.note) submit()
    else capture.begin()
  }
  let input
  let anchor
  const dimensions = useTerminalDimensions()
  const [store_, setStore] = createStore({
    placeholder: Math.floor(Math.random() * 3),
    interrupt: 0,
    historyIndex: -1,
    text: draft.text,
    routing: false,
    /** Unsent text saved while browsing prompt history (restored when coming back down). */
    saved: "",
    /** Placeholders of the attachments in the draft (draft.attachments holds the files). */
    attached: [...draft.attachments.keys()]            ,
    /** Placeholders of collapsed pastes in the draft (draft.pastes holds their text). */
    pasted: [...draft.pastes.keys()]            ,
  })
  const [auto, setAuto] = createStore({
    visible: false                     ,
    query: "",
    start: 0,
    selected: 0,
    options: []            ,
  })

  const running = createMemo(() => store.status === "running")
  const muted = () => leaderActive()
  const agent = createMemo(() => currentAgent())
  const color = createMemo(() => agentColor(agentIndex(agent().id)))
  const highlight = createMemo(() => {
    if (muted()) return theme.border
    if (promptMode() === "shell") return theme.primary
    return color()
  })
  const borderColor = createMemo(() => tint(theme.border, highlight(), 1))
  const promptBg = createMemo(() => theme.backgroundElement)

  const autoLabel = createMemo(() => {
    switch (store.mode) {
      case "acceptEdits":
        return "auto"
      case "auto":
        return "auto mode"
      case "bypassPermissions":
        return "bypass"
      case "dontAsk":
        return "don't ask"
      default:
        return undefined
    }
  })

  const placeholderText = createMemo(() => {
    if (promptMode() === "shell") return `Run a command… "${placeholders.shell[store_.placeholder % 3]}"`
    if (store.suggestion && !props.home) return `${store.suggestion}  (→ to accept)`
    return `Ask anything… "${placeholders.normal[store_.placeholder % 3]}"`
  })

  const history = () => config.promptHistory ?? []

  function setText(text        ) {
    if (!input || input.isDestroyed) return
    input.setText(text)
    input.gotoBufferEnd()
    setStore("text", text)
    draft.text = text
  }

  function openPromptRecall() {
    const conversation = session.store.sessionID
    const options = promptRecallOptions(session.store.messages, session.store.revert?.messageID)
    setAuto("visible", false)
    dialog.replace(() => (
      <DialogSelect terminalOnly title="Prompt history" placeholder="Search prompts in this session" options={options}
        emptyText="No text prompts in this session" footer={<text fg={theme.textMuted}>Enter adds text to the draft</text>}
        onSelect={option => {
          dialog.clear()
          if (active() !== session || session.store.sessionID !== conversation || !input || input.isDestroyed) return
          setText(appendPastPrompt(input.plainText, option.value))
          setStore("historyIndex", -1)
        }} />
    ), undefined, "large")
  }

  function expandPastes(text        ) {
    const used           = []
    let out = text
    for (const [token, content] of draft.pastes) {
      if (!out.includes(token)) continue
      out = out.replace(token, () => content)
      used.push(content)
    }
    return { text: out, pastes: used }
  }

  async function runShell(command        ) {
    const id = randomUUID()
    // Output keeps streaming into this tab even if the user switches away.
    const setSession = session.setStore
    setSession("messages", (list) => [...list, { type: "shell", id, command, output: "", exitCode: null, running: true, start: Date.now() }])
    setSession("view", "session")
    // Shell mode runs the user's shell (cmd.exe's /c on Windows).
    const [shell, flag] = isWindows ? [process.env.ComSpec || "cmd.exe", "/c"] : [process.env.SHELL || "bash", "-c"]
    const child = spawn(shell, [flag, command], { cwd: session.store.cwd, env: process.env, windowsHide: true })
    // Keep a rolling tail. A fast command can emit hundreds of chunks per
    // frame. Publish at most once per 40 ms, then flush immediately on exit.
    let output = "", timer
    const publish = () => {
      timer = undefined
      setSession("messages", m => m.id === id, "output", stripAnsi(output).slice(-200_000))
    }
    const append = chunk => {
      output += chunk
      if (output.length > 256_000) output = stripAnsi(output).slice(-200_000)
      timer ??= setTimeout(publish, 40)
    }
    child.stdout.setEncoding("utf8").on("data", append)
    child.stderr.setEncoding("utf8").on("data", append)
    child.on("error", error => append(error.message))
    child.on("close", code => {
      clearTimeout(timer)
      const text = stripAnsi(output).slice(-200_000)
      setSession("messages", m => m.id === id, { output: text, end: Date.now(), running: false, exitCode: code })
      session.appendContext(
        `<bash-input>${command}</bash-input>\n<bash-stdout>${text.slice(-30_000)}</bash-stdout><bash-stderr></bash-stderr>`,
      )
    })
  }

  function submit() {
    if (!input || input.isDestroyed || session !== active()) return
    if (promptMode()==="normal") {
      const range=newlineRange(beforeCursor(input))
      if (range) {
        setAuto("visible",false)
        replacePromptRange(input,input.plainText,...range,"\n")
        return
      }
    }
    if (draft.pendingAttachments)
      return toast.show({variant:"info",message:"Wait for the attachments to finish, then press Enter again."})
    const raw = input.plainText
    const trimmed = raw.trim()
    if (voice()) {
      if (recording()) return capture.stop()
      if (["saving","transcribing"].includes(voice().phase))
        return toast.show({variant:"info", message:"Review the transcript before sending."})
      if (audioFile()) {
        const note=voice().note
        if (note.model!==store.model || note.transport!==session.audioTransport())
          return toast.show({variant:"warning",message:"Recording target changed. Return to the recorded model or transcribe locally."})
      } else if (!trimmed) return toast.show({variant:"info", message:"Type the message to send with this recording."})
      if (promptMode() !== "normal" || trimmed.startsWith("/"))
        return toast.show({variant:"warning", message:"Send voice messages as chat text. Remove the recording to run a command."})
    }
    if (!trimmed && !audioFile()) return
    if (promptMode() === "shell") {
      void runShell(trimmed)
      setPromptMode("normal")
      setText("")
      return
    }
    if (localRecordCommand(trimmed)) {
      setText("")
      clearPastes()
      clearAttachments()
      session.send(trimmed, {manual:true})
      return
    }
    if (trimmed.toLowerCase() === "/prompt-history") {
      setText("")
      openPromptRecall()
      return
    }
    // A direct request for a configured integration must not silently go
    // out with no tools. Keep the draft intact while the user opts in.
    if (!isRemoteLinkInput() && githubRequest(trimmed) && store.ready) {
      const github = store.mcp.find(s => s.managed && isGithub(s.name))
      if (github && ["unshared","disabled"].includes(github.status)) {
        toast.show({variant:"info", message:"Allow GitHub on request for this harness, then send your draft.", duration:4500})
        return runCommand("mcp.settings")
      }
    }
    // Like opencode: up to 200 prompts; past the newest 100 only those without attachments or pastes.
    const placeholder = /\[(Image|PDF|File|Folder|Pasted) [^\]]*\]/
    config.promptHistory = [raw, ...history().filter((item) => item !== raw)]
      .filter((item, index) => index < 100 || !placeholder.test(item))
      .slice(0, 200)
    saveConfig()
    setStore("historyIndex", -1)
    // Local TUI commands take precedence, everything else goes to Claude Code.
    if (trimmed.startsWith("/")) {
      const [name, ...rest] = trimmed.slice(1).split(/\s+/)
      const command = localCommand(name)
      // A Clanker-Code command that has nothing to act on right now (/undo with no prompt, /timeline with no messages…)
      // must not go to the model as text.
      const idle = command
        ? undefined
        : allCommands().find((item) => (item.slash === name || item.slashAliases?.includes(name)) && !store.commands.some((own) => own.name === name))
      if (idle) {
        setText("")
        toast.show({ variant: "info", message: `/${name}: nothing to do here yet`, duration: 2500 })
        return
      }
      if (command) {
        setText("")
        clearPastes()
        if (command.runArgs) command.runArgs(rest.join(" "))
        else void command.run()
        return
      }
    }
    // Not ready (still starting, or its process died): the message is taken anyway. The tab holds it (shown as
    // "not sent yet"), brings its engine back and sends it. Refusing here left a dead tab dead for good.
    if (!store.ready) toast.show({ variant: "info", message: store.fatal ? `${engineName()} stopped: starting it again…` : `${engineName()} is starting: your message goes out when it is up`, duration: 3500 })
    const directAudio = audioFile()
    const expanded = expandPastes(directAudio && !trimmed ? audioMessage : raw)
    const voiceNotes = capture.take()
    const attachments = [...draft.attachments.entries()].filter(([token]) => raw.includes(token)).map(([token, item]) => ({ ...item, token }))
    setText("")
    // A tool change can replace the adapter before the editor emits its
    // change event. Save the clear now so the sent draft isn't restored.
    session.saveDraft?.("")
    clearPastes()
    clearAttachments()
    setRoute("session")
    const first = !session.store.messages.some((m) => m.type === "user")
    if (!directAudio && autoModelEligible(session) && first && !expanded.text.startsWith("/")) {
      // Auto model: Haiku judges the task first, then the prompt goes to the chosen model.
      setStore("routing", true)
      void pickModel(expanded.text, session).then(async (choice) => {
        setStore("routing", false)
        if (session.disposed) return
        if (choice && autoModelEligible(session)) {
          await session.setModel(choice.model)
          if (choice.effort && session.currentModel()?.supportedEffortLevels?.includes(choice.effort)) await session.setEffort(choice.effort)
          toast.show({
            variant: "info",
            message: `Auto: ${session.modelLabel()}${choice.effort ? ` · ${choice.effort}` : ""}${choice.reason ? ` — ${choice.reason}` : ""}`,
            duration: 3000,
          })
        }
        session.send(expanded.text, { manual: true, pastes: expanded.pastes, attachments, voiceNotes })
      })
      return
    }
    session.send(expanded.text, { manual: true, pastes: expanded.pastes, attachments, voiceNotes })
  }

  function clearPastes() {
    draft.pastes.clear()
    setStore("pasted", [])
  }

  function clearAttachments() {
    draft.attachments.clear()
    setStore("attached", [])
  }

  /** Add a file to the draft as a placeholder at the cursor, numbered per kind like opencode's [Image 1]. */
  function attach(item            ) {
    if (session.disposed) return
    const same = [...draft.attachments.values()].filter((other) => other.kind === item.kind).length
    let token = attachmentToken(item, same + 1)
    for (let n = 2; draft.attachments.has(token); n++) token = attachmentToken(item, same + n)
    draft.attachments.set(token, item)
    const target = refs.prompt
    if (active()===session && target && !target.isDestroyed && promptOwners.get(target)===session) {
      insertEditText(target, token + " ")
    } else {
      draft.text += (draft.text && !/\s$/.test(draft.text) ? " " : "") + token + " "
      session.saveDraft?.(draft.text)
    }
  }

  function detach(token        ) {
    draft.attachments.delete(token)
    setStore("attached", [...draft.attachments.keys()])
    if (input.isDestroyed) return
    setText(input.plainText.replace(token + " ", "").replace(token, ""))
  }

  function queueAttachmentWork(work) {
    draft.pendingAttachments = (draft.pendingAttachments ?? 0) + 1
    const task = (draft.attachmentQueue ?? Promise.resolve()).then(async ()=>{
      if (!session.disposed) await work()
    }).catch(error=>toast.show({variant:"warning",message:"Could not attach the file: "+String(error)}))
      .finally(()=>{
        draft.pendingAttachments--
        if (draft.attachmentQueue===task) draft.attachmentQueue=undefined
      })
    draft.attachmentQueue = task
  }

  /** Dropped files arrive as a paste of their paths: attach them (when the setting is on). */
  function pasteFiles(text        ) {
    if (config.dropFiles === false) return false
    const paths = pastedPaths(text, session.store.cwd)
    if (!paths) return false
    queueAttachmentWork(async ()=>{
      for (const file of paths) {
        if (session.disposed) break
        try {
          attach(await readAttachment(file))
        } catch (error) {
          toast.show({ variant: "warning", message: `Could not attach ${file}: ${String(error)}` })
        }
      }
    })
    return true
  }

  /** Put a collapsed paste's full text back in place of its placeholder. */
  function expandPaste(token        ) {
    const content = draft.pastes.get(token)
    if (content === undefined || input.isDestroyed) return
    const text = input.plainText
    const at = text.indexOf(token)
    if (at < 0) return
    draft.pastes.delete(token)
    setStore("pasted", [...draft.pastes.keys()])
    replacePromptRange(input, text, at, at + token.length, content)
  }

  /** A click inside a paste placeholder expands it (the cursor lands where the click was). */
  function expandAtCursor() {
    if (input.isDestroyed || input.hasSelection() || !draft.pastes.size) return
    const text = input.plainText
    const cursor = beforeCursor(input).length
    for (const token of draft.pastes.keys()) {
      for (let at = text.indexOf(token); at >= 0; at = text.indexOf(token, at + 1)) {
        if (cursor >= at && cursor < at + token.length) {
          expandPaste(token)
          return
        }
      }
    }
  }

  /**
   * Like opencode: each paste placeholder is one highlighted unit (an extmark with the "extmark.paste" style),
   * deleted as a whole. Re-applied after any change, so restored or edited prompts keep it.
   */
  function markPastes(text) {
    if (input.isDestroyed) return
    const extmarks = (input       ).extmarks
    if (!extmarks) return
    extmarks.clear()
    if (!draft.pastes.size) return
    const styleId = syntax().getStyleId("extmark.paste")
    for (const mark of pasteMarks(input, text ?? input.plainText, draft.pastes.keys()))
      extmarks.create({ ...mark, virtual: true, styleId })
  }

  function insertPaste(text        ) {
    const lines = text.split("\n").length
    if (lines < 3 && text.length < 800) {
      insertEditText(input, text)
      return
    }
    const token = `[Pasted ~${lines} lines]`
    let unique = token
    let n = 2
    while (draft.pastes.has(unique)) unique = token.replace("]", ` #${n++}]`)
    draft.pastes.set(unique, text)
    setStore("pasted", [...draft.pastes.keys()])
    // A space after it, like opencode, so typing continues outside the highlighted unit.
    insertEditText(input, unique + " ")
    markPastes()
  }

  function pasteClipboard() {
    const content = readClipboard()
    if (!content) {
      const problem = clipboardProblem()
      if (problem) toast.show({ variant: "warning", message: problem, duration: 6000 })
      return false
    }
    if (content.mime.startsWith("image/")) {
      queueAttachmentWork(async ()=>{
        const index = [...draft.attachments.values()].filter((item) => item.kind === "image").length + 1
        attach(await clipboardImage(content.mime,content.data,index))
      })
      return true
    }
    const text = content.data.replace(/\r\n/g, "\n")
    // A file copied in a file manager arrives as its path or file:// URI.
    if (!pasteFiles(text) && !input.isDestroyed) insertPaste(text)
    return true
  }

  /**
   * The Clanker-Code command a typed name means: one whose own name it is comes first, then one with it as an alias
   * ("/resume" resumes a paused tab; with nothing paused it is "Switch session"'s alias).
   */
  function localCommand(name) {
    // Names are matched whatever the case ("/Models" is /models), as the suggestions are.
    const typed = String(name ?? "").toLowerCase()
    const commands = allCommands()
    const usable = (item) => !item.enabled || item.enabled()
    return commands.find((item) => item.slash?.toLowerCase() === typed && usable(item)) ??
      commands.find((item) => item.slashAliases?.some((alias) => alias.toLowerCase() === typed) && usable(item))
  }

  // ---------------------------------------------------------------------------
  // Autocomplete
  // ---------------------------------------------------------------------------

  let completionRevision = 0
  let fileLookup
  async function updateAutocomplete(text) {
    if (!input || input.isDestroyed) return
    const revision = ++completionRevision
    text ??= input.plainText
    if (!auto.visible && !text.startsWith("/") && !text.includes("@")) return
    const before = beforeCursor(input)
    if (promptMode() === "normal" && /^\/[^\s]*$/.test(before)) {
      const query = before.slice(1).toLowerCase()
      const local = allCommands().filter((command) => command.slash && (!command.enabled || command.enabled()))
      const localNames = new Set(local.flatMap((command) => [command.slash , ...(command.slashAliases ?? [])]))
      const ownNames = new Set(local.map((command) => command.slash))
      // How well a name fits what was typed: the name itself, then names starting with it, then names containing it.
      const fit = (name) => {
        const value = name.toLowerCase()
        return value === query ? 0 : value.startsWith(query) ? 1 : value.includes(query) ? 2 : 3
      }
      const options           = [
        // Each command once, under the name that fits best: "/mode" lists "/mode" (Permission mode), not "/models",
        // which used to be shown for both while Enter ran whichever was typed. An alias that is another command's own
        // name isn't offered for it (that name means the other command).
        ...local.flatMap((command) => {
          const names = [command.slash , ...(command.slashAliases ?? []).filter((alias) => !ownNames.has(alias))]
          const best = fit(command.slash) <= 1 ? command.slash : names.reduce((a, b) => (fit(b) < fit(a) ? b : a))
          if (fit(best) > 2) return []
          const text = command.description ?? command.title
          return [{ display: "/" + best, value: best, description: best === command.slash ? text : `${text} (also /${command.slash})`, kind: "command"          }]
        }),
        ...store.commands
          .filter((command) => command.name.toLowerCase() !== "grok" && !localNames.has(command.name) && fit(command.name) <= 2)
          .map((command) => ({
            display: (store.engine === "codex" && command.name.startsWith("$") ? "" : "/") + command.name + (command.argumentHint ? ` ${command.argumentHint}` : ""),
            value: command.name,
            description: command.description,
            kind: "command"         ,
          })),
      ]
      const filtered = options.sort((a, b) => fit(a.value) - fit(b.value) || a.value.localeCompare(b.value))
      setAuto({ visible: "/", query, start: 0, selected: 0, options: filtered })
      return
    }
    const mention = before.match(/(?:^|\s)@([^\s]*)$/)
    if (mention) {
      const query = mention[1]
      const start = before.length - query.length - 1
      // Content and cursor callbacks can fire together. Share one directory
      // lookup and rank files only for the latest request.
      fileLookup ??= listFiles(store.cwd).finally(() => { fileLookup = undefined })
      const files = await fileLookup
      if (input.isDestroyed || revision !== completionRevision || input.hasSelection() || beforeCursor(input) !== before) return
      const agents = store.agents
        .filter((item) => item.name.toLowerCase().includes(query.toLowerCase()))
        .map((item) => ({ display: "@" + item.name, value: `@agent-${item.name}`, description: "agent", kind: "agent"          }))
      const options           = [
        ...rankFiles(files, query, 10).map((file) => ({ display: "@" + file, value: "@" + file, kind: "file"          })),
        ...agents.slice(0, 3),
      ]
      setAuto({ visible: "@", query, start, selected: 0, options })
      return
    }
    if (auto.visible) setAuto("visible", false)
  }

  function acceptAutocomplete(submitAfter         ) {
    const option = auto.options[auto.selected]
    if (!option) {
      const slash = auto.visible === "/"
      setAuto("visible", false)
      // Enter on a command no suggestion matches (e.g. one that has nothing to act on now): handle it as typed.
      if (submitAfter && slash) submit()
      return
    }
    if (auto.visible === "/") {
      // The exact name of a command was typed: Enter means that command, never a different suggestion (typing
      // /resume with nothing paused must not run /autoresume).
      const typed = auto.query
      const named = (name) => localRecordCommand("/"+name) || allCommands().some((item) => item.slash === name || item.slashAliases?.includes(name)) || store.commands.some((item) => item.name === name)
      if (submitAfter && typed && option.value.toLowerCase() !== typed && named(typed)) {
        setAuto("visible", false)
        submit()
        return
      }
      const local = localCommand(option.value)
      if (local && submitAfter) {
        if (local.id==="prompt.newline" && typed==="newline") return submit()
        setText("")
        setAuto("visible", false)
        void local.run()
        return
      }
      if (store.engine === "codex" && option.value.startsWith("$")) {
        setText(option.value + " ")
        setAuto("visible", false)
        return
      }
      setText(`/${option.value} `)
      setAuto("visible", false)
      if (submitAfter && !store.commands.find((command) => command.name === option.value)?.argumentHint) submit()
      return
    }
    completeMention(input, auto.start, auto.query, option.value)
    setAuto("visible", false)
  }

  // ---------------------------------------------------------------------------
  // Keys
  // ---------------------------------------------------------------------------

  useLayer({
    enabled: () => !dialog.open && !!input && input.focused && !store.permissions.length && !store.questions.length,
    commands: () => [
      {
        id:"prompt.newline",
        title:"Insert a new line · Shift+Enter",
        category:"Prompt",
        slash:"newline",
        keybind:false,
        enabled:()=>promptMode()==="normal",
        run:()=>{setAuto("visible",false);input.insertText("\n")},
      },
      {
        id: "prompt.history.search",
        title: "Search prompt history",
        category: "Prompt",
        palette: false,
        enabled: () => promptMode() === "normal",
        run: openPromptRecall,
      },
      {
        id: "prompt.select_all",
        title: "Select all prompt text",
        category: "Prompt",
        palette: false,
        run: () => {
          setAuto("visible", false)
          input.selectAll()
        },
      },
      {
        id: "prompt.clear",
        title: "Clear prompt",
        category: "Prompt",
        palette: false,
        run: () => {
          if (!input.plainText && !voice()) return false
          capture.clear()
          setText("")
          clearPastes()
          clearAttachments()
          setPromptMode("normal")
        },
      },
      {
        id: "session.interrupt",
        title: "Interrupt session",
        category: "Session",
        palette: false,
        enabled: () => running() || promptMode() === "shell",
        run: () => {
          // Same rules as opencode's session.interrupt: two presses within 5s.
          if (auto.visible) return
          if (!input.focused) return
          if (promptMode() === "shell") {
            setPromptMode("normal")
            return
          }
          setStore("interrupt", store_.interrupt + 1)
          setTimeout(() => setStore("interrupt", 0), 5000)
          if (store_.interrupt >= 2) {
            void session.interrupt()
            setStore("interrupt", 0)
          }
          dialog.clear()
        },
      },
    ],
    handler: (event          ) => {
      if (auto.visible) {
        if (event.name === "up" || (event.ctrl && event.name === "p")) {
          setAuto("selected", (auto.selected - 1 + auto.options.length) % Math.max(1, auto.options.length))
          return true
        }
        if (event.name === "down" || (event.ctrl && event.name === "n")) {
          setAuto("selected", (auto.selected + 1) % Math.max(1, auto.options.length))
          return true
        }
        if (event.name === "tab") {
          acceptAutocomplete(false)
          return true
        }
        if (event.name === "return" && !event.shift) {
          acceptAutocomplete(true)
          return true
        }
        if (event.name === "escape") {
          completionRevision++
          setAuto("visible", false)
          return true
        }
      }
      if (!voice() && promptMode() === "normal" && event.sequence === "!" && input.plainText === "" && !event.ctrl) {
        setPromptMode("shell")
        return true
      }
      if (promptMode() === "shell" && event.name === "backspace" && input.plainText === "") {
        setPromptMode("normal")
        return true
      }
      if (event.name === "right" && !event.ctrl && !store_.text && store.suggestion && !props.home) {
        setText(store.suggestion)
        return true
      }
      // Down only navigates to work when it cannot move the caret or recall a draft.
      if (event.name === "down" && !event.ctrl && !event.shift && !event.meta && !event.alt &&
        !props.home && input.focused && !store_.text && store_.historyIndex < 0 && !dialog.open &&
        promptMode() === "normal" && props.work?.workers.total) return runCommand("session.child.first")
      // Up/down move inside the text; up at its very start (or down at its very end while browsing) goes through
      // the prompt history.
      const previous = matchesId(event, "prompt.history.previous")
      if (input.focused && (previous || matchesId(event, "prompt.history.next"))) {
        const cursor = input.logicalCursor
        const lastRow = cursor.row === input.lineCount - 1
        const end = lastRow ? input.editBuffer.getEOL() : undefined
        const atEnd = end && cursor.col === end.col
        if (previous) {
          // At the very start of the text, up goes on to the previous prompt too (cursor kept at the start), so
          // up, up, up walks: lines → start of the text → older prompts.
          const atStart = cursor.offset === 0
          // From the end, up browses history only while browsing it (or with an empty prompt): in text you typed
          // yourself, up moves up through it first.
          const browsing = !store_.text || (store_.historyIndex >= 0 && store_.text === history()[store_.historyIndex])
          if ((atStart || (atEnd && browsing)) && history().length) {
            if (store_.historyIndex === -1) setStore("saved", input.plainText)
            const next = Math.min(history().length - 1, store_.historyIndex + 1)
            if (next === store_.historyIndex) return true
            setStore("historyIndex", next)
            input.setText(history()[next])
            if (atStart && !atEnd) input.gotoBufferHome()
            else input.gotoBufferEnd()
            return true
          }
          if (!store_.text) return false
          // On the first line, up goes to the very start of the text (as down on the last line goes to its end).
          // One logical line can span many wrapped visual rows.
          if (input.editorView.getVisualSOL().offset === 0) input.gotoBufferHome()
          else {
            input.moveCursorUp()
            if (input.cursorOffset === cursor.offset) input.gotoBufferHome()
          }
          return true
        }
        if (atEnd && store_.historyIndex >= 0) {
          const next = store_.historyIndex - 1
          setStore("historyIndex", next)
          input.setText(next < 0 ? store_.saved : history()[next])
          input.gotoBufferEnd()
          return true
        }
        if (!store_.text) return false
        // On the last line, down goes to the very end of the text (it used to jump back to the start).
        if (end && input.editorView.getVisualEOL().offset >= end.offset) input.gotoBufferEnd()
        else input.moveCursorDown()
        return true
      }
      if (matchesId(event, "prompt.paste")) {
        return pasteClipboard()
      }
      if (event.ctrl && event.name === "d" && !input.plainText) {
        exit()
        return true
      }
      return false
    },
  })

  createEffect(
    on(
      () => store.status,
      () => setStore("interrupt", 0),
    ),
  )

  // A draft restored after this prompt was drawn (a harness tab, a session opened into this tab) shows up here.
  const offDraft = onSessionEvent((event) => {
    if (event.session !== session || !input || input.isDestroyed) return
    if (event.type === "voiceError") return toast.show({variant:"warning",message:event.text})
    if (event.type !== "draft" || (!event.voice && input.plainText)) return
    input.setText(event.text)
    input.gotoBufferEnd()
  })
  onCleanup(() => {
    offDraft()
    capture.cancelRecording()
    if (refs.prompt === input) {
      refs.prompt = undefined
      refs.promptCopy = undefined
    }
  })

  // ---------------------------------------------------------------------------
  // Footer pieces
  // ---------------------------------------------------------------------------

  const location = createMemo(() => {
    const home = os.homedir()
    const dir = home && store.cwd.startsWith(home) ? "~" + store.cwd.slice(home.length) : store.cwd
    return store.branch ? `${dir}:${store.branch}` : dir
  })

  const usage = createMemo(() => {
    const parts           = []
    const context = shownContext(store)
    if (context?.tokens && showDetails()) {
      parts.push(
        `${context.estimated ? "~" : ""}${context.tokens.toLocaleString()}${context.percent ? ` (${context.percent}%)` : ""}`,
      )
      const cache = session.usage()?.cachePercent
      if (cache != null) parts.push(`Cache ${cache}%`)
    }
    return parts
  })

  const draftSize = createMemo(() => {
    // Chip data lives in ordinary Maps. The lists change on add/remove.
    store_.pasted
    store_.attached
    if (promptMode() !== "normal") return 0
    return draftTokens(store_.text, draft.pastes, draft.attachments)
  })

  // One warning per kind of model:
  //  - a price tier by prompt length (Claude Haiku 5.5: 5× above 100K): "!!!" near it, "!!! 5×" past it
  //  - otherwise the context window filling up (quality drops, compaction is near): "!! ctx"
  //  - local models: past the loaded context Ollama drops the oldest tokens ("⚠ ctx full"), and a model
  //    that no longer fits in VRAM runs partly on the CPU ("⚠ CPU", slow)
  const warning = createMemo(()                                            => {
    const tokens = store.context?.tokens ?? 0
    const meta = modelMeta(store.model, store.modelId)
    const capacity = meta.kind === "local" ? local[store.model]?.context ?? store.context?.max
      : store.context?.max ?? meta.effectiveContext ?? meta.context
    const upcoming = draftWarning(tokens, draftSize(), capacity,
      meta.kind === "local" ? undefined : config.contextWarnAt ?? meta.tiers?.[0]?.above)
    if (upcoming) return { text:upcoming.text, color:upcoming.full ? theme.error : theme.warning, draft:true }
    if (meta.kind === "local") {
      const state = local[store.model]
      if (state?.vram !== undefined && state.vram < 0.97) return { text: `⚠ CPU ${Math.round((1 - state.vram) * 100)}%`, color: theme.warning }
      if (!state?.context || !tokens) return undefined
      if (tokens > state.context) return { text: "⚠ ctx full", color: theme.error }
      return tokens >= state.context * 0.8 ? { text: "⚠ ctx", color: theme.warning } : undefined
    }
    if (!tokens) return undefined
    const tier = meta.tiers?.[0]
    const limit = config.contextWarnAt ?? tier?.above
    if (limit) {
      const times = tier && meta.price?.input ? Math.round(tier.input / meta.price.input) : 0
      if (tokens > limit) return { text: times > 1 ? `!!! ${times}×` : "!!!", color: theme.error }
      if (tokens >= limit * 0.8) return { text: "!!!", color: theme.warning }
    }
    // Codex reports an effective limit after its native context reserve.
    const max = store.engine === "codex" ? store.context?.max ?? meta.effectiveContext : meta.context ?? store.context?.max
    if (!max) return undefined
    if (tokens >= max * 0.9) return { text: "!! ctx", color: theme.error }
    return tokens >= max * 0.7 ? { text: "!! ctx", color: theme.warning } : undefined
  })
  const visibleWarning = () => (!props.home || warning()?.draft) ? warning() : undefined
  // Local models: watch the loaded context and VRAM share while the tab is on one.
  createEffect(() => {
    if (kind() !== "local") return
    const value = store.model
    const split = splitModel(value)
    const baseURL = providers.list.find(item => item.id === split?.provider.id && item.kind === "ollama")?.baseURL
    if (!split || !baseURL) return
    const tick = () => void pollLocal(baseURL, split.model, value)
    tick()
    const timer = setInterval(tick, 10_000)
    onCleanup(() => clearInterval(timer))
  })

  // Footer follows the active provider. The sidebar keeps the linked total.
  const cost = createMemo(() => {
    const view = session.usage()
    if (!view || !(view.total.tokens || view.total.total)) return
    const amount = amountText(view.current)
    return amount + (view.others.length ? " " + view.current.label : " API")
  })

  // Match the chat column until the footer reports its measured width.
  const width = createMemo(() => {
    const columns = dimensions().width
    if (props.home) return Math.min(75, columns - dockedSidebarWidth(columns) - 4)
    return columns - (columns < 44 ? 2 : 4) - dockedSidebarWidth(columns)
  })
  // Usage stays in the footer even beside the sidebar; the row wraps instead of dropping it.
  // Meters belong to whoever pays: Claude plan bars on Claude models, Go meters on OpenCode Go, none elsewhere.
  const kind = createMemo(() => providerKind(store.model))
  const roomForLimits = () => (props.home ? width() >= 70 : dimensions().width >= 60)
  const meters = createMemo(() => {
    if (store.engine) return displayQuota(store).filter((item) => item.primary).slice(0, 2)
    if (kind() !== "anthropic" || !limits.available) return []
    return [
      limits.fiveHour && { ...liveWindow(limits.fiveHour, "fiveHour"), label: "5h" },
      limits.week && { ...liveWindow(limits.week, "week"), label: "wk" },
    ]
  })
  const showLimits = () => meters().some(Boolean) && roomForLimits()
  // A per-model weekly limit (Fable on Max and up) shows while a tab is on that model.
  const ownScoped = createMemo(() => (kind() === "anthropic" ? (limits.scoped ?? []).find((w) => onModel(store, w.name)) : undefined))
  // A 5-hour reset Anthropic offers at the limit: a button at the bottom left.
  const resetOffer = createMemo(() => !props.home && kind() === "anthropic" && limits.rolling !== false && !!limits.offer && (limits.fiveHour?.utilization ?? 0) >= 99)
  const RESET_LABEL = "↻ reset 5h limit"
  // The footer row's real width (the sidebar, docked mod panes and padding are already taken off).
  const [rowWidth, setRowWidth] = createSignal(0)
  let footerRow
  // What the left side needs: the scanner while working, the folder (truncated) otherwise.
  const leftReserve = createMemo(() => {
    let size = store_.routing || running() ? 9 : 12
    if (running() && store_.interrupt > 0) size += 23
    if (resetOffer()) size += RESET_LABEL.length + 2
    return size
  })
  const showGo = createMemo(() => kind() === "go" && !!catalog.go && roomForLimits())
  // The auto-resume note; the footer reserves exactly its length. A wait that is over but held by the user's pause
  // has no time to show (it goes on once the pause ends).
  const resumeText = createMemo(() => {
    const at = store.resumeAt
    if (at === undefined) return undefined
    if (!at) return "⏸ resumes after reset"
    if (store.pause && store.pause.reason !== "limit" && at <= Date.now()) return "⏸ resumes after the pause"
    const day = new Date(at).toDateString() === new Date().toDateString() ? "" : `${new Date(at).toLocaleDateString([], { weekday: "short" })} `
    return `⏸ resumes ${day}${new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
  })

  const bars = createMemo(() => {
    if (showGo()) return [["go", catalog.go.rolling], ["wk", catalog.go.weekly], ["mo", catalog.go.monthly]]
      .filter(([, window]) => window).map(([label, window]) => ({ label, window }))
    if (!showLimits()) return []
    const result = meters().filter(Boolean).map(window => ({ label: window.label, window }))
    if (ownScoped()) result.push({ label: ownScoped().name.slice(0, 2).toLowerCase(), window: ownScoped(), scoped: true })
    return result
  })

  // Budget against the actual chat column, after sidebar, padding and docked panes.
  const fit = createMemo(() => {
    const gap = 2
    const columns = rowWidth() || width()
    const shell = promptMode() === "shell"
    const usageText = props.home ? "" : [...usage(), cost()].filter(Boolean).join(" · ")
    const fixed = [usageText, visibleWarning()?.text, resumeText()].filter(Boolean)
    let left = columns - leftReserve() - gap - 1 - fixed.reduce((sum, text) => sum + text.length + gap, 0)
    const take = size => {
      if (size + gap > left) return false
      left -= size + gap
      return true
    }
    const size = (list, mode) => list.reduce((sum, bar, index) => {
      const n = mode === "mini" ? bar.label.length + 1 + usedText(bar.window).length : barLength(bar.label, bar.window, mode)
      return sum + n + (index ? gap : 0)
    }, 0)
    let list = bars()
    let mode
    let work
    if (props.work) {
      work = workLayout(props.work, columns, shell ? 0 : left - gap, {
        full: size(list, "full"), timed: size(list, "timed"), compact: size(list, "compact"), mini: size(list, "mini"),
      })
      mode = work.mode
      if (!work.stacked) take(work.size)
    } else {
      // Preserve the most-used primary window if only one meter fits.
      while (list.length) {
        mode = ["full", "timed", "compact", "mini"].find(m => size(list, m) + gap <= left)
        if (mode) break
        if (list.at(-1).scoped || list.length === 1 || showGo()) list = list.slice(0, -1)
        else list = [barUsed(list[0].window) >= barUsed(list[1].window) ? list[0] : list[1]]
      }
      if (list.length) take(size(list, mode))
    }
    const hints = (configRevision(), config.promptHints !== false)
    const commands = hints && take(shortcut("command.palette.show").length + 9)
    const agents = hints && width() >= 44 && take(shortcut("agent.cycle").replace("shift+tab", "tab").length + 7)
    return { list, mode, work, commands, agents }
  })

  function ActivityStrip() {
    return (
      <box flexDirection="row" columnGap={fit().work?.separation ?? 3} flexWrap="wrap" justifyContent="flex-end" flexShrink={0} width={fit().work?.stacked ? "100%" : undefined}>
        <Show when={props.work}>{counts => <WorkSummary counts={counts()} labels={fit().work?.labels} gap={fit().work?.gap} />}</Show>
        <Show when={fit().list.length}>
          <box flexDirection="row" columnGap={2} flexWrap="wrap" justifyContent="flex-end" maxWidth="100%">
            <Index each={fit().list}>{bar => <UsageBar label={bar().label} window={bar().window} reset={fit().mode} mini={fit().mode === "mini"} />}</Index>
          </box>
        </Show>
      </box>
    )
  }

  const setup = createMemo(()=>{
    configRevision()
    return setupName((!config.agentMixFile||config.agentMixFile==="prompt") && config.sessionAgentMix?.[store.sessionID] || config.agentMix)
  })
  const metadata = createMemo(() => {
    const narrow = (rowWidth() || width()) < 63
    const model = modelLabel()
    return {
      agent: promptMode() === "shell" ? "Shell" : agent().name,
      model: promptMode() === "shell" ? "" : model,
      provider: narrow ? "" : providerName(store.model),
      variant: promptMode() === "shell" ? undefined : store.effort,
      variants: !!(modelVariants(store.model) ?? session.currentModel()?.supportedEffortLevels)?.length,
    }
  })

  const autoHeight = createMemo(() => Math.min(10, Math.max(1, auto.options.length)))
  const narrowFooter = createMemo(() => dimensions().width < 70)

  return (
    <>
      <box ref={(r               ) => (anchor = r)} width="100%" position="relative">
        <Show when={auto.visible}>
          <box
            position="absolute"
            top={-autoHeight()}
            left={0}
            width="100%"
            zIndex={100}
            {...SplitBorder}
            borderColor={theme.border}
          >
            <scrollbox backgroundColor={theme.backgroundElement} height={autoHeight()} scrollbarOptions={{ visible: false }}>
              <Show
                when={auto.options.length}
                fallback={
                  <box paddingLeft={1} paddingRight={1}>
                    <text fg={theme.textMuted}>{auto.visible === "/" ? "No matching commands" : "No matching files"}</text>
                  </box>
                }
              >
                <For each={auto.options.slice(Math.max(0, auto.selected - 9), Math.max(0, auto.selected - 9) + 10)}>
                  {(option) => {
                    const active = () => auto.options[auto.selected] === option
                    return (
                      <box
                        paddingLeft={1}
                        paddingRight={1}
                        flexDirection="row"
                        backgroundColor={active() ? theme.primary : undefined}
                        onMouseMove={() => setAuto("selected", auto.options.indexOf(option))}
                        onMouseUp={() => {
                          setAuto("selected", auto.options.indexOf(option))
                          acceptAutocomplete(true)
                        }}
                      >
                        <text fg={active() ? theme.selectedListItemText : theme.text} flexShrink={0} wrapMode="none">
                          {option.display}
                        </text>
                        <Show when={option.description}>
                          <text
                            fg={active() ? theme.selectedListItemText : theme.textMuted}
                            wrapMode="none"
                            flexShrink={1}
                            minWidth={0}
                          >
                            {" " + option.description .replace(/\s+/g, " ").trim()}
                          </text>
                        </Show>
                      </box>
                    )
                  }}
                </For>
              </Show>
            </scrollbox>
          </box>
        </Show>
        <box
          width="100%"
          border={["left"]}
          borderColor={borderColor()}
          customBorderChars={{ ...SplitBorder.customBorderChars, bottomLeft: "╹" }}
        >
          <box
            paddingLeft={dimensions().width < 44 ? 1 : 2}
            paddingRight={dimensions().width < 44 ? 1 : 2}
            paddingTop={1}
            flexShrink={0}
            backgroundColor={promptBg()}
            flexGrow={1}
            width="100%"
          >
            <Show when={store_.attached.some((token) => store_.text.includes(token)) || store_.pasted.some((token) => store_.text.includes(token))}>
              <box flexDirection="row" flexWrap="wrap" gap={1} paddingBottom={1}>
                <For each={store_.pasted.filter((token) => store_.text.includes(token))}>
                  {(token) => (
                    <text fg={theme.text} wrapMode="none" onMouseUp={() => expandPaste(token)}>
                      <span style={{ bg: theme.warning, fg: theme.backgroundPanel, bold: true }}> txt </span>
                      <span style={{ bg: theme.backgroundElement, fg: theme.text }}> {token.slice(1, -1)} </span>
                      <span style={{ bg: theme.backgroundElement, fg: theme.textMuted }}>click to expand </span>
                    </text>
                  )}
                </For>
                <For each={store_.attached.filter((token) => store_.text.includes(token))}>
                  {(token) => {
                    const item = draft.attachments.get(token)
                    return item ? <AttachmentChip item={{ ...item, token }} onRemove={() => detach(token)} /> : null
                  }}
                </For>
              </box>
            </Show>
            <Show when={audioFile()}>
              <box flexDirection="row" gap={1} flexShrink={0} height={1}>
                <text fg={theme.warning} wrapMode="none" truncate flexGrow={1}>{voice()?.note?.transport === "audio"
                  ? "WAV to model · uses tokens" : "WAV file link · uses tokens"}</text>
                <text selectable={false} fg={theme.primary} onMouseUp={e => {
                  if (e.button===0 && !isRemoteLinkInput()) void capture.toTranscript()
                }}>Transcribe</text>
              </box>
            </Show>
            <Show when={voice()}>
              <box flexDirection="row" gap={1} width="100%" flexShrink={0} height={1}>
                <Show when={voice()?.note} fallback={
                  <box flexDirection="row" gap={1}>
                    <text fg={theme.error}>{recording() ? "● Recording " + recordingTime() : "Saving recording…"}</text>
                    <text fg={theme.textMuted} onMouseUp={e => { if (e.button === 0) capture.clear() }}>Cancel</text>
                  </box>
                }>
                  <VoiceNotePlayer note={voice().note} onRemove={() => capture.clear()} />
                  <Show when={voice()?.phase === "failed"}>
                    <text flexShrink={1} truncate wrapMode="none" fg={theme.warning}
                      onMouseUp={e => { if (e.button === 0) void capture.retry() }}>Retry transcript</text>
                  </Show>
                  <Show when={voice()?.phase === "transcribing"}>
                    <text flexShrink={1} truncate wrapMode="none" fg={theme.textMuted}>Transcribing…</text>
                  </Show>
                </Show>
              </box>
            </Show>
            <textarea
              width="100%"
              initialValue={draft.text}
              placeholder={placeholderText()}
              placeholderColor={theme.textMuted}
              textColor={muted() ? theme.textMuted : theme.text}
              focusedTextColor={muted() ? theme.textMuted : theme.text}
              minHeight={1}
              maxHeight={Math.max(6, Math.floor(dimensions().height / 3))}
              focusedBackgroundColor="transparent"
              cursorColor={theme.text}
              syntaxStyle={syntax()}
              keyBindings={[
                { name: "return", action: "submit" },
                { name: "return", shift: true, action: "newline" },
                { name: "return", ctrl: true, action: "newline" },
                { name: "return", meta: true, action: "newline" },
                { name: "j", ctrl: true, action: "newline" },
                // Like any text field: home/end act on the current line, ctrl+home/end on the whole prompt.
                { name: "home", action: "visual-line-home" },
                { name: "end", action: "visual-line-end" },
                { name: "home", shift: true, action: "select-visual-line-home" },
                { name: "end", shift: true, action: "select-visual-line-end" },
                { name: "home", ctrl: true, action: "buffer-home" },
                { name: "end", ctrl: true, action: "buffer-end" },
                { name: "home", ctrl: true, shift: true, action: "select-buffer-home" },
                { name: "end", ctrl: true, shift: true, action: "select-buffer-end" },
              ]}
              onContentChange={() => {
                const value = input.plainText
                if (value && !draft.text && promptMode() === "normal") alertProvider(session.selectedBrand?.())
                // OpenTUI emits an empty change on mount. A slow session/load
                // can still be fetching the draft when the debounce expires.
                const initialBlank = !value && !draft.text && !session.store.ready
                // An edited history entry is a new draft. Down at its
                // end must not restore the old draft and discard the edit.
                if (store_.historyIndex >= 0 && value !== history()[store_.historyIndex])
                  setStore("historyIndex", -1)
                setStore("text", value)
                draft.text = value
                if (store_.attached.length !== draft.attachments.size)
                  setStore("attached", [...draft.attachments.keys()])
                if (!initialBlank) session.saveDraft?.(value)
                if (draft.pastes.size) markPastes(value)
                void updateAutocomplete(value)
              }}
              onCursorChange={() => {
                if (auto.visible) void updateAutocomplete()
              }}
              onMouseUp={() => setTimeout(expandAtCursor, 0)}
              onSubmit={() => setTimeout(() => setTimeout(() => submit(), 0), 0)}
              onPaste={(event            ) => {
                const text = new TextDecoder().decode(event.bytes).replace(/\r\n/g, "\n").replace(/\r/g, "\n")
                if (event.bytes.byteLength === 0) {
                  // Some terminals send an empty bracketed paste for image-only clipboards.
                  event.preventDefault()
                  pasteClipboard()
                  return
                }
                event.preventDefault()
                if (!pasteFiles(text) && !input.isDestroyed) insertPaste(text)
              }}
              ref={(r                    ) => {
                input = r
                helpRef("Message composer", "Enter sends the draft. Type / for commands or @ to find files. Drafts stay with their tabs.")(r)
                refs.prompt = r
                promptOwners.set(r,session)
                refs.promptCopy = selected => {
                  const files = [...draft.attachments].filter(([token]) => selected.includes(token))
                    .map(([token, item]) => ({ token, path: item.path }))
                  return textWithPaths(expandPastes(selected).text, files)
                }
                setTimeout(() => {
                  if (!r.isDestroyed && !dialog.open) {
                    r.focus()
                    r.gotoBufferEnd()
                  }
                }, 1)
              }}
            />
            <box flexDirection="row" flexShrink={0} paddingTop={1} gap={1} width="100%">
              <box flexDirection="row" flexGrow={1} flexShrink={1} minWidth={0} overflow="hidden" gap={1}>
                {/* Click the agent, model or effort to change it. */}
                <box flexShrink={0} ref={commandHelp("agent.list", "Working modes")} onMouseUp={() => runCommand("agent.list")}>
                  <text fg={highlight()} wrapMode="none">
                    {metadata().agent}
                  </text>
                </box>
                <Show when={promptMode() === "normal" && (rowWidth() || width()) >= 50}>
                  <box flexShrink={0} ref={commandHelp("setup.list", "Setups")} onMouseUp={()=>runCommand("setup.list")}>
                    <text fg={theme.primary} wrapMode="none" truncate width={Math.min(setup().length+2,Math.max(7,Math.floor(width()*.23)))}>◇ {setup()}</text>
                  </box>
                </Show>
                <Show when={promptMode() === "normal" && autoLabel()}>
                  <text fg={theme.textMuted}>{autoLabel()}</text>
                </Show>
                <Show when={metadata().model}>
                  <text fg={theme.textMuted}>·</text>
                  <text
                    flexShrink={1}
                    minWidth={0}
                    wrapMode="none"
                    truncate
                    fg={muted() ? theme.textMuted : theme.text}
                    ref={commandHelp("model.list", "Model selection")} onMouseUp={() => runCommand("model.list")}
                  >
                    {metadata().model}
                  </text>
                  <Show when={metadata().provider}>
                    <text flexShrink={0} fg={theme.textMuted} ref={commandHelp("model.list", "Model selection")} onMouseUp={() => runCommand("model.list")}>
                      {metadata().provider}
                    </text>
                  </Show>
                  <Show when={metadata().variant}>
                    <text fg={theme.textMuted}>·</text>
                    <text flexShrink={0} wrapMode="none" fg={theme.warning} attributes={TextAttributes.BOLD} ref={commandHelp("variant.list", "Reasoning effort")} onMouseUp={() => runCommand("variant.list")}>
                      {metadata().variant}
                    </text>
                  </Show>
                  <Show when={!metadata().variant && metadata().variants && promptMode() === "normal" && !narrowFooter()}>
                    <text fg={theme.textMuted}>·</text>
                    <text flexShrink={0} wrapMode="none" fg={theme.textMuted} ref={commandHelp("variant.list", "Reasoning effort")} onMouseUp={() => runCommand("variant.list")}>
                      default
                    </text>
                  </Show>
                  <Show when={autoModelEligible(session) && promptMode() === "normal" && !session.store.messages.some((m) => m.type === "user")}>
                    <text fg={theme.textMuted}>·</text>
                    <text fg={theme.accent}>auto</text>
                  </Show>
                  <Show when={store.fast && promptMode() === "normal"}>
                    <text fg={theme.textMuted}>·</text>
                    <text fg={theme.primary} attributes={TextAttributes.BOLD}>
                      fast
                    </text>
                  </Show>
                </Show>
              </box>
              <Show when={process.stdin.isTTY && !isWindows && promptMode() === "normal" && !["saving","transcribing"].includes(voice()?.phase)}>
                <text fg={recording() ? theme.error : theme.primary} flexShrink={0} wrapMode="none"
                  selectable={false} attributes={TextAttributes.BOLD} ref={helpRef("Voice message", "Right-click for microphone, recorder and transcription. Review before sending. Audio file mode can share audio and uses tokens.")} onMouseUp={toggleRecording}>
                  {recording() ? "■ Stop" : !voice() ? fileMode() ? "● Record WAV" : "● Record" : voice().phase === "failed" && !store_.text.trim() ? "Retry" : "↑ Send"}
                </text>
              </Show>
            </box>
          </box>
        </box>
        <box
          height={1}
          border={["left"]}
          borderColor={borderColor()}
          customBorderChars={{ ...EmptyBorder, vertical: "╹" }}
        >
          <box height={1} border={["bottom"]} borderColor={promptBg()} customBorderChars={{ ...EmptyBorder, horizontal: "▀" }} />
        </box>
        <box
          ref={(r) => (footerRow = r)}
          onSizeChange={() => footerRow && setRowWidth(footerRow.width)}
          width="100%"
          flexDirection="row"
          justifyContent="space-between"
          gap={2}
        >
          <box flexGrow={1} flexShrink={1} minWidth={leftReserve()} flexDirection="row" gap={2}>
            <Show when={resetOffer()}>
              <box flexShrink={0} backgroundColor={theme.backgroundElement} ref={commandHelp("usage.reset", "Quota reset")} onMouseUp={() => runCommand("usage.reset")}>
                <text fg={theme.warning} wrapMode="none">
                  {RESET_LABEL}
                </text>
              </box>
            </Show>
            <Switch>
              <Match when={store_.routing}>
                <box flexDirection="row" gap={1} flexGrow={1}>
                  <box marginLeft={1}>
                    <Scanner color={color()} />
                  </box>
                  <text fg={theme.textMuted} wrapMode="none" truncate>
                    choosing model…
                  </text>
                </box>
              </Match>
              <Match when={running()}>
                <box flexDirection="row" gap={1} flexGrow={1}>
                  <box marginLeft={1}>
                    <Scanner color={color()} />
                  </box>
                  {/* Just the animation: compaction shows in the chat, and esc's hint only once it was pressed. */}
                  <Show when={store_.interrupt > 0}>
                    <text fg={theme.warning} wrapMode="none" truncate flexShrink={1}>
                      esc again to interrupt
                    </text>
                  </Show>
                </box>
              </Match>
              <Match when={store.booting}>
                <text fg={theme.textMuted} wrapMode="none" truncate>
                  starting {engineName().toLowerCase()}…
                </text>
              </Match>
              <Match when={store.fatal}>
                <text fg={theme.error} wrapMode="none" truncate>
                  {store.fatal}
                </text>
              </Match>
              <Match when={true}>
                <text fg={theme.textMuted} wrapMode="none" truncate flexGrow={1} flexShrink={1}>
                  {location()}
                </text>
              </Match>
            </Switch>
          </box>
          <Switch>
            <Match when={promptMode() === "shell"}>
              <text fg={theme.text} flexShrink={0}>
                esc <span style={{ fg: theme.textMuted }}>exit shell mode</span>
              </text>
            </Match>
            <Match when={true}>
              {/* One line: the key hints sit left of the plan meters instead of wrapping below them. */}
              <box flexDirection="row" justifyContent="flex-end" columnGap={2} flexShrink={0}>
                {props.right}
                <Show when={fit().agents}>
                  <text fg={theme.text} flexShrink={0} ref={commandHelp("agent.list", "Working modes")} onMouseUp={() => runCommand("agent.list")}>
                    {shortcut("agent.cycle").replace("shift+tab", "tab")}{" "}
                    <span style={{ fg: theme.textMuted }}>agents</span>
                  </text>
                </Show>
                <Show when={fit().commands}>
                  <text fg={theme.text} wrapMode="none" flexShrink={0} ref={commandHelp("command.palette.show", "Command palette")} onMouseUp={() => runCommand("command.palette.show")}>
                    {shortcut("command.palette.show")} <span style={{ fg: theme.textMuted }}>commands</span>
                  </text>
                </Show>
                <Show when={!fit().work?.stacked && (props.work || fit().list.length)}>
                  <ActivityStrip />
                </Show>
                <Show when={resumeText()}>
                  <text fg={theme.warning} wrapMode="none" flexShrink={0}>
                    {resumeText()}
                  </text>
                </Show>
                <Show when={visibleWarning()}>
                  <text fg={warning().color} attributes={TextAttributes.BOLD} flexShrink={0} wrapMode="none" ref={commandHelp("setup.context", "Draft token estimate")} onMouseUp={()=>runCommand("setup.context")}>
                    {warning().text}
                  </text>
                </Show>
                <Show when={!props.home && (usage().length > 0 || cost())}>
                  <box flexDirection="row" flexShrink={0}>
                    <Show when={usage().length}>
                      <text fg={theme.textMuted} wrapMode="none" ref={commandHelp("context.limit", "Context limit", "Cache is the share of the current provider’s input tokens read from cache in this chat.")} onMouseUp={() => runCommand("context.limit")}>{usage().join(" · ")}</text>
                    </Show>
                    <Show when={cost()}>
                      <text fg={theme.textMuted} wrapMode="none" ref={commandHelp("session.spend", "Session spending")} onMouseUp={() => runCommand("session.spend")}>{usage().length ? " · " : ""}{cost()}</text>
                    </Show>
                  </box>
                </Show>
              </box>
            </Match>
          </Switch>
        </box>
        <Show when={fit().work?.stacked}><ActivityStrip /></Show>
      </box>
    </>
  )
}

const BAR_WIDTH = 6

// Use exactly the same string for measuring and painting the footer.
function resetSuffix(at, mode) {
  if (mode !== "full" && mode !== "timed") return ""
  const reset = quotaReset(at, clock())
  if (!reset) return ""
  return " " + (mode === "full" ? reset.footer : reset.remaining)
}

export function barUsed(window) {
  return quotaValue(window, clock()).used
}

export function usedText(window) {
  return quotaValue(window, clock()).text
}

function barLength(label, window, mode) {
  return label.length + 1 + BAR_WIDTH + 1 + usedText(window).length + resetSuffix(window.resetsAt, mode).length
}

export function UsageBar(props                                                                             ) {
  const width = () => props.width ?? BAR_WIDTH
  const used = () => barUsed(props.window)
  const eighths = () => Math.min(width() * 8, Math.round(used() * width() * 8 / 100))
  const filled = () => Math.floor(eighths() / 8)
  const partial = () => "▏▎▍▌▋▊▉".at(eighths() % 8 - 1)
  const color = () => (used() >= 90 ? theme.error : used() >= 75 ? theme.warning : theme.success)
  // `mini`: no room for the bar — the label and the percent only (reactive: the footer's room changes).
  return (
    <Show
      when={!props.mini}
      fallback={
        <text fg={theme.textMuted} wrapMode="none" flexShrink={0}>
          {props.label} <span style={{ fg: color() }}>{usedText(props.window)}</span>
        </text>
      }
    >
    <text fg={theme.textMuted} wrapMode="none" flexShrink={0}>
      {props.label} <span style={{ fg: color() }}>{"▰".repeat(filled())}{eighths() % 8 ? partial() : ""}</span>
      <span style={{ fg: theme.border }}>{"▱".repeat(width() - Math.ceil(eighths() / 8))}</span> {usedText(props.window)}
      <span style={{ fg: theme.textMuted }}>{resetSuffix(props.window.resetsAt, props.reset)}</span>
    </text>
    </Show>
  )
}

export function setPromptText(text        ) {
  const input = refs.prompt
  draft.text = text
  if (!input || input.isDestroyed) return
  input.setText(text)
  input.gotoBufferEnd()
  focusPrompt()
}

/** Insert at the cursor, with a space before it when needed (used for @file mentions from the sidebar). */
export function insertPromptText(text        ) {
  const input = refs.prompt
  if (!input || input.isDestroyed) return
  const before = beforeCursor(input)
  input.insertText((before && !/\s$/.test(before) ? " " : "") + text)
  draft.text = input.plainText
  focusPrompt()
}

export { RGBA }
