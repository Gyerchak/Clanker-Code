import assert from "node:assert/strict"
import test from "node:test"
import { projectActions, projectActionGuidance, projectActionState } from "../src/context/rea-policy.js"
import { quoteShell } from "../tools/rea-animation/runtime.js"

test("project actions preserve defaults and accept only literal true for stored values", () => {
  assert.deepEqual(projectActions({}), {
    source:true, compile:true, static:true, ci:true,
    launch: true,
    simulation: true,
    testBinary: true,
    installer: true,
  })
  assert.deepEqual(projectActions({
    projectActions: { launch: false, simulation: "true", testBinary: true, extra: true },
  }), {
    source:true, compile:true, static:true, ci:true,
    launch: false,
    simulation: false,
    testBinary: true,
    installer: true,
  })
})

test("project action guidance respects REA and model testing access", () => {
  const access = { runTests: true, installTools: true }
  assert.equal(projectActionGuidance({ enabled: false }, access), undefined)
  for (const store of [{mode:"plan"},{mode:"chat"},{approvalOption:{currentValue:"read-only"}}]) {
    assert.equal(projectActionGuidance({enabled:true}, access, store),undefined)
    assert.equal(projectActionState({},access,store).some(r=>r.allowed),false)
  }
  assert.equal(projectActionGuidance({ enabled: true }, { ...access, runTests: false }), undefined)
})

test("guidance describes project actions within inspection and permission boundaries", () => {
  const settings = { enabled: true, projectActions: { simulation: false } }
  const access = { runTests: true, installTools: true }
  const guidance = projectActionGuidance(settings, access)
  assert.match(guidance, /launch/i)
  assert.match(guidance, /simulat/i)
  assert.match(guidance, /test binar/i)
  assert.match(guidance, /install/i)
  assert.match(guidance, /inspection/i)
  assert.match(guidance, /permission/i)
  assert.notEqual(guidance, projectActionGuidance({ enabled: true }, access))
  assert.notEqual(guidance, projectActionGuidance(settings, { ...access, installTools: false }))
})

test("REA-Media shell command quoting keeps paths and fallbacks usable", () => {
  if (process.platform !== "win32") {
    assert.equal(quoteShell("/opt/rea/venv/bin/rea-video"), "/opt/rea/venv/bin/rea-video")
    assert.equal(quoteShell("/tmp/rea video/bin/rea-video"), "'/tmp/rea video/bin/rea-video'")
    assert.equal(quoteShell("/tmp/odd'path/rea-video"), "'/tmp/odd'\\''path/rea-video'")
  }
})
