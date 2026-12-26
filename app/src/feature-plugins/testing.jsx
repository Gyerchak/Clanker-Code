import { sidebarChoice, saveSidebarChoice } from "../context/setupchoices.js"
import { createSignal } from "solid-js"
import { accessFor } from "../context/access"
import { config, configRevision, saveConfig } from "../context/config"
import { registerPromptPart, registerToolPart } from "../context/session"
import { active, tabs } from "../context/tabs"
import { testingChoices, testingKinds, testingPrompt, testingStrategies } from "../context/testing.js"
import { reviewTools } from "../context/humanreview.js"
import { theme } from "../context/theme"
import { dialog, DialogSelect } from "../ui/dialog"

function choices() {
  configRevision()
  return testingChoices(sidebarChoice(config, active().store.sessionID, "testingPreferences"))
}

export function testingSummary() {
  const values = Object.values(choices())
  return values.every(v => v === values[0])
    ? testingStrategies.find(s => s.key === values[0]).title
    : values.filter(v => v !== "auto").length + " custom choices"
}

function TestingTable() {
  const [kind, setKind] = createSignal("debug")
  const [row, setRow] = createSignal(choices().debug)
  const title = () => testingKinds.find(k => k.key === kind()).title
  const changeKind = key => {
    // Re-clicking the active tab leaves the keyboard cursor where it is.
    if (key === kind()) return
    setKind(key)
    setRow(choices()[key])
  }
  const select = option => {
    setRow(option.value)
    saveSidebarChoice(config, active().store.sessionID, "testingPreferences", { ...choices(), [kind()]: option.value })
    saveConfig()
    for (const tab of tabs()) tab.refreshProfile()
  }
  const options = () => {
    const selected = choices()
    return testingStrategies.map(s => ({
      value: s.key,
      title: s.title.padEnd(22) + testingKinds.map(k => {
        const marker = selected[k.key] === s.key ? "●" : "○"
        const cell = k.title[0] + marker
        return k.key === kind() ? " [" + cell + "] " : "  " + cell + "  "
      }).join(""),
    }))
  }
  return <DialogSelect title={"Testing · " + title()} filter={false} flatten
    tabs={testingKinds}
    tab={kind()} onTab={changeKind} current={choices()[kind()]} options={options()}
    onMove={o => setRow(o.value)} onSelect={select}
    footer={<text fg={theme.textMuted}>{accessFor(active().store).runTests
      ? testingStrategies.find(s => s.key === row())?.hint + " Enter saves."
      : "Run tests is off for this model. Your choices remain saved."}</text>} />
}

export function openTesting(nested = false) {
  if (nested) dialog.push(() => <TestingTable />, undefined, "large")
  else dialog.replace(() => <TestingTable />, undefined, "large")
}

export const testingPlugin = api => {
  const lifetime = new AbortController()
  api.lifecycle.onDispose(() => lifetime.abort())
  api.lifecycle.onDispose(registerPromptPart("acode-testing", context =>
    testingPrompt(sidebarChoice(config, context?.sessionId ?? context?.session?.store.sessionID, "testingPreferences"), accessFor(context?.session?.store))))
  api.lifecycle.onDispose(registerToolPart("acode-testing", (session, sdk) =>
    reviewTools(session, sdk, () => ({ preferences: sidebarChoice(config, session.store.sessionID, "testingPreferences"), access: accessFor(session.store) }), lifetime.signal)))
  api.keymap.registerLayer({ commands: [
    { name: "testing.open", title: "Testing preferences", category: "Agent", slashName: "testing", run: () => openTesting() },
  ] })
}
