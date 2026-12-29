// The model list names planning profiles from the pinned rea-video catalog.
// Choosing a profile never invokes a provider.
export const planningProfiles = [
  "seedance-2.5",
  "seedance-2.5-flash",
  "seedance-2.0",
  "kling-4.0",
  "kling-4.0-flash",
  "kling-3.0",
  "kling-o3",
  "veo-3.1",
  "grok-imagine-video-1.5",
  "grok-imagine-video-1.5-lite",
  "gemini-omni-flash",
  "vidu-q3",
  "vidu-q4-preview",
  "pixverse-v6",
  "minimax-h3",
  "minimax-h3-max",
  "pika-h3-flex",
  "heygen-video-1",
  "utopai-x",
  "p-video-2-pro",
  "hailuo-2.3",
  "wan-3.0",
  "happyhorse-1.0",
  "wan-2.2",
  "wan-vace",
  "ltx-2.5",
  "hunyuanvideo-1.5",
  "skyreels-v4",
  "runway-gen-4.5",
  "luma-ray3.2",
  "flux-3-video",
  "flux-3-video-max"
]

const language = [["en", "English"], ["zh", "Chinese"]]
const readLanguages = [["zh", "Chinese and English"], ["en", "English"], ["ja", "Japanese"], ["ko", "Korean"]]
const spokenLanguages = [["auto", "Automatic"], ["bn", "Bengali"], ["es", "Spanish"]]
export const mediaGroups = [
  ["shots", "Cuts and transitions", "Shot length, hard cuts and dissolves"],
  ["output", "Report and frames", "Language, planning profile, timeline, frame sheets and previews"],
  ["sound", "Text and audio", "Local OCR, transcription, speakers and separated tracks"],
]

export const mediaFields = [
  {group:"shots", key:"minShotSeconds", title:"Minimum shot length", hint:"0.1–10 seconds · applies to timing and breakdown", initial:0.35, min:0.1, max:10},
  {group:"shots", key:"cutThreshold", title:"Cut threshold", hint:"0.05–1 · lower values detect smaller changes", initial:0.30, min:0.05, max:1},
  {group:"shots", key:"dissolve", title:"Dissolves", hint:"Include gradual transitions in the shot detector", initial:true},
  {group:"output", key:"lang", title:"Report language", hint:"Language of the local report", initial:"en", choices:language},
  {group:"output", key:"engine", title:"Planning profile", hint:"Local planning constraints only. No generation or uploads.", initial:"minimax-h3", choices:planningProfiles.map(id=>[id,id])},
  {group:"output", key:"packaging", title:"Editing timeline", hint:"Overlays, stickers and sound cues. OCR adds subtitle timing.", initial:true},
  {group:"output", key:"moments", title:"Highlight candidates", hint:"Estimate moments for manual review", initial:false},
  {group:"output", key:"tiles", title:"Frame sheet", hint:"Save sampled frames in tiles.jpg", initial:false},
  {group:"output", key:"tileEvery", title:"Sampling interval", hint:"0.25–60 seconds between frames", initial:0.5, min:0.25, max:60},
  {group:"output", key:"tileMax", title:"Maximum samples", hint:"1–48 frames per sheet", initial:48, min:1, max:48, integer:true},
  {group:"output", key:"tileGrid", title:"Frame grid", hint:"Add coordinate guides to the sheet", initial:false},
  {group:"output", key:"previewTimes", title:"Preview timestamps", hint:"Up to 12 times in seconds, separated by commas. Blank clears.", initial:[]},
  {group:"sound", key:"ocr", title:"Read text in frames", hint:"Local OCR. With the editing timeline, export recognized subtitles.", initial:false},
  {group:"sound", key:"ocrLang", title:"Text language", hint:"Choose the recognizer for on-screen text", initial:"zh", choices:readLanguages},
  {group:"sound", key:"asr", title:"Transcribe speech", hint:"Write timed dialogue locally when speech is present", initial:false},
  {group:"sound", key:"asrLang", title:"Speech language", hint:"Auto covers Chinese, English, Japanese, Korean and Cantonese", initial:"auto", choices:spokenLanguages},
  {group:"sound", key:"speakers", title:"Separate speakers", hint:"Estimate who speaks when using local models", initial:false},
  {group:"sound", key:"stems", title:"Separate audio tracks", hint:"Export local vocal and backing tracks for up to five minutes", initial:false},
]

export function parseMediaValue(field, raw) {
  const value = raw.trim()
  if (field.key === "previewTimes") {
    if (!value) return []
    const tokens = value.split(",").map(s=>s.trim())
    if (tokens.some(s=>!s)) throw Error("Enter comma-separated times in seconds.")
    return tokens.map(Number)
  }
  if (typeof field.initial === "boolean") {
    if (value === "true" || value === "false") return value === "true"
    throw Error(field.title+" expects true or false.")
  }
  return typeof field.initial === "number" ? Number(value) : value
}

export function mediaOptions(options = {}) {
  const values = {}
  for (const field of mediaFields) {
    const {key,initial,choices} = field
    const v = Object.hasOwn(options,key) && options[key] !== undefined ? options[key] : initial
    const valid = choices ? choices.some(([id])=>id===v)
      : key === "previewTimes" ? Array.isArray(v) && v.length <= 12 && v.every(t=>Number.isFinite(t) && t >= 0 && t < 1800)
      : typeof initial === "boolean" ? typeof v === "boolean"
      : Number.isFinite(v) && v >= field.min && v <= field.max && (!field.integer || Number.isInteger(v))
    if (!valid) throw Error("Invalid " + field.title.toLowerCase() + ". " + field.hint)
    values[key] = Array.isArray(v) ? [...v] : v
  }
  return values
}

// User choices in the app are independent of the standalone API defaults.
// Keep old and malformed profiles readable and pass only recognized keys.
export const localFeatures = ["dissolve","packaging","moments","tiles","ocr","asr","speakers","stems"]
export function savedMediaOptions(saved = {}) {
  const result = mediaOptions()
  for (const key of localFeatures) result[key] = true
  for (const {key} of mediaFields) {
    if (!Object.hasOwn(saved ?? {},key)) continue
    try { result[key] = mediaOptions({[key]:saved[key]})[key] }
    catch { /* Leave an invalid field at its conservative standalone default. */ result[key] = mediaOptions()[key] }
  }
  return result
}

export function mediaCliOptions(args) {
  const flags = new Map(mediaFields.map(field => ["--"+field.key.replace(/[A-Z]/g,c=>"-"+c.toLowerCase()),field]))
  const options = {}
  for (let i=0;i<args.length;i+=2) {
    const flag = args[i], value = args[i+1]
    if (flag === "--timeout-ms") {
      const ms = Number(value)
      if (Object.hasOwn(options,"timeoutMs") || !Number.isSafeInteger(ms) || ms < 1 || ms > 600000)
        throw Error("Use one timeout in milliseconds up to 600000.")
      options.timeoutMs = ms
      continue
    }
    const field = flags.get(flag)
    if (!field || value === undefined || Object.hasOwn(options,field.key))
      throw Error("Unknown, incomplete or duplicate REA-Media option.")
    options[field.key] = parseMediaValue(field,value)
  }
  return {...mediaOptions(options),timeoutMs:options.timeoutMs}
}
