import { CLANKER_MODEL_PREFIX } from "./context/identity.js"
import { clankerEnv, clearClankerEnv } from "./context/environment.js"
import { help } from "./context/help"
import { appVersion } from "./context/version"
import * as opentuiCore from "@opentui/core"
import { createCliRenderer } from "@opentui/core"
import * as opentuiSolid from "@opentui/solid"
import { render } from "@opentui/solid"
import * as solid from "solid-js"
import * as solidStore from "solid-js/store"
import { createRoot } from "solid-js"
import { statSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { execFile, spawnSync } from "node:child_process"
import { App } from "./app"
import { startHistorySync } from "./context/historyconnect.js"
import { refreshCatalog } from "./context/catalog"
import { closeWindow, registerWindow, watchWindows, windowStarted } from "./context/windows"
import { refreshProviders } from "./context/providers"
import { setExitHandler } from "./context/app"
import { log } from "./context/log"
import { config, flushConfig } from "./context/config"
import { syncToolPath } from "./context/tool-path.js"
import { active, adoptTabs, app, continueLast, flushTabs, handoffTabs, initTabs, disposeAll, openSession, refreshSessions, restoreHandoff, restoreTabs, setApp, startFresh, tabs } from "./context/tabs"
import { repoBusy } from "./context/repo-actions.js"
import { studioRunning, closeStudio } from "./context/nativegame.js"
import { managedServers } from "./context/servers.js"
import { takeHandoff, watchBuilds } from "./context/live"
import { dialog } from "./ui/dialog"
import { toast } from "./ui/toast"
import { voice } from "./context/voice"
import { setSyntaxOwner, theme } from "./context/theme"
import { builtins } from "./feature-plugins/builtins"
import { provideHostModules } from "./plugin/loader"
import { registerBuiltin, reportSlotError, startPlugins, stopPlugins } from "./plugin/runtime"
import { setupSlots } from "./plugin/slots"
import * as remote from "./context/remote"

syncToolPath(config)

// The Remote server's functions, looked up by name: remote.js and this file can land in either order (an older
// remote.js has the phone names instead), and a missing one is simply skipped.
const remoteFn = (name) => (typeof remote[name] === "function" ? remote[name] : undefined)

function parseArgs(argv          ) {
  const args                                                                                                                     = {}
  const rest           = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === "-c" || arg === "--continue") args.continue = true
    else if (arg === "-r" || arg === "--resume" || arg === "-s" || arg === "--session") {
      const next = argv[i + 1]
      if (next && !next.startsWith("-")) {
        args.resume = next
        i++
      } else args.resume = true
    } else if (arg === "-m" || arg === "--model") args.model = argv[++i]?.replace(/^(?:clanker|ccode)\//,CLANKER_MODEL_PREFIX)
    else if (arg === "-p" || arg === "--prompt") args.prompt = argv[++i]
    else if (arg === "--game" || arg === "--factory") args.game = arg
    else if (arg === "--background") args.background = true
    else if (arg === "--pair") args.pair = true
    else if (arg === "-h" || arg === "--help") args.help = true
    else if (arg === "-v" || arg === "--version") args.version = true
    else if (arg === "--cwd" || arg === "--dir") process.chdir(argv[++i])
    else rest.push(arg)
  }
  if (rest.length) {
    const first = rest[0]
    try {
      // `clanker <dir>` opens a project directory, like `opencode <dir>`.
      const stat = statSync(first)
      if (stat.isDirectory()) {
        process.chdir(first)
        rest.shift()
      }
    } catch {}
  }
  if (rest.length && !args.prompt) args.prompt = rest.join(" ")
  return args
}

