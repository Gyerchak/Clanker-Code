import { briefLevels } from "../../tools/studio/brief.mjs"
import { togglePromptOption } from "../../tools/studio/creative.mjs"
import { briefFor, changeBrief } from "../context/brief"
import { creatorSwitches } from "../context/controls"
import { active } from "../context/tabs"
import { dialog, DialogSelect } from "../ui/dialog"

function chooseSetting(title, options, current, select) {
  const tab = active()
  dialog.push(() => <DialogSelect profilePicker title={title} filter={false} current={current}
    options={options} onSelect={option => {
      if (active() === tab) select(option.value)
      dialog.pop()
    }}/>, undefined, "large")
}

function toggleBrief() {
  const tab = active()
  changeBrief(tab, { enabled: !briefFor(tab.store).enabled })
}

function openBrief() {
  const tab = active()
  const { enabled, level } = briefFor(tab.store)
  chooseSetting("Follow brief", [
    { title: "Follow brief", value: "toggle", description: "Toggle without changing the degree", footer: enabled ? "on" : "off" },
    ...briefLevels,
  ], level, value => {
    if (value === "toggle") return toggleBrief()
    changeBrief(tab, { level: value })
  })
}

export function briefCommands(getState, editCreator) {
  return [
    { name: "brief.toggle", title: "Toggle Follow brief", category: "Agent", run: toggleBrief },
    { name: "brief.settings", title: "Follow brief", category: "Agent", slashName: "brief", run: openBrief },
    ...creatorSwitches.flatMap(({ id, key, label, options }) => {
      const set = value => editCreator(togglePromptOption(getState(),key,value))
      return [
        { name: id + ".toggle", title: "Toggle " + label, category: "Agent", run: () => set() },
        { name: id + ".settings", title: label, category: "Agent", slashName: id,
          run: () => chooseSetting(label, options, getState()[key], set) },
      ]
    }),
  ]
}
