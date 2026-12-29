import assert from "node:assert/strict"
import test from "node:test"
import { projectActions, projectActionGuidance, projectActionState, reportOptions } from "../src/context/rea-policy.js"
import { mediaOptions, mediaCliOptions, savedMediaOptions } from "../tools/rea-animation/options.js"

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

test("media options accept explicit values and drop runtime fields", () => {
  const values = {
    minShotSeconds: 0.1,
    cutThreshold: 1,
    dissolve: false,
    lang: "zh",
    packaging: true,
    ocr: true,
    ocrLang: "ja",
    asr: true,
    asrLang: "es",
    speakers: true,
    stems: true,
    tiles: true,
    tileEvery: 0.25,
    tileMax: 48,
    tileGrid: true,
    moments: true,
  }
  const result = mediaOptions({ ...values, cwd: "/tmp", signal: new AbortController().signal })
  for (const [key, value] of Object.entries(values)) {
    assert.equal(result[key], value, key)
  }
  assert.equal(Object.hasOwn(result, "cwd"), false)
  assert.equal(Object.hasOwn(result, "signal"), false)

  const oppositeBounds = mediaOptions({
    minShotSeconds: 10, cutThreshold: 0.05, tileEvery: 60, tileMax: 1,
  })
  assert.equal(oppositeBounds.minShotSeconds, 10)
  assert.equal(oppositeBounds.cutThreshold, 0.05)
  assert.equal(oppositeBounds.tileEvery, 60)
  assert.equal(oppositeBounds.tileMax, 1)
  assert.equal(mediaOptions().dissolve, true)
})

test("media options reject out-of-range values and incorrect types", () => {
  const invalid = [
    ["minShotSeconds", 0.09], ["minShotSeconds", 11], ["minShotSeconds", NaN],
    ["cutThreshold", 0.04], ["cutThreshold", 1.01],
    ["tileEvery", 0.24], ["tileEvery", 61],
    ["tileMax", 0], ["tileMax", 49], ["tileMax", 1.5],
    ["dissolve", "false"], ["packaging", 1], ["ocr", []], ["asr", 1],
    ["speakers", 1], ["stems", 1], ["tiles", 1], ["tileGrid", 1], ["moments", 1],
    ["lang", "fr"], ["ocrLang", "unknown"], ["asrLang", "unknown"],
  ]
  for (const [key, value] of invalid) {
    assert.throws(() => mediaOptions({ [key]: value }), `${key} = ${String(value)}`)
  }
})

test("access is preserved when a selected check is paused", () => {
  const access = Object.freeze({ runTests:true, web:false, installTools:false })
  const prefs = Object.freeze({projectActions:{simulation:false}})
  const state = Object.fromEntries(projectActionState(prefs,access).map(row=>[row.key,row]))
  assert.ok(state.launch.allowed && state.testBinary.allowed && state.source.allowed)
  assert.ok(state.installer.selected && !state.installer.allowed)
  assert.ok(state.ci.selected && !state.ci.allowed)
  assert.equal(state.simulation.selected,false)
  assert.equal(projectActionState(prefs,{...access,runTests:false}).some(r=>r.allowed),false)
  assert.equal(reportOptions({detail:"raw",maxSemanticNodes:70000}).maxSemanticNodes,1000)
  assert.equal(reportOptions({artifactFallback:false}).artifactFallback,false)
})

test("only typed offline media fields reach the adapter",()=>{
  const flags=mediaCliOptions(["--ocr","false","--preview-times","0,1.5,12","--tile-max","8","--engine","minimax-h3"])
  assert.equal(flags.ocr,false)
  assert.equal(flags.tileMax,8)
  assert.deepEqual(flags.previewTimes,[0,1.5,12])
  for(const args of [["--ocr","on"],["--python-path","anything"],["--asr","true","--asr","true"],
      ["--preview-times","1,,2"],["--preview-times","1800"],["--engine","unknown"],["--vlm","true"]])
    assert.throws(()=>mediaCliOptions(args))
  assert.throws(()=>mediaOptions({previewTimes:Array(13).fill(0)}))
  const profile=savedMediaOptions({ocr:false,asr:true,engine:"bad",cliPath:"other"})
  assert.equal(profile.ocr,false)
  assert.equal(profile.asr,true)
  assert.equal(profile.engine,"minimax-h3")
  assert.equal("cliPath" in profile,false)
})
