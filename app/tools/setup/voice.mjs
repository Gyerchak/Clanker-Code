import { clankerEnv } from "../env.mjs"
import { isAbsolute, join } from "node:path"
import { file, json, names } from "./probes.mjs"

function voiceBank(dir) {
  function samples(path) {
    return file(join(path, "oto.ini")) && names(path, 512).some(f => /\.wav$/i.test(f) && file(join(path, f)))
  }
  return samples(dir) || names(dir, 48).some(name => samples(join(dir, name)))
}

function conversionModel(home, voiceRoots, paths, applio, selected) {
  const slots = typeof paths.wOkadaSlots === "string" ? paths.wOkadaSlots : join(home, "voice-changer/server/model_dir")
  const match = path => (!selected || selected === path) && file(path)
  if (names(slots).some(slot => {
    const { voiceChangerType, modelFile } = json(join(slots, slot, "params.json"))
    return voiceChangerType === "RVC" && typeof modelFile === "string" &&
      /^[^/\\]+\.pth$/i.test(modelFile) && match(join(slots, slot, modelFile))
  })) return true
  return [...voiceRoots.map(root => join(root, "rvc")), join(applio, "logs")].some(root => names(root).some(name => {
    const dir = join(root, name)
    const pth = names(dir).sort().find(f => !/^[GD]_/.test(f) && f.endsWith(".pth"))
    return pth && match(join(dir, pth))
  }))
}

