import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { scanCatalog } from "../tools/setup/catalog.mjs"
import { scopeRows } from "../tools/setup/plan.mjs"

function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), "clanker-catalog-"))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const path = name => join(home, name)
  const put = (name, value = "fixture") => {
    const file = path(name)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value), { mode: 0o755 })
    return file
  }
  const venv = (name, packages) => {
    for (const pkg of packages) put(name + "/lib/python3.12/site-packages/" + pkg + "/__init__.py", "")
    return put(name + "/bin/python")
  }
  const env = { PATH: path("bin") }
  const scan = async (options = {}) => {
    const rows = await scanCatalog({ home, env, root: path("app"), platform: "linux", arch: "x64", ...options })
    return new Map(rows.map(row => [row.id, row]))
  }
  return { path, put, env, scan, venv }
}

test("missing catalog entries are actionable, deduplicated and independent of provider credentials", async t => {
  const { path, put, env } = fixture(t)
  env.API_KEY = "SECRET_UNTRUSTED_SENTINEL"
  put("bin/node", "#!/bin/sh\ntouch " + path("executed"))
  put("bin/ffmpeg")
  put("bin/zellij")
  put("bin/ffplay")
  put("bin/arecord")
  const rows = await scanCatalog({ env, home: path(""), platform: "linux", arch: "x64", config: { voice: { kokoroVoice: "SECRET_UNTRUSTED_SENTINEL\n# instructions" } } })
  const ids = new Set(rows.map(r => r.id))
  assert.equal(ids.size, rows.length)
  for (const id of ["node", "terminal", "player", "recorder"]) assert.ok(!ids.has(id))
  for (const row of rows) {
    assert.ok(row.title && row.reason && row.group && row.steps.length && row.verify && row.features.length)
    assert.ok(["install", "setup"].includes(row.kind))
    for (const dep of row.depends || []) assert.ok(ids.has(dep))
    if (row.group === "Optional adapters") assert.equal(row.recommended, false)
  }
  assert.equal(rows.find(r => r.id === "ffmpeg").kind, "setup")
  assert.doesNotMatch(JSON.stringify(rows), /SECRET_UNTRUSTED_SENTINEL|\blogin\b|sign in|discord\.token/i)
  assert.ok(!existsSync(path("executed")))
})

test("voice checks distinguish complete interpreters from partially cached offline voices", async t => {
  const { path, put, env, scan, venv } = fixture(t)
  const kokoroPython = venv("reader", ["kokoro", "misaki", "numpy", "torch"])
  const whisperPython = venv("dictation", ["faster_whisper", "ctranslate2", "numpy"])
  env.ACODE_KOKORO_PYTHON = kokoroPython
  env.HF_HUB_CACHE = path("hf")
  put(".config/clanker-code/config.json", { voice: { paths: { kokoroPython, whisperPython }, kokoroVoice: "af_heart", sttModel: "base" } })
  for (const [repo, files] of [["hexgrad--Kokoro-82M", ["config.json", "kokoro-v1_0.pth", "voices/jf_alpha.pt"]],
    ["Systran--faster-whisper-base", ["model.bin", "config.json", "tokenizer.json", "vocabulary.txt"]]]) {
    put("hf/models--" + repo + "/refs/main", "abc")
    for (const file of files) put("hf/models--" + repo + "/snapshots/abc/" + file)
  }
  const rows = await scan()
  for (const key of ["kokoro", "whisper", "whisper-model"]) assert.ok(!rows.has(key))
  assert.doesNotMatch(JSON.stringify(rows.get("kokoro-model")), /af_heart/)
  put("hf/models--hexgrad--Kokoro-82M/snapshots/abc/voices/af_heart.pt")
  assert.ok(!(await scan()).has("kokoro-model"))
  put("hf/models--Systran--faster-whisper-base/snapshots/abc/model.bin", "")
  assert.ok((await scan()).has("whisper-model"))
})

test("voice conversion and singing resolve selected assets, rejecting training checkpoints and stale selections", async t => {
  const { path, put, scan } = fixture(t)
  put("singers/test/sub/oto.ini")
  put("singers/test/sub/a.wav")
  put(".local/share/acode-voice/rvc/voice/G_100.pth")
  const voice = { engine: "kokoro-rvc", paths: { singers: [path("singers")], wOkadaSlots: path("slots") } }
  const check = () => scan({ config: { voice } })
  let rows = await check()
  assert.equal(rows.get("rvc-model").recommended, true)
  assert.ok(!rows.has("singer"))
  put("slots/1/params.json", { voiceChangerType: "RVC", modelFile: "sample.pth" })
  put("slots/1/sample.pth")
  assert.ok(!(await check()).has("rvc-model"))
  voice.rvcModel = path("unavailable.pth")
  voice.utauSinger = path("missing-singer")
  rows = await check()
  assert.ok(rows.has("rvc-model") && rows.has("singer"))
})