const args = parseArgs(process.argv.slice(2))
const recovering = clankerEnv("CRASH_RECOVERY") === "1"
clearClankerEnv(process.env, "CRASH_RECOVERY")
const handoff = takeHandoff()
// `clanker --pair`: the pairing codes of the Remote servers running now (a background one has no window to show it).
if (args.pair) {
  const { runningPairings } = await import("./context/remote")
  const list = runningPairings()
  if (!list.length) console.log("No Remote server with a pairing code is running (turn it on, or start clanker --background).")
  for (const item of list)
    console.log(`\n${item.folder}\n  ${(item.urls ?? []).join("  ")}\n  pairing code: ${item.code.replace(/(\d{3})(\d{3})/, "$1 $2")} (until ${new Date(item.expires).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })})\n${item.qr ?? ""}`)
  process.exit(0)
}

if (args.help || args.version) {
  console.log(args.help ? help : appVersion())
  process.exit(0)
}

setApp("cwd", process.cwd())
// The saved-session game never boots an adapter or restores the live tabs.
if (args.game) {
  try {
    const { playSavedStudio } = await import("./context/nativegame.js")
    await playSavedStudio(args.game==="--factory")
    process.exit(0)
  } catch(error) {
    console.error("Clanker-Code · "+error.message)
    process.exit(1)
  }
}
if (args.model) setApp("defaultModel", args.model)
if (handoff?.defaultModel) setApp("defaultModel", handoff.defaultModel)
initTabs()
// Plugins import these and must get Clanker-Code's instances (one Solid runtime, one renderer).
provideHostModules({ "solid-js": solid, "solid-js/store": solidStore, "@opentui/solid": opentuiSolid, "@opentui/core": opentuiCore })

// The web app (clanker-web) runs this same program without a terminal: it draws into memory, and the browser gets
// the chats through the web server (and, for everything else, this screen as a live "terminal view").
// Background mode (clanker --background, or CLANKER_BACKGROUND=1) runs headless too, but without the launcher: no browser,
// no CLANKER_WEB_* settings, and the Remote server is what reaches it.
const background = !!args.background || clankerEnv("BACKGROUND") === "1"
clearClankerEnv(process.env, "BACKGROUND")
const headless = background || clankerEnv("HEADLESS") === "1"
// What clanker-web passed in, read once: then gone from the environment, so programs started from here (a new terminal
// window, a harness) don't start headless on the same port too.
const webEnv = { legacyReady: process.env.CLANKER_WEB_PORT == null && process.env.ACODE_WEB_PORT != null }
for (const key of ["HEADLESS", "WEB_COLS", "WEB_ROWS", "WEB_PORT", "WEB_TOKEN", "WEB_CODE", "WEB_CONTROL", "WEB_USERS", "WEB_USER"]) {
  webEnv["CLANKER_" + key] = clankerEnv(key)
  clearClankerEnv(process.env, key)
}
// Discovery can close an adapter pipe. The ACP client handles EPIPE.
// A SIGPIPE must not destroy the dialog host in web or terminal windows.
const exitSignals = ["SIGINT", "SIGTERM", "SIGQUIT", "SIGABRT", "SIGHUP", "SIGBREAK", "SIGBUS"]
let memory
if (headless) {
  const { createTestRenderer } = await import("@opentui/core/testing")
  memory = await createTestRenderer({
    exitSignals,
    width: Number(webEnv.CLANKER_WEB_COLS) || 150,
    height: Number(webEnv.CLANKER_WEB_ROWS) || 46,
    kittyKeyboard: true,
    nativeSceneVerify: false,
    exitOnCtrlC: false,
    autoFocus: false,
    openConsoleOnError: false,
    useMouse: true,
    backgroundColor: theme.background,
  })
}
const renderer = memory
  ? memory.renderer
  : await createCliRenderer({
      externalOutputMode: "passthrough",
      exitSignals,
      targetFps: 60,
      gatherStats: false,
      exitOnCtrlC: false,
      useKittyKeyboard: {},
      autoFocus: false,
      openConsoleOnError: false,
      useMouse: true,
      backgroundColor: theme.background,
    })

setSyntaxOwner((renderer       ).nativeScene)
setupSlots(renderer, { theme }, reportSlotError)
for (const plugin of builtins) registerBuiltin(plugin)

let exiting = false
let lastActivity = Date.now()
renderer.stdin.on("data", () => { lastActivity = Date.now() })

