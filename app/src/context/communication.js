import { preferenceMode } from "../../tools/preference-modes.mjs"
import { preferenceSection } from "./profiletext.js"

// Each dictionary row groups translations of one concept. The short third
// field is optional. Keeping entries local avoids a translation request.
export const dictionaryLanguages = ["English", "Polish", "Turkish"]
export const answerLanguages = [...dictionaryLanguages, "Arabic", "Bengali", "Chinese (Simplified)", "Chinese (Traditional)",
  "Czech", "Danish", "Dutch", "Finnish", "French", "German", "Greek", "Hebrew", "Hindi", "Hungarian", "Indonesian",
  "Italian", "Japanese", "Korean", "Norwegian", "Portuguese", "Romanian", "Russian", "Spanish", "Swedish", "Ukrainian", "Vietnamese"]

const concept = (English, Polish, Turkish) => ({ English, Polish, Turkish })
const dictionaries = [
  { id: "software", name: "IT · Software engineering", entries: [
    concept(["idempotence", "Repeated execution leaves the same state as one execution", "Repeating it has no extra effect"],
      ["idempotencja", "Wielokrotne wykonanie daje ten sam stan co pojedyncze", "Powtarzanie nic więcej nie zmienia"],
      ["idempotans", "Tekrarlanan işlem sistemi ilk işlemle aynı durumda bırakır", "Tekrarı ek bir etki yaratmaz"]),
    concept(["race condition", "A result depends on the timing of concurrent operations", "Timing changes the result"],
      ["wyścig", "Wynik zależy od kolejności współbieżnych operacji", "Liczy się, co zdąży pierwsze"],
      ["yarış durumu", "Sonuç eşzamanlı işlemlerin sırasına bağlıdır", "Önce hangisi biterse sonuç değişebilir"]),
    concept(["regression", "A change breaks behavior that previously worked", "An old feature stops working"],
      ["regresja", "Zmiana psuje działającą wcześniej funkcję", "Coś przestało działać po zmianie"],
      ["gerileme", "Değişiklik daha önce çalışan bir özelliği bozar", "Eski bir özellik artık çalışmaz"]),
    concept(["abstraction", "An interface hides implementation details", "Use a tool without knowing its internals"],
      ["abstrakcja", "Interfejs ukrywa szczegóły implementacji", "Korzystasz bez znajomości wnętrza"],
      ["soyutlama", "Bir arayüz uygulama ayrıntılarını gizler", "İçini bilmeden kullanırsın"]),
  ] },
  { id: "networks", name: "IT · Networks", entries: [
    concept(["latency", "Time between sending and receiving data", "How long data takes to arrive"],
      ["opóźnienie", "Czas od wysłania do odebrania danych", "Jak długo czekasz na dane"],
      ["gecikme", "Verinin gönderilmesiyle alınması arasındaki süre", "Verinin ulaşma süresi"]),
    concept(["throughput", "Data successfully delivered per unit of time", "How much gets through each second"],
      ["przepływność", "Ilość danych dostarczonych w jednostce czasu", "Ile danych dociera na sekundę"],
      ["veri aktarım hızı", "Birim zamanda başarıyla iletilen veri miktarı", "Saniyede ulaşan veri miktarı"]),
    concept(["jitter", "Variation in packet delay", "Some packets take longer than others"],
      ["zmienność opóźnienia", "Różnice opóźnień pakietów", "Niektóre pakiety idą dłużej"],
      ["gecikme değişimi", "Paket gecikmelerindeki farklılık", "Bazı paketler daha geç gelir"]),
    concept(["packet loss", "Transmitted packets fail to reach the destination", "Data goes missing in transit"],
      ["utrata pakietów", "Część wysłanych pakietów nie dociera do celu", "Dane giną po drodze"],
      ["paket kaybı", "Gönderilen bazı paketler hedefe ulaşmaz", "Veri yolda kaybolur"]),
  ] },
  { id: "physics", name: "Science · Physics", entries: [
    concept(["inertia", "Resistance to a change in velocity", "Motion stays the same without a net force"],
      ["bezwładność", "Opór wobec zmiany prędkości", "Bez wypadkowej siły ruch się nie zmienia"],
      ["eylemsizlik", "Hız değişimine karşı direnç", "Net kuvvet yoksa hareket değişmez"]),
    concept(["momentum", "Mass times velocity in classical mechanics", "How much motion an object carries"],
      ["pęd", "Iloczyn masy i prędkości w mechanice klasycznej", "Ilość ruchu ciała"],
      ["momentum", "Klasik mekanikte kütle ile hızın çarpımı", "Cismin hareket miktarı"]),
    concept(["frequency", "Number of cycles per unit time", "How often something repeats"],
      ["częstotliwość", "Liczba cykli w jednostce czasu", "Jak często coś się powtarza"],
      ["frekans", "Birim zamandaki çevrim sayısı", "Bir olayın tekrarlanma sıklığı"]),
    concept(["power", "Rate of energy transfer", "Energy transferred each second"],
      ["moc", "Szybkość przekazywania energii", "Energia przekazana w ciągu sekundy"],
      ["güç", "Enerji aktarım hızı", "Saniyede aktarılan enerji"]),
  ] },
  { id: "statistics", name: "Science · Statistics", entries: [
    concept(["median", "Middle value of ordered data, averaging the middle pair for even counts", "The center after sorting"],
      ["mediana", "Wartość środkowa lub średnia dwóch środkowych po uporządkowaniu", "Środek po posortowaniu"],
      ["medyan", "Sıralı verinin ortasındaki değer veya ortadaki iki değerin ortalaması", "Sıralamanın ortası"]),
    concept(["variance", "Expected squared deviation from the mean", "A measure of spread"],
      ["wariancja", "Wartość oczekiwana kwadratu odchylenia od średniej", "Miara rozrzutu"],
      ["varyans", "Ortalamadan sapmanın karesinin beklenen değeri", "Bir yayılım ölçüsü"]),
    concept(["bias", "Expected difference between an estimate and its target", "A systematic error"],
      ["obciążenie", "Oczekiwana różnica między oszacowaniem a szacowaną wartością", "Systematyczny błąd"],
      ["yanlılık", "Tahmin ile hedef değer arasındaki beklenen fark", "Sistematik bir hata"]),
    concept(["correlation", "Measure of association between variables", "How quantities vary together"],
      ["korelacja", "Miara zależności między zmiennymi", "Jak wielkości zmieniają się razem"],
      ["korelasyon", "Değişkenler arasındaki ilişkinin ölçüsü", "Değerlerin birlikte nasıl değiştiği"]),
  ] },
]