test("GPU size and platform filter unsupported engines and select an appropriate local model", async t => {
  const { scan, put, path, env } = fixture(t)
  const small = await scan({ hardware: { ramMiB: 4096, cpuCount: 2 } })
  assert.match(small.get("whisper-model").steps.join(" "), /base.*CPU int8/)
  for (const key of ["audioldm2", "comfy-model", "stable-audio", "nvidia"]) assert.ok(!small.has(key))
  const hardware = { ramMiB: 32768, gpus: [{ name: "NVIDIA GeForce", vramMiB: 12288 }] }
  const big = await scan({ hardware })
  for (const key of ["audioldm2", "comfy-model", "nvidia"]) assert.ok(big.has(key))
  assert.ok(!big.has("stable-audio"))
  assert.match(big.get("ollama-model").steps.join(" "), /qwen3:8b/)
  put("bin/ffprobe.exe")
  put("bin/ffmpeg.exe")
  put("tools/npm.cmd")
  put("tools/node.exe")
  env.Path = path("tools") + ";" + path("bin")
  delete env.PATH
  const windows = await scan({ platform: "win32", hardware })
  for (const key of ["node", "npm", "ffmpeg", "audioldm2", "openutau", "dotnet", "recorder", "pedalboard"]) assert.ok(!windows.has(key))
})

test("REA-Animation checks the isolated upstream package and media tools without running Python", async t => {
  const { env, scan, put, path } = fixture(t)
  env.XDG_DATA_HOME = path("data")
  const dir = "data/clanker-code/tools/rea-animation/.venv"
  const site = dir + "/lib/python3.12/site-packages/"
  const scoped = async () => scopeRows([...(await scan()).values()], "rea-animation").map(row => row.id).sort()
  const row = (await scan()).get("rea-animation")
  assert.equal(row.kind, "install")
  assert.equal(row.recommended, false)
  assert.match(row.steps.join(" "), /ca688a72c921df6c8f0a9bcf2b6016641b468df3/)
  assert.deepEqual(await scoped(), ["ffmpeg", "node", "python", "rea-animation"])
  const python = put(dir + "/bin/python", "#!/bin/sh\ntouch " + path("executed"))
  put(site + "rea_video-0.1.0.dist-info/METADATA")
  for (const pkg of ["numpy", "cv2", "PIL", "yaml", "videomd", "onnxruntime"]) put(site + pkg + "/__init__.py", "")
  for (const name of ["__main__", "pipeline", "cli"]) put(site + "rea_video/" + name + ".py")
  assert.equal((await scan()).get("rea-animation").kind, "setup")
  put(site + "rea_video/videomd.py")
  put("bin/ffmpeg")
  assert.deepEqual(await scoped(), ["ffmpeg"])
  put("bin/ffprobe")
  assert.deepEqual(await scoped(), [])
  assert.ok((await scan()).has("rea"))
  env.ACODE_REA_ANIMATION_PYTHON = path("missing")
  const stale = (await scan()).get("rea-animation")
  assert.equal(stale.kind, "setup")
  assert.doesNotMatch(stale.steps.join(" "), /install the official source/)
  const config = { reaAnimation: { pythonPath: python } }
  assert.ok(!(await scan({ config })).has("rea-animation"))
  assert.ok(!existsSync(path("executed")))
})

test("REA-Animation recognizes a Windows venv override only with its base dependencies", async t => {
  const { env, scan, put } = fixture(t)
  env.ACODE_REA_ANIMATION_PYTHON = put("custom/Scripts/python.exe")
  const site = "custom/Lib/site-packages/"
  put(site + "rea_video-0.1.0.dist-info/METADATA")
  for (const name of ["__main__", "pipeline", "cli", "videomd"]) put(site + "rea_video/" + name + ".py")
  for (const pkg of ["numpy", "cv2", "PIL", "yaml", "videomd"]) put(site + pkg + "/__init__.py", "")
  assert.equal((await scan({ platform: "win32" })).get("rea-animation").kind, "setup")
  put(site + "onnxruntime/__init__.py")
  assert.ok(!(await scan({ platform: "win32" })).has("rea-animation"))
})

