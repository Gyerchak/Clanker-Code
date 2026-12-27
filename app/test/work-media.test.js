import test from "node:test"
import assert from "node:assert/strict"
import { taskEntries, taskOutput, workCounts } from "../src/context/tasklist.js"
import { cellScratch, cellSize, imageCrop, photoPan, photoViewport, quadrantCell } from "../src/context/mediacells.js"

for (const engine of [undefined, "codex", "dsh", "opencode"]) {
  test((engine || "claude") + " work counts match selectable entries and live output", () => {
    const agent = { type: "tool", name: "Agent", id: "acp:worker", status: "running" }
    const job = { type: "tool", name: "Bash", id: "bg", status: "running", background: true,
      wasBackground: true, input: { command: "echo result" } }
    const store = { engine, sessionID: "parent", messages: [
      { type: "assistant", parts: [agent, job] },
      { type: "shell", id: "sh", command: "true", exitCode: 0, output: "done" },
    ], tasks: { work: { toolUseId: agent.id }, shell: { toolUseId: job.id } } }
    const indexed = engine === "codex" ? [{ id: "worker", parent: "parent", running: true }] : []
    const entries = taskEntries(store, indexed)
    assert.deepEqual(workCounts(entries), { workers: { total: 1, running: 1 }, tasks: { total: 2, running: 1 } })
    assert.equal(entries.find(e => e.part)?.part, agent.id)
    assert.equal(taskOutput(store, entries.find(e => e.kind === "terminal")).output, "done")
    job.output = "result"
    job.background = false
    job.status = "completed"
    delete store.tasks.shell
    const finished = taskEntries(store, indexed).find(e => e.key === "tool:bg")
    assert.equal(finished.running, false)
    assert.deepEqual(taskOutput(store, finished), { command: "echo result", output: "result" })
  })
}

test("all two-colour cell partitions preserve detail and composite transparency", () => {
  const cell = cellScratch()
  for (const [mask, glyph] of [[3, "▀"], [5, "▌"], [9, "▚"], [1, "▘"], [2, "▝"], [4, "▖"], [8, "▗"]]) {
    const rgba = new Uint8Array(16)
    for (let i = 0; i < 4; i++) if (mask & (1 << i)) rgba.set([255, 0, 0, 255], i * 4)
    assert.equal(quadrantCell(rgba, 0, 8, [10, 20, 30], cell), glyph)
    assert.deepEqual([...cell.fg], [255, 0, 0])
    assert.deepEqual([...cell.bg], [10, 20, 30])
  }
})

test("image fit accounts for cell aspect and panning clamps to the source", () => {
  const image = { width: 800, height: 600 }
  assert.deepEqual(cellSize(800, 600, 80, 24), { columns: 64, rows: 24 })
  assert.equal(imageCrop(image, 1, .5, .5), undefined)
  assert.deepEqual(imageCrop(image, 4, 1, 0), { left: 600, top: 0, width: 200, height: 150 })
})

test("photo viewer fits the full source, then pans a native-pixel crop on resize", () => {
  const image = { width: 3840, height: 2160 }
  const pixels = { native: true, x: 8, y: 16 }
  const center = { x: 0.5, y: 0.5 }
  const fit = photoViewport(image, 160, 50, pixels, { ...center, zoom: "fit" })
  assert.deepEqual(fit.crop, { left: 0, top: 0, width: 3840, height: 2160 })
  assert.deepEqual([fit.columns, fit.rows], [160, 45])
  const detail = photoViewport(image, 160, 50, pixels, { ...center, zoom: "detail" })
  assert.deepEqual(detail.crop, { left: 1280, top: 680, width: 1280, height: 800 })
  const corner = photoPan(image, detail.crop, 10000, -10000)
  const moved = photoViewport(image, 160, 50, pixels, { ...corner, zoom: "detail" })
  assert.deepEqual(moved.crop, { left: 2560, top: 0, width: 1280, height: 800 })
  const resized = photoViewport(image, 100, 25, pixels, { ...corner, zoom: "detail" })
  assert.deepEqual(resized.crop, { left: 2800, top: 200, width: 800, height: 400 })
})

test("detail on a block terminal samples source pixels on both axes", () => {
  const image = { width: 800, height: 600 }
  const pixels = { native: false, x: 2, y: 4 }
  const detail = photoViewport(image, 80, 24, pixels, { x: 0.5, y: 0.5, zoom: "detail" })
  assert.deepEqual(detail.crop, { left: 360, top: 276, width: 80, height: 48 })
  assert.deepEqual([detail.columns, detail.rows], [80, 24])
  assert.ok(detail.columns * 2 >= detail.crop.width && detail.rows * 2 >= detail.crop.height)
})

test("straight-alpha photo pixels match premultiplied video pixels over the panel", () => {
  const cell = cellScratch()
  const straight = Uint8Array.from([200, 80, 20, 128, 230, 230, 230, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  const premultiplied = Uint8Array.from([100, 40, 10, 128, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  const background = [10, 20, 60]
  const glyph = quadrantCell(straight, 0, 8, background, cell, false)
  const colors = [[...cell.fg], [...cell.bg]]
  assert.equal(quadrantCell(premultiplied, 0, 8, background, cell), glyph)
  assert.deepEqual([[...cell.fg], [...cell.bg]], colors)
})
