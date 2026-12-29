import test from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import os from "node:os"
import { exportTranscript, jsonTranscript } from "../src/context/transcriptexport.js"

test("JSON exports loaded turns and delivery state, excluding private fields and undone messages", () => {
  const messages = Array.from({length:501}, (_,i) => ({type:"user", text:"message " + i}))
  messages.push(
    {type:"user",text:"[File A]",unsent:true,attachments:[{path:"work.txt",data:"private"}],voiceNotes:[{file:"private.wav",duration:3}]},
    {type:"assistant",model:"m",parts:[{type:"text",text:"ok"},{type:"tool",name:"read",input:"private",output:"private",status:"completed"},
      {type:"reasoning",text:"private"},{type:"compaction",text:"Summary"}]},
    {type:"notice",text:"Visible",record:{image:"private"}},
    {type:"user",id:"old",text:"private"}
  )
  const body = jsonTranscript({messages,revert:{messageID:"old"}},(text,files)=>files?.[0].path ?? text)
  assert.ok(!body.includes("private"))
  const rows = JSON.parse(body).messages
  assert.equal(rows.length,504)
  assert.equal(rows[0].text,"message 0")
  assert.equal(rows[500].text,"message 500")
  assert.deepEqual(rows[501],{type:"user",text:"work.txt",delivery:"held",voiceNotes:[{duration:3}]})
  assert.deepEqual(rows[502].parts.map(p=>p.type),["text","tool","compaction"])
})

test("exports refuse loading history and create private files without overwriting earlier ones",async t=>{
  const cwd = await mkdtemp(path.join(os.tmpdir(),"clanker-export-"))
  t.after(()=>rm(cwd,{recursive:true,force:true}))
  const s = {cwd,sessionID:"sessionXX",messages:[],booting:true}
  let renders=0
  const save = () => exportTranscript(s,"md",()=>String(++renders))
  await assert.rejects(save(),/still loading/)
  assert.deepEqual(await readdir(cwd),[])
  s.booting=false
  const original=path.join(cwd,"session-sessionX.md")
  await writeFile(original,"original")
  const [a,b]=await Promise.all([save(),save()])
  assert.equal(await readFile(original,"utf8"),"original")
  assert.notEqual(a.file,b.file)
  assert.equal(await readFile(a.file,"utf8"),a.body)
  assert.equal(renders,2)
  if (process.platform!=="win32") assert.equal((await stat(a.file)).mode&0o777,0o600)
})
