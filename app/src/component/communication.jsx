import { createMemo, createSignal } from "solid-js"
import { PlanRow } from "./control-row"
import { groupControl } from "../context/group-switches.js"
import {
  addCollection, answerLanguages, collections, communicationSettings, cycleDisplay,
  dictionaryLanguages, displayEntry, editCollection, editEntry, emojiLevels, emojiPalettes,
  moveChoice, toggleChoice,
} from "../context/communication.js"
import { theme } from "../context/theme"
import { dialog, DialogConfirm, DialogPrompt, DialogSelect } from "../ui/dialog"
import { toast } from "../ui/toast"

const row = (title, value, description, footer) => ({ title, value, description, footer })
const mark = value => value ? "on" : "off"
const prefix = ":communication/"
const kindTitle = { dictionary: "Dictionaries", expressions: "Expressions", answers: "Chat answers" }

export function communicationRows(mix) {
  const settings = communicationSettings(mix)
  const { answers } = settings
  const pause = mix?.preferencesPaused ? "paused" : undefined
  return [
    row("Dictionaries", prefix + "dictionary", "Left cycles display · right configures", settings.display + (settings.dictionary.length ? " · " + settings.dictionary.length : "")),
    row("Expressions", prefix + "expressions", "Typing, punctuation and custom codes", pause ?? (settings.expressions.length || "off")),
    row("Chat answers", prefix + "answers", "Languages and emoji", pause ?? mark(answers.on)),
  ]
}

function controller(mix, updateMix) {
  // Resolve the session and its mix again on every read and edit. A dialog
  // can stay open across profile reloads, tab changes and remote actions.
  const read = () => communicationSettings(mix())
  function change(fn) {
    try {
      const current = read()
      const next = fn(current)
      if (next && next !== current) updateMix("communication", next)
      return true
    } catch (error) {
      toast.error(error)
      return false
    }
  }
  const answer = fn => change(s => ({ ...s, answers: fn(s.answers) }))
  return { read, change, answer }
}

export function communicationAction(option, mix, updateMix, right = false, onClose) {
  if (!option?.value?.startsWith(prefix)) return false
  const key = option.value.slice(prefix.length)
  if (key === "dictionary" && !right) {
    const control = controller(mix, updateMix)
    if (control.read().languages.length > 1) control.change(cycleDisplay)
    else toast.show({ variant: "info", message: "Right click Dictionaries or use Ctrl+O to choose secondary languages." })
  } else openCommunication(mix, updateMix, key, onClose)
  return true
}

export function openCommunication(mix, updateMix, key = "dictionary", onClose) {
  const control = controller(mix, updateMix)
  dialog.push(() => key === "answers" ? <Answers control={control} /> :
    <Library kind={key} control={control} />, onClose, "large")
}

export function CommunicationControls(props) {
  const [hover, setHover] = createSignal()
  const answers = createMemo(() => communicationRows(props.mix()).find(item => item.value === prefix + "answers"))
  return <>
    <PlanRow {...groupControl(props.mix(), "dictionary")} color={theme.success} />
    <PlanRow {...groupControl(props.mix(), "expressions")} color={theme.success} />
    <box paddingLeft={1} flexShrink={0}
      backgroundColor={hover() ? theme.backgroundElement : theme.backgroundPanel}
      onMouseOver={() => setHover(true)} onMouseOut={() => setHover(false)}
      onMouseUp={event => {
        if (event.button === 0 || event.button === 2)
          communicationAction(answers(), props.mix, props.updateMix, event.button === 2, props.onClose)
      }}>
      <text fg={hover() ? theme.text : theme.textMuted} wrapMode="none" truncate>
        <span style={{ fg: theme.primary }}>◇</span>  {answers().title} · {answers().footer}
      </text>
    </box>
  </>
}

function prompt(title, value, done, optional = false) {
  dialog.push(() => <DialogPrompt title={title} value={value ?? ""} onConfirm={input => {
    const text = input.trim()
    if (!optional && !text) return toast.show({ variant: "warning", message: "Enter a value or press Esc to cancel." })
    dialog.pop()
    done(text)
  }} />)
}

function confirmRemoval(name, done) {
  dialog.push(() => <DialogConfirm title="Delete" message={`Delete ${name} from this profile?`} onConfirm={() => {
    dialog.pop()
    if (done()) dialog.pop()
  }} />)
}

