import { localStore } from "../phone/storage.js"

const rate = 16000
const limit = 120

function bytesBase64(bytes) {
  let binary = ""
  for (let offset = 0; offset < bytes.length; offset += 16384)
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 16384))
  return btoa(binary)
}

async function encodeVoice(chunks, count, sourceRate) {
  if (count < sourceRate / 5) throw Error("Record at least a moment of audio.")
  let samples
  const buffer = new AudioBuffer({length: count, sampleRate: sourceRate, numberOfChannels: 1})
  const target = buffer.getChannelData(0)
  let offset = 0
  for (const chunk of chunks) {
    target.set(chunk, offset)
    offset += chunk.length
  }
  if (sourceRate === rate) samples = target
  else {
    const render = new OfflineAudioContext(1, Math.min(rate * limit, Math.floor(count * rate / sourceRate)), rate)
    const source = render.createBufferSource()
    source.buffer = buffer
    source.connect(render.destination)
    source.start()
    samples = (await render.startRendering()).getChannelData(0)
  }
  const bytes = new ArrayBuffer(44 + samples.length * 2)
  const wav = new DataView(bytes)
  for (const [at, text] of [[0, "RIFF"], [8, "WAVEfmt "], [36, "data"]])
    for (let i = 0; i < text.length; i++) wav.setUint8(at + i, text.charCodeAt(i))
  wav.setUint32(4, bytes.byteLength - 8, true)
  wav.setUint32(16, 16, true)
  wav.setUint16(20, 1, true)
  wav.setUint16(22, 1, true)
  wav.setUint32(24, rate, true)
  wav.setUint32(28, rate * 2, true)
  wav.setUint16(32, 2, true)
  wav.setUint16(34, 16, true)
  wav.setUint32(40, samples.length * 2, true)
  const peaks = Array(40).fill(0)
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]))
    wav.setInt16(44 + i * 2, Math.round(sample * (sample < 0 ? 32768 : 32767)), true)
    const bin = Math.floor(i * peaks.length / samples.length)
    peaks[bin] = Math.max(peaks[bin], Math.abs(sample))
  }
  return {pcm: bytesBase64(new Uint8Array(bytes, 44)), duration: samples.length / rate, peaks,
    blob: new Blob([bytes], {type: "audio/wav"})}
}

// Only explicitly supported destinations can receive the actual audio.
export function audioPromptTarget(tab, key) {
  if (!key || tab?.key !== key || tab.audioPrompt !== true || !tab.modelValue) return
  if (tab.audioTransport !== "audio" && tab.audioTransport !== "file") return
  return {key, model: tab.modelValue, transport: tab.audioTransport}
}

export function voiceFields(note) {
  if (!note) return {}
  if (!note.target) return {voicePCM: note.pcm}
  return {voicePCM: note.pcm, voiceMode: "audio", voiceTransport: note.target.transport, voiceModel: note.target.model}
}

const preferenceKey = "clanker.web.record"
const sttKeys = ["language", "sttModel", "sttDevice"]

// Never persist audio, a destination or permission to send a recording.
export function recordingPreferences() {
  let saved
  try { saved = JSON.parse(localStore.getItem(preferenceKey)) } catch {}
  const device = typeof saved?.device === "string" ? saved.device : ""
  const settings = {}
  for (const key of sttKeys) {
    const value = saved?.settings?.[key]
    if (value && [...document.getElementById("record-" + key).options].some(o => o.value === value)) settings[key] = value
  }
  return {device, settings}
}

