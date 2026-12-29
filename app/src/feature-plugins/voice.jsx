import { setupOption } from "../context/setup-tools"
import { openToolSetup } from "../component/tool-setup"
// clanker-voice: speech input and output follow the focused session.
// Optional (off by default). One engine at a time — Kokoro, Kokoro + RVC, or OpenUtau —
// each with its own pool of voices. A Haiku agent (low effort) does the speaking.
import { describeDelivery, voicePreset, withDelivery } from "../context/voicedelivery.js"
import { configRevision } from "../context/config"
import { insertPromptText } from "../component/prompt"
import { claudeAvailable } from "../context/claudesdk"
import { companionSpeaksOnRead } from "../context/companion.js"
import { cleanVoiceNotes, runScheduledVoiceCleanup, voiceCleanupInventory } from "../context/voicenote.js"
import { log } from "../context/log"
import { createMemo, createSignal, Show } from "solid-js"
import os from "node:os"
import path from "node:path"
import { phraseLanguage, phraseLanguages, phrasePolishPrompt, phraseText, phraseUnits } from "../../voice/phrase.js"
import { prepareVoicePhrase, previewPhraseSpeech, previewVoiceProject } from "../context/voicestudio.js"

import { onSessionEvent } from "../context/session"
import { active, tabs } from "../context/tabs"
import { validateVoiceNote } from "../context/voicenote.js"
import { theme } from "../context/theme"
import {
  components,
  condense,
  speechExcerpt,
  ENGINES,
  kokoroLabel,
  kokoroVoices,
  refreshDetection,
  rvcModels,
  setVc,
  setVoice,
  singers,
  speak,
  startRecording,
  stopRecording,
  stopSpeaking,
  stopWorkers,
  STT_MODELS,
  styles,
  talk,
  vc,
  voice,
  warmUp,

  preferred,
} from "../context/voice"

import { dialog, DialogConfirm, DialogPrompt, DialogSelect, DialogText } from "../ui/dialog"
import { toast } from "../ui/toast"

const on = (value                     ) => (value ? "on" : "off")
const engineTitle = (id              ) => ENGINES.find((item) => item.id === (id ?? "kokoro"))?.title ?? "Kokoro"

function modelTitle() {
  const engine = vc().engine ?? "kokoro"
  if (engine === "kokoro") return kokoroLabel(vc().kokoroVoice ?? "jf_alpha")
  if (engine === "kokoro-rvc") return (vc().rvcModel ? rvcModels().find(item => item.pth === vc().rvcModel) : rvcModels()[0])?.name ?? "select RVC model"
  return (vc().utauSinger ? singers().find(item => item.dir === vc().utauSinger) : singers()[0])?.name ?? "select voicebank"
}

function lastReply(messages       ) {
  return replyText(messages.findLast((m) => m.type === "assistant"))
}

function replyText(turn) {
  return turn?.parts
    .filter((part) => part.type === "text" && !part.plan)
    .map((part) => (part                    ).text)
    .join("\n\n")
}

function context() {
  const store = active().store
  const reply = lastReply(store.messages)
  return [store.title && `Session: ${store.title}`, store.status === "running" && "Status: working right now", reply && `Last reply:\n${reply}`]
    .filter(Boolean)
    .join("\n")
}

// ---------------------------------------------------------------------------
// Push to talk
// ---------------------------------------------------------------------------

function useHaiku(tab) {
  return !tab.store.engine && !!tab.store.model && !tab.store.model.includes("/") && claudeAvailable()
}

let recordingTarget
let transcribing = false
let outputGeneration = 0

function hush() {
  outputGeneration++
  stopSpeaking()
}
function toggleRead() {
  setVc({ readReplies: !vc().readReplies })
  if (!vc().readReplies) hush()
  else if (!vc().enabled) toast.show({ variant: "info", message: "Read replies armed · enable Voice in /voice" })
}
function toggleExpressions() {
  setVc({ expressions: !vc().expressions })
  if (!vc().expressions) setVoice("delivery", undefined)
}

