import { clankerEnv } from "../env.mjs"
import { packageStep } from "./packages.mjs"
import { dirname, isAbsolute, join } from "node:path"
import { file, names, json, read } from "./probes.mjs"

const optional = { recommended: false }

const renderCheck = "After checking the resolved executables are trusted, run node tools/studio.mjs render-check and inspect the relevant result."
const paths = value => (value || "").split(":").slice(0, 32).filter(isAbsolute)

function blenderOutsidePath(home, env, platform, system, executable) {
  if (platform === "darwin") return [join(home, "Applications"), ...(system ? ["/Applications"] : [])]
    .some(root => executable(join(root, "Blender.app/Contents/MacOS/Blender")))
  if (platform === "win32") return [env.ProgramFiles, env.ProgramW6432, env.LOCALAPPDATA && join(env.LOCALAPPDATA, "Programs")]
    .filter(root => root && isAbsolute(root)).some(root => {
      const dir = join(root, "Blender Foundation")
      return names(dir).some(name => /^Blender[ \d.]+$/.test(name) && executable(join(dir, name, "blender.exe")))
    })
  return [join(home, ".local/opt"), ...(system ? ["/opt", "/usr/local"] : [])].some(dir =>
    names(dir).some(name => /^blender(?:-.*)?$/i.test(name) && executable(join(dir, name, "blender"))))
}

// Metadata can establish that a driver manifest has a backing library.
// Device access, codec availability and working builds need the explicit smoke test.
function driverPresent(home, env, system, libs) {
  const override = env.VK_DRIVER_FILES || env.VK_ICD_FILENAMES
  const roots = [env.XDG_DATA_HOME || join(home, ".local/share"), env.XDG_CONFIG_HOME || join(home, ".config"),
    ...paths(env.XDG_DATA_DIRS), ...paths(env.XDG_CONFIG_DIRS),
    ...(system ? ["/usr/share", "/usr/local/share", "/etc", "/etc/xdg"] : [])]
  const manifests = override ? paths(override) : [...paths(env.VK_ADD_DRIVER_FILES), ...roots.filter(isAbsolute).flatMap(root => {
    const dir = join(root, "vulkan/icd.d")
    return names(dir).filter(name => name.endsWith(".json")).map(name => join(dir, name))
  })]
  return manifests.some(path => {
    const lib = json(path).ICD?.library_path
    if (typeof lib !== "string" || !lib) return false
    if (isAbsolute(lib)) return file(lib)
    if (lib.includes("/")) return file(join(dirname(path), lib))
    return libs.some(dir => file(join(dir, lib)))
  })
}

