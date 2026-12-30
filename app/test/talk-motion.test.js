import assert from "node:assert/strict"
import test from "node:test"
import { beginSpeech, followSpeech, needsSpeechLevels, speechLevels, wavLevels } from "../src/context/speechmotion.js"
import { screenCandidates } from "../src/context/studio-image.js"
import { listWork, openScreen } from "../src/context/workscope.js"
import { mkdir, mkdtemp, rm, symlink, writeFile, utimes } from "node:fs/promises"
import path from "node:path"
import { tmpdir } from "node:os"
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

test("workstations use project captures from matched work folders and reject stale images", async t => {
  const temp=await mkdtemp(path.join(tmpdir(),"clanker-scenes-"))
  t.after(()=>rm(temp,{recursive:true,force:true}))
  const root=path.join(temp,"work")
  const screens=path.join(root,"Garden","tests","showcase")
  await mkdir(screens,{recursive:true})
  const bytes=Buffer.alloc(64)
  for(const name of ["01.png","02.webp","private.png","demo.mov"])await writeFile(path.join(screens,name),bytes)
  await writeFile(path.join(root,"Garden","portrait.png"),bytes)
  const other=path.join(temp,"outside.png")
  await writeFile(other,bytes)
  if (process.platform!=="win32") await symlink(other,path.join(screens,"03.png"))
  await utimes(path.join(screens,"02.webp"),700,700)
  await utimes(path.join(screens,"demo.mov"),800,800)
  const projects=await listWork(root)
  const choices=await screenCandidates(projects,root)
  assert.deepEqual(choices.map(item=>item.kind),["image","video","image"])
  assert.match(choices[0].name,/01\.png$/)
  const first=choices[0]
  const data=studioDetails("1",{project:"Quiet\nstudy"},choices)
  assert.ok(data.includes("D\t1\tQuiet study\nS\t") && !data.includes(root))
  assert.deepEqual(await screenCandidates([{path:temp,name:".."}],root),[])
  const opened=await openScreen(root,first.entry)
  assert.equal(opened.size,bytes.length)
  await opened.handle.close()
  await writeFile(path.join(screens,"01.png"),Buffer.alloc(69))
  assert.equal(await openScreen(root,first.entry),undefined)
  const newer=await screenCandidates(projects,root)
  assert.notEqual(newer[0].key,first.key)
})

test("a named robot can request only numbered local answers and images", () => {
  const studio = studioIndex()
  const records = studio.write({sessions:[{id:"private-id",title:"Room",project:"Garden",agents:["Lumen\t1"]}]})
  assert.match(records, /\tGarden\nN\t1\tLumen 1\nEND\n$/)
  assert.deepEqual(studioAction("ASK\t20\t0123456789abcdef\t2"), {type:"ASK",key:"20",agent:"0123456789abcdef",index:2})
  assert.deepEqual(studioAction("IMAGE\t2\t7"), {type:"IMAGE",key:"2",index:7})
  assert.deepEqual(studioAction("IMAGE\t1\t8"), {type:"IMAGE",key:"1",index:8})
  for (const action of ["ASK\t2\t6\t1","ASK\t3\t0\t3","IMAGE\t1\t0128","IMAGE\t1\t../../unknown","REPLAY\tother","ASK\t0\t0\t0"])
    assert.equal(studioAction(action), undefined)
})
