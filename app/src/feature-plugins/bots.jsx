import { needsTools } from "../context/setup-tools"
import { openToolSetup } from "../component/tool-setup"
import { botOn, liveBots as live, setLiveBots as setLive } from "../context/botstatus"
import { useTerminalDimensions } from "@opentui/solid"
import { createSignal, For, onCleanup, Show } from "solid-js"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { configDir, dataDir, stateDir } from "../context/paths"
import { providers } from "../context/providers"
import { theme } from "../context/theme"
import { synthesize, transcribeVoiceFile } from "../context/voice"
import { DialogConfirm, DialogPrompt, DialogSelect, DialogText, dialog } from "../ui/dialog"
import { toast } from "../ui/toast"
import { toolRoot } from "../../tools/catalog.mjs"
import { actions, allowedActions, personalities, usePersonality, localChoices, createSession, liveEditable, memoryScope, readPrivate, roles, savePrivate, validate, variants } from "../../tools/bots/core.mjs"

const dir = join(stateDir, "bots")
const preferences = join(configDir, "bots")
const names = { discord: "Discord Bot", app: "Companion" }
const controllers = new Map()
const [settings, setSettings] = createSignal()
const [activity, setActivity] = createSignal({})
const roleLabels = { chat:"Chat", voice:"Voice", app:"App", relay:"Relay" }
function observeRole(role, info) {
  setActivity(previous => ({ ...previous, [role]:info }))
}
const [panel, setPanel] = createSignal(loadPanel())
let session

function loadPanel() {
  try {
    const p = readPrivate(dir, "panel.json", {})
    if (typeof p.visible === "boolean" && Number.isInteger(p.x) && Number.isInteger(p.y)) return p
  } catch {}
  return { visible: false, x: 2, y: 1 }
}
function persistPanel(p) {
  setPanel(p)
  try { savePrivate(dir, "panel.json", p) } catch { warn("Cannot save bot panel position") }
}
const warn = message => toast.show({ variant: "warning", title: "Bots", message, duration: 7000 })
function stop(mode) {
  const active = controllers.get(mode)
  if (!active) return
  controllers.delete(mode)
  active.abort()
  for (const role of mode === "discord" ? ["chat","voice"] : ["app","relay"]) observeRole(role, undefined)
  session.clearRequest()
  if (!controllers.size) session = undefined
  setLive(old => ({ ...old, [mode]: undefined }))
}

async function start(mode, config) {
  if (controllers.has(mode)) return
  const controller = new AbortController()
  const { signal } = controller
  controllers.set(mode, controller)
  const status = text => {
    if (!signal.aborted) setLive(old => ({ ...old, [mode]: text }))
  }
  const fail = text => {
    if (signal.aborted) return
    stop(mode)
    warn(text)
  }
  session ??= createSession(config, join(dir, "memory"), undefined, observeRole)
  status("Starting…")
  try {
    // Optional integrations stay outside the main app bundle.
    const file = mode === "discord" ? "discord.mjs" : "companion.mjs"
    const adapter = await import(pathToFileURL(join(toolRoot, "bots", file)).href)
    signal.throwIfAborted()
    const options = { dir, signal, status, fail, appActive: () => controllers.has("app"), synthesize, transcribe: transcribeVoiceFile }
    if (mode === "discord") await adapter.connectDiscord(config, session, options)
    else await adapter.companion(config, session, options)
  } catch (error) {
    fail(error.code === "ERR_MODULE_NOT_FOUND" ? "Install the optional adapter · docs/bots.md"
      : error.message?.startsWith("Check private file ") ? "Check discord.token and its permissions"
      : names[mode] + " stopped · check connection, models and setup in docs/bots.md")
  }
}

function load() {
  if (!controllers.size) setSettings(validate(readPrivate(preferences, "settings.json", {})))
  return settings()
}

