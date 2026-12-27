import { createMemo, createSignal } from "solid-js"
import { useTerminalDimensions } from "@opentui/solid"
import { DialogSelect, dialog } from "../ui/dialog"
import { allCommands, shortcutLabels, DEFAULT_KEYBINDS } from "../context/keymap"
import { commandGuide } from "../context/featureguide.js"

export function openGuide(shortcuts = false) {
  // Snapshot before opening the dialog removes the editor's key layer.
  const commands = allCommands()
  const known = new Set(commands.map(c=>c.keybind || c.id))
  const extra = {
    "dialog.select.prev":"Previous item", "dialog.select.next":"Next item",
    "dialog.select.page_up":"Previous page", "dialog.select.page_down":"Next page",
    "model.dialog.favorite":"Toggle favorite model", "model.dialog.forget":"Forget a recent model",
    "dialog.close":"Close dialog", "prompt.history.previous":"Previous prompt", "prompt.history.next":"Next prompt",
  }
  for(const [id,title] of Object.entries(extra)) if (!known.has(id) && DEFAULT_KEYBINDS[id])
    commands.push({id,title,category:"Inside a picker or prompt"})
  if (!shortcuts) commands.unshift(
    {id:"guide.voice-note",title:"Record a voice message",category:"Chat",description:"Choose Record on the model row, then Stop. Click the waveform to seek, edit the transcript and send. Play the clip again from its chat row."},
    {id:"guide.link",title:"Open a linked file",category:"Chat",description:"Left click a file link for its containing folder. Right click opens the file. The link needs to point to a local, readable file."},
    {id:"guide.recall",title:"Search previous prompts",category:"Chat",slash:"prompt-history",keybind:"prompt.history.search"},
  )
  const pages=commandGuide(commands,shortcutLabels,shortcuts)
  dialog.replace(()=><Guide pages={pages} shortcuts={shortcuts}/>,undefined,"xlarge")
}

function Guide(props) {
  const dimensions = useTerminalDimensions()
  const [opened, setOpened] = createSignal(new Set())
  const rows = createMemo(() => props.pages.map(page => ({
    ...page, title:(opened().has(page.value) ? "▾ " : "▸ ")+page.title,
    description:page.summary, explanation:opened().has(page.value) ? page.body : "",
    keywords:page.keywords+" "+page.body,
  })))
  const toggle = row => setOpened(previous=>{
    const next=new Set(previous)
    if (next.has(row.value)) next.delete(row.value)
    else next.add(row.value)
    return next
  })
  return <DialogSelect guide title={props.shortcuts?"Shortcuts":"Features"} options={rows()}
    placeholder={props.shortcuts ? "Find a key or action" : "Find a command or feature"}
    onSelect={toggle} onRightClick={toggle}
    actions={[
      {label:"Expand all",keybind:"ctrl+e",header:dimensions().width>=80,requiresSelection:false,run:()=>setOpened(new Set(props.pages.map(p=>p.value)))},
      {label:"Collapse all",keybind:"ctrl+l",header:dimensions().width>=80,requiresSelection:false,run:()=>setOpened(new Set())},
    ]}/>
}
