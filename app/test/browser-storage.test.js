import test from "node:test"
import assert from "node:assert/strict"
import { browserStore } from "../phone/storage.js"

function storage(values) {
  return {
    getItem: key => values[key] ?? null,
    setItem: (key, value) => { values[key] = value },
    removeItem: key => { delete values[key] },
  }
}

test("web and phone upgrade only requested keys and keep sign-in scopes separate", () => {
  const local = { "acode.remote.token": "device", "acode.web.record": "{}", "occ.tab": "older",
    "acode.tab": "recent", "occ.showTools": "0", "acode.other": "untouched" }
  const session = { "acode.remote.token": "stale", "clanker.remote.token": "current",
    "acode.web.t": "launcher", "acode.phone.view": "view" }
  const device = browserStore(() => storage(local))
  const tab = browserStore(() => storage(session))
  assert.equal(device.getItem("clanker.remote.token"), "device")
  assert.equal(tab.getItem("clanker.remote.token"), "current")
  assert.equal(tab.getItem("clanker.web.t"), "launcher")
  assert.equal(tab.getItem("clanker.phone.view"), "view")
  assert.equal(device.getItem("clanker.tab"), "recent")
  assert.equal(device.getItem("clanker.web.record"), "{}")
  assert.equal(device.getItem("clanker.showTools"), "0")
  assert.deepEqual(local, { "clanker.remote.token": "device", "clanker.web.record": "{}",
    "clanker.tab": "recent", "clanker.showTools": "0", "acode.other": "untouched" })
  device.removeItem("clanker.remote.token")
  tab.removeItem("clanker.remote.token")
  assert.deepEqual(session, { "clanker.web.t": "launcher", "clanker.phone.view": "view" })
  for (const values of [local, session])
    assert.equal(browserStore(() => storage(values)).getItem("clanker.remote.token"), null)
})

test("full storage keeps old values readable without reviving a token on logout", () => {
  const values = { "acode.desk.sound": "false", "occ.token": "older", "acode.token": "paired" }
  const full = { ...storage(values), setItem() { throw new DOMException("full", "QuotaExceededError") } }
  const device = browserStore(() => full)
  assert.equal(device.getItem("clanker.desk.sound"), "false")
  assert.equal(values["acode.desk.sound"], "false")
  assert.equal(device.getItem("clanker.token"), "paired")
  device.removeItem("clanker.token")
  assert.equal(device.getItem("clanker.token"), null)
  const reloaded = browserStore(() => storage(values))
  assert.equal(reloaded.getItem("clanker.token"), null)
  assert.equal(reloaded.getItem("clanker.desk.sound"), "false")
  assert.deepEqual(values, { "clanker.desk.sound": "false" })
})

test("blocked storage falls back to page memory", () => {
  const tab = browserStore(() => { throw new DOMException("blocked", "SecurityError") })
  assert.equal(tab.getItem("clanker.web.t"), null)
  tab.setItem("clanker.web.t", "launcher")
  assert.equal(tab.getItem("clanker.web.t"), "launcher")
  tab.removeItem("clanker.web.t")
  assert.equal(tab.getItem("clanker.web.t"), null)
})