export function toggleBot(mode = "discord") {
  if (botOn(mode)) return stop(mode)
  try {
    const s = validate(load(), mode)
    const details = mode === "discord"
      ? `Connect to ${s.guilds.join(", ")} and reply in ${s.channels.join(", ")}? ${s.listen ? "Only enable listening with everyone's consent. " : ""}${s.speak ? "Speaks in the selected voice channel. " : ""}`
      : `Control ${s.bridge} (${s.username}) with ${allowedActions(s).join(", ")}? `
    const sharing = s.sync ? [
      s.toApp && "App requests from " + s.syncChannel,
      s.toDiscord && "Public app reports to " + s.syncChannel,
    ].filter(Boolean).join(" · ") : ""
    const profileKeys = mode === "discord" ? ["chat", ...(s.listen ? ["voice"] : [])] : ["app", ...(s.sync && s.toDiscord ? ["relay"] : [])]
    const models = profileKeys.map(key => roles[key] + " · " + s[key].model).join(", ")
    dialog.push(() => <DialogConfirm title={"Start " + names[mode] + " for this window?"}
      message={[details, sharing, models, mode === "discord" && ["chat", "voice"].some(key => memoryScope(s, key) === "shared") && "Shared memory crosses servers.",
        "Models receive input and context. Cloud services send them off-device."].filter(Boolean).join("\n")}
      onConfirm={() => { dialog.clear(); void start(mode, s) }} />)
  } catch (error) {
    warn(error.message)
    openBots(mode)
  }
}

function update(key, value, role, done) {
  const old = settings(), owner = session
  const commit = confirmed => {
    if (owner !== session || settings() !== old) return warn("Settings changed · reopen to review")
    try {
      const next = validate(role ? { ...old, [role]: { ...old[role], [key]: value } } : { ...old, [key]: value })
      const save = data => savePrivate(preferences, "settings.json", data)
      if (owner) {
        const review = owner.reconfigure(next, save, confirmed)
        if (review) {
          dialog.push(() => <DialogConfirm title="Apply this change while running?" message={review}
            onConfirm={() => { dialog.pop(); commit(true) }} />)
          return
        }
      } else save(next)
      setSettings(next)
      done?.()
    } catch (error) { warn(error.message) }
  }
  commit(false)
}

function edit(key, title, role) {
  const current = role ? settings()[role][key] : settings()[key]
  const string = Array.isArray(current) ? current.join(", ") : String(current)
  const confirm = raw => {
    const text = raw.trim()
    const value = Array.isArray(current) ? text.split(/[,\s]+/).filter(Boolean) : typeof current === "number" ? Number(text) : text
    if (key === "model") return update(role, { ...settings()[role], model:value, reasoning:"default" }, undefined, () => dialog.pop())
    update(key, value, role, () => dialog.pop())
  }
  if (["goal", "identity", "appInstructions", "discordInstructions", "persona", "dataset"].includes(key))
    return dialog.push(() => <DialogText title={title} value={string} onConfirm={confirm} />)
  dialog.push(() => <DialogPrompt title={title} value={string}
    placeholder={key === "appActions" ? "Example · nextPage, previousPage" : Array.isArray(current) ? "Comma-separated Discord IDs" : ""} onConfirm={confirm} />)
}

function Datasets(props) {
  const role = props.role
  const profile = () => settings()[role]
  const rows = () => {
    const p = profile()
    const replace = (datasets, activeDataset) => update(role, { ...p, datasets, activeDataset }, undefined, () => dialog.pop())
    const write = (name, existing) => dialog.push(() => <DialogText title={name + " · reference text"} value={existing?.text ?? ""}
      onConfirm={text => {
        const entry = { name, text }
        replace(existing ? p.datasets.map(d => d === existing ? entry : d) : [...p.datasets, entry], p.activeDataset)
      }} />)
    const rename = existing => dialog.push(() => <DialogPrompt title="Dataset name" value={existing?.name ?? ""}
      onConfirm={text => {
        const name = text.trim()
        if (!name || name.length > 64 || p.datasets.some(d => d !== existing && d.name === name))
          return warn("Enter a unique name up to 64 characters")
        if (!existing) { dialog.pop(); return write(name) }
        replace(p.datasets.map(d => d === existing ? { name, text: d.text } : d), existing.name === p.activeDataset ? name : p.activeDataset)
      }} />)
    const options = [
      { title: "Default reference", value: "ref:", category: "Use one", description: p.dataset.length + " characters",
        onSelect: () => update("activeDataset", "", role) },
      ...p.datasets.map(d => ({ title: d.name, value: "ref:" + d.name, category: "Use one", description: d.text.length + " characters",
        onSelect: () => update("activeDataset", d.name, role) })),
      { title: "New dataset…", value: 1, category: "Manage", description: "Save first, then select to use", onSelect: () => rename() },
      { title: "Edit default reference…", value: 2, category: "Manage", onSelect: () => edit("dataset", "Default reference", role) },
    ]
    p.datasets.forEach((d, i) => {
      options.push(
        { title: "Edit " + d.name, value: 3 + i * 3, category: "Edit text", onSelect: () => write(d.name, d) },
        { title: "Rename " + d.name, value: 4 + i * 3, category: "Rename", onSelect: () => rename(d) },
        { title: "Remove " + d.name, value: 5 + i * 3, category: "Remove", onSelect: () =>
          dialog.push(() => <DialogConfirm title="Remove dataset?" message={d.name}
            onConfirm={() => replace(p.datasets.filter(item => item !== d), p.activeDataset === d.name ? "" : p.activeDataset)} />) })
    })
    return options
  }
  return <DialogSelect title={roles[role] + " · persona datasets"} current={"ref:" + profile().activeDataset} options={rows()} />
}

