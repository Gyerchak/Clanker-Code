import { config, configRevision, saveConfig } from "./config"
import { saveSidebarChoice, sidebarChoice } from "./setupchoices.js"
import { active, tabs } from "./tabs"
import { readWorkflows, workflowRoots } from "../../tools/catalog.mjs"

function enabled(sessionId, workerMix) {
  configRevision()
  return (workerMix?.sidebar?.patchHistory ?? sidebarChoice(config, sessionId, "patchHistory")) === true
}

export function patchHistoryControl(store) {
  const on = enabled(store?.sessionID)
  return {
    id: "patch-history", label: "Patch history", on, icon: on ? "◉" : "○",
    click: "patch-history.toggle", action: "Check past fixes for recurring bugs",
  }
}

export const patchHistoryCommand = {
  name: "patch-history.toggle", title: "Toggle Patch history", category: "Agent", slashName: "patch-history",
  run() {
    const id = active().store.sessionID
    saveSidebarChoice(config, id, "patchHistory", !enabled(id))
    saveConfig()
    for (const tab of tabs()) tab.refreshProfile()
  },
}

export function patchHistoryInstructions(sessionId, workerMix) {
  if (!enabled(sessionId, workerMix)) return
  // Resolve only the shipped skill, even if a workspace has a card with the same name.
  const [skill] = readWorkflows(workflowRoots(undefined, {}), ["patch-history"])
  return skill?.body
}
