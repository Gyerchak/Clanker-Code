import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { spawnSync } from "node:child_process"
import test from "node:test"
import { boxApproval, boxWorkspace } from "../src/context/repo-box.js"

test("local Auto groups a box and its projects without absorbing siblings",()=>{
  const root=path.resolve("sample")
  assert.equal(boxWorkspace(root,root),root)
  assert.equal(boxWorkspace(path.join(root,"Projekt","two"),root),root)
  assert.equal(boxWorkspace(root+"-copy",root),root+"-copy")
  assert.equal(boxWorkspace(path.dirname(root),root),path.dirname(root))
})

test("box approval survives a window, elects a single owner and rejects stale or publishing actions",t=>{
  const dir=mkdtempSync(path.join(tmpdir(),"clanker-local-auto-"))
  const box=path.join(dir,"box")
  const owner=boxApproval(dir,box,"a"), other=boxApproval(dir,box,"b")
  t.after(()=>{owner.close();other.close();rmSync(dir,{recursive:true,force:true,maxRetries:3})})
  const settings={action:"commit",trigger:"change",idle:false,minutes:15,writer:true,model:"codex/gpt-6.2-sol",effort:"low"}
  assert.equal(owner.read(),undefined)
  assert.throws(()=>owner.enable({...settings,action:"release"},["work"]),/local repositories/)
  assert.throws(()=>owner.enable({...settings,action:"push"},["work"]),/local repositories/)
  const first=owner.enable(settings,["work"])
  assert.equal(other.read(),undefined)
  const script=`
    import {boxApproval} from "${new URL("../src/context/repo-box.js",import.meta.url).href}"
    const handle=boxApproval(process.argv[1],process.argv[2],"a")
    const row=handle.read()
    process.exitCode=handle.claim(row)?11:10
    handle.close()
  `
  const contender=()=>spawnSync(process.execPath,["--input-type=module","-e",script,dir,box],{cwd:dir,stdio:"inherit"}).status
  assert.equal(contender(),10)
  owner.release(first)
  assert.equal(contender(),11)
  assert.equal(owner.claim(owner.read()),true)
  const second=owner.enable({...settings,effort:"high"},["work"])
  owner.disable(first)
  owner.update(first,"stale")
  assert.equal(owner.read().revision,second)
  assert.equal(owner.read().effort,"high")
  assert.equal(owner.read().idle,false)
  owner.disable(second)
  assert.equal(owner.read(),undefined)
})