function choosePersona(role) {
  dialog.push(() => <DialogSelect title={roles[role] + " · personality and starter dataset"}
    options={personalities.map(p => ({ title:p.name, value:p.name, description:p.persona }))}
    onSelect={o => {
      const current = settings()[role], preset = personalities.find(p => p.name === o.value)
      dialog.push(() => <DialogConfirm title={"Use " + preset.name + " for " + roles[role] + "?"}
        message={preset.persona + "\n\n" + preset.text + "\n\nReplaces the persona and selects this dataset. Keeps existing datasets and history."}
        onConfirm={() => {
          dialog.pop()
          if (current !== settings()[role]) return warn("Reopen the profile to review the change")
          try { update(role, usePersonality(current, preset), undefined, () => dialog.pop()) }
          catch { warn("Make room in this role’s dataset list") }
        }} />)
    }} />, undefined, "large")
}

function chooseVariant(role) {
  const model = settings()[role].model, local = model.startsWith("ollama/")
  const [values, setValues] = createSignal(local ? ["default"] : variants.filter(v => v !== "on"))
  if (local) void localChoices(model).then(setValues).catch(() => setValues(variants))
  dialog.push(() => <DialogSelect title={roles[role] + " · " + model}
    options={values().map(value => ({ title:value, value }))} current={settings()[role].reasoning}
    onSelect={o => update("reasoning", o.value, role, () => dialog.pop())} />)
}

function chooseModel(role) {
  const [local, setLocal] = createSignal([])
  void localChoices().then(setLocal).catch(() => {})
  const models = providers.list.filter(p => ["ollama", "openai"].includes(p.id))
    .flatMap(p => p.models.map(model => p.id + "/" + model.id))
  dialog.push(() => <DialogSelect title={roles[role] + " · tool-free model"}
    options={[{ title: "Enter ollama/name or openai/name…", value: "manual" },
      ...[...new Set([settings()[role].model, ...local(), ...models])].map(value => ({ title: value, value }))]}
    onSelect={({ value }) => {
      dialog.pop()
      if (value === "manual") edit("model", "ollama/model or openai/model", role)
      else update(role, { ...settings()[role], model:value, reasoning:"default" })
    }} />)
}