function Languages(props) {
  const control = props.control
  const dictionary = props.dictionary
  const selected = () => dictionary ? control.read().languages : control.read().answers.languages
  const save = fn => dictionary ? control.change(s => {
    const languages = fn(s.languages)
    return { ...s, languages, display: languages.includes(s.display) ? s.display : "English" }
  }) : control.answer(a => ({ ...a, languages: fn(a.languages) }))
  const options = createMemo(() => {
    const choices = dictionary ? dictionaryLanguages : answerLanguages
    const list = selected()
    return [
      ...list.map((name, i) => row(name, name, dictionary && i === 0 ? "Primary · fixed" : "Selected", "#" + (i + 1))),
      ...(!dictionary ? [row("Add another language", ":add")] : []),
      ...choices.filter(name => !list.includes(name)).map(name => row(name, name)),
    ]
  })
  const reorder = (from, to) => {
    const list = selected()
    if (!list.includes(from) || !list.includes(to) || (dictionary && [from, to].includes("English"))) return false
    return save(current => moveChoice(current, from, to))
  }
  const shift = (name, delta) => reorder(name, selected()[selected().indexOf(name) + delta])
  return <DialogSelect title={dictionary ? "Dictionary languages · English first" : "Answer languages · translation order"}
    options={options()} onReorder={reorder}
    onSelect={({ value }) => {
      if (dictionary && value === "English") return
      if (value === ":add") return prompt("Language name", "", name => {
        if (name.startsWith(":") || name.length > 60) return toast.show({ variant: "warning", message: "Enter a short language name" })
        save(list => [...new Set([...list, name])])
      })
      save(list => toggleChoice(list, value))
    }}
    actions={[
      { keybind: "ctrl+up", label: "move up", run: item => shift(item.value, -1) },
      { keybind: "ctrl+down", label: "move down", run: item => shift(item.value, 1) },
    ]} />
}

function Answers(props) {
  const control = props.control
  const options = createMemo(() => {
    const { answers } = control.read()
    return [
      row("Chat answer styling", "on", "Applies only to chat", mark(answers.on)),
      row("Answer languages", "languages", answers.level === "only" ? "Saved while emoji only is active" : answers.languages.join(" → ") || "Follow the request", "choose"),
      ...Object.entries(emojiLevels).map(([id, title]) => ({ ...row(title, "level/" + id,
        id === "only" ? "Keep code and quotations intact" : undefined, answers.level === id ? "●" : ""), category: "Emoji frequency" })),
      ...Object.entries(emojiPalettes).map(([id, title]) => ({ ...row(title, "palette/" + id,
        { basic: "✓  ✨  👍", emotion: "🙂  😕  😄", all: "🌊  🎸  💡" }[id], answers.palette === id ? "●" : ""), category: "Emoji palette" })),
    ]
  })
  return <DialogSelect title="Chat answers" options={options()} onSelect={({ value }) => {
    if (value === "languages") return dialog.push(() => <Languages control={control} />)
    const [key, choice] = value.split("/")
    control.answer(a => ({ ...a, [key]: key === "on" ? !a.on : choice }))
  }} />
}

function Library(props) {
  const { kind, control } = props
  const dictionary = kind === "dictionary"
  const list = createMemo(() => collections(control.read(), kind))
  const options = createMemo(() => {
    const s = control.read()
    return [
      ...(dictionary ? [
        row("Display language", ":display", "Left cycles · right chooses languages", s.display),
        row("Secondary languages", ":languages", s.languages.join(" → "), "choose"),
        row("Include selected languages in prompt", ":includeLanguages", "Otherwise use English definitions", mark(s.includeLanguages)),
        row("Simplified explanations", ":simplified", "Display and include short explanations", mark(s.simplified)),
      ] : []),
      row(dictionary ? "Add own dictionary" : "Add own expression set", ":add", "Create an editable collection"),
      ...list().map(item => ({ ...row(item.name, item.id, item.entries.length + " entries · right click to browse", mark(s[kind].includes(item.id))),
        category: item.builtin ? "Built in" : "Your collections" })),
    ]
  })
  const languages = () => dialog.push(() => <Languages control={control} dictionary />)
  const browse = option => {
    if (option.value === ":display" || option.value === ":languages") return languages()
    if (list().some(item => item.id === option.value))
      dialog.push(() => <Collection control={control} kind={kind} id={option.value} />)
  }
  const add = () => {
    const next = list().filter(item => !item.builtin).length + 1
    prompt("Collection name", (dictionary ? "Own dictionary #" : "Own expressions #") + next, name => {
      if (!control.change(s => addCollection(s, kind, name))) return
      browse({ value: collections(control.read(), kind).at(-1).id })
    })
  }
  return <DialogSelect title={kindTitle[kind] + " · select to activate"} options={options()} memoryKey={prefix + kind}
    order={control.read()[kind]} onOrder={ids => control.change(s => ({ ...s, [kind]: ids }))}
    onRightClick={browse} onSelect={option => {
      const { value } = option
      if (value === ":add") return add()
      if (value === ":languages") return languages()
      if (value === ":display") return control.change(cycleDisplay)
      if (value.startsWith(":")) {
        const key = value.slice(1)
        return control.change(s => ({ ...s, [key]: !s[key] }))
      }
      control.change(s => ({ ...s, [kind]: toggleChoice(s[kind], value) }))
    }}
    actions={[{ keybind: "ctrl+o", label: "browse / edit", run: browse }]} />
}

