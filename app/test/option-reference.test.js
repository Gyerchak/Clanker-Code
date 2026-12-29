import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"
import { collectOptionReference, optionReferencePlugin } from "../scripts/option-reference.mjs"

const root = fileURLToPath(new URL("../", import.meta.url))

test("the bundle embeds the built-in option reference", async () => {
  const { outputFiles } = await build({
    entryPoints: [path.join(root, "src/context/option-reference.js")],
    plugins: [optionReferencePlugin()],
    bundle: true,
    format: "esm",
    write: false,
  })
  const output = Buffer.from(outputFiles[0].text).toString("base64")
  const { optionReference } = await import("data:text/javascript;base64," + output)
  const rows = optionReference()
  assert.equal(optionReference(), rows)
  assert.ok(Object.isFrozen(rows))
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length)
  assert.ok(rows.every(row => row.id && row.title && row.category && Array.isArray(row.keywords)))
  const byId = new Map(rows.map(row => [row.id, row]))
  assert.deepEqual(byId.get("command:settings.show").keywords, ["/settings", "/config", "/options"])
  assert.ok(byId.get("command:preferences.answers").keywords.includes("/answers"))
  assert.ok(byId.get("command:setup.context").keywords.includes("/token-costs"))
  assert.match(byId.get("option:DialogSettings:attachmentPreviews").description, /On, Off/)
  assert.match(byId.get("option:codexDefaults:model_verbosity").description, /Low, Medium, High/)
  assert.match(byId.get("option:followupModes:hold").title, /Hold for later/)
  assert.match(byId.get("option:DialogSidebars:right").title, /Combined right/)
  assert.match(byId.get("option:testingStrategies:repeat").title, /Reproducibility/)
  assert.match(byId.get("option:rea-analysis:javascript").description, /JavaScript/)
  assert.match(byId.get("option:rea-analysis:sqlite").title, /SQLite/)
  assert.match(byId.get("option:rea-analysis:plist").description, /macOS/)
  assert.equal(rows.filter(row => row.id.startsWith("option:rea-analysis:")).length, 56)
  assert.match(byId.get("option:video-inspection-analyses:timing").title, /timing/)
  assert.match(byId.get("flag:--doctor").description, /without starting a session/)
  assert.ok(rows.some(row => row.id.startsWith("shortcut:")))
})

test("catalog compilation ignores live fields, private locations, and credential literals", async () => {
  const rows = await collectOptionReference(root, async (file, encoding) => {
    if (path.relative(root, file) !== path.join("src", "app.jsx")) return readFile(file, encoding)
    return `
      throw new Error("this source must never execute")
      function App() {
        return [
          { id: "settings.visible", title: "Configure visibility", slash: "visibility", run() {} },
          { id: "device.info", title: userTitle + " on " + adapterHost, slash: "unsupported", run() {} },
          { id: "device.path", title: "/home/fixture/private-note.md", slash: "hidden-path", run() {} },
          { id: "user.profile", title: "Profile editor", slash: "manual", description: account.profile, run() {} },
          { id: "account.key", title: "Account settings", description: "xoxb-syntheticcredential", slash: "account", run() {} },
          { id: "device.host", title: "Remote settings", description: "https://private-host.invalid/", slash: "remote", run() {} },
        ]
      }
      function DialogSettings() {
        const settings = [{ key: "show", title: "Visibility", description: "Toggle the panel",
          get: flag("show", true), footer: remoteDevice.name, set() {} }]
      }
    `
  })
  assert.ok(rows.some(row => row.id === "command:settings.visible"))
  assert.ok(rows.some(row => row.id === "option:DialogSettings:show"))
  assert.ok(rows.some(row => row.id === "command:account.key"))
  assert.doesNotMatch(JSON.stringify(rows),
    /this source must never execute|hidden-path|unsupported|private-note|adapterHost|syntheticcredential|private-host|remoteDevice|account\.profile/)
})