export function recordingSettings(preferences, route, attach, save) {
  const field = name => document.getElementById("record-" + name)
  const dialog = field("dialog")
  const device = field("device")
  const list = field("list")
  const hint = field("devices")
  const mode = field("mode")
  const media = navigator.mediaDevices
  const canList = !!media.enumerateDevices && media.getSupportedConstraints?.().deviceId !== false
  let active = true
  const showDevices = (devices, selected) => {
    device.replaceChildren(new Option("Browser default", ""))
    for (const item of devices) {
      if (item.kind === "audioinput" && item.deviceId)
        device.add(new Option(item.label || "Microphone " + device.length, item.deviceId))
    }
    const missing = selected && ![...device.options].some(o => o.value === selected)
    if (missing) device.add(new Option("Saved microphone unavailable", selected))
    device.value = selected
    list.hidden = !canList || devices.some(d => d.kind === "audioinput" && d.label && d.deviceId)
    hint.textContent = !canList ? "Choose your default microphone in the browser."
      : missing ? "Check microphone access or choose another input."
      : list.hidden ? "" : "Briefly open the microphone to show device names. No audio is saved."
  }
  async function refresh(grant) {
    list.disabled = true
    try {
      if (grant) {
        const stream = await media.getUserMedia({audio: true, video: false})
        stream.getTracks().forEach(track => track.stop())
        if (!active) return
      }
      const devices = await media.enumerateDevices()
      if (active) showDevices(devices, device.value)
    } catch (error) {
      if (active) hint.textContent = error.name === "NotAllowedError" ? "Microphone permission denied. Check site permissions." : "Could not list microphones."
    } finally {
      if (active) list.disabled = false
    }
  }
  showDevices([], preferences.device)
  list.onclick = () => void refresh(true)
  if (canList) void refresh(false)
  for (const key of sttKeys) field(key).value = preferences.settings[key] ?? ""
  mode.options[1].disabled = !route
  mode.value = attach && route ? "audio" : "transcript"
  mode.onchange = () => {
    const audio = mode.value === "audio"
    field("stt").hidden = audio
    field("route").textContent = audio ? route + " Review before sending. Applies to one clip only."
      : route ? "" : "Audio attachments require an open chat with a compatible model."
  }
  mode.onchange()
  dialog.onkeydown = event => event.stopPropagation()
  field("cancel").onclick = () => dialog.close()
  dialog.onclose = () => { active = false }
  dialog.onsubmit = () => {
    const settings = {}
    for (const key of sttKeys) if (field(key).value) settings[key] = field(key).value
    const next = {device: device.value, settings}
    try { localStore.setItem(preferenceKey, JSON.stringify(next)) } catch {}
    save(next, mode.value === "audio")
  }
  dialog.showModal()
}

/** Call from the Record click. A stream granted after cancellation is immediately closed. */
export function captureVoice(onLimit, device) {
  if (!navigator.mediaDevices?.getUserMedia || !globalThis.AudioContext) throw Error("Microphone recording is unavailable.")
  const context = new AudioContext()
  let stream, source, recorder, silent, timer
  let open = true
  let chunks = []
  let count = 0
  const sourceRate = context.sampleRate
  const capacity = sourceRate * limit
  function close() {
    if (!open) return
    open = false
    clearTimeout(timer)
    if (recorder) recorder.onaudioprocess = null
    source?.disconnect()
    recorder?.disconnect()
    silent?.disconnect()
    stream?.getTracks().forEach(track => track.stop())
    void context.close().catch(() => {})
  }
  const resumed = context.resume()
  const ready = (async () => {
    try {
      // Start both immediately, before the browser permission prompt resolves.
      const audio = {channelCount: 1}
      if (device) {
        if (navigator.mediaDevices.getSupportedConstraints?.().deviceId === false) throw Error("Cannot select a microphone.")
        audio.deviceId = {exact: device}
      }
      stream = await navigator.mediaDevices.getUserMedia({video: false, audio})
      if (!open) {
        stream.getTracks().forEach(track => track.stop())
        return false
      }
      await resumed
      if (!open) return false
      source = context.createMediaStreamSource(stream)
      // This output is always muted. Only samples from the microphone are kept.
      recorder = context.createScriptProcessor(2048, 1, 1)
      silent = context.createGain()
      silent.gain.value = 0
      source.connect(recorder)
      recorder.connect(silent)
      silent.connect(context.destination)
      recorder.onaudioprocess = event => {
        if (!open || count >= capacity) return
        const samples = event.inputBuffer.getChannelData(0).slice(0, capacity - count)
        if (samples.length) {
          chunks.push(samples)
          count += samples.length
        }
        if (count >= capacity) onLimit()
      }
      for (const track of stream.getTracks()) track.addEventListener("ended", onLimit, {once: true})
      timer = setTimeout(onLimit, limit * 1000)
      return true
    } catch (error) {
      const report = open
      close()
      if (report) throw error
      return false
    }
  })()
  // A denial can arrive before the permission promise settles.
  void resumed.catch(() => {})
  return {
    ready,
    cancel() { close(); chunks = [] },
    finish() {
      close()
      const captured = chunks
      chunks = []
      return encodeVoice(captured, count, sourceRate)
    },
  }
}

