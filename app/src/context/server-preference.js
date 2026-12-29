export function preferenceMix(config, sessionId) {
  const shared = config.agentMixFile && config.agentMixFile !== "prompt"
  return (!shared && config.sessionAgentMix?.[sessionId]) || config.agentMix
}

const validMode = mode => mode === "terminal" || mode === "background" || mode === "off"

export function serverModeChoice(config, sessionId) {
  const modes = config.previewServerModes
  const shared = config.agentMixFile && config.agentMixFile !== "prompt"
  const sessionMode = !shared && sessionId ? modes?.sessions?.[sessionId] : undefined
  if (validMode(sessionMode)) return sessionMode
  return validMode(modes?.default) ? modes.default : "background"
}

export function serverMode(config, sessionId) {
  return preferenceMix(config, sessionId)?.preferencesPaused ? "off" : serverModeChoice(config, sessionId)
}
