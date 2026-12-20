import { createMemo, createSignal } from "solid-js"
import { active } from "../context/tabs"
import { prepareHarnessHome } from "../context/harnesshome"
import { adapterSkills, codexSkills, skillCommand } from "../context/codexskills.js"
import { findBinary, spawnOptions } from "../context/platform"
import { dialog, DialogConfirm, DialogSelect, mirrorPreview } from "../ui/dialog"
import { toast } from "../ui/toast"
import { insertPromptText } from "./prompt"
import { theme } from "../context/theme"
import { useTerminalDimensions } from "@opentui/solid"

const clean = value => String(value ?? "").replace(/[\x00-\x1f\x7f-\x9f]+/g, " ").trim()
const source = item => item.adapterOnly ? "From adapter · status unavailable" : item.pluginId ? "Plugin · " + clean(item.pluginId)
  : ({ system: "Built in", repo: "Project", admin: "Administrator", user: "Personal" })[item.scope] ?? "Other"

function SkillInfo({ skill }) {
  const title = "$" + clean(skill.name)
  const text = [
    clean(skill.description),
    "Source · " + source(skill),
    skill.adapterOnly ? "Only the running adapter lists this skill. No path setting is available." : "Status · " + (skill.enabled ? "enabled" : "disabled"),
    ...((skill.dependencies?.tools ?? []).map(tool => "Tool · " + clean(tool.value ?? tool.type))),
    skill.adapterOnly ? "" : clean(skill.path),
  ].join("\n\n")
  mirrorPreview(title, text, "Codex metadata")
  const size = useTerminalDimensions()
  return <box paddingLeft={3} paddingRight={3} paddingBottom={1}>
    <text fg={theme.primary}>{title}</text>
    <scrollbox focused height={Math.max(4, Math.floor(size().height * .6))}>
      <text fg={theme.text} wrapMode="word">{text}</text>
    </scrollbox>
    <text fg={theme.textMuted} onMouseUp={() => dialog.pop()}>esc · back</text>
  </box>
}

// The parent picker is unmounted while details are open. Keep the report,
// search and requested change in this invocation, scoped to the original tab.
export function openCodexSkills(nested = false) {
  const owner = active()
  const cwd = owner.store.cwd
  const model = owner.store.model
  const [report, setReport] = createSignal()
  const [error, setError] = createSignal("")
  const [busy, setBusy] = createSignal(false)
  const [notice, setNotice] = createSignal("")
  const controller = new AbortController()
  let filter = "", selection
  const valid = () => active() === owner && owner.store.cwd === cwd && (owner.store.engine === "codex" || owner.store.model === model) && !controller.signal.aborted
  async function load(change) {
    if (busy() || !valid()) return
    setBusy(true)
    setError("")
    setNotice("")
    try {
      const command = skillCommand(findBinary)
      const home = prepareHarnessHome("codex")
      const result = await codexSkills({ ...command, cwd, env: home.env, change,
        spawnOptions: spawnOptions(command.file), signal: change ? undefined : controller.signal })
      if (!valid()) return
      setReport(result)
      if (change) {
        setNotice("Saved · restart existing Codex engines to reload skills")
        toast.show({ variant: "success", message: (change.enabled ? "Enabled " : "Disabled ") + change.name + " · /restart when idle" })
      }
    } catch (e) {
      if (valid()) {
        setReport(undefined)
        setError(e.message)
      }
    } finally { setBusy(false) }
  }
  function toggle(skill) {
    if (!valid() || busy()) return
    if (skill.adapterOnly) return details(skill)
    const action = skill.enabled ? "Disable" : "Enable"
    dialog.push(() => <DialogConfirm title={action + " $" + clean(skill.name) + "?"}
      message={"This changes Codex's saved setting for this skill path, including any CLI and boxes sharing that config. Restart existing engines when idle.\n" + clean(skill.path)}
      onConfirm={() => {
        dialog.pop()
        void load({ name: skill.name, path: skill.path, enabled: !skill.enabled })
      }} />)
  }
  function details(skill) {
    if (!valid() || busy()) return
    selection = skill.path
    const mention = "$" + clean(skill.name) + " "
    const duplicate = report()?.entries.some(s => s !== skill && s.enabled && s.name === skill.name)
    const insert = (skill.enabled || skill.adapterOnly) && !duplicate
    dialog.push(() => <DialogSelect title={mention + "· " + source(skill)}
      options={[
        ...(insert ? [{ title: "Insert in prompt", value: "insert", description: mention, promptInsert: mention }] : []),
        { title: "Details and requirements", value: "details", description: duplicate ? "Multiple skills use this name" : clean(skill.description) },
        ...(skill.adapterOnly ? [] : [{ title: skill.enabled ? "Disable skill" : "Enable skill", description: "Codex settings · shared by path", value: "toggle" }]),
      ]}
      onSelect={row => {
        if (!valid()) return
        if (row.value === "details") return dialog.push(() => <SkillInfo skill={skill} />)
        if (row.value === "toggle") { dialog.pop(); return toggle(skill) }
        if (insert) { dialog.clear(); insertPromptText(mention) }
      }} />)
  }
  function Picker() {
    const [query, setQuery] = createSignal(filter)
    const rows = createMemo(() => {
      const native = report()?.entries ?? []
      const extras = adapterSkills(owner.store.commands, native)
      if (!report() && (busy() || !extras.length)) return [{ title: busy() ? "Reading Codex skills…" : "Retry", description: error(), value: "retry" }]
      const terms = query().trim().toLowerCase().split(/\s+/).filter(Boolean)
      return [...native, ...extras].map(skill => ({
        title: "$" + clean(skill.name), value: skill.path, category: source(skill), skill,
        description: clean(skill.interface?.shortDescription || skill.shortDescription || skill.description).slice(0, 105),
        footer: skill.adapterOnly ? "adapter" : skill.enabled ? "on" : "off",
      })).filter(row => {
        const haystack = (row.title + " " + row.category + " " + row.skill.description + " " + (row.skill.adapterOnly ? "adapter" : row.skill.enabled ? "enabled" : "disabled")).toLowerCase()
        return terms.every(t => haystack.includes(t))
      })
    })
    const count = () => report() ? " · " + report().entries.filter(s => s.enabled).length + "/" + report().entries.length + " on" : ""
    return <DialogSelect title={"Codex skills" + count()} placeholder="Find a skill, source or status"
      options={rows()} initialFilter={filter} initialSelection={selection} search={text => { filter = text; setQuery(text) }}
      emptyText="No matching Codex skills" onMove={row => { selection = row.value }}
      onSelect={row => row.skill ? details(row.skill) : void load()}
      onRightClick={row => row.skill && toggle(row.skill)}
      actions={[{ keybind: "ctrl+r", label: "refresh", requiresSelection: false, run: () => void load() }]}
      footer={<text fg={theme.textMuted}>{error() || (busy() ? "Checking with Codex…" : notice() ||
        (report()?.errors ? report().errors + " discovery errors · check Codex" : "Enter · use or inspect   Right click · enable or disable"))}</text>} />
  }
  const close = () => controller.abort()
  if (nested) dialog.push(Picker, close, "large")
  else dialog.replace(Picker, close, "large")
  void load()
}
