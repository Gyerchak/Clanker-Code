import assert from "node:assert/strict"
import test from "node:test"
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
  for(const index of ["00","128","999","-1","/run"])assert.equal(studioAction("IMAGE\t8\t"+index),undefined)
  const screens=Array.from({length:135},(_,i)=>({name:"Photo "+i,key:"thumb"+i}))
  assert.equal(studioDetails("8",{},screens).split("\n").filter(line=>line.startsWith("S\t")).length,128)
  assert.deepEqual(studioAction("READY"),{type:"READY"})
  assert.deepEqual(studioAction("REFRESH"),{type:"REFRESH"})
  assert.deepEqual(studioAction("INSPECT\t72"),{type:"INSPECT",key:"72"})
  assert.deepEqual(studioAction("TIP\t2"),{type:"TIP",key:"2"})
})
