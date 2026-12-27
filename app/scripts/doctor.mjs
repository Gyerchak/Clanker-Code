// Intentionally dependency-free. Check file metadata and package resolution
// only. Never load a provider, invoke a discovered program, or read user state.
import { accessSync, constants, readFileSync, statSync } from "node:fs"
import { createRequire } from "node:module"
import { homedir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { userClaudeSdk } from "../src/context/sdk-loader.js"
import { acpClients } from "../src/context/acpclients.js"

const root = fileURLToPath(new URL("../", import.meta.url))
const sdkName = "@anthropic-ai/claude-agent-sdk"
const local = file => path.join(root, file)
function fileExists(file, mode = constants.R_OK) {
  try {
    const stat = statSync(file)
    if (!stat.isFile() || !stat.size) return false
    accessSync(file, mode)
    return true
  } catch { return false }
}
function versionOf(file) {
  try {
    const { version } = JSON.parse(readFileSync(local(file), "utf8"))
    if (typeof version === "string" && /^\d+\.\d+\.\d+[\w.+-]*$/.test(version)) return version
  } catch {}
}
function resolveModule(name) {
  try {
    const entry = fileURLToPath(import.meta.resolve(name))
    if (fileExists(entry)) return entry
  } catch {}
}

export function diagnose({ env = process.env, platform = process.platform, arch = process.arch,
  node = process.versions.node, executable = process.execPath, home = homedir(),
  systemDirs = ["/usr/local/bin", "/opt/homebrew/bin"] } = {}) {
  const windows = platform === "win32"
  const dirs = (env.PATH ?? env.Path ?? "").split(windows ? ";" : ":").map(d => d.replace(/^"|"$/g, "")).filter(Boolean)
  const extensions = windows ? (env.PATHEXT || ".COM;.EXE;.BAT;.CMD").toLowerCase().split(";").filter(Boolean) : [""]
  const executableFile = file => fileExists(file, windows ? constants.R_OK : constants.X_OK)
  const find = (name, locations) => locations.some(dir => extensions.some(ext => executableFile(path.join(dir, name + ext))))
  // Clanker-Code can also discover npm commands when launched from the desktop.
  const nodeBin = path.dirname(executable)
  const extra = [nodeBin, path.join(home, ".npm-global", "bin"), ...(windows
    ? (env.APPDATA ? [path.join(env.APPDATA, "npm")] : [])
    : [path.join(home, ".local", "bin"), ...systemDirs])]
  const found = name => find(name, dirs) || find(name, extra)
  const [major, minor] = node.split(".").map(Number)
  const modern = major > 26 || (major === 26 && minor >= 4)
  const npm = find("npm", dirs) || find("npm", [nodeBin])
  const onPath = find("clanker", dirs)
  const version = versionOf("package.json")
  const built = versionOf("dist/live.json")
  const missing = ["dist/index.js", "dist/web/index.html", "dist/web/app.js", "dist/web/style.css",
    "dist/web/icon.svg", "scripts/renderer-ffi.cjs"].filter(name => !fileExists(local(name)))
  const build = !!version && version === built && missing.length === 0

  const target = platform + "-" + arch
  const suffix = platform === "linux" && env.OPENTUI_LIBC === "musl" ? "-musl" : ""
  const nativeName = "@opentui/core-" + target + suffix
  const binary = { linux: "libopentui.so", darwin: "libopentui.dylib", win32: "opentui.dll" }[platform]
  const nativeEntry = resolveModule(nativeName)
  const native = binary && (env.OPENTUI_LIB_PATH || (env.OTUI_ASSET_ROOT
    ? path.join(env.OTUI_ASSET_ROOT, nativeName, binary)
    : nativeEntry && path.join(path.dirname(nativeEntry), binary)))
  const dependencies = ["@opentui/core", "@opentui/solid", "solid-js", "diff", "zod",
    "@modelcontextprotocol/sdk/server/mcp.js", "@modelcontextprotocol/sdk/server/stdio.js"]
  const absent = dependencies.filter(name => !resolveModule(name))
  if (!fileExists(native)) absent.push(nativeName)

  // The SDK resolves its executable relative to its own entry point. Merely
  // installing the JS wrapper or a standalone CLI does not supply both parts.
  const sdk = resolveModule(sdkName) ?? userClaudeSdk(env, home)
  const portable = fileExists(local("runtime/" + (windows ? "node.exe" : "node")))
  const override = env.CLAUDE_CODE_PATH
  const cli = override ? (path.isAbsolute(override) ? executableFile(override) : found(override)) : found("claude")
  const bundled = sdk && !override && !cli && (platform === "linux" ? ["", "-musl"] : [""]).some(tag => {
    try {
      const file = createRequire(sdk).resolve(sdkName + "-" + target + tag + "/" + (windows ? "claude.exe" : "claude"))
      return executableFile(file)
    } catch { return false }
  })
  const claude = !!(sdk && (cli || bundled))
  const codex = found("codex"), adapter = found("codex-acp"), opencode = found("opencode"), dsh = found("dsh")
  const clients = acpClients.map(client => ({ ...client, installed: found(client.bin) }))
  const external = claude || (codex && adapter) || opencode || dsh || clients.some(client => client.installed)
  const ok = modern && (npm || portable) && build && !absent.length
  const lines = ["Clanker-Code " + (version ?? "(version unavailable)") + " · Local installation check", ""]
  const line = (pass, label, fallback = "FIX") => lines.push("  [" + (pass ? "OK" : fallback) + "] " + label)
  line(modern, "Node.js " + node + " (requires 26.4 or newer)")
  line(npm || portable, npm ? "npm found" : portable ? "Bundled runtime · npm optional" : "Install npm alongside Node.js")
  line(onPath, onPath ? "clanker on PATH" : "clanker missing from PATH. Add the launcher folder and reopen the terminal.", "WARN")
  line(!absent.length, absent.length ? "Missing dependencies: " + absent.join(", ") : "Runtime dependencies and native renderer found")
  line(build, build ? "Terminal and web build " + built : [
    !version && "Invalid package.json version", !built && "Missing or invalid dist/live.json",
    built && version && built !== version && "Build " + built + " differs from package " + version,
    missing.length && "Missing build files: " + missing.join(", "),
  ].filter(Boolean).join(". "))
  lines.push("", "Harnesses · choose one")
  line(build && !absent.length, "Clanker-Code · built in · /clanker for Ollama or /connect for an API")
  const status = yes => yes ? "found" : "missing"
  line(codex && adapter, "Codex · codex " + status(codex) + ", codex-acp " + status(adapter), "—")
  line(claude, "Claude Code · SDK " + status(sdk) + ", " + (bundled ? "bundled runtime found" :
    (override ? "configured executable " : "claude ") + status(cli)), "—")
  line(opencode, "OpenCode · opencode " + status(opencode), "—")
  line(dsh, "DeepSeek Harness · dsh " + status(dsh), "—")
  for (const client of clients)
    line(client.installed, client.name + " · " + client.bin + " " + status(client.installed), "—")
  lines.push("")
  if (!modern) lines.push("Install Node.js 26.4+ from https://nodejs.org, then reopen the terminal.")
  if (absent.length || !build) lines.push(portable ? "Reinstall the matching release package." : "In the app folder containing package.json, run npm run setup.")
  if (cli && !sdk) lines.push(portable ? "For Claude support see the optional Claude SDK instructions in the release guide." : "To restore Claude support, run npm ci --include=dev --include=optional and then npm run build.")
  if (override && !cli) lines.push("Check CLAUDE_CODE_PATH or remove the override to use the bundled runtime.")
  if (codex !== adapter) lines.push("Complete Codex with npm install -g " + (codex ? "@agentclientprotocol/codex-acp" : "@openai/codex"))
  if (!external && ok) lines.push("You can use Clanker-Code without an external agent. Connect a model before chatting.")
  if (ok) lines.push("Open Clanker-Code, choose /models and use /login or /connect as needed.")
  lines.push("Read-only checks. No harnesses started. Sign-in and network access were not tested.")
  return { ok, lines }
}

export function runDoctor() {
  const { ok, lines } = diagnose()
  console.log(lines.join("\n"))
  if (!ok) process.exitCode = 1
}
if (import.meta.main ?? process.argv[1] === fileURLToPath(import.meta.url)) runDoctor()
