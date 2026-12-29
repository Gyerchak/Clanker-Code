import assert from "node:assert/strict"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"

test("Ctrl+arrows select adjacent tabs without claiming editing keys or replacing existing shortcuts", async () => {
  const bundle = await build({
    entryPoints: [fileURLToPath(new URL("../src/context/keymap.js", import.meta.url))],
    bundle: true, platform: "node", format: "esm", write: false,
    plugins: [{ name: "isolated-keymap", setup(builder) {
      builder.onLoad({filter: /[\\/]context[\\/]config\.js$/}, () => ({
        contents: "export const config = {}; export function configRevision() {}",
      }))
      builder.onLoad({filter: /[\\/]context[\\/]log\.js$/}, () => ({contents: "export function log() {}"}))
    }}],
  })
  const { addLayer, dispatchKey, matchesId, shortcutLabels } =
    await import("data:text/javascript;base64," + Buffer.from(bundle.outputFiles[0].contents).toString("base64"))
  let count = 3
  const calls = []
  const remove = addLayer({commands: () => ["tab.prev","tab.next"].map(id => ({
    id, enabled: () => count > 1, run: () => calls.push(id),
  }))})
  const press = (name, modifiers = {}) => {
    let claimed = false
    dispatchKey({name, ctrl:true, ...modifiers, preventDefault() { claimed = true }})
    return claimed
  }
  for (const [arrow, page, id] of [["left","pageup","tab.prev"],["right","pagedown","tab.next"]]) {
    assert(press(arrow))
    assert.equal(calls.pop(), id)
    assert(shortcutLabels(id).includes("ctrl+"+arrow))
    assert(matchesId({name:page,ctrl:true}, id))
    assert(matchesId({name:arrow}, id, true))
    for (const mod of [{ctrl:false},{shift:true},{meta:true}]) assert(!press(arrow,mod))
  }
  count = 1
  assert(!press("left"))
  assert(!press("right"))
  assert.deepEqual(calls, [])
  remove()
})