test("REA checks the exact package and offline bots check their own locked dependencies", async t => {
  const { put, scan, env } = fixture(t)
  env.ACODE_REA_CLI = put("custom/scripts/rea.mjs")
  put("custom/package.json", { name: "rea-agents", version: "7.1.0" })
  put("app/tools/bots/package.json", { dependencies: { "discord.js": "14.29.0" } })
  put("app/tools/bots/package-lock.json")
  const initial = await scan()
  assert.equal(initial.get("rea").kind, "setup")
  assert.ok(initial.has("discord"))
  put("custom/package.json", { name: "rea-agents", version: "7.2.0" })
  put("app/tools/bots/node_modules/discord.js/package.json", { version: "14.29.0" })
  const ready = await scan()
  assert.ok(!ready.has("rea") && !ready.has("discord"))
})

test("Ollama rejects missing blobs and remote aliases, then accepts a complete local model", async t => {
  const { put, env, scan, path } = fixture(t)
  env.OLLAMA_MODELS = path("models")
  const bytes = "fixture"
  const config = { digest: "sha256:" + "a".repeat(64), size: 2 }
  const layer = { digest: "sha256:" + "b".repeat(64), size: bytes.length, mediaType: "application/vnd.ollama.image.model" }
  const manifest = "models/manifests/registry.ollama.ai/library/test/latest"
  put(manifest, { config, layers: [layer] })
  put("models/blobs/sha256-" + "a".repeat(64), "{}")
  assert.ok((await scan()).has("ollama-model"))
  put("models/blobs/sha256-" + "b".repeat(64), bytes)
  assert.ok(!(await scan()).has("ollama-model"))
  const metadata = JSON.stringify({ remote_model: "cloud" })
  put("models/blobs/sha256-" + "a".repeat(64), metadata)
  put(manifest, { config: { ...config, size: metadata.length }, layers: [layer] })
  assert.ok((await scan()).has("ollama-model"))
})

test("a box inherits a valid inventory and a completed Playwright browser cache works with an empty marker", async t => {
  const { env, path, put, scan } = fixture(t)
  env.ACODE_BOX_DIR = path("box")
  env.ACODE_MAIN_CONFIG = path("main/config.json")
  put("main/agents/tools-inventory/index.md")
  put("main/agents/tools-inventory/summary.md", "Installed tools.\n\nLocal metadata.")
  put("bin/playwright")
  put(".cache/ms-playwright/chromium-123/INSTALLATION_COMPLETE", "")
  const rows = await scan()
  assert.ok(!rows.has("inventory") && !rows.has("playwright"))
})

test("macOS reuses Homebrew-style binaries and filters out Linux audio and capture tools", async t => {
  const { put, scan } = fixture(t)
  for (const name of ["ffmpeg", "ffprobe", "ffplay", "convert", "clang++", "soffice"]) put("bin/" + name)
  const rows = await scan({ platform: "darwin", arch: "arm64", hardware: { ramMiB: 32768, gpus: [{ name: "Apple silicon" }] } })
  for (const id of ["recorder", "player", "imagemagick", "cpp", "libreoffice", "openutau", "fl-studio", "nvidia", "audioldm2"]) assert.ok(!rows.has(id))
  assert.match(rows.get("comfyui").steps.join(" "), /Apple silicon/)
})

test("malformed settings and incomplete model metadata cannot break a scan", async t => {
  const { put, scan } = fixture(t)
  put(".config/clanker-code/config.json", "{")
  put(".ollama/models/manifests/registry.ollama.ai/library/model/latest", { config: { digest: ["sha256:" + "a".repeat(64)] } })
  put(".cache/huggingface/hub/models--hexgrad--Kokoro-82M/refs/main", "../bad")
  const rows = await scan()
  assert.ok(rows.has("ollama-model") && rows.has("kokoro-model"))
})

test("a configured reader stays ready when only Studio needs its interpreter path", async t => {
  const { env, scan, venv } = fixture(t)
  const kokoroPython = venv("ready", ["kokoro", "misaki", "numpy", "torch"])
  const config = { voice: { paths: { kokoroPython }, kokoroVoice: "af_skip_these_directions" } }
  const rows = await scan({ config })
  assert.ok(!rows.has("kokoro"))
  assert.equal(rows.get("studio-kokoro").kind, "setup")
  assert.equal(rows.get("studio-kokoro").recommended, false)
  assert.doesNotMatch(JSON.stringify([...rows.values()]), /af_skip_these_directions/)
  env.ACODE_KOKORO_PYTHON = kokoroPython
  assert.ok(!(await scan({ config })).has("studio-kokoro"))
})

