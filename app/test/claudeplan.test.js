import assert from "node:assert/strict"
import test from "node:test"
import { WEEK, claudeCost, claudeLedger, mergePlanUsage, planEstimate } from "../src/context/claudeplan.js"

const now = Date.UTC(2026, 8, 24, 12)
const at = now - 30_000
const window = (utilization = 10, extra = {}) => ({ utilization, observedAt: at, resetsAt: now + 60_000, ...extra })
const price = () => ({ input: 1, output: 5, cacheRead: 0.1, cacheWrite: 1.25 })
const row = (message, request, time, cost, model = "claude-sonnet-5-5") =>
  [message, model, new Date(time).toISOString(), null, request, cost * 1e6, 0, 0, 0]

test("Claude plan ingestion uses confirmed usage, cache prices and one account time range", () => {
  const full = [...row("m", "r", at, 1).slice(0, 6), 400_000, 1_000_000, 800_000]
  assert.equal(claudeCost(full, price, now).cost, 4.1)
  for (const invalid of [
    row("", null, at, 1), row("m", "r", at, -1), row("m", "r", now+1, 1),
    row("m", "r", now-WEEK, 1), row("m", "r", at, 1, "other/claude-haiku"),
    row("m", "r", at, 1, "claude-haiku/external"), row("m", "r", at, 1, "gpt-6"),
  ]) assert.equal(claudeCost(invalid, price, now), undefined)
  assert.equal(claudeCost(full, price, now, at+1), undefined)
})

test("duplicate parent, worker and fork records merge by either id in any order", () => {
  const rows = [
    row("parent", "r1", at-200, 8), row("parent", "r1", at-100, 8),
    row("child", "r2", at, 2), row("copy", "r2", at+400, 3),
    row("child", null, at+600, 4), row(null, "r2", at+800, 4),
  ]
  for (const sequence of [rows, rows.toReversed(), [rows[4],rows[3],rows[2],rows[0],rows[5],rows[1]]]) {
    const ledger = claudeLedger()
    for (const item of [...sequence, ...sequence]) ledger.add(claudeCost(item, price, now))
    assert.equal(ledger.records.size, 2)
    assert.equal(ledger.sum(at-WEEK,at+1), 10)
    assert.equal(ledger.sum(at+1,now+1), 2)
    assert.equal(ledger.sum(at+400,at+600), 1)
    assert.equal(ledger.sum(at+600,now+1), 1)
    ledger.discard(at)
    assert.equal(ledger.records.size,1)
  }
})

test("calibration excludes all later spending and counts the exact reading boundary once", () => {
  const ledger = claudeLedger()
  for (const receipt of [row("parent","r1",at,10), row("worker","r2",at+1,2)])
    ledger.add(claudeCost(receipt, price, now))
  const { measured, window: projected } = planEstimate(window(), "fiveHour", ledger.sum, undefined, now)
  assert.equal(measured, 1)
  assert.deepEqual(projected, window(12, {estimated:true}))
  const corrected = window(9.241, {observedAt: at+1})
  assert.equal(planEstimate(corrected, "fiveHour", ledger.sum, undefined, now).window, corrected)
  const capped = planEstimate(window(99.9), "week", ledger.sum, undefined, now)
  assert.ok(capped.window.utilization < 100)
  assert.equal(capped.window.hit, undefined)
})

test("estimates respect hits, expiry, scoped limits and missing or stale calibration", () => {
  const rate = { value:2, observedAt:at }
  for (const input of [
    window(94,{hit:true}), window(100), window(10,{resetsAt:now}), window(10,{name:"Weekly scoped"}),
    window(30,{model:"fable"}), window(30,{observedAt:undefined}), window(30,{estimated:true}),
  ]) assert.equal(planEstimate(input,"week",() => 5,rate,now).window,input)
  const zero = window(0)
  assert.equal(planEstimate(zero,"week",() => 5,undefined,now).window,zero)
  assert.equal(planEstimate(zero,"week",() => 5,{...rate,observedAt:now-WEEK},now).window,zero)
  assert.equal(planEstimate(zero,"week",() => 5,rate,now).window.utilization,2.5)
})

test("a login change uses only the increase between confirmed readings from the new login", () => {
  const since = at-1000, ledger = claudeLedger()
  ledger.add({ids:["m:earlier"], at:since-1, cost:800})
  ledger.add({ids:["m:initial"], at:at-300, cost:5})
  ledger.add({ids:["m:late"], at:at+600, cost:2})
  assert.equal(planEstimate(window(60),"week",ledger.sum,undefined,now,since).measured,undefined)
  const result = planEstimate(window(60),"week",ledger.sum,undefined,now,since,window(55,{observedAt:since}))
  assert.equal(result.measured,1)
  assert.equal(result.window.utilization,62)
})

test("shared readings preserve the newer meter independently, allow provider corrections and discard estimates", () => {
  const prior = { fiveHour:window(52.7), week:window(82.54) }
  const fresh = window(81.25,{observedAt:at+1})
  const lower = mergePlanUsage(prior, { fiveHour:window(97,{observedAt:at-1,hit:true}), week:fresh },now)
  assert.equal(lower.fiveHour,prior.fiveHour)
  assert.equal(lower.week,fresh)
  assert.equal(mergePlanUsage(prior,{fiveHour:window(99,{estimated:true})},now).fiveHour,prior.fiveHour)
  assert.equal(mergePlanUsage(prior,{resetAt:now},now).fiveHour,undefined)
  const reset = mergePlanUsage(prior,{resetAt:now,fiveHour:{utilization:0}},now)
  assert.equal(mergePlanUsage(reset,prior,now).fiveHour.utilization,0)
  assert.equal(mergePlanUsage(reset,{fiveHour:window(1.35,{observedAt:now+5})},now+5).fiveHour.utilization,1.35)
  assert.equal(mergePlanUsage(prior,{},now+60000).week,undefined)
  assert.equal(mergePlanUsage(prior,{fiveHour:window(100,{observedAt:now,hit:true})},now).fiveHour.hit,true)
})
