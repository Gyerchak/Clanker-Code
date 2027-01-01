import test from "node:test"
import assert from "node:assert/strict"
import { createVoiceDraft } from "../src/context/voicedraft.js"
import { applyVoiceLinks, voiceLinks } from "../src/context/voicelinks.js"
import { combineQueued, nextPromptBatch, sdkCommand } from "../src/context/followups.js"
import { decodeVoicePCM } from "../src/context/voiceweb.js"

const note = {file:"example.wav",duration:2,peaks:[0,1,.5]}
const tick = () => new Promise(resolve => setImmediate(resolve))

function draftFixture(transcribe) {
  let text = "Previous text"
  const discard = [], warnings = []
  const finished = Promise.withResolvers()
  const draft = createVoiceDraft({
    start: () => ({finished:finished.promise, cancel(){}, stop(){ finished.resolve(note);return finished.promise }}),
    read:() => text, write:value => {text=value}, transcribe,
    discard:file => discard.push(file), warn:text => warnings.push(text),
  })
  return {draft,finished,discard,warnings,read:()=>text,edit:value=>{text=value}}
}

test("a stopped note waits for review, keeps edits and transfers to a prompt once",async()=>{
  const speech = Promise.withResolvers()
  const {draft,read,edit,discard} = draftFixture(() => speech.promise)
  draft.begin()
  assert.equal(draft.state().phase,"recording")
  draft.stop()
  await tick()
  assert.equal(draft.state().note,note)
  assert.equal(draft.take(),undefined)
  edit("Caption")
  speech.resolve(" Spoken message ")
  await tick()
  assert.equal(read(),"Caption\n\nSpoken message")
  edit("Edited before sending")
  assert.deepEqual(draft.take(),[note])
  draft.clear()
  assert.equal(draft.state(),undefined)
  assert.equal(read(),"Edited before sending")
  assert.deepEqual(discard,[])
  assert.equal(draft.take(),undefined)
})

test("discard ignores late recognition and preserves text that was edited",async()=>{
  const speech = Promise.withResolvers()
  const {draft,read,discard} = draftFixture(()=>speech.promise)
  draft.begin()
  draft.stop()
  await tick()
  draft.clear()
  speech.resolve("Unwanted")
  await tick()
  assert.deepEqual(discard,[note.file])
  assert.equal(draft.state(),undefined)
  assert.equal(read(),"Previous text")
  for (const edit of [false,true]) {
    const f = draftFixture(async()=>"Speech")
    f.draft.begin()
    f.draft.stop()
    await tick()
    if (edit) f.edit("Keep my edit")
    f.draft.clear()
    assert.equal(f.read(),edit ? "Keep my edit" : "Previous text")
  }
})

test("tab switch while recording cancels capture, late results cannot enter another tab",async()=>{
  const {draft,finished,discard,read} = draftFixture(async()=>"Wrong tab")
  draft.begin()
  draft.cancelRecording()
  finished.resolve(note)
  await tick()
  assert.deepEqual(discard,[note.file])
  assert.equal(read(),"Previous text")
})

test("failed recognition keeps the player and retry uses the same audio",async()=>{
  let tries=0
  const {draft,warnings,read} = draftFixture(async()=>++tries === 1 ? "" : "Try two")
  draft.begin()
  draft.stop()
  await tick()
  assert.equal(draft.state().phase,"failed")
  assert.equal(warnings.length,1)
  await draft.retry()
  assert.equal(read(),"Previous text\n\nTry two")
  assert.deepEqual(draft.take(),[note])
})

test("native replay with fresh IDs links duplicate transcripts by occurrence, skipping unrelated rows",()=>{
  const user = (id,extra) => ({id,type:"user",text:"A repeated prompt",...extra})
  const clip = {voiceNotes:[note]}
  const links = voiceLinks([user("a"),user("b",clip),user("c",{...clip,queued:true}),
    user("d",{...clip,unsent:true}),user("e",{...clip,fromChain:true})])
  assert.equal(links.length,1)
  assert.ok(!JSON.stringify(links).includes("repeated prompt"))
  const validate = file => file===note.file && {file,duration:note.duration}
  const replay = applyVoiceLinks([user("x"),user("y")],links,validate)
  assert.equal(replay[0].voiceNotes,undefined)
  assert.deepEqual(replay[1].voiceNotes,[note])
  assert.equal(applyVoiceLinks([user("x")],links,validate)[0].voiceNotes,undefined)
  assert.equal(applyVoiceLinks([user("b")],links,()=>undefined)[0].voiceNotes,undefined)
})

