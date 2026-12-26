import test from "node:test"
import assert from "node:assert/strict"
import { panelLayout, placements, sidebarWidth, togglePanel } from "../src/context/sidebar-layout.js"

test("a widened terminal keeps the original chat and keeps both sidebars equal", () => {
  assert.equal(sidebarWidth(100), 36)
  const desktop = panelLayout(136)
  assert.deepEqual(desktop, {
    split: true, combined: false, docked: true, left: true, right: true, width: 36, padding: 1, content: 33, reserved: 72,
  })
  for (let base = 80; base <= 300; base++) {
    const old = sidebarWidth(base)
    const expanded = panelLayout(base + old)
    assert.equal(expanded.width, old)
    assert.equal(base + old - expanded.reserved, base - old)
  }
})

test("sidebars only dock if at least 50 columns remain, and never reserve space for overlays", () => {
  for (const side of placements) {
    for (let columns = 1; columns <= 320; columns++) {
      const row = panelLayout(columns, side)
      assert.equal(row.docked, columns >= 80)
      assert.equal(row.split, columns >= 110 && side === "both")
      assert.equal(row.left, ["both", "left", "session"].includes(side))
      assert.equal(row.right, row.split || side === "workspace" || side === "right")
      assert.equal(row.combined, !row.split && !["session", "workspace"].includes(side))
      assert.ok(row.width <= columns && row.width <= 42 && row.content >= 0)
      if (row.docked) {
        assert.ok(columns - row.reserved >= 50)
        assert.equal(row.reserved, row.width * (Number(row.left) + Number(row.right)))
      } else assert.equal(row.reserved, 0)
    }
  }
})

test("each mouse button toggles its physical side and preserves the other panel's width", () => {
  for (const width of [110, 117, 136, 160, 240]) {
    const pair = panelLayout(width)
    for (const [button, other, kept, opened] of [
      ["left", "right", "workspace", "session"], ["right", "left", "session", "workspace"],
    ]) {
      const first = togglePanel(width, "both", button)
      assert.equal(first, kept)
      const single = panelLayout(width, first)
      assert.equal(single.width, pair.width)
      assert.equal(single.reserved, pair.reserved / 2)
      assert.equal(single[button], false)
      assert.equal(single[other], true)
      assert.equal(single.combined, false)
      assert.equal(togglePanel(width, kept, button), "both")
      assert.equal(togglePanel(width, kept, other), "hide")
      assert.equal(togglePanel(width, "hide", button), opened)
      assert.equal(togglePanel(width, button, button), "hide")
      assert.equal(togglePanel(width, button, other), "both")
    }
  }
})

test("small windows switch sides directly and keep the combined menu layouts available", () => {
  for (const width of [40, 79, 80, 90, 109]) {
    assert.equal(togglePanel(width, "both", "left"), "hide")
    assert.equal(togglePanel(width, "both", "right"), "workspace")
    assert.equal(togglePanel(width, "workspace", "left"), "session")
    assert.equal(togglePanel(width, "session", "right"), "workspace")
    assert.equal(togglePanel(width, "workspace", "right"), "hide")
    assert.equal(togglePanel(width, "session", "left"), "hide")
    assert.equal(togglePanel(width, "left", "right"), "workspace")
    assert.equal(togglePanel(width, "right", "left"), "session")
  }
})
