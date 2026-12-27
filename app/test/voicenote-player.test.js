import assert from "node:assert/strict"
import {test} from "node:test"
import {voiceNotePlayback, voiceTime, voiceWaveform} from "../src/context/voicenote-player.js"

test("the waveform fits its cells and preserves peaks when compressed", () => {
  assert.equal(voiceWaveform([0, 1, 0.3, 0.6], 2), "█▅")
  assert.equal(voiceWaveform([0.3, 1], 4), "▃▃██")
  assert.equal(voiceWaveform([], 3), "───")
  assert.equal(voiceWaveform([1], 0), "")
  assert.equal(voiceTime(63.9), "1:03")
})

test("inline voice players coordinate playback, seek, errors and cleanup", () => {
  let time = 0
  const calls = []
  const play = (file, from, finish) => {
    const call = {file, from, finish, stops: 0}
    calls.push(call)
    return () => call.stops++
  }
  let firstState, secondState
  const first = voiceNotePlayback(play, state => { firstState = state }, () => time)
  const second = voiceNotePlayback(play, state => { secondState = state }, () => time)
  first.load("/synthetic/first.wav", 9)
  second.load("/synthetic/second.wav", 4)
  first.toggle()
  time = 1200
  first.tick()
  assert.deepEqual(firstState, {elapsed: 1.2, playing: true, failed: false})
  first.seek(5)
  assert.equal(calls[0].stops, 1)
  assert.equal(calls[1].from, 5)
  calls[0].finish(new Error("stale callback"))
  assert.deepEqual(firstState, {elapsed: 5, playing: true, failed: false})

  second.toggle()
  assert.deepEqual(firstState, {elapsed: 5, playing: false, failed: false})
  assert.equal(calls[1].stops, 1)
  calls[2].finish(new Error("synthetic playback failure"))
  assert.deepEqual(secondState, {elapsed: 0, playing: false, failed: true})
  second.seek(2)
  assert.equal(calls.length, 3)
  assert.deepEqual(secondState, {elapsed: 2, playing: false, failed: false})
  second.toggle()
  assert.equal(calls[3].from, 2)
  calls[3].finish()
  assert.deepEqual(secondState, {elapsed: 4, playing: false, failed: false})
  second.toggle()
  assert.equal(calls[4].from, 0)
  second.dispose()
  assert.equal(calls[4].stops, 1)
  first.toggle()
  assert.equal(calls[5].from, 5)
  first.toggle()
  assert.equal(calls[5].stops, 1)
})