function updateBlocker() {
  if (repoBusy()) return "the repository update to finish"
  if (studioRunning()) return "the session studio to close"
  if (managedServers.live()) return "preview servers to stop (/servers)"
  if (exiting || renderer.isDestroyed || renderer.controlState === "explicit_suspended") return "the terminal"
  if (dialog.open) return "the open dialog"
  if (voice.recording || voice.thinking || voice.speaking) return "voice activity"
  if (remote.remoteState().clients.length) return "remote devices to disconnect"
  if (remote.updateBusy()) return "web input"
  if (Date.now() - lastActivity < 3000) return "a quiet moment"
  for (const tab of tabs()) {
    const reason = tab.updateBlocker()
    if (reason) return reason
  }
}

function replaceRuntime(_bundle, saved) {
  // Keep the PID and the window registry entry so siblings never adopt these
  // tabs. Never replay argv, which may contain a prompt, --resume or --continue.
  const env = { ...process.env, CLANKER_LIVE_TABS: saved }
  if (background) env.CLANKER_BACKGROUND = "1"
  for (const [name, value] of Object.entries(webEnv)) {
    if (value !== undefined && name.startsWith("CLANKER_") && name !== "CLANKER_WEB_CODE") env[name] = value
  }
  flushConfig()
  exiting = true
  remote.stopRemoteServer(true)
  disposeAll()
  flushConfig()
  void stopPlugins().catch(() => {})
  try { renderer.destroy() } catch {}
  try {
    const entry = fileURLToPath(new URL("../scripts/start.mjs", import.meta.url))
    process.execve(process.execPath, [process.execPath, "--experimental-ffi", "--no-warnings", entry], env)
  } catch (error) {
    log("live update failed", error.code)
    closeWindow()
    process.stderr.write("Automatic update failed. Open clanker again to restore your saved tabs.\n")
    process.exit(1)
  }
}

async function shutdown(code = 0) {
  if (exiting) return
  exiting = true
  const sessionID = active().store.sessionID
  const hasMessages = active().store.messages.length > 0
  flushTabs()
  remoteFn("stopRemoteServer")?.() ?? remoteFn("stopPhoneServer")?.()
  // stop() records queued prompts and drafts. Publish the handoff only
  // after those records are on disk, before another window can adopt them.
  disposeAll()
  flushConfig()
  closeWindow()
  void stopPlugins().catch(() => {})
  void managedServers.shutdown().finally(() => setTimeout(() => process.exit(code), 50))
  // The terminal may already be gone (window closed): nothing left to restore or print to.
  try {
    renderer.destroy()
    if (sessionID && hasMessages && !headless) process.stdout.write(`\n  \x1b[2mContinue\x1b[0m  clanker -r ${sessionID}\n\n`)
  } catch {}
}
setExitHandler((code) => void shutdown(code ?? 0))
process.on("SIGTERM", () => void shutdown(0))
process.on("SIGHUP", () => void shutdown(0))
process.on("uncaughtException", (error                       ) => {
  // OpenTUI may write after the terminal disappears during renderer.destroy().
  if (exiting && error?.syscall === "write" && (error.code === "EIO" || error.code === "EPIPE")) return
  log("uncaught", error)
  // A dead terminal: every further write fails the same way, so save the tabs and leave.
  if (error?.code === "EIO" || error?.code === "EPIPE") void shutdown(0)
})
process.on("unhandledRejection", (error) => log("unhandled", error))

// The terminal's own background takes the theme's colour (OSC 11), so the strip a terminal leaves around the cell
// grid (window size not a multiple of the cell size, padding) looks filled instead of showing another colour.
const paintTerminal = () => {
  if (headless) return
  try {
    const [r, g, b] = theme.background.toInts()
    process.stdout.write(`\x1b]11;#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")}\x07`)
  } catch {}
}
createRoot(() => solid.createEffect(paintTerminal))
process.on("exit", () => {
  managedServers.shutdown(true)
  if (headless) return
  try {
    process.stdout.write("\x1b]111\x07")
  } catch {}
})