function clipTime(value, duration) {
  if (duration < 1) return value.toFixed(1) + "s"
  const seconds = Math.floor(value)
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0")
}

let active

/** Load WAV only for playback, seek within it and release the object URL on disposal. */
export function voicePlayer({duration, peaks, load, onRemove, sync}) {
  const section = document.createElement("div")
  section.className = "voice-note"
  section.innerHTML = '<button type="button" class="voice-play"></button><label class="voice-track"><span aria-hidden="true"></span><input type="range" min="0" step="0.01" aria-label="Seek voice message"></label><output class="voice-time"></output>'
  const play = section.querySelector(".voice-play")
  const track = section.querySelector(".voice-track span")
  const seek = section.querySelector("input")
  const time = section.querySelector("output")
  const bars = peaks?.length ? peaks : [0.18]
  for (const peak of bars) {
    const bar = document.createElement("i")
    bar.style.height = (15 + 85 * Math.max(0, Math.min(1, peak))) + "%"
    track.append(bar)
  }
  seek.max = duration
  let position = 0
  let pending, audio, objectURL, disposed = false
  function draw() {
    const playing = audio && !audio.paused && !audio.ended
    const label = pending ? "Cancel loading audio" : playing ? "Pause voice message" : "Play voice message"
    play.textContent = pending ? "…" : playing ? "Ⅱ" : "▶"
    play.title = label
    play.setAttribute("aria-label", label)
    seek.value = position
    const played = duration ? position / duration * bars.length : 0
    for (let i = 0; i < bars.length; i++) track.children[i].classList.toggle("played", i < played)
    time.textContent = clipTime(position, duration) + " / " + clipTime(duration, duration)
  }
  function pause() {
    pending?.abort()
    pending = undefined
    audio?.pause()
    if (active === pause) active = undefined
    draw()
  }
  play.onclick = async () => {
    if (pending || (audio && !audio.paused && !audio.ended)) return pause()
    active?.()
    active = pause
    section.classList.remove("voice-error")
    if (!audio) {
      const abort = new AbortController()
      pending = abort
      draw()
      try {
        const blob = await load(abort.signal)
        if (disposed || abort.signal.aborted) return
        objectURL = URL.createObjectURL(blob)
        audio = new Audio(objectURL)
        audio.preload = "metadata"
        audio.ontimeupdate = () => { position = Math.min(duration, audio.currentTime); draw() }
        if(sync) {
          audio.onplaying=()=>sync(true,audio.currentTime)
          audio.onpause=()=>sync(false,audio.currentTime)
        }
        audio.onended = () => { position = duration; pause() }
        audio.onerror = playbackError
      } catch {
        if (!abort.signal.aborted) playbackError()
        return
      } finally { if (pending === abort) pending = undefined }
    }
    if (position >= duration) position = 0
    try {
      if (audio.currentTime !== position) audio.currentTime = position
      await audio.play()
    } catch { if (active === pause) playbackError() }
    draw()
  }
  function playbackError() {
    pause()
    section.classList.add("voice-error")
    time.textContent = "Playback failed"
    releaseAudio()
  }
  function releaseAudio() {
    if (!audio) return
    if(!audio.paused)sync?.(false,0)
    audio.onplaying = audio.onpause = null
    audio.ontimeupdate = audio.onended = audio.onerror = null
    audio.removeAttribute("src")
    audio.load()
    audio = undefined
    URL.revokeObjectURL(objectURL)
  }
  seek.oninput = () => {
    position = seek.valueAsNumber
    if (audio?.readyState) audio.currentTime = position
    draw()
  }
  if (onRemove) {
    const remove = document.createElement("button")
    remove.type = "button"
    remove.className = "voice-remove"
    remove.textContent = "×"
    remove.title = "Remove recording"
    remove.setAttribute("aria-label", remove.title)
    remove.onclick = onRemove
    section.append(remove)
  }
  draw()
  function suspend() {
    pause()
    releaseAudio()
  }
  return {element: section, suspend, dispose() { disposed = true; suspend() }}
}
