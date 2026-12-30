import test from "node:test"
import assert from "node:assert/strict"
import { audioPromptTarget, captureVoice, voiceFields } from "../web/voicenote.js"

test("recording drafts keep local replay separate from sending audio to a model or file tool", () => {
  const pcm = "AAAA"
  const note = {pcm, blob: {}, settings: {language: "pl"}, device: "private"}
  assert.deepEqual(voiceFields(), {})
  assert.deepEqual(voiceFields(note), {voicePCM: pcm})
  for (const transport of ["audio", "file"]) {
    const tab = {key: "one", audioPrompt: true, modelValue: "example/model", audioTransport: transport}
    const target = audioPromptTarget(tab, "one")
    assert.deepEqual(target, {key: "one", model: "example/model", transport})
    assert.deepEqual(voiceFields({...note, target}), {
      voicePCM: pcm, voiceMode: "audio", voiceModel: "example/model", voiceTransport: transport,
    })
    assert.equal(audioPromptTarget(tab, "two"), undefined)
    for (const invalid of [{audioPrompt: false}, {modelValue: ""}, {audioTransport: "unknown"}])
      assert.equal(audioPromptTarget({...tab, ...invalid}, "one"), undefined)
  }
  assert.equal(audioPromptTarget(undefined, undefined), undefined)
})

test("microphone selection requests an exact device and stops a late stream after cancellation", async t => {
  const {promise, resolve} = Promise.withResolvers()
  let constraints, stopped = 0, closed = 0
  const mediaDevices = {getUserMedia(options) { constraints = options; return promise }}
  class Context {
    sampleRate = 16000
    async resume() {}
    async close() { closed++ }
  }
  for (const [object, key, value] of [[navigator, "mediaDevices", mediaDevices], [globalThis, "AudioContext", Context]]) {
    const previous = Object.getOwnPropertyDescriptor(object, key)
    Object.defineProperty(object, key, {value, configurable: true})
    t.after(() => previous ? Object.defineProperty(object, key, previous) : delete object[key])
  }
  const job = captureVoice(() => assert.fail(), "chosen")
  assert.deepEqual(constraints, {video: false, audio: {channelCount: 1, deviceId: {exact: "chosen"}}})
  job.cancel()
  resolve({getTracks: () => [{stop() { stopped++ }}]})
  assert.equal(await job.ready, false)
  assert.equal(stopped, 1)
  assert.equal(closed, 1)
})