function BotSettings(props) {
  const options = () => {
    const s = settings()
    const rows = []
    function add(category, title, description, onSelect) {
      rows.push({ title, description, category, value: category + "." + title, onSelect })
    }
    function field(category, title, key, choices, role) {
      const current = role ? s[role][key] : s[key]
      const toggle = typeof current === "boolean"
      const shown = toggle ? current ? "ON" : "off" : Array.isArray(current) ? current.join(", ") : String(current)
      const locked = !liveEditable(role ?? key) && (botOn("discord") || botOn("app"))
      add(category, role ? title + " · " + roles[role] : title, (locked ? "Stop to change · " : "") + (shown.replace(/\s+/g, " ").slice(0, 80) || "Set…"), () => {
        if (locked) return warn("Stop both bots to change transport or access")
        if (choices) dialog.push(() => <DialogSelect title={title} current={current}
          options={choices.map(value => ({ title: value, value }))}
          onSelect={o => update(key, o.value, role, () => dialog.pop())} />)
        else if (toggle) update(key, !current)
        else edit(key, title, role)
      })
    }
    const modes = props.mode === "app" ? ["app", "discord"] : ["discord", "app"]
    for (const mode of modes)
      add("This window", names[mode], live()[mode] ? "ON · " + live()[mode] + " · stop" : "off · review and start", () => toggleBot(mode))
    field("This window", "Shared sync · both bots", "sync")
    if (!props.link) add("This window", "Sync instructions…", "Shared identity and directions", () => syncOptions(props.mode))
    add("This window", "Floating panel", panel().visible ? "ON · hide" : "off · drag by title", () => {
      persistPanel({ ...panel(), visible: !panel().visible })
      dialog.clear()
    })
    for (const [title, key] of [["Server IDs", "guilds"], ["Channel IDs including voice", "channels"], ["Participant IDs", "users"]])
      field("Discord access", title, key)
    field("Discord access", "Respond to", "trigger", ["mention", "prefix", "all"])
    field("Discord access", "Prefix", "prefix")
    field("Discord access", "Memory per participant", "memory", ["off", "server", "shared"])
    field("Voice · get consent first", "Voice channel ID", "voiceChannel")
    field("Voice · get consent first", "Listen · faster-whisper", "listen")
    field("Voice · get consent first", "Speak · /voice engine", "speak")
    field("Companion", "App bridge", "bridge", ["practice", "minecraft", "local"])
    if (s.bridge === "local") field("Companion", "Allowed app actions", "appActions")
    if (s.bridge !== "practice") field("Companion", "Player or app name", "username")
    if (s.bridge === "minecraft") field("Companion", "Local Minecraft port", "port")
    field("Companion", "Goal", "goal")
    field("Companion", "Seconds per turn", "interval")
    for (const action of actions.slice(1)) {
      const allowed = s.allowed.includes(action)
      add("Permitted movement", action, allowed ? "ON" : "off",
        () => update("allowed", allowed ? s.allowed.filter(a => a !== action) : [...s.allowed, action]))
    }
    field("Sync", "Selected Discord channel ID", "syncChannel")
    field("Sync", "Shared identity", "identity")
    field("Sync", "Discord → app · /app", "toApp")
    field("Sync", "Request instructions", "appInstructions")
    field("Sync", "App → Discord · reports", "toDiscord")
    field("Sync", "Report instructions", "discordInstructions")
    for (const [role, title] of Object.entries(roles)) {
      const group = title + " agent"
      add(group, "Model · " + title, s[role].model, () => chooseModel(role))
      add(group, "Reasoning · " + title, s[role].reasoning, () => chooseVariant(role))
      add(group, "Personality presets · " + title, "Host · Scout · Coach · Commentator", () => choosePersona(role))
      field(group, "Persona", "persona", undefined, role)
      add(group, "Persona datasets · " + title, s[role].activeDataset || "Default reference", () => dialog.push(() => <Datasets role={role} />))
      if (role === "chat" || role === "voice")
        field(group, "Memory scope", "memory", ["default", "off", "server", "shared"], role)
    }
    if (needsTools("bots")) add("Setup", "Set up missing tools…", "/setup-tools · optional libraries", () => openToolSetup("bots"))
    add("Setup", "Private token file", "npm run bot:setup · " + join(dataDir, "bots", "discord.token"), () => warn("Run npm run bot:setup in a private terminal at the app root. Never paste secrets into chat."))
    if (props.link) return rows.filter(r => r.category === "Sync" || r.title === "Shared sync · both bots")
    const ranked = props.mode === "app" ? ["Companion agent", "App reports agent", "Chat agent", "Voice agent"]
      : ["Chat agent", "Voice agent", "Companion agent", "App reports agent"]
    const needsSetup = !s.guilds.length || !s.channels.length || !s.users.length
    const first = props.mode === "app" ? ["Companion"] : needsSetup ? ["Discord access", "Setup"] : []
    const sections = ["This window", ...first, ...ranked, "Sync"]
    return rows.sort((a, b) => (sections.indexOf(a.category) + 1 || 99) - (sections.indexOf(b.category) + 1 || 99))
  }
  if (props.link) return <DialogSelect title={names[props.mode] + " · sync with " + (props.mode === "app" ? "Discord" : "Companion")}
    options={options()} footer={<text fg={theme.textMuted}>Choose a channel and direction. Stop App to end autonomous movement.</text>} />
  return <DialogSelect title={names[props.mode] + " · profile edits apply next turn"} memoryKey={"bots-" + props.mode}
    options={options()} onRightClick={row => {
      if (row.category === "Sync" || row.category === "This window") return syncOptions(row.title === names.app ? "app" : props.mode)
      if (row.category.endsWith(" agent")) row.onSelect?.()
    }} actions={[{keybind:"ctrl+o", label:"sync options", requiresSelection:false, run:() => syncOptions(props.mode)}]} />
}

