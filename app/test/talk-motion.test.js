import assert from "node:assert/strict"
import test from "node:test"
import { beginSpeech, followSpeech, needsSpeechLevels, speechLevels, wavLevels } from "../src/context/speechmotion.js"
import { screenCandidates } from "../src/context/studio-image.js"
import { studioAction, studioDetails, studioIndex } from "../src/context/studio-protocol.js"

test("the avatar follows silence and speech on either stereo channel", () => {
  const pcm = Buffer.alloc(512 * 3 * 4)
  for (let frame = 512; frame < 1024; frame++) pcm.writeInt16LE(8500, frame * 4 + 2)
  const wave = Buffer.alloc(44 + pcm.length)
  wave.write("RIFF")
  wave.writeUInt32LE(wave.length - 8, 4)
  wave.write("WAVEfmt ", 8)
  wave.writeUInt32LE(16, 16)
  wave.writeUInt16LE(1, 20)
  wave.writeUInt16LE(2, 22)
  wave.writeUInt32LE(16000, 24)
  wave.writeUInt32LE(64000, 28)
  wave.writeUInt16LE(4, 32)
  wave.writeUInt16LE(16, 34)
  wave.write("data", 36)
  wave.writeUInt32LE(pcm.length, 40)
  pcm.copy(wave, 44)
  assert.deepEqual(wavLevels(wave), [0, 100, 0])
  assert.deepEqual(wavLevels(wave.subarray(0, -1)), [])
  wave.writeUInt16LE(3, 20)
  assert.deepEqual(wavLevels(wave), [])
  assert.deepEqual(speechLevels(pcm, 0, 2), [])
})

test("replay seeks without a stale stop cancelling the next clip in either window", () => {
  const a = [], b = []
  assert.equal(needsSpeechLevels(), false)
  const leave = followSpeech(level => a.push(level))
  const stop = beginSpeech([0, ...Array(200).fill(60)], .05)
  const leaveGame = followSpeech(level => b.push(level))
  const end = beginSpeech(Array(200).fill(90))
  stop()
  assert.deepEqual(a, [60, 0, 90])
  assert.deepEqual(b, a)
  leave()
  end()
  assert.equal(b.at(-1), 0)
  assert.equal(a.at(-1), 90)
  leaveGame()
  assert.equal(needsSpeechLevels(), false)
})

test("studio image choices exclude drafts, unsupported files and other projects", () => {
  const chat = {type:"user", id:"one", attachments:[{kind:"image", path:"/a/example.png"}]}
  const sources = screenCandidates([chat, {...chat, queued:true}, {...chat, unsent:true}, {...chat, fromChain:true}], [
    {name:"../outside.png", size:234}, {name:"inside.png", size:450}, {name:"clip.mp4", size:4},
    {name:"large.jpeg", size:20_000_000},
  ], "/work/current")
  assert.deepEqual(sources.map(s => s.name), ["example.png", "inside.png"])
  const data = studioDetails("1", {project:"Quiet\nstudy"}, sources)
  assert.equal(data, "D\t1\tQuiet study\nS\texample.png\nS\tinside.png\nDONE\n")
  assert.equal(screenCandidates(Array(25).fill(chat)).length, 8)
})

test("a named robot can request only numbered local answers and images", () => {
  const studio = studioIndex()
  const records = studio.write({sessions:[{id:"private-id",title:"Room",project:"Garden",agents:["Lumen\t1"]}]})
  assert.match(records, /\tGarden\nN\t1\tLumen 1\nEND\n$/)
  assert.deepEqual(studioAction("ASK\t20\t5\t2"), {type:"ASK",key:"20",agent:5,index:2})
  assert.deepEqual(studioAction("IMAGE\t2\t7"), {type:"IMAGE",key:"2",index:7})
  for (const action of ["ASK\t2\t6\t1","ASK\t3\t0\t3","IMAGE\t1\t8","IMAGE\t1\t../../unknown","REPLAY\tother","ASK\t0\t0\t0"])
    assert.equal(studioAction(action), undefined)
})
