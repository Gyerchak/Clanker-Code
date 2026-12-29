import {test} from "node:test"
import assert from "node:assert/strict"
import { resolveSelection, changeSelection, scopeRows, selectionFor, setupPrompt } from "../tools/setup/plan.mjs"
import { gpuTasks, hardwareSummary, nvidiaDevices, targetState } from "../tools/setup/gpu.mjs"
import { scanTools } from "../tools/setup/index.mjs"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"

const hardware={platform:"linux",arch:"x64",dist:"arch",ramMiB:16000,cpuCount:8,gpus:[]}
const item=(id,kind,features,depends=[],recommended=false)=>({id,kind,features,depends,recommended,group:"Group",title:id,
  steps:["Check "+id,"Configure "+id],reason:"Missing "+id,verify:"Verify "+id})
const rows=[
  item("weights","setup",["voice"],["reader"],true),
  item("dictation","install",["voice"],["runtime"]),
  item("reader","install",["voice"],["runtime","alreadyInstalled"]),
  item("runtime","install",["development"]),
  item("editor","install",["creator"]),
]
const view={hardware,rows}
test("a feature picker includes only needed dependencies and respects manual overrides",()=>{
  assert.deepEqual(scopeRows(rows,"voice").map(row=>row.id),["weights","dictation","reader","runtime"])
  const base=selectionFor(rows)
  assert.deepEqual([...base],["weights"])
  assert.deepEqual(resolveSelection(rows,base).ordered.map(row=>row.id),["runtime","reader","weights"])
  const both=changeSelection(rows,base,"dictation")
  const left=changeSelection(rows,both,"weights")
  assert.deepEqual([...resolveSelection(rows,left).selected],["runtime","dictation"])
  assert.deepEqual([...changeSelection(rows,both,"runtime")],[])
  assert.deepEqual([...base],["weights"])
  assert.throws(()=>resolveSelection([item("a","install",[],["b"]),item("b","setup",[],["a"])],new Set(["a"])),/Circular/)
  assert.equal(setupPrompt(view,new Set()),"")
  assert.equal(setupPrompt({hardware,rows:[]},base),"")
})

test("reviewed plans omit ready and unselected items, keep graph order, permissions and verification",()=>{
  const text=setupPrompt(view,selectionFor(rows),{installTools:false,downloads:false})
  assert.match(text,/1\. Install · runtime/)
  assert.match(text,/2\. Install · reader/)
  assert.match(text,/3\. Set up · weights/)
  assert.match(text,/Requires completed item\(s\) 2/)
  assert.match(text,/software installation, downloads/)
  assert.match(text,/Verify weights/)
  assert.match(text,/Do not sign in/)
  assert.doesNotMatch(text,/alreadyInstalled|dictation|editor/)
  assert.equal(text.match(/Install · runtime/g)?.length,1)
  assert.notEqual(text,setupPrompt(view,selectionFor(rows),{installTools:true,downloads:true}))
})

test("hardware reports recognize device-specific targeting, use stable prompt data and skip unsupported systems",()=>{
  const devices=nvidiaDevices("00000000:01:00.0, NVIDIA GeForce RTX 3060, 12288, 9755, 600.10\ninvalid\n00000000:02:00.0, NVIDIA GeForce RTX 5090, 32768, [N/A], 600.10")
  assert.equal(devices.length,2)
  assert.equal(devices[0].pci,"0000:01:00.0")
  assert.equal(devices[1].freeMiB,0)
  const machine={...hardware,gpus:devices}
  assert.equal(gpuTasks(machine).length,1)
  assert.equal(gpuTasks(machine)[0].recommended,false)
  assert.equal(gpuTasks({...machine,platform:"win32"}).length,0)
  assert.equal(gpuTasks({...machine,arch:"arm64"}).length,0)
  assert.equal(gpuTasks({...machine,gpus:[devices[1]]}).length,0)
  assert.equal(targetState(devices[0].pci,"live","0000:02:00.0"),"other")
  assert.equal(targetState(devices[0].pci,"live","all"),"targeted")
  assert.equal(targetState(devices[0].pci,"unloaded","all"),"absent")
  devices[0].unlock=targetState(devices[0].pci,"live","0000:02:00.0,0000:01:00.0")
  assert.equal(gpuTasks(machine).length,0)
  assert.match(hardwareSummary(machine,true),/already targeted/)
  const prompt=setupPrompt({...view,hardware:machine},selectionFor(rows))
  devices[0].freeMiB=100
  assert.equal(setupPrompt({...view,hardware:machine},selectionFor(rows)),prompt)
  assert.doesNotMatch(prompt,/GPU Unlock/)
})

test("a new scan removes satisfied checks and does not include credentials, user text or unrelated configuration", async t=>{
  const home=mkdtempSync(join(tmpdir(),"clanker-setup-"))
  t.after(()=>rmSync(home,{force:true,recursive:true}))
  const marker="never-include-this"
  const context={home,root:home,env:{PATH:join(home,"bin")},config:{promptHistory:[marker],providers:{custom:{apiKey:marker}},voice:{kokoroVoice:marker}},hardware,system:false}
  const scan=await scanTools(context)
  assert.ok(scan.rows.some(row=>row.id==="git"))
  assert.ok(scan.rows.some(row=>row.id==="kokoro"))
  const text=setupPrompt(scan,selectionFor(scan.rows,"all"))
  assert.ok(!text.includes(marker))
  assert.doesNotMatch(text,/\b(?:claude|codex|opencode) (?:auth )?login\b|\bcurl\b[^\n]*\|\s*(?:sh|bash)\b/)
  assert.equal(new Set(scan.rows.map(row=>row.id)).size,scan.rows.length)
  mkdirSync(join(home,"bin"))
  writeFileSync(join(home,"bin","git"),"#!/bin/sh\nexit 99",{mode:0o755})
  const next=await scanTools(context)
  assert.ok(!next.rows.some(row=>row.id==="git"))
  assert.equal(setupPrompt(next,new Set(["git"])),"")
})

test("the selected platform supplies package lookup and verification without cross-platform commands",async t=>{
  const home=mkdtempSync(join(tmpdir(),"clanker-pkg-"))
  t.after(()=>rmSync(home,{force:true,recursive:true}))
  const program=join(home,"apt")
  writeFileSync(program,"#!/bin/sh\nexit 99",{mode:0o755})
  const context={home,root:home,env:{PATH:home},hardware,system:false}
  const scan=await scanTools(context)
  const text=setupPrompt(scan,new Set(["poppler"]))
  assert.match(text,/apt-cache policy poppler-utils/)
  assert.match(text,/apt-get install poppler-utils/)
  assert.doesNotMatch(text,/winget|brew install|pacman|dnf install/)
  assert.match(text,/pdfinfo/)
})
