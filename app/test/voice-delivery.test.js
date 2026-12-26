import test from "node:test"
import assert from "node:assert/strict"
import { describeDelivery, outputParameters, voicePreset, withDelivery } from "../src/context/voicedelivery.js"

test("saved voices capture synthesis parameters without permissions or recipients", () => {
  const snapshot = voicePreset({
    engine: "kokoro-rvc", rvcBase: "af_heart", rvcModel: "/private/test.pth", rvcPitch: 2,
    volume: 75, intensity: 125, singingStyle: "held", language: "pl",
    enabled: true, readReplies: true, talkTarget: "tab", expressions: true, shareDelivery: true,
    paths: {}, reader: "haiku", presets: [],
  })
  for (const key of ["enabled", "readReplies", "talkTarget", "expressions", "shareDelivery", "paths", "reader", "presets"])
    assert.equal(key in snapshot, false)
  assert.equal(snapshot.rvcBase, "af_heart")
  assert.equal(snapshot.rvcModel, "/private/test.pth")
  assert.equal(snapshot.rvcPitch, 2)
  assert.equal(snapshot.utauSinger, null)
  assert.deepEqual(voicePreset(JSON.parse(JSON.stringify(snapshot))), snapshot)
})

test("gain, contour and style intensity stay bounded and OpenUtau has its own style", () => {
  const plain = outputParameters({})
  assert.equal(plain.speed, 1)
  assert.equal(plain.volume, 1)
  assert.equal(outputParameters({ delivery: "bright", intensity: 0 }).speed, 1)
  assert.ok(outputParameters({ delivery: "bright", intensity: 100 }).speed > 1)
  const p = outputParameters({ engine: "openutau", speed: 90, delivery: "calm", intensity: 200, volume: -1, expressivity: 0 })
  assert.equal(p.speed, 0.9)
  assert.equal(p.volume, 0)
  assert.equal(p.expressivity, 0)
  assert.equal(p.intensity, 1.5)
})

test("delivery stays local unless both switches are enabled", () => {
  const cues = { pitch: "rising", pauses: 2, level: -30, wpm: 120 }
  assert.equal(describeDelivery(cues), "~120 words/min, 2 pauses, rising pitch, -30 dBFS")
  for (const settings of [{}, { expressions: true }, { shareDelivery: true }])
    assert.equal(withDelivery("test", cues, settings), "test")
  const both = { expressions: true, shareDelivery: true }
  assert.equal(withDelivery("test", undefined, both), "test")
  assert.match(withDelivery("test", cues, both), /test\n\n.*rising pitch/)
  assert.equal(describeDelivery({ pitch: "excited" }), "")
})
