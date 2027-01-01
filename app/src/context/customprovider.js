import { CLANKER_ENGINE, LEGACY_ENGINE } from "./identity.js"
import { allowedProvider, eligibleEndpoint, excludedModel } from "./modelpolicy.js"
const reserved = new Set([
  CLANKER_ENGINE, LEGACY_ENGINE, "anthropic", "claude", "openai", "google", "gemini", "deepseek", "opencode-go", "opencode-zen",
  "ollama", "ollama-local", "ollama-cloud", "codex", "dsh", "opencode", "prototype",
  ...Object.getOwnPropertyNames(Object.prototype),
])

export function validProviderId(id, taken = []) {
  return typeof id === "string" && /^[a-z][a-z0-9-]{0,62}$/.test(id) && allowedProvider(id) && !reserved.has(id) && !taken.includes(id)
}

export function customProviderId(baseURL, taken) {
  if (!eligibleEndpoint(baseURL) || excludedModel(new URL(baseURL).hostname)) throw new Error("Provider excluded")
  const host = new URL(baseURL).host.replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-|-$/g, "")
  const base = "custom-" + (host && !excludedModel(host) ? host : "server")
  let id = base
  for (let i = 2; !validProviderId(id, taken); i++) id = base + "-" + i
  return id
}

export function providerEndpoint(input) {
  const raw = input.trim()
  if (!/^https?:\/\/[^/]/i.test(raw) || /[\s\\?#@]/.test(raw) || !URL.canParse(raw))
    throw new Error("Enter an HTTP or HTTPS base URL without credentials, query or fragment.")
  const url = new URL(raw)
  if (!eligibleEndpoint(raw) || excludedModel(url.hostname)) throw new Error("This provider is excluded from Clanker-Code.")
  const path = url.pathname.replace(/\/+$/, "")
  const googleOpenAI = path.match(/(\/v1(?:beta)?\/openai)(?:\/(chat\/completions|responses|models))?$/)
  const geminiNative = !googleOpenAI && (path.match(/\/v1beta(?:\/models)?$/) || (url.hostname === "generativelanguage.googleapis.com" && !path))
  let root = path
  let protocol = "chat"
  if (googleOpenAI) {
    root = path.slice(0, googleOpenAI.index) + googleOpenAI[1]
    protocol = googleOpenAI[2] === "responses" ? "responses" : "chat"
  } else if (geminiNative) {
    root = Array.isArray(geminiNative) ? path.slice(0, geminiNative.index) : ""
    protocol = "gemini"
  } else {
    const suffix = path.match(/\/v1(?:\/(chat\/completions|responses|messages|models))?$/)
    root = suffix ? path.slice(0, suffix.index) : path
    protocol = suffix?.[1] === "messages" ? "anthropic" : suffix?.[1] === "responses" ? "responses" : "chat"
  }
  const allowKey = url.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  return { baseURL: url.origin + root, name: url.host, protocol, allowKey }
}

export function fallbackModels(input) {
  const ids = input.split(",").map(id => id.trim()).filter(Boolean)
  if (ids.some(id => /[\s\x00-\x1f\x7f]/.test(id) || id.startsWith("/") || id.includes("://")))
    throw new Error("Enter model IDs separated by commas, without spaces or URLs.")
  if (ids.some(id => excludedModel(id))) throw new Error("Remove excluded models from this list.")
  return [...new Set(ids)]
}