function syncOptions(mode) {
  dialog.push(() => <BotSettings mode={mode} link />, undefined, "large")
}

export function openBots(mode = "discord") {
  try {
    load()
    dialog.replace(() => <BotSettings mode={mode} />, undefined, "large")
  } catch { warn("Check " + join(preferences, "settings.json")) }
}

export function BotPanel() {
  const size = useTerminalDimensions()
  const expanded = () => panel().expanded !== false && size().height >= 13
  const width = () => Math.min(size().width, expanded() ? 46 : 40)
  const x = () => Math.max(0, Math.min(panel().x, size().width - width()))
  const y = () => Math.max(0, Math.min(panel().y, size().height - (expanded() ? 10 : 6)))
  function sync() {
    try {
      const s = load()
      update("sync", !s.sync)
    } catch { warn("Check bot settings in /discord") }
  }
  function roleClick(e, role) {
    try {
      load()
      if (e.button === 2) chooseVariant(role)
      else chooseModel(role)
    } catch { warn("Check bot settings in /discord") }
  }
  if (panel().visible && !settings()) {
    try { load() } catch {}
  }
  let dx = 0, dy = 0
  onCleanup(() => { stop("discord"); stop("app") })
  return <Show when={panel().visible}>
    <box position="absolute" left={x()} top={y()} width={width()} zIndex={450} border borderColor={theme.primary}
      backgroundColor={theme.backgroundPanel} paddingLeft={1} paddingRight={1}>
      <box flexDirection="row" justifyContent="space-between">
        <text selectable={false} fg={theme.primary} onMouseDown={e => { dx = e.x - x(); dy = e.y - y() }}
          onMouseDrag={e => setPanel({ ...panel(), visible: true, x: e.x - dx, y: e.y - dy })}
          onMouseDragEnd={() => persistPanel({ ...panel(), visible: true, x: x(), y: y() })}>⠿  Bots · drag</text>
        <text fg={theme.primary} onMouseUp={() => persistPanel({ ...panel(), expanded: !expanded() })}>{expanded() ? "− Collapse" : "+ Agents"}</text>
        <text fg={theme.textMuted} onMouseUp={() => persistPanel({ ...panel(), visible: false })}>×</text>
      </box>
      <text fg={theme.text} truncate wrapMode="none" onMouseUp={e => e.button === 2 ? openBots() : toggleBot()}>Discord · {live().discord || "off"}</text>
      <text fg={theme.text} truncate wrapMode="none" onMouseUp={e => e.button === 2 ? openBots("app") : toggleBot("app")}>App · {live().app || "off"}</text>
      <Show when={expanded() && settings()}>
        <For each={Object.keys(roles)}>{role => {
          const info = () => activity()[role]
          const label = () => info()?.state === "busy" ? "working" : info()?.state === "failed" ? "failed" :
            info() ? info().ms + " ms" : "idle"
          return <box flexDirection="row" gap={1} onMouseUp={e => roleClick(e, role)}>
            <text width={6} fg={info()?.state === "busy" ? theme.warning : theme.primary}>{roleLabels[role]}</text>
            <text fg={theme.text} wrapMode="none" truncate flexGrow={1} flexShrink={1}>
              {settings()[role].model.split("/").at(-1) + " · " + settings()[role].reasoning}
            </text>
            <text fg={info()?.state === "failed" ? theme.error : theme.textMuted} flexShrink={0}>{label()}</text>
          </box>
        }}</For>
      </Show>
      <box flexDirection="row" justifyContent="space-between">
        <text fg={theme.primary} onMouseUp={() => openBots()}>Settings ›</text>
        <text fg={settings()?.sync ? theme.success : theme.textMuted} onMouseUp={e => !settings() ? openBots() : e.button === 2 ? syncOptions("discord") : sync()}>
          {settings() ? settings().sync ? "Sync ON" : "Sync off" : "Sync ›"}
        </text>
      </box>
    </box>
  </Show>
}