async function toggleTalk() {
  if (transcribing) return
  if (!vc().enabled) {
    toast.show({ variant: "warning", message: "Voice is off — turn it on in /voice" })
    return
  }
  if (!voice.recording) {
    try {
      recordingTarget = { tab: active(), model: active().store.model, recipient: vc().talkTarget }
      startRecording()
      const finish = vc().talkTarget === "tab" ? "finish and send to the current model"
        : vc().talkTarget === "agent" && useHaiku(active()) ? "finish and send to Haiku" : "finish local dictation"
      toast.show({ variant: "info", message: `🎙 Listening… press ctrl+x v again to ${finish}`, duration: 60_000 })
    } catch (error) {
      toast.show({ variant: "error", message: (error         ).message })
    }
    return
  }
  toast.show({ variant: "info", message: "Transcribing…", duration: 20_000 })
  try {
    transcribing = true
    const { tab: target, model, recipient } = recordingTarget
    recordingTarget = undefined
    const heard = await stopRecording()
    if (!heard) {
      toast.show({ variant: "warning", message: "Didn't catch that" })
      return
    }
    if (!vc().enabled || active() !== target || target.store.model !== model || recipient !== vc().talkTarget) {
      toast.show({ variant: "warning", message: "Voice settings or destination changed. Dictation discarded." })
      return
    }
    const facts = vc().expressions && describeDelivery(voice.delivery)
    const input = withDelivery(heard, voice.delivery, vc())
    if (vc().talkTarget === "tab") {
      toast.show({ variant: "info", message: [heard, facts].filter(Boolean).join("\n"), duration: 6000 })
      active().send(input, { manual: true })
      return
    }
    if (recipient !== "agent" || !useHaiku(target)) {
      insertPromptText(input)
      toast.show({ variant: "info", message: facts || "Dictation added to the prompt", duration: 6000 })
      return
    }
    const generation = outputGeneration
    const sid = target.store.sessionID
    const reply = await talk(input, context())
    if (!vc().enabled || active() !== target || generation !== outputGeneration || target.store.sessionID !== sid) return
    toast.show({ variant: "info", message: [heard, facts, reply.say].filter(Boolean).join("\n"), duration: 8000 })
    void speak(reply.say, reply.style, { onClip: note => target.saveVoiceAnswer?.(sid, reply.say, note) === true })
  } catch (error) {
    toast.show({ variant: "error", message: (error         ).message })
  } finally { transcribing = false }
}

// ---------------------------------------------------------------------------
// Dialogs
// ---------------------------------------------------------------------------

function DialogEngine() {
  return (
    <DialogSelect
      title="Voice engine (one at a time)"
      current={vc().engine ?? "kokoro"}
      options={ENGINES.map((item) => ({ title: item.title, value: item.id, description: item.description }))}
      onSelect={(option) => {
        setVc({ engine: option.value })
        stopWorkers()
        if (vc().enabled) warmUp()
        dialog.replace(() => <DialogVoice />)
      }}
    />
  )
}

function DialogModel() {
  const engine = vc().engine ?? "kokoro"
  const back = () => dialog.replace(() => <DialogVoice />)
  if (engine === "kokoro")
    return (
      <DialogSelect
        title="Kokoro voice"
        current={vc().kokoroVoice ?? "jf_alpha"}
        options={kokoroVoices().map((id) => ({
          title: kokoroLabel(id),
          value: id,
          description: { a: "US English", b: "British English", j: "Japanese timbre", z: "Chinese", e: "Spanish", f: "French", h: "Hindi", i: "Italian", p: "Portuguese" }[id[0]],
          category: id[1] === "f" ? "Female" : "Male",
        }))}
        onSelect={(option) => {
          setVc({ kokoroVoice: option.value })
          back()
        }}
      />
    )
  if (engine === "kokoro-rvc")
    return (
      <DialogSelect
        title="RVC voice"
        current={vc().rvcModel ?? rvcModels()[0]?.pth}
        emptyText="No RVC models found — use Check & set up"
        options={rvcModels().map((item) => ({ title: item.name, value: item.pth, description: item.source, category: preferred(item.name) ? "Preferred" : item.source.split(" · ")[0] }))}
        onSelect={(option) => {
          setVc({ rvcModel: option.value })
          back()
        }}
      />
    )
  return (
    <DialogSelect
      title="OpenUtau voicebank"
      current={vc().utauSinger ?? singers()[0]?.dir}
      emptyText="No voicebanks found — use Check & set up"
      options={singers().map((item) => ({ title: item.name, value: item.dir, description: item.dir }))}
      onSelect={(option) => {
        setVc({ utauSinger: option.value })
        back()
      }}
    />
  )
}

