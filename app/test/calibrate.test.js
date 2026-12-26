import test from "node:test"
import assert from "node:assert/strict"
import table from "../tools/studio/calibrate.json" with { type:"json" }
import { calibrationFor, calibrationHint } from "../tools/studio/calibrate.mjs"

test("style calibration distinguishes selected targets, held-out evidence and missing references", () => {
  assert.equal(table.version, 1)
  assert.equal(calibrationFor("__proto__"), undefined)
  assert.equal(calibrationHint("unknown-style"), undefined)
  const rows = Object.entries(table.rows)
  assert.ok(rows.some(([,row]) => row[0] === "held-out"))
  assert.ok(rows.some(([,row]) => row[0] === "single-reference"))
  assert.ok(rows.some(([,row]) => row[0] === "no-reference"))
  for (const [slug, packed] of rows) {
    // No original prompts, file names, URLs or named reference assets.
    assert.ok(packed.slice(1).flat().every(Number.isFinite), slug)
    const result = calibrationFor(slug)
    assert.equal(result.heldOut, Number(["held-out","vector-guide"].includes(result.status)), slug)
    if (result.status === "vector-guide") assert.ok(result.caution, slug)
    if (result.heldOut) assert.ok(result.references > 1, slug)
    if (result.status === "single-reference") assert.equal(result.references, 1, slug)
    if (result.references) {
      assert.ok(result.targets, slug)
      for (const [name,n] of Object.entries(result.targets)) {
        assert.ok(n >= (name === "warmth" ? -1 : 0) && n <= 1, slug + " " + name)
      }
    } else {
      assert.ok(["no-reference","no-catalog"].includes(result.status), slug)
      assert.equal(result.targets, undefined, slug)
    }
    if (!result.references || result.studies < 2) {
      assert.equal(result.adjustments, undefined, slug)
      assert.equal(result.before, undefined, slug)
      assert.equal(result.after, undefined, slug)
      assert.equal(result.accepted, false, slug)
    } else {
      for (const [name,limit] of Object.entries({midtones:.065, contrast:.14, saturation:.16, detail:.18})) {
        assert.ok(Math.abs(result.adjustments[name]) <= limit, slug + " " + name)
      }
      assert.ok(result.before >= 0 && result.after >= 0, slug)
      if (result.accepted) assert.ok(result.after < .98 * result.before, slug)
    }
    const hint = calibrationHint(slug)
    assert.equal(hint, result.guide)
    if (!result.accepted || result.caution) assert.equal(hint, undefined, slug)
    if (hint) assert.ok(hint.length < 190 && !/https?:|\.png|\.jpg/.test(hint), slug)
  }
})

test("calibration lookups are independent of edits to prior diagnostic results", () => {
  const slug = Object.keys(table.rows).find(key => calibrationHint(key))
  assert.ok(slug)
  const entry = calibrationFor(slug)
  const initial = structuredClone(entry)
  entry.targets.quiet = 42
  entry.adjustments.saturation = 80
  assert.deepEqual(calibrationFor(slug), initial)
})