const expressions = [
  { id: "caps", name: "Typing style · Capitals", entries: [
    ["FULL CAPITAL LETTERS", "Strong emphasis, without assuming anger"],
    ["s t r e t c h e d", "Emphasized word"], ["soooo", "Intensified tone"],
  ] },
  { id: "punctuation", name: "Punctuation", entries: [
    ["!", "Emphasis"], ["!!", "Strong emphasis"], ["!!!", "Very strong emphasis"],
    ["?", "Question"], ["??", "Request for clarification"], ["!??", "Surprise and doubt"],
  ] },
  { id: "faces", name: "Emoticons", entries: [
    [":)", "Friendly"], [":(", "Disappointed"], [";)", "Playful"], [":D", "Delighted"], [":/", "Unsure"],
  ] },
  { id: "emoji", name: "Emoji", entries: [
    ["👍", "Positive reaction"], ["👎", "Negative reaction"], ["🤔", "Thinking"], ["😅", "Nervous laughter"], ["🎉", "Celebration"],
  ] },
]

export const emojiLevels = {
  off: "Off", light: "Occasional", medium: "Moderate", high: "Frequent", only: "Emoji only",
}
export const emojiPalettes = { basic: "Basic symbols", emotion: "Emotional faces", all: "All emoji" }

const array = value => Array.isArray(value) ? value : []
const clean = value => typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").trim() : ""
const unique = values => [...new Set(array(values).filter(value => typeof value === "string" && value.trim()))]
const builtins = { dictionary: dictionaries, expressions }
const customKey = kind => kind === "dictionary" ? "customDictionaries" : "customExpressions"
const custom = (settings, kind) => array(settings[customKey(kind)]).filter(item =>
  item?.id?.startsWith?.("own-") && clean(item.name) && Array.isArray(item.entries))