// Alacritty keeps a strip around the cell grid (the window is rarely a whole number of cells) and draws it with the
// window's own opacity, so with a translucent terminal it showed as see-through bands above and below the app.
// While Clanker-Code runs, this window is made opaque and unpadded; it gets its own settings back on exit.
const alacrittyWindow = process.env.ALACRITTY_WINDOW_ID && process.env.ALACRITTY_SOCKET ? process.env.ALACRITTY_WINDOW_ID : undefined
if (alacrittyWindow) {
  try {
    execFile("alacritty", ["msg", "config", "-w", alacrittyWindow, "window.opacity=1.0", "window.padding.x=0", "window.padding.y=0", "window.dynamic_padding=true"], { timeout: 3000 }, () => {}).unref()
  } catch {}
  process.on("exit", () => {
    try {
      spawnSync("alacritty", ["msg", "config", "-w", alacrittyWindow, "--reset"], { stdio: "ignore", timeout: 3000 })
    } catch {}
  })
}

void render(() => <App />, renderer)

await startPlugins(renderer).catch((error) => log("plugins error", error))

// What the Remote server shows and where its input goes. Typed keys, pasted text and mouse reports all arrive as raw
// terminal bytes: they are handed to the renderer's own input stream (renderer.stdin, the stream its parser listens
// to: the terminal's stdin, or the memory renderer's), exactly like OpenTUI's own test helpers (mockInput) do, so they
// act like keys typed in the window itself.
const screenInput = (data) => {
  if (renderer.isDestroyed) return
  renderer.stdin.emit("data", Buffer.isBuffer(data) ? data : Buffer.from(data))
}
const screenCapture = () => {
  const buffer = renderer.currentRenderBuffer
  const cursor = renderer.getCursorState()
  // The cursor shows only where the window itself shows one (a remote view draws it there, or hides it).
  return { cols: buffer.width, rows: buffer.height, cursor: [cursor.x, cursor.y], cursorVisible: cursor.visible !== false, lines: buffer.getSpanLines() }
}
const revision = () => renderer.frameId
const remoteScreen = memory
  ? {
      kind: "headless", revision,
      capture: () => ({ ...memory.captureSpans(), cursorVisible: renderer.getCursorState().visible !== false }),
      input: screenInput,
      resize: (cols, rows) => {
        const width = Math.max(20, Math.min(500, Math.floor(Number(cols)) || 0))
        const height = Math.max(8, Math.min(300, Math.floor(Number(rows)) || 0))
        if (width && height) memory.resize(width, height)
      },
    }
  : { kind: "terminal", revision, capture: screenCapture, input: screenInput }
remoteFn("setRemoteScreen")?.(remoteScreen)
startHistorySync()

function serveWebWindow() {
  remoteFn("setWebShutdown")?.(shutdown)
  void Promise.resolve(remoteFn("startWebServer")?.(memory, webEnv)).catch((error) => {
    log("web server", error)
    process.exit(1)
  })
}

if (background) {
  // No launcher and no window: the Remote server is the way in (it runs even if the sidebar switch was off).
  log("background mode", process.cwd())
  remoteFn("setWebShutdown")?.(shutdown)
  const start = remoteFn("startRemoteServer")
  // The server is the only way in: a start that failed (no free port yet, the network still coming up at boot) is
  // tried again rather than leaving a background process nobody can reach.
  const attempt = () =>
    Promise.resolve(start()).catch((error) => {
      log("remote server (trying again in 30 s)", error)
      setTimeout(attempt, 30_000)
    })
  if (start) void attempt()
  else log("background mode: this build has no Remote server")
} else {
  // The Remote server, when it is switched on (an older remote.js: the phone server).
  if (remoteFn("autostartRemoteServer")) remoteFn("autostartRemoteServer")()
  else if (remoteFn("remoteSettings")) {
    if (remoteFn("remoteSettings")()?.enabled && !remoteFn("remoteState")?.()?.running) remoteFn("startRemoteServer")?.()
  } else remoteFn("autostartPhoneServer")?.()
  // The web app's own server (clanker-web starts Clanker-Code with these).
  if (headless && !handoff) serveWebWindow()
}

