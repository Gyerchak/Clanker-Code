import assert from "node:assert/strict"
import test from "node:test"
import { studioPlayback } from "../src/context/studio-playback.js"
import { studioAction, studioBuddy, studioDetails, studioIndex } from "../src/context/studio-protocol.js"

test("studio desks retain handles across reorder and discard expired handles",()=>{
  const studio=studioIndex()
  const a={id:"internal-session-id", title:"Łódź\tweather\nDONE", status:"Running",tasks:[{kind:"subagent"},{kind:"tool"}]}
  const b={id:"test-2", title:"Radio",status:"Idle"}
  const first=studio.write({folder:"Main",sessions:[a,b]})
  assert.equal(first,"C\tMain\nR\t1\tŁódź weather DONE\tRunning\t1\nR\t2\tRadio\tIdle\t0\nEND\n")
  assert.equal(studio.session("1"),a.id)
  assert.equal(studio.session("2"),b.id)
  assert.ok(!first.includes(a.id))
  assert.ok(studio.write({sessions:[b,a]}).includes("R\t1\tŁódź"))
  studio.write({sessions:[b]})
  assert.equal(studio.session("1"),undefined)
  assert.ok(studio.write({sessions:[a,b]}).includes("R\t3\tŁódź"))
})

test("studio projection carries only bounded display text and metadata",()=>{
  const payload=studioDetails("8",{tasks:[{kind:"shell",status:"Running",title:"Test",output:"private result"}],
    work:[{name:"file.txt",path:"/private/location",size:9}],messages:[
      {role:"user",text:"First"},
      {role:"assistant",text:"New\nQUIT\t" + "x".repeat(9000)},
    ]})
  assert.ok(!payload.includes("private"))
  const lines=payload.trim().split("\n")
  assert.equal(lines.length,6)
  assert.equal(lines[0],"D\t8")
  assert.equal(lines.at(-1),"DONE")
  assert.ok(lines[2].startsWith("M\tAgent\tNew QUIT "))
  assert.equal(lines[2].split("\t")[3].length,1600)
  assert.match(lines[4],/^W\t9 B\tfile\.txt/)
  assert.equal(studioBuddy({name:"Sky\n",look:"sky",speaking:true,enabled:true},"pl"),"P\tSky \tsky\t1\t1\t\t1\tpl\n")
})

test("game input is limited to desk handles, fixed tips, refresh and readiness",()=>{
  for (const bad of ["","OPEN","DELETE","SEND\tmessage","INSPECT\t/folder","INSPECT\t-1","INSPECT\t0","INSPECT\t1\t2","TIP\t-1","TIP\t4","TIP\t00","TIP\tSomething"])assert.equal(studioAction(bad),undefined,bad)
  assert.deepEqual(studioAction("IMAGE\t8\t127"),{type:"IMAGE",key:"8",index:127})
  for(const index of ["00","10000000000","-1","/run"])assert.equal(studioAction("IMAGE\t8\t"+index),undefined)
  assert.equal(studioAction("IMAGE\t8\t130").index,130)
  const screens=Array.from({length:135},(_,i)=>({name:"Photo "+i,key:"thumb"+i}))
  assert.equal(studioDetails("8",{},screens).split("\n").filter(line=>line.startsWith("S\t")).length,135)
  assert.deepEqual(studioAction("READY"),{type:"READY"})
  assert.deepEqual(studioAction("REFRESH"),{type:"REFRESH"})
  assert.deepEqual(studioAction("INSPECT\t72"),{type:"INSPECT",key:"72"})
  assert.deepEqual(studioAction("TIP\t2"),{type:"TIP",key:"2"})
})

test("the PC projects all message links with opaque IDs in newest-first order",()=>{
  const key="0123456789abcdef"
  const messages=Array.from({length:650},(_,i)=>({id:"private-"+i,role:"assistant",text:"Message "+i}))
  messages[1].screenKey=key
  const lines=studioDetails("8",{messages},[{name:"Demo",kind:"video",key,messageId:messages[1].id}]).trim().split("\n")
  assert.equal(lines.length,653)
  assert.ok(lines[2].includes("Message 649"))
  assert.ok(!lines.join("").includes("private-"))
  const row=lines.at(-3).split("\t")
  assert.equal(row[5],key)
  assert.match(row[4],/^[a-f0-9]{16}$/)
  assert.deepEqual(lines[1].split("\t"),["S","Demo",key,"video",row[4]])
})

test("playback survives reorder, cancels stale frames and stops on close",async()=>{
  const key="0123456789abcdef",room={key:"8",images:[{key}]}
  const action=studioAction("MEDIA\t8\t"+key+"\t1\t2\t3\t45")
  assert.deepEqual(action,{type:"MEDIA",key:"8",capture:key,serial:"1",preview:false,zoom:true,page:3,angle:45})
  for(const bad of ["MEDIA\t8\t/etc/passwd\t1\t2\t3\t45","MEDIA\t8\t"+key+"\t1\t2\t3\t360","STOP\t1"])
    assert.equal(studioAction(bad),undefined)
  assert.equal(studioAction("STOP").type,"STOP")
  const jobs=[],sent=[]
  const playback=studioPlayback(async(source,options)=>{
    const done=Promise.withResolvers()
    jobs.push({...options,done})
    await done.promise
    await options.frame(Buffer.alloc(544*306*4))
    return {pages:5}
  },bytes=>sent.push(bytes.subarray(0,bytes.indexOf(10)).toString()))
  await playback.play({...action,key:"9"},room)
  await playback.play({...action,capture:"missing"},room)
  assert.equal(jobs.length,0)
  const first=playback.play(action,room)
  playback.retain({...room,images:[{key:"other"},...room.images]})
  assert.equal(jobs[0].signal.aborted,false)
  const replay=playback.play({...action,serial:"2"},room)
  assert.equal(jobs[0].signal.aborted,true)
  jobs[0].done.resolve()
  jobs[1].done.resolve()
  await Promise.all([first,replay])
  assert.deepEqual(sent,["PIX\t8\t2\t665856","MEDIAEND\t8\t2\t5"])
  const pending=playback.play(action,room)
  playback.stop()
  assert.equal(jobs[2].signal.aborted,true)
  jobs[2].done.resolve()
  await pending
  assert.equal(sent.length,2)
})
