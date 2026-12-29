import { warnIfExcluded } from "../context/provideralerts.js"
import { readAuthFile } from "../context/auth"
import { config, saveConfig } from "../context/config"
import { customProviderId, fallbackModels, providerEndpoint, validProviderId } from "../context/customprovider"
import { HARNESSES } from "../context/harnesses"
import { providers, refreshProviders, saveKey } from "../context/providers"
import { dialog, DialogConfirm, DialogPrompt, DialogSelect } from "../ui/dialog"
import { toast } from "../ui/toast"

const protocols = [
  { title: "OpenAI Chat Completions", value: "chat", description: "/v1/chat/completions · LM Studio and compatible servers" },
  { title: "OpenAI Responses", value: "responses", description: "/v1/responses" },
  { title: "Anthropic Messages", value: "anthropic", description: "/v1/messages" },
  { title: "Google Gemini API", value: "gemini", description: "/v1beta/models · AI Studio and Gemini-compatible endpoints" },
]

function chooseProtocol(current, select) {
  dialog.replace(() => <DialogSelect title="API format" options={protocols} current={current} onSelect={option => select(option.value)} />)
}

function enterKey(endpoint, save) {
  if (!endpoint.allowKey) {
    return dialog.replace(() => <DialogConfirm title="Connect without a key?"
      message={endpoint.baseURL + " uses unencrypted HTTP. Use HTTPS to send a key."} onConfirm={() => save("")} />)
  }
  dialog.replace(() => <DialogPrompt secret title={"API key for " + endpoint.name}
    placeholder="Paste key or leave blank for no key" onConfirm={value => {
      const key = value.trim()
      if (/[^!-~]/.test(key)) return toast.error("Paste a single API key without spaces.")
      save(key)
    }} />)
}

function promptModels(id, entry) {
  dialog.replace(() => <DialogPrompt title={"Fallback model IDs · " + entry.name}
    placeholder="e.g. qwen3:7b, vendor/model" value={entry.models?.join(", ")} onConfirm={value => {
      let models
      if (warnIfExcluded(value)) return
      try { models = fallbackModels(value) } catch (error) { return toast.error(error) }
      persist(id, { ...entry, models }, undefined, false)
    }} />)
}

function persist(id, entry, key, suggestFallback = true) {
  if (entry && warnIfExcluded(id,entry.name,entry.baseURL)) return
  if (key !== undefined) {
    try { saveKey(id, key || undefined) } catch { return toast.error("Could not update the provider key store.") }
  }
  const next = { ...config.providers }
  if (entry) next[id] = entry
  else delete next[id]
  config.providers = next
  saveConfig()
  dialog.clear()
  if (!entry) toast.show({ variant: "success", message: "Provider removed" })
  else toast.show({ variant: "info", message: "Loading models from " + entry.name })
  void refreshProviders({ discover: false }).then(() => {
    if (!entry || config.providers[id] !== entry) return
    const status = providers.statuses?.[id] ?? "disconnected"
    const count = providers.list.find(provider => provider.id === id)?.models.length ?? 0
    const ok = count && ["connected", "configured"].includes(status)
    toast.show({ variant: ok ? "success" : "warning", message: `${entry.name} · ${status} · ${count} models` })
    if (!count && !entry.models?.length && suggestFallback && !dialog.open && !["key rejected", "access denied"].includes(status))
      promptModels(id, entry)
  }).catch(() => toast.error("Could not refresh models. Retry from /connect."))
}

export function openProviderSetup(id) {
  const harnesses = HARNESSES.map(harness => harness.id)
  if (id === undefined) {
    return dialog.replace(() => <DialogPrompt title="Server URL" placeholder="http://localhost:1234/v1"
      onConfirm={value => {
        let endpoint
        if (warnIfExcluded(value)) return
        try { endpoint = providerEndpoint(value) } catch (error) { return toast.error(error) }
        const { baseURL, name } = endpoint
        chooseProtocol(endpoint.protocol, protocol => enterKey(endpoint, key => {
          const taken = [...harnesses, ...Object.keys(config.providers ?? {}), ...Object.keys(readAuthFile())]
          persist(customProviderId(baseURL, taken), { name, baseURL, protocol, models: [], custom: true }, key)
        }))
      }} />)
  }
  const entry = config.providers?.[id]
  if (!validProviderId(id, harnesses) || !entry?.custom) return toast.error("Unknown custom provider.")
  // This route always keeps its original destination. Add a new server to change the URL.
  let endpoint
  try { endpoint = providerEndpoint(entry.baseURL) } catch { return toast.error("Invalid provider URL. Check your provider settings.") }
  dialog.replace(() => <DialogSelect title={entry.name} options={[
    { title: "Reload models", value: "load", description: entry.baseURL },
    { title: "API format", value: "protocol", description: protocols.find(item => item.value === entry.protocol)?.title },
    ...(endpoint.allowKey ? [{ title: "Replace or clear API key", value: "key" }] : []),
    { title: "Fallback model IDs", value: "models", description: entry.models?.join(", ") || "Use when discovery is unavailable" },
    { title: "Rename", value: "name" },
    { title: "Remove provider", value: "remove" },
  ]} onSelect={({ value }) => {
    if (value === "load") return persist(id, entry)
    if (value === "protocol") return chooseProtocol(entry.protocol, protocol => persist(id, { ...entry, protocol }))
    if (value === "key") return enterKey(endpoint, key => persist(id, entry, key))
    if (value === "models") return promptModels(id, entry)
    if (value === "name") return dialog.replace(() => <DialogPrompt title="Provider name" value={entry.name}
      onConfirm={name => persist(id, { ...entry, name: name.trim() || endpoint.name })} />)
    if (value === "remove") dialog.replace(() => <DialogConfirm title="Remove provider?"
      message={"Remove " + entry.baseURL + " and its saved key?"} onConfirm={() => persist(id, undefined, "")} />)
  }} />)
}