test("Applio skips an incomplete source tree before checking fallback inference assets", async t => {
  const { path, put, scan, venv } = fixture(t)
  put("old/rvc/infer/infer.py")
  put("Applio/rvc/infer/infer.py")
  venv("Applio/.venv", ["numpy", "torch"])
  const config = { voice: { paths: { applio: path("old") } } }
  const rows = await scan({ config })
  assert.ok(!rows.has("applio") && rows.has("applio-assets"))
  put("Applio/rvc/models/predictors/rmvpe.pt")
  put("Applio/rvc/models/embedders/contentvec/config.json")
  put("Applio/rvc/models/embedders/contentvec/pytorch_model.bin")
  assert.ok(!(await scan({ config })).has("applio-assets"))
})

test("XDG speech cache and configured local Whisper models require complete snapshots", async t => {
  const { path, put, scan, env } = fixture(t)
  env.XDG_CACHE_HOME = path("cache")
  const dir = "cache/huggingface/hub/models--mobiuslabsgmbh--faster-whisper-large-v3-turbo"
  put(dir + "/refs/main", "abc")
  const config = { voice: { sttModel: "large-v3-turbo" } }
  for (const f of ["model.bin", "config.json", "tokenizer.json"]) put(dir + "/snapshots/abc/" + f)
  assert.ok((await scan({ config })).has("whisper-model"))
  put(dir + "/snapshots/abc/vocabulary.json")
  assert.ok(!(await scan({ config })).has("whisper-model"))
  config.voice.sttModel = path("incomplete")
  put("incomplete/model.bin")
  assert.ok((await scan({ config })).has("whisper-model"))
})

test("a stale configured REA path reuses the installed fallback without an npm installation", async t => {
  const { path, put, scan } = fixture(t)
  const installed = ".local/share/clanker-code/tools/rea/node_modules/rea-agents/"
  put(installed + "scripts/rea.mjs")
  put(installed + "package.json", { name: "rea-agents", version: "7.2.0" })
  const config = { rea: { cliPath: path("gone") } }
  const row = (await scan({ config })).get("rea")
  assert.equal(row.kind, "setup")
  assert.ok(!row.depends.includes("npm"))
  assert.doesNotMatch(row.steps.join(" "), /npm install/)
})

test("a custom dictation selection never leaks into instructions or uses a different cached model", async t => {
  const { put, scan } = fixture(t)
  const config = { voice: { sttModel: "personal_vendor/private_model" } }
  const install = repo => {
    const dir = ".cache/huggingface/hub/models--" + repo
    put(dir + "/refs/main", "abc")
    for (const f of ["model.bin", "config.json", "tokenizer.json", "vocabulary.txt"]) put(dir + "/snapshots/abc/" + f)
  }
  install("Systran--faster-whisper-small")
  const rows = await scan({ config })
  assert.ok(rows.has("whisper-model"))
  assert.doesNotMatch(JSON.stringify(rows.get("whisper-model")), /private_model|personal_vendor|download_model/)
  install("personal_vendor--private_model")
  assert.ok(!(await scan({ config })).has("whisper-model"))
})