function DialogRvcBase() {
  return (
    <DialogSelect
      title="Kokoro voice fed into RVC"
      current={vc().rvcBase ?? "jf_alpha"}
      options={kokoroVoices()
        .filter((id) => id[1] === "f" || id[1] === "m")
        .map((id) => ({ title: kokoroLabel(id), value: id, category: id[1] === "f" ? "Female" : "Male" }))}
      onSelect={(option) => {
        setVc({ rvcBase: option.value })
        dialog.replace(() => <DialogVoice />)
      }}
    />
  )
}

function DialogStyle() {
  const all = styles()
  return (
    <DialogSelect
      title="OpenUtau style"
      current={vc().utauStyle ?? "talking"}
      options={[
        { title: "Auto", value: "auto", description: "the talking agent picks a style per reply", category: "Auto" },
        ...Object.entries(all).map(([id, item]) => ({ title: item.title, value: id, description: item.instructions, category: "Styles" })),
      ]}
      onSelect={(option) => {
        setVc({ utauStyle: option.value })
        dialog.replace(() => <DialogVoice />)
      }}
    />
  )
}

function DialogStt() {
  return (
    <DialogSelect
      title="Speech recognition (faster-whisper)"
      current={`${vc().sttModel ?? "small"}:${vc().sttDevice ?? "auto"}`}
      options={STT_MODELS.flatMap((model) =>
        (["cuda", "cpu"]         ).map((device) => ({
          title: model,
          value: `${model}:${device}`,
          category: device === "cuda" ? "GPU" : "CPU",
          description: { tiny: "fastest", base: "fast", small: "balanced", medium: "accurate", "large-v3-turbo": "accurate, fast on GPU", "large-v3": "most accurate" }[model],
        })),
      )}
      onSelect={(option) => {
        const [model, device] = option.value.split(":")
        setVc({ sttModel: model, sttDevice: device                   })
        stopWorkers()
        dialog.replace(() => <DialogVoice />)
      }}
    />
  )
}

function DialogSetup() {
  const [list, setList] = createSignal()
  void components().then(setList, error => {
    setList([])
    toast.error(error)
  })
  return (
    <DialogSelect
      title={list() ? "Voice — check & set up" : "Voice — checking local tools…"}
      options={[
        {
          title: "Choose missing tools…",
          value: "__setup",
          description: "/setup-tools · review the prompt before running in a new tab",
          category: "Actions",
        },
        { title: "Check again", value: "__refresh", category: "Actions" },
        ...(list() ?? []).map((item) => ({
          title: `${item.ok ? "✓" : "✗"} ${item.title}`,
          value: item.id,
          description: item.detail,
          category: item.needed ? "Needed for this engine" : "Other engines",
        })),
      ]}
      onSelect={async (option) => {
        if (option.value === "__refresh") {
          refreshDetection()
          dialog.replace(() => <DialogSetup />)
          return
        }
        if (option.value === "__setup") {
          const tab = active()
          openToolSetup("voice", {model:tab.store.model, agent:tab.currentAgent().id})
        }
      }}
    />
  )
}

const levels = {
  delivery: ["neutral", "calm", "bright", "dramatic"],
  singingStyle: ["natural", "held", "brisk"],
  indexRate: [0, 25, 50, 75, 100],
  protect: [0, 10, 20, 33, 40, 50],
  volume: [0, 25, 50, 75, 90, 100, 110, 125, 150],
  speed: [65, 75, 90, 100, 110, 125, 140],
  intensity: [0, 25, 50, 75, 100, 125, 150],
  expressivity: [0, 25, 50, 75, 100, 125, 150],
}

