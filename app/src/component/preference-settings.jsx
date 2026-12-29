import { createMemo } from "solid-js"
import { dialog, DialogSelect } from "../ui/dialog"
import { theme } from "../context/theme"
import { preferenceMode, preferenceModes } from "../../tools/preference-modes.mjs"
import { changeWhen, knowledgeFor, knowledgeLabel, knowledgePresets, linked, optionalParts,
  override, profilePartMode } from "../context/profile-policy.js"
import { optionReference } from "../context/option-reference.js"

const strengthRows = preferenceModes.map(mode => ({title:mode.title, value:mode.id, description:mode.hint ?? mode.text}))
const partKey = item => item.slug ? item.key + ":" + item.slug : item.key
const check = on => <text fg={on ? theme.success : theme.textMuted}>{on ? "[x]" : "[ ]"}</text>

const serverModes = [
  { title: "Background", value: "background", description: "Run the server without an open terminal" },
  { title: "Persistent terminal", value: "terminal", description: "Run the server in a visible terminal" },
  { title: "Off", value: "off", description: "Leave server lifetime to the agent" },
]

export function serverPreferenceRow(props) {
  const mode = props.serverChoice()
  const label = serverModes.find(option => option.value === mode).title
  return {
    title: "Keep servers running", value: ":servers", gutter: check(mode !== "off"),
    description: "Until this Clanker-Code window closes · right-click or Ctrl+O for mode",
    footer: props.mix().preferencesPaused && mode !== "off" ? label + " · paused" : label,
  }
}

export function pickServerMode(props) {
  dialog.push(() => <DialogSelect title={"Keep servers running · " + props.scope()}
    current={props.serverChoice()} options={serverModes} onSelect={row => {
      props.setServerMode(row.value)
      dialog.pop()
    }}/>)
}

export function pickStrength(props) {
  dialog.push(() => <DialogSelect title={"When to apply · " + props.scope()}
    current={preferenceMode(props.mix()).id} options={strengthRows} onSelect={row => {
      props.update("preferenceIntensity",row.value)
      dialog.pop()
    }}/>)
}

export function editPartRule(props,item,onClose) {
  const key = partKey(item)
  dialog.push(() => {
    const parent = () => item.slug ? profilePartMode(props.mix(),item.key) : preferenceMode(props.mix())
    return <DialogSelect title={item.title + " · When to apply"}
      current={override(props.mix(),key) ?? "inherit"}
      options={[
        {title:"Use shared setting",value:"inherit",footer:parent()?.title ?? "Excluded"},
        {title:"Exclude from context",value:"exclude",description:"Keep this choice saved and omit its text"},
        ...strengthRows,
      ]}
      onSelect={row => {
        props.update("contextRules",changeWhen(props.mix(),key,row.value))
        dialog.pop()
      }}
      footer={<text fg={theme.textMuted}>{!parent() ? "This group is excluded. Include the group first." :
        item.key === "options" ? "Controls when to mention a choice. It never activates a setting." :
        "Selections and permissions stay unchanged."}</text>}/>
  },onClose, "large")
}

function partList(props,title,items) {
  dialog.push(() => {
    const rows = createMemo(() => {
      const mix = props.mix()
      return items(mix).map(item => {
        const mode = profilePartMode(mix,item.key,item.slug)
        const custom = override(mix,partKey(item))
        return { ...item, value:partKey(item), footer:mode?.title ?? "Excluded",
          gutter:<text fg={!mode ? theme.textMuted : custom ? theme.primary : theme.text}>{!mode ? "×" : custom ? "◆" : "·"}</text>}
      })
    })
    return <DialogSelect title={title + " · " + props.scope()} options={rows()}
      onSelect={item => editPartRule(props,item)}
      footer={<text fg={theme.textMuted}>· inherited   ◆ custom   × excluded   Enter to change</text>}/>
  })
}

