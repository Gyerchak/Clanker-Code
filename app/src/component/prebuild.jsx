import { dialog, DialogSelect } from "../ui/dialog"
import { toast } from "../ui/toast"
import { active } from "../context/tabs"
import { config } from "../context/config"
import { boxDir, ownSettings, resetCurrentSettings, restartBox } from "../context/box"
import { isRemoteLinkInput } from "../context/filelinks.js"

const product = boxDir ? "Clanker-Code Box" : "Clanker-Code"

export function resetRows() {
  return [
    {value:"settings.reset", title:"Reset options…", description:"Restore the starter profile and options"},
    {value:"settings.factory", title:"Factory reset " + product + "…", description:boxDir ? "All settings in this box only" : "All settings for this user only"},
  ]
}

/** Both pickers and local web use the same confirmation, with Cancel selected first. */
export function confirmReset(value, onApplied, newChat = false) {
  const factory = value === "settings.factory"
  if (!factory && value !== "settings.reset") return false
  if (isRemoteLinkInput()) return true
  const tab = active()
  const id = !newChat && (config.agentMixFile ?? "prompt") === "prompt" && tab?.store.sessionID
  const shared = boxDir && !ownSettings()
  const title = factory ? "Factory reset " + product : "Reset options"
  dialog.push(() => <DialogSelect localOnly profilePicker filter={false} title={title + "?"}
    options={[
      {title:"Cancel", value:"cancel", description:"Keep current settings"},
      ...(!factory && id ? [{title:"Reset this conversation", value:"session", description:"Clear its working profile only"}] : []),
      {title:factory ? title : "Reset starter defaults", value:"defaults",
        description:factory ? "Restore every setting to its initial value" : "Starter switches and profile for new chats"},
    ]}
    footer={<text>{shared ? "This box will restart with private settings. " : boxDir ? "Only this box changes. " : "Main settings change. Boxes sharing them inherit the changes. "}
      Settings are backed up first. Accounts, chats and files stay.</text>}
    onSelect={choice => {
      if (choice.value === "cancel") return dialog.pop()
      if (choice.value !== "defaults" && (choice.value !== "session" || !id || factory)) return
      if (isRemoteLinkInput()) return
      const sessionId = choice.value === "session" ? id : undefined
      try {
        if (sessionId && (active() !== tab || tab.store.sessionID !== id || (config.agentMixFile ?? "prompt") !== "prompt"))
          throw Error("The current profile changed. Open the picker again.")
        if (shared && ownSettings()) throw Error("Box settings changed. Restart the box first.")
        const backup = resetCurrentSettings({factory,sessionId})
        dialog.clear()
        if (shared) return restartBox()
        if (sessionId) tab.refreshProfile()
        else onApplied?.()
        toast.show({variant:"success",title:"Settings reset · backup saved",message:backup,duration:6000})
      } catch (error) { toast.error(error) }
    }}/>,undefined,"large")
  return true
}
