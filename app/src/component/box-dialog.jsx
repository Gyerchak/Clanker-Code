import { createSignal } from "solid-js"
import os from "node:os"
import path from "node:path"
import { createBox, launchBox, refreshBox } from "../context/box.js"
import { listBoxes } from "../context/boxidentity.js"
import { theme } from "../context/theme"
import { dialog, DialogPrompt, DialogSelect } from "../ui/dialog"
import { toast } from "../ui/toast"

function location(text, cwd) {
  const value = text.trim()
  if (value === "~") return os.homedir()
  if (value.startsWith("~/")) return path.resolve(os.homedir(), value.slice(2))
  return path.resolve(cwd, value)
}

function askLocation(title, cwd, run, done) {
  let pending = false
  let prompt
  dialog.push(() => (
    <DialogPrompt
      title={title}
      value={cwd}
      placeholder="An existing folder path"
      onConfirm={async (text) => {
        if (pending) return
        pending = true
        try {
          const box = await run(location(text, cwd))
          if (dialog.top === prompt) dialog.pop()
          done(box)
        } catch (error) {
          toast.error(error)
        } finally {
          pending = false
        }
      }}
    />
  ))
  prompt = dialog.top
}

function BoxDialog(props) {
  const [boxes, setBoxes] = createSignal(listBoxes())
  const done = (box) => {
    setBoxes(listBoxes())
    toast.show({ variant: "success", message: `${box.name} · ${box.dir}` })
  }
  const create = () => dialog.push(() => (
    <DialogPrompt
      title="Name the box folder"
      placeholder="e.g. Research"
      onConfirm={(text) => {
        const name = text.trim()
        if (!name || name.startsWith("-") || name === "." || name === ".." || /[\\/\x00-\x1f]/.test(name)) {
          toast.show({ variant: "warning", message: "Enter one folder name" })
          return
        }
        dialog.pop()
        askLocation(`Where should ${name} be created?`, props.cwd, (parent) => createBox(name, parent), done)
      }}
    />
  ))
  return (
    <DialogSelect
      title="Clanker-Box · Boxes"
      options={[
        { title: "Create a box…", value: "create", description: "Choose its folder name and where it goes" },
        { title: "Register an existing box…", value: "register", description: "Find a box you moved or renamed" },
        ...boxes().map((box) => ({ title: box.name, value: box.id, category: "Open", description: box.dir })),
      ]}
      onSelect={(option) => {
        if (option.value === "create") return create()
        if (option.value === "register") return askLocation("Where is the box folder?", props.cwd, refreshBox, done)
        try {
          launchBox(option.value).catch(toast.error)
          dialog.pop()
        } catch (error) {
          toast.error(error)
          setBoxes(listBoxes())
        }
      }}
      footer={<text fg={theme.textMuted}>Each box keeps its files, sessions and memory together.</text>}
    />
  )
}

export function showBoxDialog(cwd = process.cwd()) {
  dialog.replace(() => <BoxDialog cwd={cwd} />)
}
