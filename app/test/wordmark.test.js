import assert from "node:assert/strict"
import test from "node:test"
import { compactWordmark, markWidth, wordmark } from "../web/wordmark.js"

test("ClankerCode has four aligned rows and no caption in both terminal widths", () => {
  for (const [rows,width] of [[wordmark,51], [compactWordmark,40]]) {
    assert.equal(rows.length, 4)
    assert.equal(markWidth(rows), width)
    for (const [left, right] of rows) {
      assert.equal(left.length, rows[0][0].length)
      assert.equal(right.length, rows[0][1].length)
      assert.match(left + right, /^[ █▄▀_^~]+$/u)
    }
    // Both capital Cs start at the cap height. The compact version fits
    // the 40 content columns of a 44-column home panel.
    assert.ok(rows[0].every(run => run.startsWith("█▀▀")))
    assert.equal(rows[1][0].trim().split(/ +/).at(-1).startsWith("█▀"), true)
  }
})