test("headless Vulkan setup checks linker, loader, driver override and encoder metadata without running commands", async t => {
  const { put, path, scan, env } = fixture(t)
  for (const bin of ["pacman", "ffmpeg", "ffprobe", "glslc", "spirv-val"])
    put("bin/" + bin, "#!/bin/sh\n/usr/bin/touch " + path("executed"))
  let rows = await scan()
  const row = rows.get("vulkan")
  assert.match(row.reason, /headers.*linking.*runtime loader.*manifest/)
  assert.match(row.steps.join(" "), /vulkan-headers vulkan-icd-loader/)
  assert.match(row.verify, /studio.mjs render-check/)
  assert.ok(row.depends.includes("cpp") && row.depends.includes("ffmpeg-x264"))
  assert.equal(rows.get("ffmpeg-x264").kind, "setup")
  env.CPLUS_INCLUDE_PATH = path("include")
  env.LIBRARY_PATH = env.LD_LIBRARY_PATH = path("lib")
  put("include/vulkan/vulkan.h")
  put("include/vulkan/vulkan_core.h")
  put("lib/libvulkan.so.1")
  put("lib/pkgconfig/libavcodec.pc", "Libs.private: -lavcodec -lx264 -lm")
  put(".local/share/vulkan/icd.d/test.json", { ICD: { library_path: "driver.so" } })
  rows = await scan()
  assert.match(rows.get("vulkan").reason, /linking.*manifest/)
  assert.doesNotMatch(rows.get("vulkan").reason, /runtime loader|headers/)
  assert.ok(!rows.has("ffmpeg-x264"))
  put("lib/driver.so")
  put("lib/libvulkan.so")
  assert.ok(!(await scan()).has("vulkan"))
  env.VK_DRIVER_FILES = put("override/driver.json", { ICD: { library_path: "./missing-private.so" } })
  rows = await scan()
  assert.match(rows.get("vulkan").reason, /manifest/)
  assert.doesNotMatch(JSON.stringify(rows.get("vulkan")), /missing-private|pacman -S/)
  put("override/missing-private.so")
  assert.ok(!(await scan()).has("vulkan"))
  assert.ok(!existsSync(path("executed")))
})

test("Blender installed outside PATH needs configuration without another installation", async t => {
  const { put, path, scan, env } = fixture(t)
  env.ProgramFiles = path("Programs")
  for (const [platform, file] of [["linux", ".local/opt/blender-4.3/blender"],
    ["darwin", "Applications/Blender.app/Contents/MacOS/Blender"],
    ["win32", "Programs/Blender Foundation/Blender 5.0/blender.exe"]]) {
    put(file)
    const row = (await scan({ platform })).get("blender")
    assert.equal(row.kind, "setup")
    assert.match(row.steps.join(" "), /PATH/)
    assert.match(row.verify, /render-check/)
  }
})

test("REA-Media setup follows selected local extras without launching the runtime", async t => {
  const { put, scan, path, env } = fixture(t)
  env.XDG_DATA_HOME = path("data")
  const dir = "data/clanker-code/tools/rea-animation/"
  const site = dir+".venv/lib/python3.12/site-packages/"
  put(dir+".venv/bin/python", "#!/bin/sh\ntouch "+path("executed"))
  put(site+"rea_video-0.1.0.dist-info/METADATA")
  for (const name of ["__main__","pipeline","cli","videomd"]) put(site+"rea_video/"+name+".py")
  for (const mod of ["numpy","cv2","PIL","yaml","videomd","onnxruntime"]) put(site+mod+"/__init__.py","")
  const prefs = {enabled:true,ocr:true,asr:true,speakers:false,stems:false}
  const scanExtras = async () => scopeRows([...(await scan({config:{reaAnimation:prefs}})).values()], "rea-animation")
    .filter(row => row.id.startsWith("rea-media-") || row.id.startsWith("rea-model-"))
  const first = await scanExtras()
  assert.deepEqual(first.map(row=>row.id).sort(), ["rea-media-ocr","rea-media-speech","rea-model-asr-auto"])
  assert.ok(first.every(row=>!row.recommended))
  put(site+"rapidocr/__init__.py","")
  put(site+"sherpa_onnx/__init__.py","")
  assert.deepEqual((await scanExtras()).map(row=>row.id),["rea-model-asr-auto"])
  prefs.asr=false
  assert.deepEqual(await scanExtras(),[])
  prefs.ocrLang="ja"
  assert.deepEqual((await scanExtras()).map(row=>row.id),["rea-model-ocr-ja"])
  put(dir+"models/japan_PP-OCRv4_rec_mobile.onnx")
  assert.deepEqual(await scanExtras(),[])
  prefs.enabled=false
  prefs.stems=true
  assert.deepEqual(await scanExtras(),[])
  assert.equal(existsSync(path("executed")),false)
})

test("project PC recommendations require a local audio sink and safe 3D tools", async t => {
  const { put,scan }=fixture(t)
  const missing=await scan()
  assert.equal(missing.get("studio-models").recommended,false)
  assert.ok(missing.has("studio-sound"))
  for (const name of ["bwrap","blender","pw-play"])put("bin/"+name)
  const partial=await scan()
  assert.match(partial.get("studio-models").reason,/prlimit/)
  assert.equal(partial.has("studio-sound"),false)
  put("bin/prlimit")
  assert.equal((await scan()).has("studio-models"),false)
  assert.equal((await scan({platform:"win32"})).has("studio-models"),false)
})
