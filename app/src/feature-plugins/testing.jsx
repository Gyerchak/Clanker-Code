import { sidebarChoice, saveSidebarChoice } from "../context/setupchoices.js"
import { useTerminalDimensions } from "@opentui/solid"
import { createMemo, createSignal, Show } from "solid-js"
import { accessFor } from "../context/access"
import { config, configRevision, saveConfig } from "../context/config"
import { registerPromptPart, registerToolPart } from "../context/session"
import { active, tabs } from "../context/tabs"
import { setTestingChoice, testingChoices, testingKinds, testingPrompt, testingStrategies } from "../context/testing.js"
import { reviewTools } from "../context/humanreview.js"
import { theme } from "../context/theme"
import { dialog, DialogSelect, dialogWidth, truncate } from "../ui/dialog"

function choices() {
  configRevision()
  return testingChoices(sidebarChoice(config, active().store.sessionID, "testingPreferences"))
}

export function testingSummary() {
  const values = Object.values(choices())
  return values.every(v => v === values[0])
    ? testingStrategies.find(s => s.key === values[0]).title
    : "Mixed · " + values.filter(v => v !== "auto").length + " of " + values.length + " custom"
}

const scopes = [{ key: "all", title: "All" }, ...testingKinds]

function TestingTable() {
  const screen = useTerminalDimensions()
  const [kind, setKind] = createSignal("all")
  const saved = createMemo(choices)
  const all = () => kind() === "all"
  const title = () => scopes.find(k => k.key === kind()).title
  const current = () => {
    if (!all()) return saved()[kind()]
    const values = Object.values(saved())
    return values.every(v => v === values[0]) ? values[0] : undefined
  }
  const select = option => {
    const next = setTestingChoice(saved(), kind(), option.value)
    saveSidebarChoice(config, active().store.sessionID, "testingPreferences", next)
    saveConfig()
    for (const tab of tabs()) tab.refreshProfile()
  }
  const options = () => testingStrategies.map(s => {
    const assigned = all() && !current() ? testingKinds.filter(k => saved()[k.key] === s.key) : []
    const width = Math.min(screen().width - 2, dialogWidth("large")) - 32
    const names = assigned.map(k => k.title).join(", ")
    const summary = assigned.length ? "● " + names : s.examples?.[kind()] ?? s.description
    return {
      value: s.key,
      title: s.title.padEnd(22),
      description: truncate(summary, Math.max(4, width)),
    }
  })
  // Each tab restores its own saved row even when adjacent choices match.
  return <Show when={kind()} keyed>{scope =>
    <DialogSelect title={"Testing · " + (all() ? "All categories" : title()) + (current() ? "" : " · Mixed")}
      filter={false} flatten tabs={scopes} tab={scope}
      onTab={key => { if (scopes.some(k => k.key === key)) setKind(key) }}
      current={current()} initialSelection={current() ?? "auto"} options={options()} onSelect={select}
      footer={<box flexShrink={1}>
        <text fg={theme.textMuted}>
          <span style={{ fg: theme.primary }}>Enter</span>
          {all() ? " applies to all six categories" : " saves for " + title() + " only"}
          {screen().width >= 70 ? "   ·   ↑↓ choose   ·   Tab switch" : ""}
        </text>
        <Show when={!accessFor(active().store).runTests}>
          <text fg={theme.warning}>Run tests is off for this model. Saved choices are inactive.</text>
        </Show>
      </box>} />
  }</Show>
}

export function openTesting(nested = false) {
  if (nested) dialog.push(() => <TestingTable />, undefined, "large")
  else dialog.replace(() => <TestingTable />, undefined, "large")
}

export const testingPlugin = api => {
  const lifetime = new AbortController()
  api.lifecycle.onDispose(() => lifetime.abort())
  api.lifecycle.onDispose(registerPromptPart("clanker-testing", context =>
    testingPrompt(sidebarChoice(config, context?.sessionId ?? context?.session?.store.sessionID, "testingPreferences"), accessFor(context?.session?.store))))
  api.lifecycle.onDispose(registerToolPart("clanker-testing", (session, sdk) =>
    reviewTools(session, sdk, () => ({ preferences: sidebarChoice(config, session.store.sessionID, "testingPreferences"), access: accessFor(session.store) }), lifetime.signal)))
  api.keymap.registerLayer({ commands: [
    { name: "testing.open", title: "Testing preferences", category: "Agent", slashName: "testing", run: () => openTesting() },
  ] })
}