function scanRender({home, env, arch, platform, system, which, executable, manager, add, program}, visual) {
  const blender = { ...optional, source: "https://www.blender.org/download/" }
  if (!which("blender") && blenderOutsidePath(home, env, platform, system, executable)) {
    add("blender", visual, ["creator"], "Blender command", "An installation was found outside PATH.",
      ["Confirm Blender 4.2 or newer. Expose its trusted executable directory on the PATH used by Clanker-Code. Reuse this installation."],
      renderCheck, { ...blender, kind: "setup" })
  } else program("blender", visual, ["creator"], "Blender 4.2+", ["blender"], "3D scenes, figures, geometry and retargeting", renderCheck, blender)
  if (platform !== "linux") {
    program("vulkan", visual, ["gpu", "creator", "development"], "Vulkan SDK shader tools", ["glslc", "spirv-val"],
      "Optional shader development tools. The bundled frame runner targets Linux",
      "Check the trusted SDK commands glslc --version and spirv-val --version.", { ...optional, source: "https://vulkan.lunarg.com/" })
    return
  }
  const triple = { x64: "x86_64", arm64: "aarch64", ia32: "i386", riscv64: "riscv64" }[arch]
  const standard = system ? ["/usr/lib", "/usr/lib64", "/usr/local/lib", ...(triple ? ["/usr/lib/" + triple + "-linux-gnu"] : [])] : []
  const libs = [...paths(env.LD_LIBRARY_PATH), ...standard]
  const pc = [...paths(env.PKG_CONFIG_PATH), ...libs.map(dir => join(dir, "pkgconfig"))]
  if (which("ffmpeg") && !pc.some(dir => /(?:^|\s)(?:-lx264|x264)(?:\s|$)/m.test(read(join(dir, "libavcodec.pc"))))) {
    add("ffmpeg-x264", visual, ["creator"], "FFmpeg H.264 export", "Local libavcodec metadata could not confirm libx264 support.",
      ["Check the existing trusted ffmpeg -encoders output for libx264. Static builds can work without package metadata. Skip changes when the encode works.",
        "If missing, locate an approved FFmpeg build with libx264 support. An x264 library alone cannot enable a disabled encoder."],
      renderCheck, { ...optional, kind: "setup", depends: ["ffmpeg"] })
  }
  const include = [...paths(env.CPATH), ...paths(env.CPLUS_INCLUDE_PATH), ...(system ? ["/usr/include", "/usr/local/include"] : [])]
  const missing = ["glslc", "spirv-val"].filter(name => !which(name))
  if (!include.some(dir => file(join(dir, "vulkan/vulkan.h")) && file(join(dir, "vulkan/vulkan_core.h")))) missing.push("Vulkan headers")
  if (![...paths(env.LIBRARY_PATH), ...standard].some(dir => file(join(dir, "libvulkan.so")))) missing.push("libvulkan.so for linking")
  if (!libs.some(dir => file(join(dir, "libvulkan.so.1")))) missing.push("Vulkan runtime loader")
  const driver = driverPresent(home, env, system, libs)
  if (!missing.length && driver) return
  const steps = ["Check existing SDK include, linker, runtime and command paths in Clanker-Code. Reuse installed components."]
  if (missing.length) steps.push(packageStep(manager, "vulkan", platform, env) ?? "Check official distribution packages for the missing shader tools, Vulkan headers and loader.")
  if (!driver) {
    missing.push("Vulkan driver manifest with a readable library")
    steps.push("Check the active ICD manifest and library for the target architecture. Verify device access in the current environment. If blocked, report the missing driver or permission and leave system settings and drivers unchanged.")
  }
  add("vulkan", visual, ["gpu", "creator", "development"], "C++23 Vulkan animation", "Not detected · " + missing.join(", "),
    steps, renderCheck + " Confirm the reported device and successful test encode.",
    { ...optional, kind: "setup", depends: ["cpp", "ffmpeg", "ffmpeg-x264"], source: "https://vulkan.lunarg.com/" })
}

