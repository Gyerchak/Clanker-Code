// Named voices carry synthesis choices only. Loading a preset cannot enable
// recording, change the recipient, share input cues or switch on cloud calls.
const defaults = {
  engine: "kokoro", language: "en", kokoroVoice: "jf_alpha",
  rvcModel: null, rvcBase: "jf_alpha", rvcPitch: 0, indexRate: 50, protect: 33,
  utauSinger: null, utauStyle: "talking", singingStyle: "natural",
  volume: 100, speed: 100, expressivity: 100, intensity: 100, delivery: "neutral",
}

export function voicePreset(settings) {
  return Object.fromEntries(Object.entries(defaults).map(([key, fallback]) => [key, settings[key] ?? fallback]))
}

export function outputParameters(settings) {
  const s = voicePreset(settings)
  const fraction = (value, min, max) => Number.isFinite(value) ? Math.min(max, Math.max(min, value / 100)) : 1
  const intensity = fraction(s.intensity, 0, 1.5)
  const color = { calm: -0.12, bright: 0.1, dramatic: -0.08 }[s.delivery] ?? 0
  return {
    volume: fraction(s.volume, 0, 1.5),
    speed: fraction(s.speed, 0.65, 1.4) * (s.engine === "openutau" ? 1 : 1 + color * intensity),
    expressivity: fraction(s.expressivity, 0, 1.5),
    intensity,
    singingStyle: s.singingStyle,
  }
}

export function describeDelivery(cues) {
  if (!cues) return ""
  const facts = []
  if (Number.isFinite(cues.wpm)) facts.push("~" + cues.wpm + " words/min")
  if (cues.pauses > 0) facts.push(cues.pauses + (cues.pauses === 1 ? " pause" : " pauses"))
  if (["rising", "falling", "steady"].includes(cues.pitch)) facts.push(cues.pitch + " pitch")
  if (["louder ending", "quieter ending"].includes(cues.levelChange)) facts.push(cues.levelChange)
  if (Number.isFinite(cues.level)) facts.push(cues.level + " dBFS")
  return facts.join(", ")
}

export function withDelivery(text, cues, settings) {
  const summary = settings.expressions && settings.shareDelivery && describeDelivery(cues)
  return summary ? text + "\n\n[Approximate vocal delivery: " + summary + ". Do not infer emotion or intent.]" : text
}
