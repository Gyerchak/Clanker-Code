import { config, configRevision, saveConfig } from "./config"
import { tabs } from "./tabs"
import { sidebarChoice, saveSidebarChoice } from "./setupchoices.js"
import { briefSettings } from "../../tools/studio/brief.mjs"

export function briefFor(store) {
  configRevision()
  return sidebarChoice(config,store?.sessionID,"followBrief")
}

export function changeBrief(tab,patch) {
  const next=briefSettings({...briefFor(tab.store),...patch})
  saveSidebarChoice(config,tab.store.sessionID,"followBrief",next)
  saveConfig()
  // A Live change can affect several tabs. Setup overrides remain local.
  for(const session of tabs())session.refreshProfile()
  return next
}
