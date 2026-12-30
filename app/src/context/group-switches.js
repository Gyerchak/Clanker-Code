import { productionMix } from "../../tools/studio/creative.mjs"
import { answerChoices, communicationSettings } from "./communication.js"

const groups = {
  studio: ["toolWorkflows", "Studio workflows"],
  styles: ["creativeStyle", "Styles"],
  dictionary: ["dictionary", "Dictionaries"],
  expressions: ["expressions", "Expressions"],
}

// A pause belongs to the current mix. Keep the actual selections, order,
// custom entries and the user's individual strength overrides intact.
export function toggleGroup(mix, id) {
  const [key] = groups[id]
  const paused = { ...mix.pausedGroups }
  if (paused[key]) delete paused[key]
  else paused[key] = true
  return Object.keys(paused).length ? paused : undefined
}

export function groupControl(mix = {}, id) {
  if (id === "answers") {
    const { answers } = communicationSettings(mix)
    const count = answerChoices(answers).length
    const on = !!count && answers.on && !mix.preferencesPaused
    const state = !count || !answers.on ? "off" : mix.preferencesPaused ? "paused" : count
    return { id, label:"Chat answers", icon:on ? "◉" : "○", on, color:"success",
      extra:" · " + state, shortLabel:"Answers · " + state,
      click:count ? "preferences.answers.toggle" : "preferences.answers", right:"preferences.answers",
      action:count ? "Left toggle · Right presets and order" : "Choose reply languages and emoji" }
  }
  const [key, label] = groups[id]
  const communication = id === "dictionary" || id === "expressions" ? communicationSettings(mix) : undefined
  const source = communication ?? (id === "studio" ? productionMix(mix) : mix)
  const count = source[key]?.length ?? 0
  const off = !!mix.pausedGroups?.[key]
  const on = count > 0 && !off && !mix.preferencesPaused
  const status = off || !count ? "off" : mix.preferencesPaused ? "paused" : ""
  const display = id === "dictionary" && on ? " · " + communication.display : ""
  const right = "preferences." + id
  return {
    id, label, icon: on ? "◉" : "○", on, color: "success",
    extra: status ? " · " + status : display + " · " + count,
    shortLabel: label + " · " + (status || count),
    click: count || off ? right + ".toggle" : right, right,
    action: count || off ? "Left " + (off ? "on" : "off") + " · Right settings" : "Choose " + label,
    ...(id === "dictionary" ? {ctrl:"preferences.dictionary.cycle", hint:"Ctrl+click to cycle the display language"} : {}),
  }
}
