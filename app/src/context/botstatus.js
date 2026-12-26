// Session controls and the web client use the same local service state.
import { createSignal } from "solid-js"

export const [liveBots, setLiveBots] = createSignal({})
export const botOn = mode => Boolean(liveBots()[mode])

export function botControl(mode) {
  const discord = mode === "discord"
  const id = discord ? "discord" : "companion"
  const on = botOn(mode)
  const name = discord ? "Discord Bot" : "App companion"
  return {
    id, icon: on ? "◉" : "○", on, color: "success",
    label: name + (on ? " on" : " off"), shortLabel: name,
    click: id + ".toggle", right: id + ".settings",
    action: (on ? "Stop" : "Review and start") + " · Right settings",
  }
}