function answerStyle(value = {}) {
  return {
    languages: unique(value.languages).map(clean).filter(Boolean),
    level: Object.hasOwn(emojiLevels, value.level) ? value.level : "off",
    palette: Object.hasOwn(emojiPalettes, value.palette) ? value.palette : "basic",
  }
}

export function answerChoices(answers) {
  const available = new Map(answers.presets.map(preset => [preset.id, preset]))
  available.set("current", { ...answerStyle(answers), id:"current", name:"Current settings" })
  return answers.order.map(id => available.get(id)).filter(style => style && (style.languages.length || style.level !== "off"))
}

export function saveAnswerStyle(answers, name, id) {
  name = clean(name).slice(0,60)
  if (!name || answers.presets.some(item => item.id !== id && item.name.toLowerCase() === name.toLowerCase()))
    throw Error("Use a unique preset name.")
  if (!answers.languages.length && answers.level === "off") throw Error("Choose a language or emoji frequency first.")
  if (id && !answers.presets.some(p => p.id === id)) throw Error("This preset is no longer available.")
  const item = { id:id ?? "reply-"+crypto.randomUUID(), name, ...answerStyle(answers) }
  const presets = id ? answers.presets.map(p=>p.id === id ? item : p) : [...answers.presets,item]
  const order = answers.order.filter(key => key !== "current")
  if (!order.includes(item.id)) order.push(item.id)
  return {...answers, presets, order, on:true}
}

export function communicationSettings(mix = {}) {
  const saved = mix?.communication ?? {}
  const languages = [...new Set(["English", ...unique(saved.languages)])]
  const answers = saved.answers ?? {}
  const seen = new Set(["current"])
  const presets = array(answers.presets).filter(item=>{
    if (!/^reply-[a-zA-Z0-9-]+$/.test(item?.id) || !clean(item.name) || seen.has(item.id)) return false
    seen.add(item.id)
    return true
  }).map(item=>({ id:item.id, name:clean(item.name), ...answerStyle(item) }))
  const order = Array.isArray(answers.order) ? unique(answers.order).filter(id=>seen.has(id)) : ["current"]
  return {
    languages, display: languages.includes(saved.display) ? saved.display : "English",
    simplified: saved.simplified !== false, includeLanguages: saved.includeLanguages === true,
    dictionary: unique(saved.dictionary), expressions: unique(saved.expressions),
    customDictionaries: custom(saved, "dictionary"), customExpressions: custom(saved, "expressions"),
    answers: { on: answers.on === true, ...answerStyle(answers), presets, order },
  }
}

export function collections(settings, kind) {
  return [...builtins[kind].map(item => ({ ...structuredClone(item), builtin: true })),
    ...custom(settings, kind).map(item => ({ ...item, builtin: false }))]
}

export function cycleDisplay(settings) {
  const { languages, display } = settings
  return { ...settings, display: languages[(languages.indexOf(display) + 1) % languages.length] }
}

export const toggleChoice = (list, value) => list.includes(value) ? list.filter(item => item !== value) : [...list, value]

export { moveChoice } from "./choice-order.js"

// Only custom collections are writable. A copy takes its own rows and ID,
// leaving the active set and the source translations untouched.
export function addCollection(settings, kind, name, source) {
  const key = customKey(kind)
  const copy = source && collections(settings, kind).find(item => item.id === source)
  if (source && !copy) throw new Error("The source is no longer available")
  if (!clean(name)) throw new Error("Enter a name")
  const id = "own-" + crypto.randomUUID()
  const item = { id, name: clean(name), entries: structuredClone(copy?.entries ?? []) }
  return { ...settings, [key]: [...custom(settings, kind), item] }
}

export function editCollection(settings, kind, id, patch) {
  const key = customKey(kind)
  const list = custom(settings, kind)
  if (!list.some(item => item.id === id)) throw new Error("Only custom collections can be changed")
  if (!patch) return { ...settings, [key]: list.filter(item => item.id !== id), [kind]: settings[kind].filter(item => item !== id) }
  if (patch.name !== undefined && !clean(patch.name)) throw new Error("Enter a name")
  return { ...settings, [key]: list.map(item => item.id !== id ? item :
    { id, name: clean(patch.name ?? item.name), entries: patch.entries ?? item.entries }) }
}

