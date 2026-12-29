import { defaultBrief } from "../../tools/studio/brief.mjs"

const quietReview = {on: false, auto: false, guidance: false, agent: false}
const lightReview = {on: true, auto: true, guidance: true, agent: false, level: "light", enabled: ["code", "evidence"]}
const presetSidebar = antiSlop => ({antiSlop, memoryLearn: false, testingPreferences: {}})

export const onboardingSetups = [
  {id: "preset-clean", name: "Minimal", folder: "Presets",
    mix: {sidebar: presetSidebar(quietReview)}},
  {id: "preset-coding", name: "Coding", folder: "Presets",
    mix: {preferences: ["language-order", "delivery-quality"], preferenceIntensity: "possible", sidebar: presetSidebar(lightReview),
      creative:{enabled:false,negativePrompts:"always",imageMatch:"strict",videoMatch:"strict"}}},
  {id: "preset-investigation", name: "Investigation", folder: "Presets",
    mix: {logic: ["systematic"], preferences: ["reproducible-work"], preferenceIntensity: "possible",
      sidebar: presetSidebar({...lightReview, enabled: ["evidence"]})}},
]

export function freshProfileDefaults() {
  return {
    followBrief: {...defaultBrief}, patchHistory: false,
    optionalGuidance: false, preferTools: false, installTools: false, downloads: false,
    memoryUse: false, memoryLearn: false, subagents: false, planning: false,
    chatByDefault: false, autoModel: false, autoModesEnabled: false, autoSetupsEnabled: false,
    autoResume: false, autoLimitReset: false, fableFallback: {enabled: false}, testingPreferences: {},
    rea: {enabled: false}, reaAnimation: {enabled: false}, antiSlop: {...quietReview},
  }
}
