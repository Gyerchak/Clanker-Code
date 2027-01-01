import { pathToFileURL } from "node:url"
import { CLANKER_ENGINE, CLANKER_MODEL_PREFIX, canonicalEngine, canonicalModel } from "./identity.js"

export const audioMessage = "Respond to the attached voice message."
export const directRecording = notes => Array.isArray(notes) && notes.some(note => note?.mode === "audio")

// Chat Completions accepts input_audio only on audio-capable models. The
// native Gemini route uses inlineData. Do not infer this from image support.
export function openAIRecordedInput(model) {
  return /^(?:gpt-audio(?:[.-][\w.-]+)?|gpt-4o(?:-mini)?-audio-preview(?:-[0-9-]+)?)$/i.test(model)
}
export function audioTransportFor(model, harness, caps, fileTools) {
  if (typeof model !== "string" || !model) return
  if (canonicalEngine(harness) === CLANKER_ENGINE) {
    model = canonicalModel(model)
    if (!model.startsWith(CLANKER_MODEL_PREFIX)) return
    const name = model.slice(CLANKER_MODEL_PREFIX.length)
    if (name.startsWith("openai/") && openAIRecordedInput(name.slice(7))) return "audio"
    if (/^google\/gemini-(?:[2-9][\d.]*-)(?:flash|pro)(?:-|$)/i.test(name)
      && !/(?:image|tts|embedding|native-audio|live|robotics)/i.test(name)) return "audio"
    return
  }
  if (caps?.audio === true) return "audio"
  if (fileTools) return "file"
}

export function acceptsRecording(note, model, transport) {
  return !!note && note.mode === "audio" && !!model && canonicalModel(model) === canonicalModel(note.model) &&
    (transport === "audio" || transport === "file") && note.transport === transport
}

// Only the app's validated voice-note reader can provide the bytes. Keep
// base64 out of saved messages, queues, voice links and browser snapshots.
export function recordingBlocks(notes, model, transport, readWav) {
  if (!directRecording(notes)) return []
  return notes.filter(note=>note?.mode === "audio").map(note=>{
    if (!acceptsRecording(note, model, transport)) throw Error("The audio prompt belongs to another model or connection. Return to it before sending.")
    const wav = readWav(note.file)
    if (transport === "audio") return { type:"audio", mimeType:"audio/wav", data:wav.toString("base64") }
    return { type:"resource_link", uri:pathToFileURL(note.file).href, name:"recording.wav", mimeType:"audio/wav", size:wav.length }
  })
}
