import test from "node:test"
import assert from "node:assert/strict"
import { quotaReset } from "../phone/quota.js"

const local = (day, hour, minute) => new Date(2026, 11, day, hour, minute).getTime()

test("sidebar keeps the actual local deadline in the last hour and across midnight", () => {
  const now = local(25, 23, 45)
  const soon = quotaReset(local(25, 23, 58), now)
  assert.equal(soon.sidebar, "Resets Fri 25 Dec 23:58 · 13m")
  assert.equal(soon.footer, "↻ 23:58")
  const midnight = quotaReset(local(26, 0, 0), now)
  assert.equal(midnight.sidebar, "Resets Sat 26 Dec 00:00 · 15m")
  assert.equal(midnight.footer, "↻ 26 Dec 00:00")
  assert.equal(quotaReset(now + 5000, now).remaining, "1m")
})

test("weekly resets fit a narrow sidebar and retain the month on the footer", () => {
  const at = local(26, 23, 15), now = local(20, 10, 15)
  assert.equal(quotaReset(at, now).sidebar, "Resets Sat 26 Dec 23:15 · 6d13h")
  const narrow = quotaReset(at, now, 27)
  assert.equal(narrow.sidebar, "Resets 26 Dec 23:15 · 6d13h")
  assert.equal(narrow.footer, "↻ 26 Dec 23:15")
  assert.equal(quotaReset(at, now, 20).sidebar, "Resets 26 Dec 23:15")
})

test("expired, invalid and missing reset times have no display", () => {
  for (const at of [undefined, null, NaN, 0, Infinity, 123, 124, 9e15])
    assert.equal(quotaReset(at, 124), undefined)
})
