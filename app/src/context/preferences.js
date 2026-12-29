import { builtInChoice } from "./identity.js"
import { config, configRevision } from "./config"
import { memoryEnabled } from "./conversations"
import { preferenceMode, preferenceModes } from "../../tools/preference-modes.mjs"
export { preferenceMode, preferenceModes }

const available = (id) => builtInChoice(config.plugin_enabled,"clanker-" + id) !== false

export function preferenceControl(s) {
  configRevision()
  const shared = config.agentMixFile && config.agentMixFile !== "prompt"
  const mix = (!shared && config.sessionAgentMix?.[s?.sessionID]) || config.agentMix
  const on = !mix?.preferencesPaused
  const mode = preferenceMode(mix)
  const label = on ? mode.title : "off"
  return {
    id: "preferences", available: available("agents"), icon: on ? "◉" : "○", on, color: "success",
    label: "Preferences · " + label, extra: shared ? " · shared" : "",
    shortLabel: on && mode.id === "always-strict" ? "Prefs · Always (strict)" : "Prefs " + label,
    click: "preferences.toggle", right: "preferences.settings", ctrl: "preferences.list",
    action: on ? "Left off · Right settings" : "Left on · Right settings",
    hint: "Right-click for when to apply, individual rules and context. Ctrl+click to select cards.",
  }
}

export function memoryControl(s) {
  const on = memoryEnabled(s?.sessionID)
  return {
    id: "memory", available: available("memory"), icon: on ? "◉" : "○", on, color: "success",
    label: "Memory · " + (on ? "on" : config.memoryUse === false ? "off globally" : "paused"),
    action: !s?.sessionID || config.memoryUse === false ? "Right click for notes"
      : on ? "Left pause · Right notes" : "Left on · Right notes",
    click: "memory.toggle", right: "memory.list", hint: "right click for notes",
  }
}

export function studioControl(s) {
  configRevision()
  const shared = config.agentMixFile && config.agentMixFile !== "prompt"
  const mix = (!shared && config.sessionAgentMix?.[s?.sessionID]) || config.agentMix
  const count = mix?.toolWorkflows?.length || 0
  return {
    id: "studio", available: available("agents"), icon: "◇", on: count > 0 && !mix?.preferencesPaused, color: "primary",
    label: "Studio workflows", extra: mix?.preferencesPaused ? " · paused" : count ? " · " + count : "",
    action: "Left workflows · Right styles", hint: "right click for styles", click: "preferences.studio", right: "preferences.styles",
  }
}