export function scanVoice({ home, env, config, platform, hardware, linuxSystem, cuda,
  which, executable, interpreter, missing, cached, add, program }) {
  const voice = config.voice || {}, paths = voice.paths || {}
  const voiceRoots = [join(home, ".local/share/clanker-voice"), join(home, ".local/share/acode-voice")]
  const linux = platform === "linux"
  const features = ["voice", "audio"]
  const voiceItem = (id, title, reason, steps, verify, options) =>
    add(id, "Local voice", features, title, reason, steps, verify, options)
  const synth = voice.engine !== "openutau"
  const conversion = voice.engine === "kokoro-rvc"
  const acceleration = cuda >= 4096 ? "Check CUDA driver and framework compatibility first. Use GPU builds only if memory is currently available." :
    "Use CPU builds. Expect slower voice conversion."
  if (linux && !["pw-record", "parecord", "arecord"].some(which)) {
    voiceItem("recorder", "Microphone recorder", "No supported recording command was found.",
      ["Use the existing sound stack. Install PipeWire client tools for pw-record, PulseAudio utilities for parecord or alsa-utils for arecord. Keep the existing sound server."],
      "Check the selected command with --help. Leave the microphone closed.")
  }
  if (!["pw-play", "paplay", "aplay", "ffplay"].some(which)) {
    voiceItem("player", "Spoken reply playback", "No supported playback command was found.",
      [linux ? "Reuse the recorder package if possible. Check pw-play, paplay or aplay before adding ffplay." :
        "Choose a native FFmpeg distribution that includes ffplay and put its bin directory on PATH."],
      "Run the installed player's --help or ffplay -version.", { depends: linux ? [] : ["ffmpeg"] })
  }
  program("espeak", "Local voice", features, "eSpeak NG", ["espeak-ng"], "English pronunciation and synthetic singing samples", "espeak-ng --voices", { recommended: synth })
  const runtimes = [
    ["kokoro", "Kokoro reply reader", "kokoroPython", "kokoro", ["kokoro", "misaki", "numpy", "torch"], "kokoro 'misaki[en]' numpy", synth],
    ["whisper", "faster-whisper dictation", "whisperPython", "faster-whisper", ["faster_whisper", "ctranslate2", "numpy"], "faster-whisper numpy", true],
  ]
  for (const [id, title, key, legacy, modules, packages, recommended] of runtimes) {
    const candidates = [paths[key], ...voiceRoots.map(root => join(root, id, "bin/python")), join(home, "ai-tools", legacy, "bin/python"),
      which("python3")].filter(p => typeof p === "string" && p)
    const python = candidates.find(p => !missing(p, modules).length)
    const studio = clankerEnv("KOKORO_PYTHON", env) || join(home, "ai-tools/kokoro/bin/python")
    if (python && id === "kokoro" && missing(studio, modules).length) {
      add("studio-kokoro", "Audio production", ["audio"], "Studio narration interpreter",
        "The reply reader has an environment, but the Studio speech command uses another path.",
        ["Reuse the working /voice interpreter. Set CLANKER_KOKORO_PYTHON to its absolute executable path in Studio’s environment. Leave voice.paths.kokoroPython unchanged."],
        "Use that interpreter to import kokoro, misaki, numpy and torch, then run voice/clanker_voice.py probe.",
        { kind: "setup", recommended: false })
    }
    if (!python) {
      const options = [...candidates, ...voiceRoots.map(root => interpreter(join(root, id))), id === "kokoro" && studio].filter(executable)
      const absent = options.map(p => missing(p, modules)).sort((a, b) => a.length - b.length)[0] || modules
      const ready = absent.length === 0
      voiceItem(id, title, ready ? "The worker needs a configured interpreter path." :
        "No complete Python environment detected for " + absent.join(", ") + ".",
        [...(ready ? [] : [
          "Check imports in configured environments first. Reuse a compatible venv or run " +
            (platform === "win32" ? 'python -m venv "$HOME/.local/share/clanker-voice/' + id + '" in PowerShell and use Scripts/python.exe.' :
              "python3 -m venv ~/.local/share/clanker-voice/" + id + " and use its bin/python."),
          "In that environment run python -m pip install " + packages + " for missing dependencies only. " + acceleration]),
        "Set voice.paths." + key + " to its absolute Python executable in Clanker-Code settings." +
        (id === "kokoro" ? " Point CLANKER_KOKORO_PYTHON at that same interpreter for Studio." : "")],
        "Run python -c \"import " + modules.join(", ") + "\" and python voice/clanker_voice.py probe in the chosen environment.",
        { kind: ready ? "setup" : "install", depends: id === "kokoro" ? ["python", "espeak"] : ["python"], recommended })
    }
  }

  const selected = conversion ? voice.rvcBase : voice.kokoroVoice
  const timbre = selected ?? "jf_alpha"
  // Use the preference only for a constrained file lookup. Never turn a
  // user-defined voice ID into a shell argument or model instruction.
  if (typeof timbre !== "string" || !/^[a-z]{2}_[a-z0-9_]{1,32}$/.test(timbre) ||
      !cached("hexgrad/Kokoro-82M", dir => ["config.json", "kokoro-v1_0.pth", "voices/" + timbre + ".pt"].every(f => file(join(dir, f))))) {
    voiceItem("kokoro-model", "Kokoro weights and voice", "The offline cache lacks the complete selected voice.",
      ["Check HF_HUB_CACHE and HF_HOME for an existing snapshot. Reuse a cached voice by selecting it in /voice if approved.",
        "Replace VOICE_ID with the published ID selected under /voice (RVC base for conversion, default jf_alpha). Confirm the filename in the official model’s voices directory.",
        "In the reader’s Python shell run from huggingface_hub import snapshot_download then snapshot_download('hexgrad/Kokoro-82M', revision='main', allow_patterns=['config.json','kokoro-v1_0.pth','voices/VOICE_ID.pt'])."],
      'With HF_HUB_OFFLINE=1 run python voice/clanker_voice.py kokoro. Send one JSON line {"id":1,"text":"Test","voice":"VOICE_ID","lang":"a","out":"NEW.wav"} with a fresh output path. Check for success and positive duration.',
      { kind: "setup", depends: ["kokoro"], recommended: synth, source: "https://huggingface.co/hexgrad/Kokoro-82M" })
  }
  const requested = voice.sttModel ?? "small"
  const model = ["tiny", "base", "small", "medium", "large-v3", "large-v3-turbo"].find(name => name === requested)
  const repo = model ? (model === "large-v3-turbo" ? "mobiuslabsgmbh" : "Systran") + "/faster-whisper-" + model :
    typeof requested === "string" && /^[\w-]+\/[\w.-]+$/.test(requested) ? requested : undefined
  const whisperFiles = dir => ["config.json", "model.bin", "tokenizer.json"].every(f => file(join(dir, f))) &&
    ["vocabulary.json", "vocabulary.txt"].some(f => file(join(dir, f)))
  const localModel = typeof voice.sttModel === "string" && isAbsolute(voice.sttModel)
  if (!(localModel ? whisperFiles(voice.sttModel) : repo && cached(repo, whisperFiles))) {
    const cpu = voice.sttDevice === "cpu" || cuda < 4096
    const suggested = !voice.sttModel && cpu && (hardware.ramMiB < 8192 || hardware.cpuCount < 4) ? "base" : model
    voiceItem("whisper-model", "Offline dictation model", "The selected faster-whisper snapshot was not detected.",
      ["Check the configured model directory and effective Hugging Face cache before downloading. Reuse a compatible cached size via /voice → Speech recognition.",
        ...(model ? ["Otherwise in the dictation venv run from faster_whisper.utils import download_model then download_model('" + suggested + "'). Set /voice to that same model and " +
          (cpu ? "CPU int8." : "CUDA float16 if compatible, with CPU int8 as fallback.")] :
          ["Preserve the custom model selection. Restore the trusted CTranslate2 model directory with config.json, model.bin, tokenizer.json and vocabulary.json or vocabulary.txt. Verify its origin with the user if unavailable."])],
      "In offline mode transcribe a short generated speech WAV using faster_whisper. Check the words without recording anything.",
      { kind: "setup", depends: ["whisper"], source: "https://github.com/SYSTRAN/faster-whisper" })
  }

  // Match applio() in src/context/voice.js. A stale directory with the source
  // alone must not shadow a working fallback. Windows venv paths need an
  // explicit applioPython setting because the worker probes bin/python.
  const apps = [paths.applio, join(home, "Applio"), ...voiceRoots.map(root => join(root, "Applio"))].filter(p =>
    typeof p === "string" && file(join(p, "rvc/infer/infer.py")))
  const runtime = dir => [paths.applioPython, join(dir, ".venv/bin/python"), join(dir, "env/bin/python")].find(executable)
  const app = apps.find(runtime) || apps[0]
  const py = app && runtime(app)
  if (!py || missing(py, ["torch", "numpy"]).length) {
    voiceItem("applio", "Applio voice conversion", "The Applio inference module or its environment is missing.",
      ["Locate an existing Applio install first. Otherwise follow the official platform guide in ~/.local/share/clanker-voice/Applio. Prepare the inference dependencies, RMVPE and content embeddings only. " + acceleration,
        "Set voice.paths.applio to the application folder and voice.paths.applioPython to its Python executable."],
      "From that directory check from rvc.infer.infer import VoiceConverter in the selected Python. Leave the web interface closed.",
      { kind: app ? "setup" : "install", recommended: conversion, depends: ["python", "ffmpeg"], source: "https://github.com/IAHispano/Applio" })
  } else if (!["predictors/rmvpe.pt", "embedders/contentvec/config.json", "embedders/contentvec/pytorch_model.bin"]
    .every(path => file(join(app, "rvc/models", path)))) {
    voiceItem("applio-assets", "Applio inference weights", "The default RMVPE or ContentVec files were not detected.",
      ["Check the installed release's model locations. Use the official Applio asset procedure for missing RMVPE and ContentVec files only."],
      "Verify the predictor and embedding weights against the installed release without running a user voice.",
      { kind: "setup", recommended: conversion, source: "https://github.com/IAHispano/Applio" })
  }
  if (!conversionModel(home, voiceRoots, paths, app || join(voiceRoots[0], "Applio"), voice.rvcModel)) {
    voiceItem("rvc-model", "Authorized RVC voice", "No usable selected RVC model was found.",
      ["Check /voice for existing Applio and w-okada entries and fix any stale selection. Otherwise request an authorized, trusted model from the user.",
        "Store the inference .pth and its optional matching .index in ~/.local/share/clanker-voice/rvc/NAME/. Keep training checkpoints separate."],
      "Reopen /voice and confirm the model is listed. Never load an untrusted checkpoint.",
      { kind: "setup", recommended: conversion, depends: ["applio", "applio-assets", "kokoro", "kokoro-model"], risk: "Voice rights and checkpoint trust require review." })
  }
  program("rubberband", "Singing", features, "Rubber Band CLI", ["rubberband"], "OpenUtau pitch and timing", "rubberband --version", { recommended: !synth })
  if (missing(which("python3"), ["numpy"]).length) {
    voiceItem("utau-python", "Singing worker NumPy", "The singing worker calls python3 directly.",
      ["Ensure the python3 on Clanker-Code’s PATH resolves to a Python environment containing NumPy. Reuse the Studio environment where possible."],
      "Run python3 -c \"import numpy\" and python3 -B voice/test_delivery.py.", { kind: "setup", recommended: !synth, depends: ["python"] })
  }
  const roots = [...(Array.isArray(paths.singers) ? paths.singers.slice(0, 16) : []),
    join(home, ".local/share/OpenUtau/Singers"), join(home, "Library/OpenUtau/Singers"), linuxSystem && "/opt/openutau/Singers"]
  if (!roots.some(root => typeof root === "string" && names(root).some(name => {
    const dir = join(root, name)
    return (!voice.utauSinger || voice.utauSinger === dir) && voiceBank(dir)
  }))) {
    voiceItem("singer", "OpenUtau classic singer", "No selected classic bank with oto.ini and WAV samples was found.",
      ["Reuse an authorized classic bank by adding its parent to voice.paths.singers and choosing it in /voice.",
        "If none exists, set CLANKER_SINGERS to ~/.local/share/OpenUtau/Singers and create an unused synthetic bank with node tools/voice/voice.mjs bank \"Local Vowels\". It supports only a e i o u."],
      "Check node tools/voice/voice.mjs banks and confirm the bank appears in /voice. Inspect aliases and samples.",
      { kind: "setup", recommended: !synth, depends: ["ffmpeg", "espeak", "utau-python", "rubberband"] })
  }
  if (linux) {
    const core = clankerEnv("OPENUTAU", env) || (linuxSystem && "/opt/openutau")
    if (!core || !["OpenUtau.Core.dll", "OpenUtau.Plugin.Builtin.dll", "libworldline.so"].every(f => file(join(core, f)))) {
      add("openutau", "Singing", features, "OpenUtau score renderer", "Studio’s Linux headless bridge needs Core, built-in plugins and WORLDLINE.",
        ["Use the official matching Linux build. Point CLANKER_OPENUTAU at the extracted directory containing OpenUtau.Core.dll, OpenUtau.Plugin.Builtin.dll and libworldline.so."],
        "Follow the temporary Local Vowels project and render example in tools/voice/README.md. Inspect the new WAV.",
        { recommended: false, depends: ["dotnet", "singer"], source: "https://github.com/stakira/OpenUtau/releases" })
    }
  }
}
