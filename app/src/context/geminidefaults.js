import { providerModel } from "./identity.js"

// Gemini-specific defaults, thinking configuration and JSON Schema helpers.
// No runtime dependencies, so proxy, transport, variants, UI and offline tests
// can all share the same validation and mapping rules.

export const GEMINI_BASE_URL = "https://generativelanguage.googleapis.com"

export const geminiDefaults = [
  {
    key: "thinking_summary",
    title: "Thinking summaries",
    description: "Show Gemini thought summaries when thinking is active",
    options: [
      { value: "on", name: "On" },
      { value: "off", name: "Off" },
    ],
  },
  {
    key: "google_search",
    title: "Google Search grounding",
    description: "Allow Gemini to ground answers with live Google Search (native API)",
    options: [
      { value: "off", name: "Off" },
      { value: "on", name: "On" },
    ],
  },
  {
    key: "media_resolution",
    title: "Media resolution",
    description: "Image and PDF tokenization detail for Gemini requests",
    options: [
      { value: "low", name: "Low" },
      { value: "medium", name: "Medium" },
      { value: "high", name: "High" },
      { value: "ultra_high", name: "Ultra high" },
    ],
  },
  {
    key: "max_output_tokens",
    title: "Max output tokens",
    description: "Output limit for Gemini turns (includes thinking tokens)",
    options: [
      { value: "8192", name: "8K" },
      { value: "16384", name: "16K" },
      { value: "32768", name: "32K" },
      { value: "65536", name: "64K" },
    ],
  },
  {
    key: "temperature",
    title: "Temperature",
    description: "Sampling temperature (1.0 is recommended for Gemini 3)",
    options: [
      { value: "1.0", name: "1.0 (Gemini 3 recommended)" },
      { value: "0.7", name: "0.7" },
      { value: "0.2", name: "0.2" },
      { value: "0.0", name: "0.0 (deterministic)" },
    ],
  },
  {
    key: "safety_threshold",
    title: "Safety filter threshold",
    description: "Content filter threshold for native Gemini requests",
    options: [
      { value: "block_medium_and_above", name: "Medium and above" },
      { value: "block_only_high", name: "Only high" },
      { value: "block_none", name: "Off (block none)" },
    ],
  },
]

const MEDIA_RESOLUTION = {
  low: "MEDIA_RESOLUTION_LOW",
  medium: "MEDIA_RESOLUTION_MEDIUM",
  high: "MEDIA_RESOLUTION_HIGH",
  ultra_high: "MEDIA_RESOLUTION_ULTRA_HIGH",
}

const SAFETY_THRESHOLD = {
  block_medium_and_above: "BLOCK_MEDIUM_AND_ABOVE",
  block_only_high: "BLOCK_ONLY_HIGH",
  block_none: "BLOCK_NONE",
}

const SAFETY_CATEGORIES = [
  "HARM_CATEGORY_HARASSMENT",
  "HARM_CATEGORY_HATE_SPEECH",
  "HARM_CATEGORY_SEXUALLY_EXPLICIT",
  "HARM_CATEGORY_DANGEROUS_CONTENT",
]

export function resolveGeminiSettings(settings) {
  const out = {}
  if (!settings || typeof settings !== "object") return out
  for (const { key, options } of geminiDefaults) {
    const value = settings[key]
    if (typeof value === "string" && options.some(option => option.value === value)) out[key] = value
  }
  return out
}