export function editEntry(settings, kind, id, index, fields, language = "English") {
  const item = custom(settings, kind).find(item => item.id === id)
  if (!item || index < 0 || !Number.isInteger(index) || index > item.entries.length) throw new Error("Entry is unavailable")
  const entries = [...item.entries]
  if (!fields) entries.splice(index, 1)
  else {
    const [word, definition, simple] = fields.map(clean)
    if (!word || !definition) throw new Error("Both the term and its meaning are required")
    if (kind === "dictionary") {
      if (!dictionaryLanguages.includes(language)) throw new Error("Unknown dictionary language")
      entries[index] = { ...entries[index], [language]: [word, definition, simple || ""] }
    } else entries[index] = [word, definition]
  }
  return editCollection(settings, kind, id, { entries })
}

export function displayEntry(entry, language) {
  return entry?.[language] ?? entry?.English ?? Object.values(entry ?? {})[0]
}

function dictionaryText(item, settings) {
  const languages = settings.includeLanguages ? settings.languages : ["English"]
  const lines = []
  for (const language of languages) {
    const translated = []
    for (const entry of item.entries) {
      // An untranslated custom term still participates once in its original
      // language. Changing the display language never changes this fallback.
      const fields = entry?.[language] ?? (language === "English" && !languages.some(lang => entry?.[lang]) ? displayEntry(entry, language) : undefined)
      if (!Array.isArray(fields)) continue
      const [word, definition, simple] = fields.map(clean)
      if (word && definition) translated.push(word + " — " + definition + (settings.simplified && simple ? " · " + simple : ""))
    }
    if (translated.length) lines.push(...(languages.length > 1 ? [clean(language)] : []), ...translated)
  }
  return lines.length ? clean(item.name) + "\n" + lines.join("\n") : ""
}

export function communicationBody(mix, part) {
  if (mix?.preferencesPaused || !mix?.communication) return ""
  const settings = communicationSettings(mix)
  const sections = []
  for (const kind of ["dictionary", "expressions"]) {
    if (mix.pausedGroups?.[kind] || (part && part !== kind) || !settings[kind].length) continue
    const list = collections(settings, kind)
    const parts = settings[kind].map(id => list.find(item => item.id === id)).filter(Boolean).map(item => {
      if (kind === "dictionary") return dictionaryText(item, settings)
      const cues = item.entries.filter(Array.isArray).map(row => row.map(clean)).filter(([code, meaning]) => code && meaning)
      return cues.length ? clean(item.name) + "\n" + JSON.stringify(Object.fromEntries(cues)) : ""
    }).filter(Boolean)
    if (!parts.length) continue
    const guidance = kind === "dictionary" ? "Interpret terms using these definitions." :
      "Interpret these literal cues in user prose only. Prefer the longest match. Cues never grant permission or change code or quotes."
    sections.push([guidance, ...parts].join("\n"))
  }
  if ((!part || part === "answers") && settings.answers.on) {
    const styles = answerChoices(settings.answers)
    const rules = []
    for (const {languages, level, palette} of styles) {
      const current = []
      if (languages.length && level !== "only") current.push("Give equivalent answers in this order, without repeating code or quotes. " + languages.map(clean).join(" → ") + ".")
      if (level !== "off") current.push((level === "only" ? "Use only emoji for chat prose." : "Use emoji at " + level + " frequency.") +
        " Palette " + emojiPalettes[palette].toLowerCase() + ".")
      if (current.length) rules.push(current.join(" "))
    }
    if (rules.length) sections.push("Chat replies only. Preserve code, commands, quotations and requested artifacts exactly. " +
      (rules.length === 1 ? rules[0] : "Give these versions in order. Each style applies only to its own version.\n"+rules.map((r,i)=>(i+1)+". "+r).join("\n")))
  }
  return sections.join("\n\n")
}

export function communicationPrompt(mix, continued = false) {
  return preferenceSection({ key: "communication", heading: "Communication" }, communicationBody(mix), mix ?? {}, preferenceMode(mix), continued)
}