function DialogPresets() {
  const saved = vc().presets ?? []
  const back = () => dialog.replace(() => <DialogVoice />)
  return <DialogSelect title="Output presets" options={[
    { title: "Save current output…", value: "save", description: "A matching name replaces that preset", category: "Presets" },
    ...saved.map(({ name, settings }, i) => ({ title: name, value: "load" + i, description: engineTitle(settings.engine), category: "Load" })),
    ...saved.map(({ name }, i) => ({ title: name, value: "remove" + i, category: "Remove" })),
  ]} onSelect={({ value }) => {
    if (value === "save") return dialog.push(() => <DialogPrompt title="Preset name" onConfirm={raw => {
      const name = raw.trim().slice(0, 64)
      if (!name) return
      setVc({ presets: [...saved.filter(p => p.name !== name), { name, settings: voicePreset(vc()) }] })
      back()
    }} />)
    if (value.startsWith("remove")) return dialog.push(() => <DialogConfirm title="Remove voice preset?"
      message={saved[Number(value.slice(6))].name} onConfirm={() => {
        setVc({ presets: saved.filter((_, i) => value !== "remove" + i) })
        back()
      }} />)
    hush()
    setVc(voicePreset(saved[Number(value.slice(4))].settings))
    stopWorkers()
    if (vc().enabled) warmUp()
    back()
  }} />
}

function studioPath(text) {
  const value = text.trim()
  if (!value) throw new Error("Enter a folder path.")
  if (value === "~") return os.homedir()
  if (value.startsWith("~/")) return path.resolve(os.homedir(), value.slice(2))
  return path.resolve(active().store.cwd, value)
}

function studioPrompt(title, value, confirm, placeholder) {
  dialog.push(() => <DialogPrompt title={title} value={value} placeholder={placeholder} onConfirm={(text) => {
    try { confirm(text) } catch (error) { toast.error(error) }
  }} />)
}

function studioWork(message, work, done) {
  toast.show({ variant: "info", message })
  work().then(value => done?.(value), toast.error)
}

function studioPrepare(text, language) {
  const units = phraseUnits(text, language)
  const save = (singer, aliases) => studioPrompt("New OpenUtau project folder", "", (value) => {
    const destination = studioPath(value)
    dialog.pop()
    studioWork("Preparing a local voice project…",
      () => prepareVoicePhrase({ text, language, destination, singer, aliases }),
      folder => toast.show({ variant: "success", message: `Prepared ${folder}` }))
  }, "e.g. voice-phrase")
  dialog.push(() => <DialogSelect title="OpenUtau voicebank" options={[
    { title: "Generate private synthetic samples", value: ":synthetic", description: "eSpeak NG samples for this phrase · robotic" },
    ...singers().map(singer => ({ title: singer.name, value: singer.dir, description: "Use this installed bank with compatible aliases" })),
  ]} onSelect={({ value }) => {
    dialog.pop()
    if (value === ":synthetic") return save()
    const singer = singers().find(item => item.dir === value)
    if (!singer) return
    const options = [
      { title: "Enter the bank’s exact aliases", value: "manual", description: units.join(" · ") },
      ...(language === "ja" ? [{ title: "Use kana as exact aliases", value: "kana", description: "Requires kana input and matching aliases in this bank" }] : []),
    ]
    dialog.push(() => <DialogSelect title="Match lyrics to the installed bank" options={options} onSelect={({ value }) => {
      dialog.pop()
      if (value === "kana") return save(singer)
      studioPrompt(`Enter ${units.length} exact aliases separated by |`, units.join(" | "), (line) => {
        const aliases = line.split("|").map(alias => alias.trim())
        if (aliases.length !== units.length || aliases.some(alias => !alias)) throw new Error("Enter one alias for each lyric unit.")
        dialog.pop()
        save(singer, aliases)
      })
    }} />)
  }} />)
}