export function geminiModelName(value) {
  if (typeof value !== "string") return ""
  const clean = providerModel(value).split("#", 1)[0].trim()
  const parts = clean.split("/")
  return (parts.at(-1) ?? "").replace(/^models\//i, "").toLowerCase()
}

export function isGeminiModel(value) {
  if (typeof value !== "string" || !value) return false
  const clean = providerModel(value).split("#", 1)[0].toLowerCase()
  if (/^(?:opencode\/)?google\//.test(clean)) return true
  return /(?:^|\/)gemini(?:[-.]|$)/.test(clean)
}

export function isGemini3(value) {
  return /^gemini-(?:[3-9]|\d{2,})(?:\.|-|$)/.test(geminiModelName(value))
}

export function isGemini25(value) {
  return /^gemini-2\.5(?:-|$)/.test(geminiModelName(value))
}

export function isGeminiFlash(value) {
  return /flash/.test(geminiModelName(value))
}

/** Reasoning effort levels supported by a Gemini model when models.dev has no entry. */
export function geminiVariantLevels(value) {
  const name = geminiModelName(value)
  if (!/^gemini-/.test(name)) return []
  if (isGemini3(name)) return isGeminiFlash(name) ? ["minimal", "low", "medium", "high"] : ["low", "medium", "high"]
  if (isGemini25(name)) return isGeminiFlash(name) ? ["none", "low", "medium", "high"] : ["low", "medium", "high", "max"]
  if (/^gemini-1\.|^gemini-2\.0-(?:flash|pro)(?!.*thinking)/.test(name)) return []
  return ["low", "medium", "high"]
}

const THINKING_LEVEL = {
  minimal: "MINIMAL",
  low: "LOW",
  medium: "MEDIUM",
  high: "HIGH",
  max: "HIGH",
}

const THINKING_BUDGET = {
  low: 2048,
  medium: 8192,
  high: 16384,
  max: 24576,
}

/** Native Gemini `generationConfig.thinkingConfig` from a chosen variant and saved defaults. */
export function geminiThinkingConfig(value, variant, settings) {
  const resolved = resolveGeminiSettings(settings)
  const wantSummary = resolved.thinking_summary === "off" ? false : resolved.thinking_summary === "on" ? true : undefined
  if (!variant) {
    return wantSummary === undefined ? undefined : { includeThoughts: wantSummary }
  }
  const includeThoughts = wantSummary ?? true
  if (isGemini3(value)) {
    const level = variant === "none"
      ? (isGeminiFlash(value) ? "MINIMAL" : "LOW")
      : (THINKING_LEVEL[variant] ?? "HIGH")
    return { thinkingLevel: level, includeThoughts }
  }
  if (variant === "none") {
    const budget = isGeminiFlash(value) ? 0 : 128
    return budget === 0 ? { thinkingBudget: 0 } : { thinkingBudget: budget, includeThoughts }
  }
  const budget = THINKING_BUDGET[variant] ?? 8192
  return { thinkingBudget: budget, includeThoughts }
}

/** Default 32K output limit for Gemini turns so thinking tokens do not truncate replies at 8K. */
export function geminiMaxOutputTokens(value, requested = 8192, settings) {
  if (!isGeminiModel(value)) return requested
  const resolved = resolveGeminiSettings(settings)
  if (resolved.max_output_tokens) return Number(resolved.max_output_tokens)
  return Math.max(requested || 0, 32_768)
}

export function geminiMediaResolution(settings) {
  return MEDIA_RESOLUTION[resolveGeminiSettings(settings).media_resolution]
}

export function geminiTemperature(settings) {
  const value = resolveGeminiSettings(settings).temperature
  return value === undefined ? undefined : Number(value)
}

export function geminiSafetySettings(settings) {
  const threshold = SAFETY_THRESHOLD[resolveGeminiSettings(settings).safety_threshold]
  if (!threshold) return undefined
  return SAFETY_CATEGORIES.map(category => ({ category, threshold }))
}

export function geminiGoogleSearchEnabled(settings) {
  return resolveGeminiSettings(settings).google_search === "on"
}

/** Google's OpenAI-compatible endpoint already includes `/v1beta/openai` in its base path. */
export function isGoogleOpenAICompat(baseURL) {
  if (typeof baseURL !== "string" || !baseURL) return false
  try {
    const url = new URL(baseURL)
    return /\/v1(?:beta)?\/openai\/?$/i.test(url.pathname)
  } catch {
    return false
  }
}

export function openAIPath(baseURL, suffix) {
  const clean = suffix.startsWith("/") ? suffix : "/" + suffix
  if (isGoogleOpenAICompat(baseURL)) return clean
  return "/v1" + clean
}

export function geminiAuthHeaders(apiKey) {
  if (!apiKey) return {}
  // Google OAuth access tokens start with ya29.; AI Studio API keys use x-goog-api-key.
  return apiKey.startsWith("ya29.") ? { authorization: `Bearer ${apiKey}` } : { "x-goog-api-key": apiKey }
}

const UNSUPPORTED_SCHEMA_KEYS = new Set([
  "$schema", "$id", "$comment", "$defs", "definitions", "additionalProperties",
  "propertyNames", "examples", "default", "title", "exclusiveMinimum", "exclusiveMaximum",
  "patternProperties", "unevaluatedProperties", "contentEncoding", "contentMediaType",
])

/** Strip keywords rejected by Gemini's functionDeclarations JSON Schema subset. */
export function sanitizeGeminiSchema(schema, defs, seen = new Set()) {
  if (!schema || typeof schema !== "object") return { type: "object", properties: {} }
  const rootDefs = defs ?? schema.$defs ?? schema.definitions
  if (typeof schema.$ref === "string" && rootDefs) {
    const name = schema.$ref.replace(/^#\/(?:\$defs|definitions)\//, "")
    if (name && Object.hasOwn(rootDefs, name) && !seen.has(name)) {
      const nextSeen = new Set(seen)
      nextSeen.add(name)
      return sanitizeGeminiSchema(rootDefs[name], rootDefs, nextSeen)
    }
    return { type: "object" }
  }
  // Unwrap nullable unions such as anyOf: [{ type: "string" }, { type: "null" }].
  for (const unionKey of ["anyOf", "oneOf"]) {
    if (Array.isArray(schema[unionKey])) {
      const nonNull = schema[unionKey].filter(branch => branch && branch.type !== "null")
      const hasNull = nonNull.length < schema[unionKey].length
      if (hasNull && nonNull.length === 1) {
        const inner = sanitizeGeminiSchema(nonNull[0], rootDefs, seen)
        if (schema.description && !inner.description) inner.description = schema.description
        return { ...inner, nullable: true }
      }
    }
  }
  const out = {}
  for (const [key, value] of Object.entries(schema)) {
    if (UNSUPPORTED_SCHEMA_KEYS.has(key) || value === undefined) continue
    if (key === "const") {
      out.enum = [value]
      if (!out.type && typeof value === "string") out.type = "string"
      else if (!out.type && typeof value === "number") out.type = "number"
      else if (!out.type && typeof value === "boolean") out.type = "boolean"
      continue
    }
    if (key === "type" && Array.isArray(value)) {
      const nonNull = value.filter(t => t !== "null")
      if (nonNull.length) out.type = nonNull[0]
      if (nonNull.length < value.length) out.nullable = true
      continue
    }
    if (key === "properties" && value && typeof value === "object" && !Array.isArray(value)) {
      out.properties = Object.fromEntries(
        Object.entries(value).map(([prop, child]) => [prop, sanitizeGeminiSchema(child, rootDefs, seen)]),
      )
      continue
    }
    if (key === "items" && value && typeof value === "object") {
      out.items = Array.isArray(value)
        ? sanitizeGeminiSchema(value[0], rootDefs, seen)
        : sanitizeGeminiSchema(value, rootDefs, seen)
      continue
    }
    if ((key === "anyOf" || key === "oneOf") && Array.isArray(value)) {
      const cleaned = value.filter(branch => branch && branch.type !== "null").map(branch => sanitizeGeminiSchema(branch, rootDefs, seen))
      if (cleaned.length === 1) Object.assign(out, cleaned[0])
      else if (cleaned.length > 1) out.anyOf = cleaned
      if (cleaned.length < value.length) out.nullable = true
      continue
    }
    out[key] = value
  }
  if (Array.isArray(out.required)) {
    if (out.properties) out.required = out.required.filter(name => Object.hasOwn(out.properties, name))
    if (!out.required.length) delete out.required
  }
  return out
}
