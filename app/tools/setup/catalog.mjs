import { clankerEnv } from "../env.mjs"
import { packageStep } from "./packages.mjs"
import { homedir } from "node:os"
import { realpathSync } from "node:fs"
import { basename, dirname, isAbsolute, join } from "node:path"
import { toolRoot } from "../catalog.mjs"
import { acpClients } from "../../src/context/acpclients.js"
import { inventoryRoot, localInventory } from "../../src/context/toolprofile.js"
import { file, hasOllamaModel, json, names, probes, reaAnimationPackage, read } from "./probes.mjs"
import { savedMediaOptions } from "../rea-animation/options.js"
import { scanVoice } from "./voice.mjs"
import { scanCreative } from "./creative.mjs"

// The REA adapter checks the canonical package location, including for a
// user-selected symlink. No execution or version probing during discovery.
function reaPackage(path) {
  if (!file(path)) return false
  try {
    const cli = realpathSync(path)
    if (basename(cli) !== "rea.mjs" || basename(dirname(cli)) !== "scripts") return false
    const pkg = json(join(dirname(cli), "../package.json"))
    return pkg.name === "rea-agents" && pkg.version === "7.2.0"
  } catch { return false }
}

// Offer optional, selected analysis features only. Discovery never starts
// Python, reads model contents or downloads a file.
function mediaExtras(add, local, python, settings, data) {
  if (settings?.enabled !== true) return
  const options = savedMediaOptions(settings)
  const sites = local.pythonLibraries(python, true)
  const present = names => sites.some(site => names.some(name =>
    file(join(site, name, "__init__.py"), undefined, true) || file(join(site,name + ".py"))))
  const inventory = json(join(toolRoot,"rea-animation/models.json"))
  const library = join(data,"tools/rea-animation/models")
  function ready(feature) {
    const ids = inventory.features?.[feature]
    if (!Array.isArray(ids)) return false
    return ids.every(id => {
      const row = inventory.models?.find(item=>item.id===id)
      return row?.files?.length && row.files.every(({target})=>{
        if (typeof target!=="string" || !/^[\w./-]+$/.test(target) || isAbsolute(target) || target.split("/").includes("..")) return false
        const path = join(library,target)
        try { return file(path) && realpathSync(path) === path } catch { return false }
      })
    })
  }
  const features = ["rea-animation","analysis"]
  const source = "https://github.com/JuneYaooo/rea-video/tree/ca688a72c921df6c8f0a9bcf2b6016641b468df3"
  const verify = "Check /rea-media → Text and audio and node tools/studio.mjs rea-media status. Report missing models separately."
  const packages = [
    ["ocr", options.ocr, ["rapidocr","rapidocr_onnxruntime"], "RapidOCR", "ocr"],
    ["speech", options.asr || options.speakers, ["sherpa_onnx"], "sherpa-onnx", "asr"],
  ]
  for (const [id, wanted, modules, label, extra] of packages) {
    if (!wanted || present(modules)) continue
    add("rea-media-"+id, "Analysis", features, "REA-Media · "+label,
      "The selected Python environment lacks the "+extra+" extra.",
      ["Use the isolated REA-Media runtime from docs/rea-animation.md. Keep its pinned source and the existing OpenCV installation.",
        "Check the upstream pyproject.toml ["+extra+"] requirements for this Python version. Install only missing packages from official registries within the approved size limit. Model downloads are separate."],
      verify, {recommended:false,depends:["rea-animation"],source})
  }
  const required = [
    [options.ocr, "ocr."+options.ocrLang, "text recognition", "ocr"],
    [options.asr, "asr."+options.asrLang, "speech recognition", "speech"],
    [options.speakers, "speakers", "speaker separation", "speech"],
    [options.stems, "stems", "audio separation"],
    [options.stems, "effects", "sound effects"],
  ]
  for (const [wanted, key, label, pkg] of required) {
    if (!wanted || ready(key)) continue
    add("rea-model-"+key.replace(".", "-"), "Analysis", features, "REA-Media · "+label+" models",
      "Model files for "+key+" are missing, empty or linked.",
      ["Use the "+key+" entry in the bundled tools/rea-animation/models.json and the dedicated models folder described in docs/rea-animation.md.",
        "Check local files first. Confirm sources, licenses, download permissions and size before acquiring anything. For referenceOnly entries ask about the source first.",
        "Verify each original download against its pinned SHA-256. For archives, use only the listed regular members. Preserve existing files. Never start the video analyzer to fetch a model."],
      verify, {kind:"setup",recommended:false,depends:["rea-animation",...(pkg ? ["rea-media-"+pkg] : [])],source})
  }
}

