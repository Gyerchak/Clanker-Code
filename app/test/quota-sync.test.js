import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { setTimeout as sleep } from "node:timers/promises"
import { quotaValue, quotaNote } from "../phone/quota.js"
import { mergeQuota, providerPercent, quotaChannel, quotaWindows } from "../src/context/quotasync.js"

const meter = (extra = {}) => ({ poolId: "codex", meterId: "secondary", observedAt: Date.now() - 10,
  utilization: 54, resetsAt: Date.now() + 60_000, ...extra })

test("precise percent survives normalization and an explicit limit remains full", () => {
  assert.equal(providerPercent(4.82905), 4.82905)
  assert.equal(providerPercent(4, 4.83921), 4.83921)
  assert.equal(providerPercent(100, 99.78), 100)
})

test("only newer authoritative readings from a matching window are accepted", () => {
  const local = [meter({ utilization: 91.25 })]
  const next = { ...local[0], observedAt: Date.now(), utilization: 90.2477 }
  assert.equal(mergeQuota(local, [next])[0].utilization, 90.2477)
  for (const extra of [{ observedAt: 0 }, { resetsAt: Date.now() - 1 }, { estimated: true }, { utilization: Infinity },
    { resetsAt: next.resetsAt + 90_000 }, { poolId: "team" }, { meterId: "primary" }])
    assert.equal(mergeQuota(local, [{ ...next, ...extra }]), local)
  assert.deepEqual(mergeQuota([], [next]), [])
})

test("sibling windows exchange only meter data and disconnect after login changes", async t => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "clanker-quota-"))
  const login = path.join(directory, "fixture-login")
  writeFileSync(login, "first")
  const setup = { directory, engine: "codex", login, write: writeFileSync }
  let box = [meter()]
  const first = quotaChannel({ ...setup, onChange() {} })
  const second = quotaChannel({ ...setup, onChange: meters => { box = mergeQuota(box, meters) } })
  t.after(() => {
    first.close()
    second.close()
    rmSync(directory, { recursive: true, force: true })
  })
  first.publish([{ ...box[0], observedAt: Date.now(), utilization: 63.7421, name: "private" }])
  for (let i = 0; i < 30 && box[0].utilization === 54; i++) await sleep(50)
  assert.equal(box[0].utilization, 63.7421)
  const file = path.join(directory, "quota-codex.json")
  const prior = readFileSync(file, "utf8")
  assert.equal(prior.includes("private"), false)
  writeFileSync(login, "second")
  first.publish([meter({ utilization: 72.78 })])
  assert.equal(readFileSync(file, "utf8"), prior)
  const fresh = quotaChannel({ ...setup, onChange() {} })
  fresh.publish([meter({ utilization: 73.49, observedAt: Date.now() })])
  fresh.close()
  await sleep(350)
  assert.equal(box[0].utilization, 63.7421)
})

test("a confirmed block travels with the meter and clears with a newer provider reading", () => {
  const first = meter({ utilization: 99.87, observedAt: Date.now() - 3000 })
  const hit = mergeQuota([first], [{ ...first, hit: true, observedAt: first.observedAt + 1000 }])
  assert.equal(hit[0].hit, true)
  const corrected = mergeQuota(hit, [{ ...first, utilization: 95.12, observedAt: first.observedAt + 2000 }])
  assert.equal(corrected[0].hit, false)
  assert.equal(corrected[0].utilization, 95.12)
  const reset = [meter({ utilization: 0, resetsAt: first.resetsAt + 3600000 })]
  assert.equal(mergeQuota(reset, hit), reset)
})

test("weekly-only Codex plans use duration regardless of adapter slot", () => {
  for (const window of ["P7D", "PT168H", "PT10080M"]) {
    const [week] = quotaWindows({ pools: [{ poolId: "codex", meters: [
      { meterId: "primary", label: "5h limit", window, usedPercent: 49 },
    ] }] })
    assert.deepEqual([week.label, week.name, week.windowMinutes], ["wk", "Weekly", 10080])
  }
  const [short] = quotaWindows({ pools: [{ poolId: "codex", meters: [
    { meterId: "secondary", window: "PT300M", usedPercent: 0 },
  ] }] })
  assert.equal(short.label, "5h")
})

test("an early weekly window change advances the box without reviving an old deadline", t => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "clanker-week-"))
  const channel = quotaChannel({ directory, engine: "codex", login: path.join(directory, "login"),
    write: writeFileSync, onChange() {} })
  t.after(() => { channel.close(); rmSync(directory, { recursive: true, force: true }) })
  const now = Date.now()
  const old = meter({ meterId: "primary", utilization: 49, windowMinutes: 10080, observedAt: now - 9000 })
  const next = { ...old, utilization: 0, resetsAt: old.resetsAt + 37_490_000, observedAt: now - 2000 }
  channel.publish([old])
  const changed = channel.publish([next])
  assert.deepEqual(changed[0].change, { at: next.observedAt, from: 49, to: 0 })
  assert.equal(mergeQuota([old], changed)[0].resetsAt, next.resetsAt)
  assert.equal(mergeQuota([{ ...old, resetsAt: now - 1 }], changed)[0].utilization, 0)
  assert.equal(mergeQuota([{ ...old, windowMinutes: 300 }], changed)[0].utilization, 49)
  assert.equal(mergeQuota(changed, [{ ...old, observedAt: now }]), changed)
  const updated = channel.publish([{ ...next, utilization: 1, resetsAt: next.resetsAt + 2000, observedAt: now }])
  assert.deepEqual(updated[0].change, changed[0].change)
  assert.match(quotaNote(updated[0]), /49% → 0%/)
})

test("expired Codex usage waits for a new reading and keeps confirmed zero distinct", () => {
  const now = Date.now()
  const expired = meter({ resetsAt: now, utilization: 79 })
  assert.equal(quotaValue(expired, now).text, "—")
  assert.equal(quotaNote(expired, now), "Awaiting provider update")
  assert.equal(quotaValue(meter({ utilization: 0 }), now).text, "0.0%")
  assert.equal(quotaNote(meter({ estimated: true, reported: 1 })), "Provider 1%")
})

test("weekly and five-hour readings follow their duration across Codex slot changes", () => {
  const latest = Date.now()
  const main = meter({ meterId:"primary", windowMinutes:10080, utilization:20 })
  const box = meter({ meterId:"secondary", windowMinutes:10080, utilization:21.75, observedAt:latest })
  const short = meter({ meterId:"primary", windowMinutes:300, utilization:77, observedAt:latest })
  const [next] = mergeQuota([main],[short, box])
  assert.equal(next.meterId,"primary")
  assert.equal(next.utilization,21.75)
  assert.equal(mergeQuota([main],[short])[0],main)
  assert.equal(mergeQuota([main],[{...box,poolId:"other"}])[0],main)
})

test("simultaneous provider callbacks converge regardless of sender order", () => {
  const a=meter({utilization:42}), b={...a,utilization:41.85}
  for(const [x,y] of [[a,b],[b,a]]) assert.equal(mergeQuota([x],[y])[0].utilization,b.utilization)
  const c={...a,utilization:43}
  for(const [x,y] of [[a,c],[c,a]]) assert.equal(mergeQuota([x],[y])[0].utilization,43)
})