function DialogVoiceStudio() {
  const language = Object.hasOwn(phraseLanguages, vc().studioLanguage ?? "") ? vc().studioLanguage : "en"
  const locale = phraseLanguage(language)
  return <DialogSelect title="Offline voice studio" options={[
    { title: "Phrase language", value: "language", footer: locale.name },
    { title: "Preview spoken phrase", value: "speech", description: "Render and play with local eSpeak NG" },
    { title: "Prepare OpenUtau project…", value: "prepare", description: "Save editable notes, lyric mapping and a spoken WAV" },
    { title: "Render prepared project…", value: "render", description: "Render and play the OpenUtau vocal track locally" },
    { title: "Draft AI polish…", value: "polish", description: "Optional", footer: "Tokens on send" },
    { title: "Stop playback", value: "stop" },
  ]} onSelect={({ value }) => {
    if (value === "language") return dialog.push(() => <DialogSelect title="Phrase language" current={language}
      options={Object.entries(phraseLanguages).map(([value, item]) => ({ value, title: item.name }))}
      onSelect={({ value }) => { setVc({ studioLanguage: value }); dialog.replace(() => <DialogVoiceStudio />) }} />)
    if (value === "stop") return hush()
    if (value === "render") return studioPrompt("Prepared OpenUtau project folder", "", (text) => {
      const folder = studioPath(text)
      dialog.pop()
      studioWork("Rendering the OpenUtau preview…", () => previewVoiceProject(folder))
    }, "Folder containing voice.ustx and phrase.json")
    studioPrompt(`${locale.name} phrase`, value === "speech" ? locale.sample : "", (text) => {
      const phrase = phraseText(text)
      dialog.pop()
      if (value === "speech") return studioWork("Rendering offline speech…", () => previewPhraseSpeech(phrase, language))
      if (value === "prepare") return studioPrepare(phrase, language)
      if (value === "polish") {
        const draft = phrasePolishPrompt(phrase, language)
        dialog.push(() => <DialogText title="Review AI polish draft · sending may use billable tokens"
          value={draft} confirmLabel="Insert draft" onConfirm={(reviewed) => {
            if (!reviewed.trim()) return
            dialog.clear()
            insertPromptText(reviewed)
          }} />)
      }
    })
  }} />
}

function cleanupDay() {
  const day = vc().voiceCleanupDay
  return Number.isInteger(day) && day >= 1 && day <= 28 ? day : 6
}

function removeStalePlayers(summary) {
  if (!summary?.deleted) return
  for (const tab of tabs()) tab.removeMissingVoiceNotes(validateVoiceNote)
}

async function showVoiceCleanup() {
  const cutoff=Date.now()
  try {
    const { count, bytes } = await voiceCleanupInventory({before:cutoff})
    if (!count) return toast.show({ variant: "info", message: "No local voice clips to delete." })
    const size = (bytes / (1024 * 1024)).toFixed(1) + " MiB"
    dialog.push(() => <DialogSelect title={`Delete ${count} local voice clip${count === 1 ? "" : "s"} · ${size}?`} localOnly
      options={[
        { title: "Keep clips", value: "keep" },
        { title: "Delete voice clips", value: "delete", description: "All chats in this local store · keeps chat text" },
      ]} onSelect={async ({ value }) => {
        dialog.pop()
        if (value !== "delete") return
        try {
          const result = await cleanVoiceNotes({before:cutoff})
          removeStalePlayers(result)
          toast.show({ variant: result.failed ? "warning" : "success",
            message: `Deleted ${result.deleted} local voice clip${result.deleted === 1 ? "" : "s"}.${result.failed ? ` Could not delete ${result.failed}.` : ""}` })
        } catch (error) { toast.error(error) }
      }} />)
  } catch (error) { toast.error(error) }
}

function DialogVoiceRetention() {
  return <DialogSelect title="Local voice retention" localOnly options={[
    { title: "Monthly cleanup", value: "auto", footer: on(vc().autoCleanVoice !== false), description: "Deletes clips saved before the current month" },
    { title: "Cleanup day", value: "day", footer: String(cleanupDay()), description: "Runs on or after this day when Clanker-Code is open" },
    { title: "Clean voice clips…", value: "clean", description: "Review and delete local voice recordings and spoken replies" },
  ]} onSelect={({ value }) => {
    if (value === "auto") {
      setVc({ autoCleanVoice: vc().autoCleanVoice === false })
      dialog.pop()
      return dialog.push(() => <DialogVoiceRetention />)
    }
    if (value === "day") return dialog.push(() => <DialogSelect title="Day of the month" localOnly
      current={String(cleanupDay())} options={Array.from({ length: 28 }, (_, index) => {
        const day = String(index + 1)
        return { title: day, value: day }
      })} onSelect={({ value: day }) => {
        setVc({ voiceCleanupDay: Number(day) })
        dialog.pop()
        dialog.pop()
        dialog.push(() => <DialogVoiceRetention />)
      }} />)
    void showVoiceCleanup()
  }} />
}