export function scanCreative({ home, env, manager, platform, arch, hardware, system, linuxSystem, cuda, nvidia,
  which, executable, interpreter, missing, cached, audioHub, add, program }) {
  const linux = platform === "linux", windows = platform === "win32"
  const art = ["creator"], audio = ["audio"]
  const visual = "Images and video"
  const py = clankerEnv("PYTHON", env) || which("python3") || (windows && which("python"))
  const absent = missing(py, ["numpy", "cv2", "PIL"])
  program("ffmpeg", visual, ["creator", "audio", "voice", "rea-animation"], "FFmpeg with ffprobe", ["ffmpeg", "ffprobe"],
    "Media import, editing, export and verification", "Run ffmpeg -version and ffprobe -version. Check ffmpeg -encoders for libx264 for video and ffmpeg -filters for rubberband for vocal pitch editing.", { source: "https://ffmpeg.org/download.html" })
  if (windows || !which("convert")) program("imagemagick", visual, art, "ImageMagick 7", ["magick"], "Studio image processing", "magick -version", optional)
  if (absent.length) {
    const packages = absent.map(name => ({ PIL: "Pillow", cv2: "opencv-python-headless", numpy: "numpy" })[name])
    add("python-media", visual, ["creator", "analysis"], "Studio image and video analysis", "Studio's Python needs " + absent.join(", ") + ".",
      ["Check imports in CLANKER_PYTHON or python3. Use a dedicated Python 3.11+ venv and preserve working OpenCV installations.",
        "Install only missing packages with python -m pip install " + packages.join(" ") + ". Set CLANKER_PYTHON to the environment’s absolute Python executable."],
      "Check import numpy, cv2, PIL in that environment. Run its Python with -B tools/replacement/test_replace.py.",
      { kind: "setup", depends: ["python", "ffmpeg"], recommended: false })
  }
  if(!which("blood") && !executable(clankerEnv("BLOOD", env) || join(home, ".local/bin/blood")) && !executable(join(home, ".blood/bin/blood")))
    add("blood","Development",["development","blood"],"Blood compiler","Optional development and test toolchain",
      ["Check for a trusted existing compiler in ~/.blood/bin or set CLANKER_BLOOD to the absolute binary. Use the official anomalyco/blood release for the correct OS and CPU. Verify its digest before installing. Keep the matching std-store and required native compiler."],
      "Check blood --version and run blood test and blood check in a new copy of the Studio app starter.",
      {...optional,source:"https://github.com/anomalyco/blood/releases"})
  if(!which("bloodshot") && !executable(clankerEnv("BLOODSHOT", env) || join(home, ".local/bin/bloodshot")))
    add("bloodshot",visual,["creator","blood"],"Bloodshot","Optional local film and media tools",
      ["Use the official anomalyco/bloodshot release for a supported host. Check the release digest and signature and match its FFmpeg library versions. Reuse an existing installation when available. Linux project rendering may require the matching project_render host and BLOODSHOT_PROJECT_RENDER. Do not replace system libraries."],
      "Run bloodshot --version. Validate the Studio film starter, then check a rendered still if a renderer is available. Report missing capabilities.",
      {...optional,source:"https://github.com/anomalyco/bloodshot/releases"})
  scanRender({home, env, arch, platform, system, which, executable, manager, add, program}, visual)
  const mp = clankerEnv("MEDIAPIPE_HOME", env) || join(home, "ai-tools/mediapipe")
  const mpPython = clankerEnv("MEDIAPIPE_PYTHON", env) || join(mp, "bin/python")
  const pose = clankerEnv("POSE_MODEL", env) || join(mp, "models/pose_landmarker_full.task")
  if (missing(mpPython, ["mediapipe", "numpy"]).length || !file(pose)) {
    add("mediapipe", visual, art, "MediaPipe motion capture", "The pose environment or Pose Landmarker model is missing.",
      ["Check CLANKER_MEDIAPIPE_HOME or ~/ai-tools/mediapipe. Point CLANKER_MEDIAPIPE_PYTHON to an existing compatible environment or install mediapipe and numpy in a dedicated venv.",
        "Reuse a local model or get the full Pose Landmarker task from Google. Set CLANKER_POSE_MODEL to its .task file."],
      "Check import mediapipe, numpy and create and close a PoseLandmarker using that model. Leave cameras off.",
      { ...optional, kind: executable(mpPython) ? "setup" : "install", depends: ["python", "blender", "ffmpeg"], source: "https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker" })
  }
  const skills = join(home, ".codex/skills")
  for (const [id, skill, scripts] of [["film", "cpp-content-creation", ["director", "board", "motion", "vulkan-take"]], ["film-look", "cpp-content-creation-local", ["look"]]]) {
    const absent = scripts.filter(name => !file(join(skills, skill, "scripts", name + ".mjs")))
    if (absent.length) add(id, visual, art, skill, "Optional Studio scripts missing for " + absent.join(", ") + ".",
      ["Look for the user's trusted " + skill + " skill package. If available, restore the complete skill at ~/.codex/skills/" + skill + ". If unavailable, leave this optional route pending."],
      "Check the scripts directory for " + absent.map(name => name + ".mjs").join(", ") + " and inspect scripts before running them.",
      { ...optional, kind: "setup" })
  }
  if (!file(join(env.GUIDE_HOME || join(home, "ai-tools/cpp-motion-guide"), "engine/scene.hpp"))) {
    add("motion-guide", visual, art, "C++ motion guide", "The optional engine/scene.hpp was not detected.",
      ["Locate a trusted existing cpp-motion-guide package. Set GUIDE_HOME to its root. If no package is available, defer this method."],
      "Check engine/scene.hpp and the MotionGuide entry in node tools/studio.mjs doctor.", { ...optional, kind: "setup", depends: ["cpp"] })
  }
  const comfy = join(home, "ComfyUI")
  const checkout = file(join(comfy, "main.py"))
  const desktop = which("comfy") || (system && platform === "darwin" && file("/Applications/ComfyUI.app/Contents/MacOS/ComfyUI")) ||
    (windows && env.LOCALAPPDATA && file(join(env.LOCALAPPDATA, "Programs/ComfyUI/ComfyUI.exe")))
  const gpu = Math.max(0, ...(hardware.gpus || []).map(g => g.vramMiB || 0))
  const apple = platform === "darwin" && arch === "arm64"
  const suitable = (gpu >= 8192 && hardware.ramMiB >= 16384) || (apple && hardware.ramMiB >= 24576)
  if (checkout || desktop || suitable) {
    const venv = [interpreter(join(comfy, ".venv")), interpreter(join(comfy, "venv")), py]
    if (!desktop && (!checkout || !venv.some(p => !missing(p, ["torch", "comfyui_frontend_package"]).length))) {
      add("comfyui", visual, ["local", "creator"], "ComfyUI image workflows", "No complete ComfyUI environment was detected.",
        ["Check for an existing desktop or manual install first. Otherwise follow the official manual installation in ~/ComfyUI with a dedicated venv.",
          "Choose the supported PyTorch build for " + (apple ? "Apple silicon" : cuda ? "the installed NVIDIA driver" : "the detected accelerator") + ". Install only missing requirements. Avoid unreviewed custom nodes."],
        "Check main.py and imports of torch and comfyui_frontend_package in the environment. Leave the server off.",
        { ...optional, kind: checkout ? "setup" : "install", depends: ["python", "git"], source: "https://docs.comfy.org/installation/manual_install" })
    }
    const weights = (...dirs) => dirs.some(dir => {
      const root = join(comfy, "models", dir)
      return names(root).some(n => /\.(safetensors|ckpt|gguf)$/i.test(n) && file(join(root, n)))
    })
    if (!desktop && suitable && !weights("checkpoints") && !(weights("diffusion_models", "unet") && weights("text_encoders", "clip") && weights("vae"))) {
      add("comfy-model", visual, ["local", "creator"], "Local image model", "No checkpoint or complete component set was detected.",
        ["Check extra_model_paths.yaml and existing shared models. Reuse an approved matching checkpoint or fill only the gaps in an existing workflow.",
          "If starting fresh and resources permit, follow the official FLUX.2 Klein 4B distilled workflow. Place flux-2-klein-4b-fp8.safetensors under models/diffusion_models, qwen_3_4b.safetensors under models/text_encoders and flux2-vae.safetensors under models/vae."],
        "Compare paths, sizes and available checksums against the official workflow. Defer inference until the user runs ComfyUI.",
        { ...optional, kind: "setup", depends: ["comfyui"], risk: "Multi-gigabyte weights require approval, license review and a fresh memory and disk check.", source: "https://docs.comfy.org/tutorials/flux/flux-2-klein" })
    }
  }

  const geo = missing(py, ["osgeo", "scipy", "numpy", "PIL"])
  if (geo.length || !which("gdalinfo") || !which("ogrinfo")) {
    add("gdal", "Maps", ["creator", "analysis"], "GDAL terrain tools", "Studio needs GDAL, OGR and matching Python bindings for map sheets.",
      ["Check gdalinfo and ogrinfo. Use distribution packages for the GDAL tools and matching Python bindings, plus NumPy, SciPy, Pillow and DejaVu fonts as needed.",
        "Keep native GDAL and the osgeo bindings on matching releases. Set CLANKER_PYTHON to the verified Studio interpreter."],
      "Check gdalinfo --version, ogrinfo --version and node tools/studio.mjs map --help.",
      { ...optional, depends: ["python"], kind: which("gdalinfo") ? "setup" : "install", source: "https://gdal.org/" })
  }
  program("qgis", "Maps", ["analysis", "desktop"], "QGIS", ["qgis"], "Visual GIS layer review", "Check qgis --version.", optional)
  if (!linux) return

  const dotnet = [env.DOTNET_ROOT, join(home, ".dotnet"), which("dotnet") && dirname(which("dotnet")),
    ...(linuxSystem ? ["/usr/share/dotnet", "/usr/lib/dotnet"] : [])].filter(Boolean)
  if (!which("dotnet") || !dotnet.some(root => names(join(root, "sdk")).some(v => /^11\./.test(v) && file(join(root, "sdk", v, "dotnet.dll"))))) {
    add("dotnet", "Singing", ["voice", "audio"], ".NET 11 SDK", "The Studio singing bridge targets net11.0.",
      ["Run dotnet --list-sdks if available. If absent install the official .NET 11 SDK with targeting packs alongside existing SDKs. Ensure dotnet is on PATH."],
      "Confirm an 11.x SDK and build a temporary copy of tools/voice/Render.csproj and Program.cs using a local source.",
      { ...optional, source: "https://dotnet.microsoft.com/download/dotnet/11.0" })
  }
  const fl = env.FL_ROOT || join(home, "Wine/FlStudio")
  if (file(join(fl, "FL64.exe"))) {
    program("wine", "Audio production", audio, "Wine", ["wine"], "Existing FL Studio prefix", "Check wine --version and leave FL Studio closed.", optional)
    if (which("pw-play")) program("wpctl", "Audio production", audio, "WirePlumber tools", ["wpctl"], "PipeWire routing diagnostics", "wpctl --help", optional)
  } else if (arch === "x64") {
    add("fl-studio", "Audio production", audio, "FL Studio integration", "No Windows FL64.exe detected in the Linux Studio location.",
      ["Locate an existing licensed installation first. Point FL_ROOT at its FL64.exe directory and FL_PREFIX at its Wine prefix.",
        "If unavailable, review tools/fl/README.md and the official installer with the user before attempting a separate Wine prefix. Skip cloud components."],
      "Run node tools/audio/audio.js inventory and confirm the application path without opening a project.",
      { ...optional, kind: "setup", risk: "Commercial application. Wine compatibility varies.", source: "https://www.image-line.com/fl-studio-download/" })
  }
  const host = clankerEnv("AUDIO_HOME", env) || join(home, ".local/share/clanker-code/tools/audio")
  if (missing(join(host, "venv/bin/python"), ["pedalboard", "mido", "numpy"]).length) {
    add("pedalboard", "Audio production", audio, "Offline VST3 renderer", "Studio's Linux audio environment is incomplete.",
      ["Use CLANKER_AUDIO_HOME or ~/.local/share/clanker-code/tools/audio. Create a venv named venv there if needed.",
        "Install missing Python packages from pedalboard, mido and numpy in that environment. Use the adjacent vst3 folder for trusted native bundles."],
      "Check import pedalboard, mido, numpy with venv/bin/python. Use node tools/studio.mjs vst --check only after reviewing the plug-ins.",
      { ...optional, depends: ["python"] })
  }
  if (arch === "x64" && !["JS80P", "Surge XT"].some(name => file(join(host, "vst3", name + ".vst3", "Contents/x86_64-linux", name + ".so")))) {
    add("vst", "Audio production", audio, "Native VST3 instrument", "No supported Linux synth bundle detected.",
      ["Check tools/fl/README.md for supported bundles. Reuse Surge XT or JS80P, otherwise obtain the official Linux x86_64 JS80P release.",
        "Place the complete JS80P.vst3 bundle under CLANKER_AUDIO_HOME/vst3 or ~/.local/share/clanker-code/tools/audio/vst3."],
      "Inspect bundle architecture and trust before using node tools/studio.mjs vst --check.",
      { ...optional, kind: "setup", depends: ["pedalboard"], source: "https://github.com/attilammagyar/js80p/releases" })
  }
  if (nvidia.length !== 1 || cuda < 7000) return
  for (const [stable, id, repo, path, required] of [
    [false, "audioldm2", "cvssp/audioldm2", "audioldm2/.venv", ["unet", "language_model", "text_encoder_2", "vocoder"]],
    [true, "stable-audio", "stabilityai/stable-audio-open-1.0", "audiogen", ["transformer"]],
  ]) {
    const python = join(home, "ai-tools", path, "bin/python")
    const model = cached(repo, dir => file(join(dir, "model_index.json")) &&
      [...required, "projection_model", "vae", "text_encoder"].every(folder => names(join(dir, folder)).some(name =>
        name.endsWith(".safetensors") && file(join(dir, folder, name)))), audioHub)
    if (stable && (cuda < 10000 || !model)) continue // Only reuse already-authorized gated weights.
    if (model && !missing(python, ["torch", "diffusers", "soundfile", "transformers"]).length) continue
    add(id, "Audio production", ["local", "audio"], stable ? "Stable Audio environment" : "AudioLDM2 sound effects",
      "The offline Diffusers environment or local snapshot is incomplete.",
      ["Check ~/ai-tools/" + path + " for a compatible venv. Add only missing pipeline dependencies including CUDA PyTorch, diffusers, transformers, accelerate, soundfile and " + (stable ? "torchsde." : "sentencepiece."),
        model ? "Reuse the installed snapshot." : "Check the existing Hugging Face cache. If authorized, cache the main snapshot for " + repo + " with safetensors, model index, tokenizer and configuration files."],
      "Check imports and the component files required by tools/audio/offline.py. Defer inference unless one idle NVIDIA GPU has at least " + (stable ? "10000" : "7000") + " MiB free.",
      { ...optional, kind: executable(python) ? "setup" : "install", depends: ["python", "ffmpeg", "nvidia"], risk: "Check model license, download size and GPU memory before proceeding.", source: "https://huggingface.co/" + repo })
  }
}
