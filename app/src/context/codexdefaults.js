// codex-acp reads CODEX_CONFIG once at startup and forwards these settings
// to thread/start and thread/resume. It sets reasoning summary per turn,
// and Codex deprecated personality styles. Neither belongs in this picker.
export const codexDefaults = [
  {
    key: "model_verbosity",
    title: "Response verbosity",
    description: "How detailed replies should be on supported models",
    options: [
      { value: "low", name: "Low" },
      { value: "medium", name: "Medium" },
      { value: "high", name: "High" },
    ],
  },
]

// Leave the inherited environment alone when there is nothing to override.
// Never pass arbitrary saved settings through to the native harness.
export function codexLaunchConfig(inherited, settings, contextWindow) {
  const overrides = {}
  for (const { key, options } of codexDefaults) {
    const value = settings?.[key]
    if (options.some(option => option.value === value)) overrides[key] = value
  }
  if (contextWindow !== undefined) overrides.model_context_window = contextWindow
  if (!Object.keys(overrides).length) return

  let native
  try {
    native = JSON.parse(inherited || "{}")
  } catch {
    throw new Error("Cannot read CODEX_CONFIG. Expected a JSON object.")
  }
  if (!native || typeof native !== "object" || Array.isArray(native)) throw new Error("CODEX_CONFIG must be a JSON object.")
  return JSON.stringify({ ...native, ...overrides })
}