function DialogVoice() {
  const haiku = useHaiku(active())
  const engine = vc().engine ?? "kokoro"
  const chain = voicePreset(vc())
  const target = vc().talkTarget === "tab" ? "current tab" : haiku && vc().talkTarget === "agent" ? "Haiku" : "draft"
  const options = [
    { title: "OpenUtau / Offline voice studio…", value: "studio", description: "Prepare and preview speech or an OpenUtau project · /openutau", category: "Voice" },
    { title: "Voice", value: "enabled", footer: on(vc().enabled), description: "Enable microphone dictation and reading replies", category: "Voice" },
    { title: voice.recording ? "Finish speaking" : "Speak (microphone)", value: "talk", description: "Start or finish dictation · /speak", category: "Voice" },
    { title: "Vocal Expressions", value: "expressions", footer: on(vc().expressions), description: "Local pitch, pace, level and pauses · approximate", category: "Voice" },
    ...(vc().expressions ? [
      { title: "Include cues with dictation", value: "shareDelivery", footer: on(vc().shareDelivery), description: "Append measurements to the draft or selected recipient", category: "Voice" },
      { title: "Last delivery", value: "facts", description: describeDelivery(voice.delivery) || "No recent sample", category: "Voice" },
    ] : []),
    { title: "Saved output presets", value: "presets", footer: String(vc().presets?.length ?? 0), description: "Save this chain, restore a voice or remove a preset", category: "Voice" },
    { title: "Engine", value: "engine", footer: engineTitle(engine), description: "Kokoro · Kokoro + RVC · OpenUtau · eSpeak NG", category: "Voice" },
    ...(engine !== "espeak" ? [{ title: "Voice model", value: "model", footer: modelTitle(), description: "Pool of the selected engine", category: "Voice" }] : []),
    ...(engine === "kokoro-rvc"
      ? [
          { title: "RVC base voice", value: "rvcBase", footer: kokoroLabel(vc().rvcBase ?? "jf_alpha"), description: "Kokoro voice converted by RVC", category: "Voice" },
          { title: "Index blend", value: "indexRate", footer: chain.indexRate + "%", description: "Applio retrieval strength when an index is present", category: "Voice" },
          { title: "Consonant protection", value: "protect", footer: String(chain.protect / 100), description: "Applio protect parameter · 0 to 0.5", category: "Voice" },
          { title: "RVC pitch", value: "rvcPitch", footer: `${(vc().rvcPitch ?? 0) > 0 ? "+" : ""}${vc().rvcPitch ?? 0}`, description: "cycle −6 … +12 semitones", category: "Voice" },
        ]
      : []),
    ...(engine === "openutau"
      ? [{ title: "Style", value: "style", footer: styles()[vc().utauStyle ?? "talking"]?.title ?? "Auto", description: "singing, rapping, whispering, angry, happy, sad…", category: "Voice" }]
      : [{ title: "Delivery", value: "delivery", footer: chain.delivery, description: "Neutral · calm · bright · dramatic timing", category: "Output" }]),
    ...(engine === "openutau" && ["singing", "auto"].includes(chain.utauStyle)
      ? [{ title: "Singing articulation", value: "singingStyle", footer: chain.singingStyle, description: "Natural, held or brisk notes", category: "Output" }] : []),
    ...[["volume", "Loudness", "Output gain with peak protection"], ["speed", "Speed", "Base speaking or singing pace"],
      ["expressivity", "Expressivity", engine === "openutau" ? "Pitch contour depth" : "Pace variation around punctuation"],
      ["intensity", "Style intensity", engine === "openutau" ? "Strength of the style's pitch and timing" : "Strength of the selected delivery"]]
      .map(([value, title, description]) => ({ title, value, description, footer: chain[value] + "%", category: "Output" })),
    ...(haiku ? [{ title: "Reply reader", value: "reader", footer: vc().reader === "haiku" ? "Haiku" : "local",
      description: "Haiku uses tokens to summarize replies. Local excerpts work offline.", category: "Talking" }] : []),
    { title: "Read replies aloud", value: "readReplies", footer: on(vc().readReplies), description: haiku && vc().reader === "haiku" ? "Uses model tokens to summarize each finished reply" : "Reads a short excerpt offline and saves it for local replay", category: "Talking" },
    {
      title: "Speak sends dictation to",
      value: "talkTarget",
      footer: target,
      description: target === "Haiku" ? "Uses tokens for a Haiku reply with session context"
        : target === "current tab" ? "Uses model tokens to send the transcript to this tab"
        : "Transcribes offline and inserts a local draft without sending it",
      category: "Talking",
    },
    { title: "Speech language", value: "language", footer: vc().language === "pl" ? "Polish" : "English", description: "Choose eSpeak NG for native Polish pronunciation.", category: "Talking" },
    { title: "Speech recognition", value: "stt", footer: `${vc().sttModel ?? "small"} · ${vc().sttDevice ?? "auto"}`, category: "Talking" },
    ...(voice.status ? [{ title: "Last voice error", value: "status", description: voice.status.slice(0, 150), category: "Tools" }] : []),
    ...setupOption("voice"),
    { title: "Test voice", value: "test", description: "speak a sample line", category: "Tools" },
    { title: "Stop speaking", value: "stop", category: "Tools" },
    { title: "Voice retention…", value: "retention", description: "Monthly cleanup settings and manual deletion of local clips", category: "Tools" },
    { title: "Check & set up…", value: "setup", description: "status of every component, install what's missing", category: "Tools" },
  ]
  return (
    <DialogSelect
      title="Voice"
      memoryKey="voice-settings"
      options={options}
      onSelect={(option) => {
        if (option.value === ":setup-tools") return openToolSetup("voice")
        const refresh = () => dialog.replace(() => <DialogVoice />)
        if (levels[option.value]) {
          const key = option.value
          return dialog.push(() => <DialogSelect title={option.title} current={chain[key]}
            options={levels[key].map(value => ({ value, title: typeof value === "string" ? value : key === "protect" ? String(value / 100) : value + "%" }))}
            onSelect={({ value }) => { setVc({ [key]: value }); refresh() }} />)
        }
        switch (option.value) {
          case "studio": return dialog.push(() => <DialogVoiceStudio />)
          case "presets": return dialog.push(() => <DialogPresets />)
          case "talk": dialog.clear(); return void toggleTalk()
          case "retention": return dialog.push(() => <DialogVoiceRetention />)
          case "expressions": toggleExpressions(); return refresh()
          case "shareDelivery": setVc({ shareDelivery: !vc().shareDelivery }); return refresh()
          case "reader": setVc({ reader: vc().reader === "haiku" ? "local" : "haiku" }); return refresh()
          case "enabled":
            setVc({ enabled: !vc().enabled })
            if (vc().enabled) warmUp()
            else {
              hush()
              stopWorkers()
            }
            return dialog.replace(() => <DialogVoice />)
          case "engine":
            return dialog.replace(() => <DialogEngine />)
          case "model":
            return dialog.replace(() => <DialogModel />)
          case "rvcBase":
            return dialog.replace(() => <DialogRvcBase />)
          case "rvcPitch": {
            const next = (vc().rvcPitch ?? 0) + 2
            setVc({ rvcPitch: next > 12 ? -6 : next })
            return dialog.replace(() => <DialogVoice />)
          }
          case "style":
            return dialog.replace(() => <DialogStyle />)
          case "readReplies":
            toggleRead()
            return dialog.replace(() => <DialogVoice />)
          case "talkTarget":
            setVc({ talkTarget: target === "draft" ? "tab" : target === "current tab" && haiku ? "agent" : "draft" })
            return dialog.replace(() => <DialogVoice />)
          case "language":
            setVc({ language: vc().language === "pl" ? "en" : "pl" })
            return dialog.replace(() => <DialogVoice />)
          case "stt":
            return dialog.replace(() => <DialogStt />)
          case "test":
            toast.show({ variant: "info", message: "Rendering a sample…" })
            void speak(
              vc().language === "pl" && (engine === "openutau" || engine === "espeak")
                ? "Cześć! Przeczytam krótką próbkę głosu. Jak ci się podoba?" : "Hi! This is your voice. How does it sound?",
            )
            return
          case "stop":
            hush()
            return
          case "setup":
            return dialog.replace(() => <DialogSetup />)
        }
      }}
    />
  )
}

