import { createSignal, onMount } from "solid-js"
import { config, saveConfig } from "../context/config"
import { isRemoteLinkInput } from "../context/filelinks.js"
import { installedRecorders, listMicrophones, STT_MODELS, transcriptionSettings } from "../context/recording.js"
import { theme } from "../context/theme"
import { dialog, DialogSelect } from "../ui/dialog"

const tools = { "pw-record": "PipeWire", parec: "PulseAudio", arecord: "ALSA", ffmpeg: "FFmpeg · AVFoundation" }
const languages = { auto: "Detect language", en: "English", pl: "Polish" }
const processors = { auto: "Automatic", cpu: "CPU", cuda: "GPU · CUDA" }
const choices = values => Object.entries(values).map(([value, title]) => ({ value, title }))
const inherit = { value: "", title: "Use /voice settings" }

function save(patch) {
  if (isRemoteLinkInput()) return
  config.recording = { ...config.recording, ...patch }
  saveConfig()
  dialog.pop()
}

function Microphones(props) {
  const [inputs, setInputs] = createSignal([])
  const [status, setStatus] = createSignal("Looking for microphones…")
  onMount(async () => {
    try {
      const devices = await listMicrophones(props.backend)
      setInputs(devices)
      if (config.recording?.device && !devices.some(item => item.value === config.recording.device)) {
        setStatus("The selected input is missing. Choose another microphone.")
      } else {
        setStatus(devices.length ? `Choosing an input also selects ${props.backend}.` : "No inputs found. Try another recorder.")
      }
    } catch (error) {
      setStatus(error.message)
    }
  })
  return <DialogSelect title="Microphone" localOnly terminalOnly current={inputs().length ? config.recording?.device || "" : ""}
    options={[{ value: "", title: "System default" }, ...inputs().map(item => ({
      ...item, description: item.title === item.value ? "" : item.value,
    }))]}
    footer={<text fg={theme.textMuted}>{status()}</text>}
    onSelect={({ value, title }) => save({
      ...(value ? { backend: props.backend } : {}), device: value, deviceName: value ? title : "",
    })} />
}

function RecordingSettings(props) {
  const settings = config.recording ?? {}
  const available = installedRecorders()
  const backend = settings.backend || "auto"
  const recorder = backend === "auto" ? available[0] : backend
  const audio = settings.mode === "audio"
  const warning = props.transport === "audio" ? "Sending shares the WAV with the model provider and uses tokens."
    : props.transport === "file" ? "File tools can access the WAV. Sending uses tokens and may share audio with the provider."
    : "Audio files use tokens and may share audio. This connection cannot send them."
  const { language, sttModel, sttDevice } = transcriptionSettings(settings)
  const options = [
    { title: "Prompt", value: "mode", footer: audio ? "Audio file · uses tokens" : "Transcript" },
    { title: "Microphone", value: "device", footer: settings.device ? String(settings.deviceName || settings.device).slice(0, 30) : "System default" },
    { title: "Recorder", value: "backend", footer: backend === "auto" ? `Auto · ${recorder || "unavailable"}` : available.includes(backend) ? backend : "Unavailable" },
    ...audio ? [] : [
      { title: "Language", value: "language", footer: languages[language] ?? "/voice" },
      { title: "faster-whisper model", value: "sttModel", footer: sttModel ?? "/voice" },
      { title: "Transcription device", value: "sttDevice", footer: processors[sttDevice] ?? "/voice" },
    ],
    { title: "Done", value: "done" },
  ]
  function choose({ value, title }) {
    if (isRemoteLinkInput()) return
    const pick = (items, current, help, apply = choice => ({ [value]: choice })) =>
      dialog.push(() => <DialogSelect title={title} localOnly terminalOnly filter={false} options={items} current={current}
        footer={<text fg={theme.textMuted}>{help}</text>} onSelect={item => save(apply(item.value))} />)
    switch (value) {
      case "mode":
        return pick([
          { value: "transcript", title: "Transcript", description: "Local · edit before sending" },
          { value: "audio", title: "Audio file · uses tokens", description: "Skip transcription" },
        ], audio ? "audio" : "transcript", warning)
      case "device":
        return dialog.push(() => <Microphones backend={recorder} />)
      case "backend":
        return pick([{ value: "auto", title: "Automatic", description: available[0] || "No recorder found" },
          ...available.map(name => ({ value: name, title: tools[name], description: name }))],
          backend, "Changing the recorder resets the microphone to system default.",
          choice => choice === backend ? {} : { backend: choice, device: "", deviceName: "" })
      case "language":
        return pick([inherit, ...choices(languages)], language ?? "", "Sets recognition language for Record only.")
      case "sttModel":
        return pick([inherit, ...STT_MODELS.map(model => ({ value: model, title: model }))], sttModel ?? "",
          "Choose an offline faster-whisper model already cached on this machine.")
      case "sttDevice":
        return pick([inherit, ...choices(processors)], sttDevice ?? "", "Used by local faster-whisper for Record only.")
      case "done":
        dialog.pop()
    }
  }
  return <DialogSelect title="Recording settings" localOnly terminalOnly filter={false} options={options} onSelect={choose}
    footer={<text fg={theme.textMuted}>{audio ? warning : "Applies to the next recording. Review the transcript before sending."}</text>} />
}

export function openRecordingSettings(transport) {
  if (!isRemoteLinkInput()) dialog.push(() => <RecordingSettings transport={transport} />)
}
