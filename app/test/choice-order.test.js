import test from "node:test"
import assert from "node:assert/strict"
import { moveChoice, orderedChoices } from "../src/context/choice-order.js"
import { profileLayers } from "../src/context/profiletext.js"
import { captureMix, enabledRows, useSetup } from "../src/context/setupchoices.js"
import { productionMix } from "../tools/studio/creative.mjs"

test("filtered results keep active ranks and leave controls and catalog rows alone", () => {
  const values = [":strength", "first", "off", "third"]
  const rows = values.map(value => ({ value, category: "Library" }))
  const ids = ["third", "hidden", "first"]
  const result = orderedChoices(rows, ids)
  assert.deepEqual(result.map(row => row.value), ["third", "first", ":strength", "off"])
  assert.deepEqual(result.map(row => row.position), [1, 3, undefined, undefined])
  assert.deepEqual(result.map(row => row.category), ["Selected", "Selected", "Library", "Library"])
  assert.deepEqual(rows.map(row => row.value), values)
  assert.equal(orderedChoices(rows, undefined), rows)
  assert.equal(moveChoice(ids, "off", "first"), ids)
  assert.equal(moveChoice(ids, "first", ":strength"), ids)
  assert.deepEqual(moveChoice(ids, "third", "first"), ["hidden", "first", "third"])
})

test("reordering a cycle moves the shortcut without changing membership", () => {
  const rows = ["a", "b", "c", "off"].map(id => ({ id }))
  const ids = Object.freeze(["a", "b", "c"])
  const moved = moveChoice(ids, "c", "a")
  assert.deepEqual(enabledRows(rows, moved).map(row => row.id), ["c", "a", "b"])
  assert.deepEqual(moveChoice(moved, "c", "b"), ids)
})

test("setup capture preserves section and preference order and ignores stale layer keys", () => {
  const layers = ["role", "workflow", "preferences"].map(key => ({ key }))
  const initial = { preferences: ["first", "second"] }
  assert.equal(profileLayers(layers, initial), layers)
  const mix = captureMix({}, {
    preferences: moveChoice(initial.preferences, "second", "first"),
    layerOrder: ["preferences", "missing", "role", "preferences"],
  })
  const restored = useSetup(initial, { id: "saved", mix })
  assert.deepEqual(profileLayers(layers, restored).map(row => row.key), ["preferences", "role", "workflow"])
  assert.deepEqual(restored.preferences, ["second", "first"])
  assert.deepEqual(restored.liveMix, initial)
})

test("creative defaults preserve explicitly ordered workflows and drop conflicting renderers", () => {
  const saved = {
    creative: { enabled: true, video: true, renderer: "Blender", output: "animation" },
    workflow: ["video-creator", "other"],
    toolWorkflows: ["blender", "cpp-animation", "assets"],
  }
  const effective = productionMix(saved)
  assert.deepEqual(effective.workflow, saved.workflow)
  assert.deepEqual(effective.toolWorkflows.slice(0, 2), ["blender", "assets"])
  assert.equal(effective.toolWorkflows.includes("cpp-animation"), false)
  assert.deepEqual(productionMix(effective), effective)
})
