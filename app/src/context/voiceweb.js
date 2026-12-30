import { discardVoiceNote, storeVoicePCM, transcribeVoiceNote, voiceNoteWav } from "./voicenote.js"

// The browser passes samples, never a pathname, an executable or a codec.
// Two minutes at 16 kHz, 16-bit mono plus base64 padding.
export function decodeVoicePCM(value) {
  if (typeof value !== "string" || !value || value.length > 5_120_000 || value.length % 4) return
  const samples = Buffer.from(value, "base64")
  if (!samples.length || samples.length % 2 || samples.toString("base64") !== value) return
  return samples
}

export async function voicePreview(samples, transcribe = transcribeVoiceNote, settings) {
  const note = storeVoicePCM(samples)
  try {
    return await transcribe(note.file,settings)
  } finally {
    discardVoiceNote(note.file)
  }
}

export function messageWav(messages, id, index) {
  if (!id || !/^(?:0|[1-9]\d{0,3})$/.test(index)) return
  const row = messages?.find(message => message.id === id &&
    (message.type === "user" || message.type === "assistant" && message.end !== undefined))
  const note = row?.voiceNotes?.[Number(index)]
  if (!note) return
  try { return voiceNoteWav(note.file) } catch { return }
}