export async function scanCatalog({ home = homedir(), env = process.env, hardware = {},
  platform = hardware.platform || process.platform, arch = hardware.arch || process.arch,
  root = dirname(toolRoot), configDir = join(env.XDG_CONFIG_HOME || join(home, ".config"), "clanker-code"),
  config = json(join(configDir, "config.json")),
  system = home === homedir() && platform === process.platform } = {}) {
  const linux = platform === "linux", windows = platform === "win32", linuxSystem = linux && system
  const data = join(env.XDG_DATA_HOME || join(home, ".local/share"), "clanker-code")
  const local = probes({ home, env, platform, system })
  const { which, executable } = local
  const nvidia = (hardware.gpus || []).filter(g => /nvidia|geforce|quadro|\brtx\b/i.test(g.name))
  const cuda = Math.max(0, ...nvidia.map(g => g.vramMiB || 0))
  const manager = windows ? "the official Windows installer or a verified winget package" :
    platform === "darwin" ? "the official macOS installer or Homebrew" :
      ["pacman", "apt", "dnf", "zypper", "apk"].find(which) || "the distribution’s package manager"
  const records = []
  function add(id, group, features, title, reason, steps, verify, options = {}) {
    records.push({ id, group, title, kind: "install", reason, steps, verify, recommended: true, features, ...options })
  }
  function program(id, group, features, title, bins, purpose, verify, options = {}) {
    const absent = bins.filter(bin => !which(bin))
    if (!absent.length) return
    add(id, group, features, title, purpose + " · missing from PATH · " + absent.join(", "),
      ["First locate " + absent.join(", ") + " in existing installations. If present, expose the containing bin folder to Clanker-Code.",
        packageStep(manager,id,platform,env) ?? ("For missing commands use " + manager + " to install " + title + " for " + arch + ". Reopen the terminal and check command resolution.")],
      verify, { ...options, kind: absent.length === bins.length ? "install" : "setup" })
  }
  const dev = ["development"]
  if (!localInventory(inventoryRoot(configDir, env))) {
    add("inventory", "Local tools", ["local", "development"], "Local /toolkit inventory", "The active profile lacks a readable inventory and short summary.",
      ["Use the active Clanker-Code config directory under XDG_CONFIG_HOME or ~/.config, in clanker-code/agents/tools-inventory. For a box use its own config directory, preserving any shared inventory.",
        "Check installed tools and resources locally without executing untrusted programs. Preserve existing notes. Update summary.md (under 8 KiB, first paragraph at most 420 characters) and index.md (under 512 KiB) with dated, non-sensitive observations.",
        "Keep personal paths, credentials, private project files and account information out of the report. Keep these files outside source control."],
      "Open /toolkit and find one known installed command.", { kind: "setup" })
  }
  const portable = executable(join(root, "runtime", windows ? "node.exe" : "node"))
  if (!which("node") && !portable) program("node", "Development", dev, "Node.js 26.4+ with npm", ["node"], "Clanker-Code scripts", "Run node -v and npm -v. Confirm Node 26.4 or newer.", { source: "https://nodejs.org/en/download" })
  else program("npm", "Development", dev, "npm", ["npm"], "Dependency installation", "npm -v", { recommended: !portable })
  if (!which("python3") && !(windows && which("python"))) {
    program("python", "Development", ["development", "voice", "creator", "analysis"], "Python 3.11+ with venv and pip", [windows ? "python" : "python3"], "Studio and voice workers", "Check " + (windows ? "python" : "python3") + " --version and create a disposable venv. Verify pip inside it.", { source: "https://www.python.org/downloads/" })
  }
  program("git", "Development", dev, "Git", ["git"], "Version control", "git --version")
  program("rg", "Development", dev, "ripgrep", ["rg"], "Source search", "rg --version")
  program("uv", "Development", dev, "uv", ["uv"], "Isolated Python tooling", "uv --version", { recommended: false, source: "https://docs.astral.sh/uv/" })
  const browserCache = env.PLAYWRIGHT_BROWSERS_PATH || (windows ? join(env.LOCALAPPDATA || join(home, "AppData/Local"), "ms-playwright")
    : platform === "darwin" ? join(home, "Library/Caches/ms-playwright") : join(env.XDG_CACHE_HOME || join(home, ".cache"), "ms-playwright"))
  const browser = names(browserCache).some(name => /^(chromium|webkit|firefox)-\d+$/.test(name) && file(join(browserCache, name, "INSTALLATION_COMPLETE"), undefined, true))
  const playwright = which("playwright") || file(join(root, "node_modules/playwright/package.json")) ||
    names(join(browserCache, ".links")).some(link => file(join(read(join(browserCache, ".links", link)).trim(), "package.json")))
  if (!playwright || !browser) add("playwright", "Development", dev, "Playwright browser checks", "A Playwright installation or its browser cache was not detected.",
    ["Check existing project scripts and browser caches first. Reuse an installed Playwright and its matching browser.",
      "If absent, create a dedicated local test project and install @playwright/test as a dev dependency there. Use the local playwright install chromium command only if a matching browser is missing."],
    "Run an offline headless test using page.setContent with sample HTML. Assert the page title and close the browser.",
    { recommended: false, kind: playwright ? "setup" : "install", depends: ["node", "npm"], source: "https://playwright.dev/" })
  program("jq", "Development", ["analysis", "development"], "jq", ["jq"], "JSON analysis", "jq --version", { recommended: false })
  program("diff", "Development", dev, "diffutils", ["diff"], "Text comparisons", "diff --help", { recommended: false })
  program("cmake", "Development", dev, "CMake with CTest", ["cmake", "ctest"], "Native builds and tests", "Check cmake --version and ctest --version.", { recommended: false })
  if (!["g++", "clang++"].some(which) && !(windows && which("cl"))) {
    program("cpp", "Development", ["development", "creator"], windows ? "MinGW-w64 GCC with C++23" : platform === "darwin" ? "Xcode command line tools" : "GCC with C++23",
      [platform === "darwin" ? "clang++" : "g++"], "C++ builds", "Compile and run a temporary C++23 hello world.", { recommended: false })
  }
  if (linux || platform==="darwin") {
    const paths = (env.PKG_CONFIG_PATH||"").split(":").filter(isAbsolute)
    if(system) paths.push("/usr/lib/pkgconfig","/usr/lib64/pkgconfig","/usr/local/lib/pkgconfig","/opt/homebrew/lib/pkgconfig",
      "/usr/lib/"+(arch==="arm64"?"aarch64":"x86_64")+"-linux-gnu/pkgconfig")
    if (!which("pkg-config") || !paths.some(dir=>file(join(dir,"cairo.pc")))) {
      add("cairo","Images and video",["creator","development"],"Cairo vector studies","The C++ drawing tool needs pkg-config and Cairo.",
        ["Check pkg-config --exists cairo first. Reuse an existing installation through PKG_CONFIG_PATH when possible.",
          packageStep(manager,"cairo",platform,env) ?? "Install your system's development headers for Cairo and pkg-config.",
          "Verify g++ is available for the C++23 study generator."],
        "Check pkg-config --modversion cairo and render one study with node tools/studio.mjs atelier NEW_DIRECTORY 900 in a disposable directory.",
        {recommended:false,depends:["cpp"]})
    }
  }
  if (linux) {
    // The local game decodes self-contained meshes through an isolated
    // renderer. A regular Blender install alone is insufficient.
    const absent = ["blender","bwrap","prlimit"].filter(bin=>!which(bin))
    if (absent.length) add("studio-models","Images and video",["creator","desktop"],"Studio · 3D previews",
      "Missing " + absent.join(", ") + " for isolated mesh rendering.",
      ["Use the distribution packages for the missing Blender, Bubblewrap or util-linux programs only. Check for /usr/bin/blender, /usr/bin/bwrap with --ro-bind-fd and /usr/bin/prlimit. Never disable isolation or enable auto-execution in a scene."],
      "Verify the game preview with a small self-contained OBJ in a disposable project.", {recommended:false})
    if (!which("mpv") && !which("pw-play")) program("studio-sound","Audio",["creator","desktop","audio"],
      "Studio audio playback",["mpv"],"Sound for audio files and videos in Studio","Check an isolated sound sink with mpv or pw-play.",{recommended:false})
    if (env.WAYLAND_DISPLAY || env.DISPLAY) {
      program("xdg", "Desktop", ["desktop"], "xdg-utils", ["xdg-open"], "Opening files and web previews", "xdg-open --version", { recommended: false })
      if (env.WAYLAND_DISPLAY) {
        program("clipboard", "Desktop", ["desktop"], "wl-clipboard", ["wl-copy", "wl-paste"], "Wayland clipboard images", "Check wl-copy --version and wl-paste --version without reading the clipboard.")
        if (local.missing(which("python3"), ["gi"]).length || !which("gst-inspect-1.0") || !which("gio")) {
          add("desktop-stream", "Desktop", ["desktop"], "Phone desktop streaming libraries", "PyGObject, GStreamer inspection tools or Gio were not detected.",
            ["Use distro packages for missing Python gi bindings, Gio, GStreamer 1.0 and GstVideo introspection. Check the existing desktop portal and PipeWire packages.",
              "Use gst-inspect-1.0 to check pipewiresrc, pulsesrc, opusenc, h264parse and either x264enc or nvh264enc. Install only missing plug-ins."],
            "Check from gi.repository import Gio, GLib, Gst, GstVideo in python3. Do not start streaming or grant desktop permissions.",
            { recommended: false, depends: ["python"] })
        }
      } else program("clipboard", "Desktop", ["desktop"], "xclip", ["xclip"], "X11 clipboard images", "xclip -version")
    }
    program("binutils", "Development", dev, "GNU binutils", ["readelf", "size"], "Native binary inspection", "Check readelf --version and size --version.", { recommended: false })
    if (!which("clanker-app") && !executable(join(root, "dist/clanker-app")) && file(join(root, "native/Makefile"))) {
      add("desktop", "Desktop", ["desktop", "development"], "Native Clanker-Code window", "The optional Linux launcher is missing.",
        ["Check make, pkg-config, GTK 3 and VTE 2.91 development files. Install only missing packages with " + manager + ".",
          "In a writable source checkout build the window with make -f native/Makefile desktop. Keep the existing terminal launcher intact."],
        "Check dist/clanker-app exists and resolves GTK and VTE libraries.", { kind: "setup", depends: ["cpp"], recommended: false })
    }
  }
  if (!windows && !which("zellij") && !which("tmux")) {
    program("terminal", "Desktop", ["desktop"], "tmux", ["tmux"], "Persistent session terminals", "tmux -V", { recommended: false })
  }
  program("qrencode", "Desktop", ["desktop"], "qrencode", ["qrencode"], "Phone pairing QR codes", "qrencode --version", { recommended: false })
  program("openssl", "Desktop", ["desktop"], "OpenSSL CLI", ["openssl"], "Optional local HTTPS certificates", "openssl version", { recommended: false })
  if (nvidia.length) program("nvidia", "Local models", ["gpu", "local"], "NVIDIA driver utilities", ["nvidia-smi"], "GPU availability checks", "Run nvidia-smi -L and confirm the expected GPU.", { recommended: false })

  if (!env.OLLAMA_HOST || /^(https?:\/\/)?(localhost|127\.0\.0\.1|\[::1\])(:\d+)?\/?$/.test(env.OLLAMA_HOST)) {
    program("ollama", "Local models", ["local", "bots"], "Ollama CLI", ["ollama"], "Local chat and companion inference", "Check ollama --help without starting a server.", { source: "https://ollama.com/download", recommended: false })
    const stores = env.OLLAMA_MODELS ? [env.OLLAMA_MODELS] : [join(home, ".ollama/models"),
      ...(linuxSystem ? ["/models/ollama", "/var/lib/ollama", "/var/lib/ollama/.ollama/models", "/usr/share/ollama/.ollama/models"] : [])]
    if (!hasOllamaModel(stores)) {
      const ram = hardware.ramMiB || 0
      const tag = cuda >= 12000 && ram >= 16000 ? "8b" : cuda >= 6000 || ram >= 12000 ? "4b" : ram >= 6000 ? "1.7b" : "0.6b"
      add("ollama-model", "Local models", ["local", "bots"], "Local chat model", "No complete local Ollama manifest and model layers were detected.",
        ["Check the existing service’s model directory and OLLAMA_MODELS. If a local service already runs, use ollama list and reuse a compatible local chat model.",
          "Only if missing and memory and disk permit, use ollama pull qwen3:" + tag + " with an already running local service. Keep initial context small. Defer this step if the service is stopped."],
        "Confirm the local tag with ollama show qwen3:" + tag + " or the equivalent installed tag. Do not start a service.",
        { kind: "setup", recommended: false, depends: ["ollama"], source: "https://ollama.com/library/qwen3" })
    }
  }

  const context = { ...local, manager, home, env, platform, arch, hardware, system, linuxSystem, cuda, nvidia, config: config || {}, add, program }
  scanVoice(context)
  scanCreative(context)
  const docs = ["documents", "analysis"]
  if (!which("soffice") && !(system && platform === "darwin" && file("/Applications/LibreOffice.app/Contents/MacOS/soffice")) &&
    !(windows && env.ProgramFiles && file(join(env.ProgramFiles, "LibreOffice/program/soffice.exe")))) {
    program("libreoffice", "Documents", docs, "LibreOffice", ["libreoffice"], "Office document conversion", "Convert a temporary example document with soffice --headless --convert-to pdf. Inspect its pages.", { recommended: false, source: "https://www.libreoffice.org/download/download-libreoffice/" })
  }
  program("poppler", "Documents", docs, "Poppler utilities", ["pdfinfo", "pdftotext", "pdftoppm"], "PDF text and page proofs", "Use pdfinfo and pdftotext on a sample PDF. Render page one with pdftoppm.", { recommended: false })
  program("tesseract", "Documents", docs, "Tesseract OCR", ["tesseract"], "Scanned document text", "tesseract --list-langs", { recommended: false })
  const tess = join(home, ".local/share/clanker-code/tools/tessdata")
  const roots = env.TESSDATA_PREFIX ? [env.TESSDATA_PREFIX] : file(join(tess, "pol.traineddata")) ? [tess] :
    [tess, ...(system ? ["/usr/share/tessdata", "/usr/share/tesseract-ocr/5/tessdata", "/opt/homebrew/share/tessdata", "/usr/local/share/tessdata"] : []),
      ...(which("tesseract") ? [join(dirname(which("tesseract")), "tessdata")] : [])]
  const languages = ["eng", "pol"].filter(lang => !roots.some(dir => file(join(dir, lang + ".traineddata"))))
  if (languages.length) add("ocr-data", "Documents", docs, "English and Polish OCR data", "Missing language data for " + languages.join(", ") + ".",
    ["Check tesseract --list-langs. Install only the missing language packs from the OS repository or official tessdata_fast.",
      "Keep eng.traineddata and pol.traineddata in the same directory. Set TESSDATA_PREFIX if necessary."],
    "Check tesseract --list-langs for eng and pol and test a synthetic bilingual page.",
    { kind: "setup", recommended: false, depends: ["tesseract"], source: "https://github.com/tesseract-ocr/tessdata_fast" })

  const rea = config?.rea || {}
  const defaultCli = join(data, "tools/rea/node_modules/rea-agents/scripts/rea.mjs")
  const cli = rea.cliPath || clankerEnv("REA_CLI", env) || defaultCli
  const node = rea.nodePath || clankerEnv("REA_NODE", env)
  const installed = reaPackage(cli)
  if (!installed || (node && !executable(node))) {
    const reuse = installed || reaPackage(clankerEnv("REA_CLI", env)) || reaPackage(defaultCli)
    add("rea", "Analysis", ["rea", "analysis"], "REA 7.2.0 runtime", "The expected REA package, entry point or configured Node executable is missing or incompatible.",
      ["Use docs/rea.md to locate the dedicated data folder. Reuse an existing rea-agents@7.2.0 if present.",
        ...(reuse ? [] : ["Only if missing, run npm install --prefix TOOL_DIR --ignore-scripts --omit=optional --no-audit --no-fund rea-agents@7.2.0 with TOOL_DIR set to the clanker-code/tools/rea data folder."]),
        "Point /rea at the absolute node_modules/rea-agents/scripts/rea.mjs path and compatible Node (^22.23.4, ^24.22.1 or >=26.12.1). Leave the activation choice to the user."],
      "Use node tools/studio.mjs rea status with CLANKER_REA_CLI and CLANKER_REA_NODE set to the chosen paths. Expect 7.2.0.",
      { recommended: false, kind: reuse || file(cli) ? "setup" : "install", depends: reuse ? ["node"] : ["node", "npm"], source: "https://www.npmjs.com/package/rea-agents/v/7.2.0" })
  }
  const defaultPython = local.interpreter(join(data, "tools/rea-animation/.venv"))
  const animationPython = config?.reaAnimation?.pythonPath || clankerEnv("REA_ANIMATION_PYTHON", env) || defaultPython
  if (!reaAnimationPackage(animationPython, local)) {
    const reuse = [clankerEnv("REA_ANIMATION_PYTHON", env), defaultPython].some(path => path !== animationPython && reaAnimationPackage(path, local))
    add("rea-animation", "Analysis", ["rea-animation", "analysis"], "REA-Media 0.1.0 runtime",
      "The selected Python environment lacks the expected JuneYaooo/rea-video package or its dependencies.",
      ["Follow docs/rea-animation.md. Check for an existing compatible isolated environment first.",
        ...(reuse ? [] : ["If missing, create the dedicated clanker-code/tools/rea-animation/.venv and install the official source at commit ca688a72c921df6c8f0a9bcf2b6016641b468df3 there. The PyPI project named rea-video is unrelated. Skip optional models."]),
        "Use the absolute interpreter path in reaAnimation.pythonPath or CLANKER_REA_ANIMATION_PYTHON. Leave activation to the user."],
      "Run node tools/studio.mjs rea-animation status with CLANKER_REA_ANIMATION_PYTHON set to the chosen path. Check FFmpeg and ffprobe.",
      { recommended: false, kind: reuse || file(animationPython) ? "setup" : "install", depends: reuse ? ["node", "ffmpeg"] : ["node", "python", "ffmpeg"], source: "https://github.com/JuneYaooo/rea-video" })
  }
  mediaExtras(add, local, animationPython, config?.reaAnimation, data)
  for (const [id, title, dir] of [["discord", "Discord bot and voice libraries", "tools/bots"], ["minecraft", "Minecraft companion", "tools/bots/minecraft"]]) {
    const deps = json(join(root, dir, "package.json")).dependencies
    if (!deps || !file(join(root, dir, "package-lock.json"))) continue
    const absent = Object.keys(deps).filter(name => json(join(root, dir, "node_modules", name, "package.json")).version !== deps[name])
    if (absent.length) add(id, "Bots", ["bots"], title, "The locked optional libraries are missing or out of date.",
      ["Check the package and lock files in " + dir + " in the active app directory. Preserve local changes and back up any current node_modules before running npm ci --prefix " + dir + " --ignore-scripts --no-audit --no-fund. Request approval if the application directory is protected.",
        "Keep both bots and shared sync off. Use the built-in practice board for offline checks."],
      "Run npm ls --prefix " + dir + " --depth=0 and node --test test/bots.test.js tools/bots/offline.test.mjs where available.",
      { recommended: false, depends: ["node", "npm"], ...(id === "minecraft" ? { risk: "Mineflayer requires over 500 MiB unpacked. Confirm space and approval first." } : {}) })
  }
  const adapters = [
    ["codex", "Codex", "@openai/codex"], ["codex-acp", "Codex ACP", "@agentclientprotocol/codex-acp"],
    ["opencode", "OpenCode", "opencode-ai"], ["dsh", "DeepSeek Harness", "@deepseek-ai/dsh"],
  ]
  function adapter(id, title, steps, verify, depends = []) {
    add(id, "Optional adapters", dev, title, "The optional local adapter was not found.", steps, verify, { recommended: false, depends })
  }
  for (const [id, title, pkg] of adapters) if (!which(id)) adapter(id, title,
    ["Check the current user’s npm bin directory. If absent install " + pkg + " with npm install -g " + pkg + " in a user-owned prefix."],
    "Check " + id + " --help and npm run doctor without opening a session.", ["node", "npm", ...(id === "codex-acp" ? ["codex"] : [])])
  for (const client of acpClients) if (!which(client.bin)) adapter(client.id, client.name,
    ["Check PATH and docs/harnesses.md. Install the ACP-capable CLI only using " + client.install + "."],
    "Check " + client.bin + " --help and confirm detection in npm run doctor.", client.id === "vibe" ? ["uv"] : [])
  const sdk = "@anthropic-ai/claude-agent-sdk"
  const modules = [join(root, "node_modules"), join(data, "claude-sdk/node_modules")]
  const binary = windows ? "claude.exe" : "claude"
  if (!modules.some(dir => file(join(dir, sdk, "package.json"))) ||
    !(env.CLAUDE_CODE_PATH ? executable(env.CLAUDE_CODE_PATH) || which(env.CLAUDE_CODE_PATH) : which("claude") ||
      modules.some(dir => ["", "-musl"].some(tag => executable(join(dir, sdk + "-" + platform + "-" + arch + tag, binary)))))) {
    adapter("claude", "Claude Code SDK and CLI", ["Follow the optional Claude SDK section of the distribution guide. Check the user-local SDK and bundled binary first.",
      "Install only missing parts using the official SDK package in the clanker-code/claude-sdk data folder. Point CLAUDE_CODE_PATH at the compatible executable if needed."],
    "Confirm SDK and executable detection in npm run doctor.", ["node", "npm"])
  }
  const ids = new Set(records.map(item => item.id))
  for (const item of records) if (item.depends) item.depends = item.depends.filter(dep => ids.has(dep))
  return records
}