/** Footer badge while listening / thinking / speaking. */
function VoiceBadge() {
  const label = createMemo(() => (voice.recording ? "🎙 listening" : voice.thinking ? "… thinking" : voice.speaking ? "🔊 speaking" : ""))
  return (
    <Show when={(configRevision(), vc().enabled && label())}>
      <text fg={voice.recording ? theme.error : theme.accent}>{label()}</text>
    </Show>
  )
}

export const voicePlugin         = (api) => {
  api.keymap.registerLayer({
    commands: [
      { name: "voice.menu", title: "Voice settings", category: "Voice", slashName: "voice", run: () => dialog.replace(() => <DialogVoice />) },
      { name: "voice.studio", title: "OpenUtau offline voice studio", category: "Voice", slashName: "openutau", run: () => dialog.replace(() => <DialogVoiceStudio />) },
      { name: "voice.talk", title: "Speak (microphone dictation)", category: "Voice", slashName: "speak", run: () => void toggleTalk() },
      { name: "voice.read", title: "Toggle reading replies aloud", category: "Voice", slashName: "read-replies", run: toggleRead },
      { name: "voice.expressions", title: "Toggle Vocal Expressions", category: "Voice", slashName: "vocal-expressions", run: toggleExpressions },
      { name: "voice.stop", title: "Stop speaking", category: "Voice", slashName: "hush", run: hush },
      { name: "voice.cleanup", title: "Clean local voice clips", category: "Voice", slashName: "cleanvoice", run: () => void showVoiceCleanup() },
    ],
    bindings: { "voice.talk": "<leader>v" },
  })
  api.slots.register({ id: "clanker-voice", order: 50, slots: { session_prompt_right: () => <VoiceBadge />, home_prompt_right: () => <VoiceBadge /> } })
  const sweep = () => void runScheduledVoiceCleanup({ enabled: vc().autoCleanVoice !== false, day: cleanupDay() })
    .then(removeStalePlayers)
    .catch(error => log("voice retention", error))
  const retention = setInterval(sweep, 30 * 60 * 1000)
  retention.unref?.()
  sweep()
  // Restoring a chat can report idle without producing a new reply.
  const pending = new WeakMap()
  const latestReply = session => session.store.messages.findLast(row =>
    row.type === "assistant" && !row.localSpeech && row.end !== undefined && !row.fromChain)
  const off = onSessionEvent((event) => {
    if (event.type === "sent") {
      if (vc().enabled && vc().readReplies) pending.set(event.session, latestReply(event.session)?.id)
      return
    }
    if (event.type !== "idle" || !pending.has(event.session)) return
    const previous = pending.get(event.session)
    pending.delete(event.session)
    if (event.error || !vc().enabled || !vc().readReplies || event.session !== active()) return
    const { sessionID } = event.session.store
    if (!sessionID || companionSpeaksOnRead(sessionID)) return
    const turn = latestReply(event.session)
    if (!turn || turn.id === previous || turn.voiceNotes?.length) return
    const text = replyText(turn)
    if (!text) return
    const onClip = note => event.session.attachVoiceReply?.(sessionID, turn.id, note) === true
    if (vc().reader !== "haiku" || !useHaiku(event.session)) {
      const excerpt = speechExcerpt(text)
      if (excerpt) void speak(excerpt, undefined, { onClip })
      return
    }
    const generation = outputGeneration
    void condense(text)
      .then(reply => {
        if (generation === outputGeneration && vc().enabled && vc().readReplies && vc().reader === "haiku" &&
            event.session === active() && event.session.store.sessionID === sessionID && !companionSpeaksOnRead(sessionID))
          return speak(reply.say, reply.style, { onClip })
      })
      .catch((error) => toast.show({ variant: "error", message: `Voice: ${(error         ).message}` }))
  })
  api.lifecycle.onDispose(() => {
    clearInterval(retention)
    off()
    hush()
    stopWorkers()
  })
}
