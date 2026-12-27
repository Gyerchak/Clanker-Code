const polishAbbreviations = new Map([
  ["np.", "na przykład"],
  ["m.in.", "między innymi"],
  ["itd.", "i tak dalej"],
  ["itp.", "i tym podobne"],
  ["tj.", "to jest"],
  ["tzn.", "to znaczy"],
])

export function polishSpeechText(text) {
  return text.normalize("NFC").replace(
    /(?<![\p{L}\p{N}.@/])(?:m\.in\.|np\.|itd\.|itp\.|tj\.|tzn\.)(?=$|\s|[,;:!?])/giu,
    (match) => polishAbbreviations.get(match.toLocaleLowerCase("pl")),
  )
}

export function espeakSettings({ language, speed = 1, volume = 1 }) {
  const polish = language === "pl"
  const pace = Math.min(230, Math.max(90, Math.round((polish ? 145 : 160) * speed)))
  return {
    args: ["-b", "1", "-v", polish ? "pl" : "en-us", "-s", String(pace),
      "-p", polish ? "46" : "50", "-g", polish ? "1" : "0",
      "-a", String(Math.min(150, Math.max(0, Math.round(volume * 100))))],
    text: polish ? polishSpeechText : (text) => text,
  }
}