// Ask for fields separately so punctuation, delimiters and multi-codepoint
// emoji remain literal. Commit once, after the last prompt is confirmed.
function editFields(control, kind, id, index, language, initial = []) {
  const labels = kind === "dictionary" ? ["Word", "Definition", "Simplified explanation (optional)"] : ["Code or typing pattern", "Meaning"]
  const values = []
  function next(i) {
    if (i === labels.length) return control.change(s => editEntry(s, kind, id, index, values, language))
    prompt(labels[i] + (kind === "dictionary" ? " · " + language : ""), initial[i], text => {
      values.push(text)
      next(i + 1)
    }, i === 2)
  }
  next(0)
}

function Collection(props) {
  const { control, id, kind } = props
  const dictionary = kind === "dictionary"
  const item = createMemo(() => collections(control.read(), kind).find(item => item.id === id))
  const fields = entry => dictionary ? displayEntry(entry, control.read().display) : entry
  const options = createMemo(() => {
    const current = item()
    if (!current) return []
    const s = control.read()
    return [
      row("Active", ":active", "Include in communication preferences", mark(s[kind].includes(id))),
      ...(dictionary ? [row("Display language", ":display", "Missing translations fall back to the original", s.display)] : []),
      row("Copy", ":copy", "Make an editable copy"),
      ...(!current.builtin ? [
        row(dictionary ? "Add word" : "Add expression", ":add"),
        row("Rename", ":rename"), row("Delete collection", ":delete"),
      ] : []),
      ...current.entries.map((entry, index) => {
        const [word, definition, simple] = fields(entry) ?? []
        return { ...row(word, String(index), definition, s.simplified ? simple : undefined), category: dictionary ? "Words" : "Expressions" }
      }),
    ]
  })
  function view(index) {
    const entry = () => item()?.entries[index]
    const rows = () => {
      const [word, meaning, simple] = fields(entry()) ?? []
      return [row(dictionary ? "Word" : "Code", "word", word), row(dictionary ? "Definition" : "Meaning", "meaning", meaning),
        ...(simple && control.read().simplified ? [row("Simplified", "simple", simple)] : []),
        ...(!item()?.builtin ? [
          row("Edit", "edit", dictionary ? "Edit or add the " + control.read().display + " translation" : undefined),
          row("Delete entry", "delete", dictionary ? "Remove all translations of this word" : undefined),
        ] : [])]
    }
    dialog.push(() => <DialogSelect title={item()?.name} options={rows()} onSelect={({ value }) => {
      if (value === "delete") return confirmRemoval(fields(entry())[0], () => control.change(s => editEntry(s, kind, id, index)))
      if (value === "edit") {
        const language = control.read().display
        editFields(control, kind, id, index, language, dictionary ? entry()?.[language] : entry())
      }
    }} />)
  }
  const select = ({ value }) => {
    const current = item()
    if (!current) return dialog.pop()
    if (value === ":display") return control.change(cycleDisplay)
    if (value === ":active") return control.change(s => ({ ...s, [kind]: toggleChoice(s[kind], id) }))
    if (value === ":copy") return prompt("Copy name", current.name + " copy", name => {
      if (control.change(s => addCollection(s, kind, name, id))) dialog.pop()
    })
    if (value === ":rename") return prompt("Collection name", current.name, name => control.change(s => editCollection(s, kind, id, { name })))
    if (value === ":delete") return confirmRemoval(current.name, () => control.change(s => editCollection(s, kind, id)))
    if (value === ":add") return editFields(control, kind, id, current.entries.length, control.read().display)
    view(Number(value))
  }
  return <DialogSelect title={item()?.name ?? "Collection unavailable"} options={options()} onSelect={select} onRightClick={option => {
    if (option.value === ":display") return dialog.push(() => <Languages control={control} dictionary />)
    if (!option.value.startsWith(":")) view(Number(option.value))
  }} />
}