test("voice stays on its turn in a paused or ordinary queue, manual merges retain clips",()=>{
  const row = {text:"Audio",voiceNotes:[note]}
  for (const voice of [row,{text:row.text,extra:row}]) {
    const batch = queue => nextPromptBatch(queue,"codex",sdkCommand,"organized").count
    assert.equal(batch([{text:"First"},voice,{text:"Last"}]),1)
    assert.equal(batch([voice,{text:"Last"}]),1)
  }
  assert.deepEqual(combineQueued([row,{text:"Caption"},row]).voiceNotes,[note,note])
  assert.equal(combineQueued([row]).text,row.text)
})

test("browser PCM requires a canonical, bounded, even number of bytes",()=>{
  const input = Buffer.alloc(32_000,8)
  assert.deepEqual(decodeVoicePCM(input.toString("base64")),input)
  for(const value of [undefined,{},"","Zg==","//?/","file.wav","x".repeat(5120004)]) assert.equal(decodeVoicePCM(value),undefined)
})

test("audio mode freezes the recipient and bypasses transcription until explicitly requested",async()=>{
  const options={mode:"audio",backend:"auto",language:"pl"}
  let words="",calls=0
  const draft=createVoiceDraft({settings:()=>options,destination:()=>({model:"codex/demo",transport:"file"}),
    start:settings=>{
      assert.equal(settings.language,"pl")
      return {finished:Promise.resolve(note)}
    },
    read:()=>words,write:t=>{words=t},discard:assert.fail,warn:assert.fail,
    transcribe:async(file,settings)=>{calls++;assert.equal(settings.language,"pl");return "Transcript"},
  })
  draft.begin()
  options.mode="transcript"
  options.language="en"
  await tick()
  assert.equal(draft.state().phase,"review")
  assert.equal(draft.state().note.transport,"file")
  assert.equal(draft.state().note.model,"codex/demo")
  assert.equal(words,"")
  assert.equal(calls,0)
  await draft.toTranscript()
  assert.equal(words,"Transcript")
  assert.equal(calls,1)
  assert.deepEqual(draft.take(),[note])
})

test("unsupported input does not start capture and a stale target cannot read the recording",async()=>{
  const {recordingBlocks, audioTransportFor}=await import("../src/context/voiceprompt.js")
  const warnings=[]
  const draft=createVoiceDraft({settings:()=>({mode:"audio"}),destination:()=>({}),start:assert.fail,
    warn:value=>warnings.push(value)})
  draft.begin()
  assert.match(warnings[0],/No audio input/)
  assert.equal(draft.state(),undefined)
  assert.equal(audioTransportFor("codex/test","codex",{audio:true},false),"audio")
  assert.equal(audioTransportFor("codex/test","codex",{},true),"file")
  assert.equal(audioTransportFor("codex/test","codex",{},false),undefined)
  assert.equal(audioTransportFor("clanker/openai/gpt-audio-1.5","clanker",{},false),"audio")
  assert.equal(audioTransportFor("acode/google/gemini-2.5-flash","acode",{},false),"audio")
  for(const name of ["openai/gpt-5","google/gemini-2.5-flash-image","google/gemini-3.1-pro-tts","other/test"])
    assert.equal(audioTransportFor("clanker/"+name,"clanker",{},true),undefined)
  const model="codex/test"
  const input={...note,mode:"audio",model,transport:"audio"}
  assert.deepEqual(recordingBlocks([note],model,"audio",assert.fail),[])
  assert.throws(()=>recordingBlocks([input],"codex/new","audio",assert.fail),/another model/)
  assert.throws(()=>recordingBlocks([input],model,"file",assert.fail),/another model/)
  assert.throws(()=>recordingBlocks([input],model,"audio",()=>{throw Error("Invalid recording")}),/Invalid recording/)
  const read=()=>Buffer.from("RIFF")
  assert.deepEqual(recordingBlocks([input],model,"audio",read),[{type:"audio",mimeType:"audio/wav",data:"UklGRg=="}])
  const [file]=recordingBlocks([{...input,transport:"file"}],model,"file",read)
  assert.equal(file.type,"resource_link")
  assert.equal(file.mimeType,"audio/wav")
  assert.ok(file.uri.startsWith("file:"))
  assert.equal(file.data,undefined)
})
