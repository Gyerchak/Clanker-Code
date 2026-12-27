// Short local phrase preparation. A unit is an editable lyric cue, not a
// claim about a language's syllable boundaries or pronunciation.
export const phraseLanguages = Object.freeze({
  en: { name: "English", voice: "en-us", sample: "A quiet light moves across the room." },
  pl: { name: "Polish", voice: "pl", sample: "W pokoju powoli przesuwa się światło." },
  tr: { name: "Turkish", voice: "tr", sample: "Odanın içinde yavaşça bir ışık dolaşıyor." },
  ja: { name: "Japanese", voice: "ja", sample: "あさのひかりがゆれます。" },
  zh: { name: "Mandarin Chinese", voice: "cmn", sample: "晨光慢慢照进房间。" },
})

export function phraseLanguage(code) {
  if (typeof code !== "string" || !Object.hasOwn(phraseLanguages, code))
    throw new Error("Choose en, pl, tr, ja or zh for the phrase language.")
  return phraseLanguages[code]
}

export function phraseText(value) {
  const text = typeof value === "string" ? value.normalize("NFC").trim() : ""
  if (!text || text.length > 2400 || /[\x00-\x08\x0b\x0c\x0e-\x1f]/u.test(text))
    throw new Error("Enter a phrase of 1–2,400 characters without control characters.")
  return text
}

const isSmallKana = /[ぁぃぅぇぉゃゅょゎゕゖ]/u

function kanaUnits(value) {
  const units = []
  for (const original of value) {
    const n = original.codePointAt(0)
    const char = n >= 0x30a1 && n <= 0x30f6 ? String.fromCodePoint(n - 0x60) : original
    if (isSmallKana.test(char) && units.length) units[units.length - 1] += char
    else units.push(char)
  }
  return units
}

export function phraseUnits(value, language, explicit) {
  const text = phraseText(value)
  phraseLanguage(language)
  let units = explicit
  if (units === undefined) {
    const words = [...new Intl.Segmenter(language, { granularity: "word" }).segment(text)]
      .filter(item => item.isWordLike).map(item => item.segment)
    units = words.flatMap(word => {
      if (language === "ja" && /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(word)) return kanaUnits(word)
      if (language === "zh" && /^\p{Script=Han}+$/u.test(word)) return [...word]
      return [word]
    })
  }
  if (!Array.isArray(units) || units.length < 1 || units.length > 64 ||
      units.some(unit => typeof unit !== "string" || !unit.trim() || unit.length > 100 || /[\x00-\x1f]/u.test(unit)))
    throw new Error("Provide 1–64 nonempty lyric units, each at most 100 characters.")
  return units.map(unit => unit.trim().normalize("NFC"))
}

export function exactPhraseAliases(units, language, provided) {
  if (provided === undefined) {
    if (language !== "ja" || units.some(unit => !/^[\p{Script=Hiragana}]+$/u.test(unit) || unit === "っ"))
      throw new Error("This bank needs one exact alias per lyric unit. Supply aliases explicitly, including for kanji or Japanese pronunciation exceptions.")
    return units
  }
  if (!Array.isArray(provided) || provided.length !== units.length ||
      provided.some(alias => typeof alias !== "string" || !alias.trim() || alias.length > 100 || /[\x00-\x1f]/u.test(alias)))
    throw new Error("Supply one exact bank alias per lyric unit.")
  return provided.map(alias => alias.trim().normalize("NFC"))
}

export function phrasePolishPrompt(value, language) {
  const text = phraseText(value)
  return `Suggest a natural, short spoken version of the following ${phraseLanguage(language).name} phrase. Preserve its meaning. Return the revised phrase and a separate list of editable pronunciation or lyric units. Flag uncertain readings rather than assuming a voicebank alias. Do not write to disk or render audio.\n\nOriginal phrase:\n${text}`
}