const domains = [
  ["preferences","Unselected preferences","Technical preference cards"],
  ["options","Harness options","Settings, commands and shortcuts"],
  ["library","Other profile choices","Layers, styles, workflows and tools"],
]
const detailNames = {none:"None",keywords:"Keywords",full:"Full text"}
function knowledgePicker(props) {
  const save = knowledge => props.update("contextRules",{...props.mix().contextRules,knowledge})
  const descriptions = [
    "No unselected preferences or other options",
    "Names of unselected preferences only · default",
    "Names of preferences, settings and library choices",
    "Full unselected preference cards only",
    "All catalogs · large",
  ]
  dialog.push(() => {
    const options = createMemo(() => {
      const mix = props.mix()
      const chosen = knowledgeLabel(mix)
      const levels = knowledgeFor(mix)
      return [
        ...knowledgePresets.map(([title,p,o],i)=>({title,category:"Presets",value:String(i),
          description:descriptions[i],footer:i ? props.referenceEstimate({preferences:p,options:o,library:o}) : undefined,gutter:check(title===chosen)})),
        ...domains.map(([value,title,description])=>({title,description,value,category:"Fine-tune",footer:detailNames[levels[value]]})),
      ]
    })
    return <DialogSelect title={"In-context knowledge · " + props.scope()} options={options()}
      onSelect={row => {
        const preset = knowledgePresets[Number(row.value)]
        if (preset) {
          save({preferences:preset[1],options:preset[2],library:preset[2]})
          return dialog.pop()
        }
        dialog.push(() => <DialogSelect title={row.title} current={knowledgeFor(props.mix())[row.value]}
          options={Object.entries(detailNames).map(([value,title])=>({value,title}))}
          onSelect={item => {
            save({...knowledgeFor(props.mix()),[row.value]:item.value})
            dialog.pop()
          }}/>)
      }}
      footer={<text fg={theme.textMuted}>Reference only. Full library text can exceed a model’s context. Preview before sending.</text>}/>
  })
}

export function PreferenceSettings(props) {
  const options = createMemo(() => {
    const mix = props.mix()
    const count = Object.keys(mix.contextRules?.when ?? {}).length
    return [
      {title:"When to apply",value:"when",description:"Default strength",footer:preferenceMode(mix).title},
      {title:"Apply everywhere",value:"sync",gutter:check(linked(mix)),
        description:linked(mix) ? "Individual changes uncheck this" : "Check to reset all overrides and exclusions",
        footer:linked(mix) ? "On" : count ? count+" custom" : "Off"},
      serverPreferenceRow(props),
      {title:"In-context knowledge",value:"knowledge",description:"Unselected choices",footer:knowledgeLabel(mix)},
      {title:"Technical preferences",value:"preferences",category:"Individual rules",description:"Selected and available cards"},
      {title:"Other parts",value:"parts",category:"Individual rules",description:"Profile layers, selected entries and optional guidance"},
      {title:"Harness options",value:"options",category:"Individual rules",description:"Search the built-in reference",footer:detailNames[knowledgeFor(mix).options]},
      {title:"Preview working profile",value:"preview",category:"Review",description:"Selected guidance and reference text",footer:props.estimate()},
    ]
  })
  return <DialogSelect title={"Preference settings · " + props.scope() + (props.mix().preferencesPaused ? " · paused" : "")}
    options={options()}
    onRightClick={row => { if (row.value === ":servers") pickServerMode(props) }}
    actions={[{keybind:"ctrl+o",label:"server mode",run:row => { if (row.value === ":servers") pickServerMode(props) }}]}
    onSelect={row => {
      if (row.value === ":servers") return props.toggleServerMode()
      if (row.value === "when") return pickStrength(props)
      if (row.value === "knowledge") return knowledgePicker(props)
      if (row.value === "sync") {
        const mix = props.mix()
        const rules = linked(mix) ? changeWhen(mix,null,"separate",props.parts(mix).map(item=>item.key))
          : changeWhen(mix,null,"sync")
        return props.update("contextRules",rules)
      }
      if (row.value === "preview") return props.preview()
      if (row.value === "preferences") return partList(props,row.title,mix => [
        {title:"All technical preferences",key:"preferences"},
        ...props.cards(mix),
      ])
      if (row.value === "parts") return partList(props,row.title,mix => [
        ...props.parts(mix),
        ...optionalParts.map(([key,title])=>({title,key,category:"Optional guidance"})),
      ])
      if (row.value === "options") return partList(props,row.title,() => [
        {title:"All harness options",key:"options"},
        ...optionReference().map(item=>({title:item.title,key:"options",slug:item.id,category:item.category,
          description:item.description,keywords:item.keywords.join(" ")})),
      ])
    }}
    footer={<text fg={theme.textMuted}>Rules change model guidance. Permissions and required checks still apply.</text>}/>
}
