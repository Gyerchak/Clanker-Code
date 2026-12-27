import test from "node:test"
import assert from "node:assert/strict"
import { commandGuide } from "../src/context/featureguide.js"
import { storageDirectory } from "../src/context/storage.js"
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, realpathSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"

test("guide presents aliases and alternate keys without invoking a command",()=>{
  const keys=id=>({leader:["ctrl+x"],"tab.goto.1":["ctrl+shift+1","ctrl+x → 1"],"queue":["alt+a"]}[id] ?? [])
  const commands=[
    {id:"tab.goto.1",title:"Go to tab 1",palette:false},
    {id:"queue",title:"Prompt queue",slash:"prompts",slashAliases:["waiting"],run:()=>assert.fail("must not submit")},
    {id:"bare",title:"Connection settings",slash:"connect"},
  ]
  const all=commandGuide([...commands,commands[0]],keys)
  assert.equal(all.length,4)
  assert.match(all[0].body,/Esc/)
  assert.match(all[1].summary,/ctrl\+shift\+1/)
  assert.match(all[2].body,/\/waiting/)
  const shortcuts=commandGuide(commands,keys,true)
  assert.equal(shortcuts.length,3)
  assert.match(shortcuts[1].title,/ctrl\+x → 1/)
  assert.equal(shortcuts[2].summary,"Prompt queue")
})

test("existing state moves once, old paths work and independent installs never merge",t=>{
  const dir=mkdtempSync(path.join(tmpdir(),"clanker-rename-"))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const old=path.join(dir,"agent-code"), now=path.join(dir,"clanker-code")
  mkdirSync(old)
  writeFileSync(path.join(old,"draft"),"preserved")
  assert.equal(storageDirectory(dir),now)
  assert.equal(realpathSync(old),realpathSync(now))
  assert.equal(readFileSync(path.join(now,"draft"),"utf8"),"preserved")
  assert.equal(storageDirectory(dir),now)
  rmSync(old)
  mkdirSync(old)
  writeFileSync(path.join(old,"draft"),"separate")
  assert.equal(storageDirectory(dir),now)
  assert.equal(readFileSync(path.join(now,"draft"),"utf8"),"preserved")
  assert.equal(readFileSync(path.join(old,"draft"),"utf8"),"separate")
})

import { projectInstructions, assignmentFile } from "../src/context/workerfiles.js"
import { symlinkSync } from "node:fs"

test("local workflow details read workspace instructions and show metadata without reading selected files",t=>{
  const dir=mkdtempSync(path.join(tmpdir(),"clanker-files-"))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const workspace=path.join(dir,"workspace")
  mkdirSync(workspace)
  writeFileSync(path.join(dir,"outside"),"hidden")
  writeFileSync(path.join(workspace,"work.txt"),"secret")
  assert.equal(assignmentFile(workspace,"../outside"),"../outside")
  assert.match(assignmentFile(workspace,"work.txt"),/6 bytes/)
  assert.doesNotMatch(assignmentFile(workspace,"work.txt"),/secret/)
  const instructions=path.join(workspace,"AGENTS.md")
  if (process.platform !== "win32") {
    symlinkSync("../outside",instructions)
    assert.equal(projectInstructions(workspace),undefined)
    rmSync(instructions)
  }
  writeFileSync(instructions,"Review the build.")
  assert.match(projectInstructions(workspace),/Review the build\./)
})