// Prices and OpenCode Go meters (prices daily, Go meters every 5 minutes).
void refreshCatalog()
setInterval(() => void refreshCatalog(), 5 * 60_000).unref()
// This legacy scan is only for Claude's archive. ACP sessions maintain their
// own local counters and do not need a sweep of unrelated project files.
setTimeout(() => {
  if (tabs().some(({ store }) => store.ready && !store.engine))
    void import("./context/spendhistory").then((module) => module.scanAllSpend())
}, 60_000).unref?.()
// Provider list: model variants, local-model status and billing labels read it before any picker opens.
void refreshProviders({ discover: false }).catch((error) => log("providers error", error))

createRoot(async () => {
  // Another window already runs on this folder: the saved tabs are its; this one starts with what it was asked
  // for (a session, a prompt) or a new empty tab, and its tab numbers go on from the other window's.
  const others = await registerWindow(process.cwd(), handoff)
  let destination
  if (handoff) {
    await restoreHandoff(handoff)
    // Reconnecting pages must see their existing tab keys on the first fetch.
    if (headless && !background) serveWebWindow()
    toast.show({ variant: "success", message: "Clanker-Code updated in this window", duration: 3000 })
  } else if (others.length) {
    if (typeof args.resume === "string") destination = await openSession(args.resume, undefined, args.model)
    else destination = await startFresh()
    if (args.resume === true) {
      await refreshSessions()
      const { runCommand } = await import("./context/keymap")
      runCommand("session.list")
    }
  } else if (args.continue) {
    destination = await continueLast({ model: args.model })
    await restoreTabs({ focus: active().store.sessionID, keepActive: true })
  } else if (typeof args.resume === "string") {
    destination = await openSession(args.resume, undefined, args.model)
    await restoreTabs({ focus: args.resume, keepActive: true })
  } else if (args.prompt || (args.model && !args.resume)) {
    // Explicit -m starts the requested engine. Saved tabs come back behind
    // it, without replacing the choice with a previous session's model.
    destination = await startFresh()
    await restoreTabs({ keepActive: true })
  } else {
    // Plain `clanker` reopens the tabs left open last time, or else the most recent session.
    const restored = await restoreTabs()
    if (!restored && args.resume !== true) await continueLast({ automatic: true })
    else if (!restored) await startFresh()
    if (args.resume === true) {
      await refreshSessions()
      const { runCommand } = await import("./context/keymap")
      runCommand("session.list")
    }
  }
  if (args.prompt && !handoff) {
    // A fallback for a missing saved engine is safe for an empty tab only.
    // A failed resume, model switch or focus change must never redirect text.
    const expected = args.model || (!args.resume && !args.continue ? config.model : undefined)
    const actual = destination?.store.model
    const matches = !expected || actual === expected ||
      (expected.endsWith("/@current") && actual?.startsWith(expected.slice(0, -8)))
    if (destination && !destination.disposed && destination.store.ready && matches && args.resume !== true)
      destination.send(args.prompt)
    else toast.show({ variant: "warning", message: "Startup prompt not sent. Check the session and model in /models before sending.", duration: 8000 })
  }
  if (recovering) {
    log("terminal recovered after a native crash")
    toast.show({ variant: "warning", message: "Terminal recovered. Check the last reply before continuing.", duration: 7000 })
  }
  // Tabs from other windows are taken in only once this window's own start is done (no tab twice).
  watchWindows((list, where) => void adoptTabs(list, where))
  process.once("exit",closeStudio)
  watchBuilds({
    enabled: () => config.liveUpdates !== false,
    blocked: updateBlocker,
    notify: (message) => toast.show({ variant: "info", message, duration: 4500 }),
    snapshot: () => ({ ...handoffTabs(), started: windowStarted() }),
    replace: replaceRuntime,
  })
  void app
})
