import test from "node:test"
import assert from "node:assert/strict"
import { panelLayout, sidebarWidth } from "../src/context/sidebar-layout.js"

test("a widened terminal keeps the original chat and adds an equal left sidebar", () => {
  assert.equal(sidebarWidth(100), 36)
  const desktop = panelLayout(136)
  assert.deepEqual(desktop, {
    split: true, docked: true, left: true, right: true, width: 36, padding: 1, content: 33, reserved: 72,
  })
  for (let base = 80; base <= 300; base++) {
    const old = sidebarWidth(base)
    const expanded = panelLayout(base + old)
    assert.equal(expanded.width, old)
    assert.equal(base + old - expanded.reserved, base - old)
  }
})

test("sidebars only dock if at least 50 columns remain, and never reserve space for overlays", () => {
  for (const side of ["both", "left", "right"]) {
    for (let columns = 1; columns <= 320; columns++) {
      const row = panelLayout(columns, side)
      assert.equal(row.docked, columns >= 80)
      assert.equal(row.split, columns >= 110 && side === "both")
      assert.equal(row.left, row.split || side === "left")
      assert.equal(row.right, row.split || side !== "left")
      assert.ok(row.width <= columns && row.width <= 42 && row.content >= 0)
      if (row.docked) {
        assert.ok(columns - row.reserved >= 50)
        assert.equal(row.reserved, row.width * (Number(row.left) + Number(row.right)))
      } else assert.equal(row.reserved, 0)
    }
  }
})
