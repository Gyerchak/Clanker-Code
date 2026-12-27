import test from "node:test"
import assert from "node:assert/strict"
import {join} from "node:path"
import {tmpdir} from "node:os"
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,symlinkSync,writeFileSync} from "node:fs"
import {localChat,records,recordNotice,remoteNotice} from "../src/context/localrecord.js"
import {writeRecordPage} from "../src/context/recordpage.js"

test("the offline page includes original images, escapes local text and isolates the local copy",t=>{
  const dir=mkdtempSync(join(tmpdir(),"local-report-"))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const local=join(dir,"local-record")
  mkdirSync(local)
  const title='Private title <img src=x onerror=alert(1)>'
  writeFileSync(join(local,"title.txt"),title)
  writeFileSync(join(local,"source.txt"),"https://other.invalid/")
  const png=join(local,"chat.png")
  copyFileSync(records()[0].path,png)
  const read=()=>readFileSync(writeRecordPage(dir),"utf8")
  const html=read()
  assert.match(html,/Private title &lt;img/)
  assert.ok(!html.includes(title))
  assert.ok(!html.includes("https://other.invalid/"))
  assert.equal(html.match(/<img loading="eager"/g)?.length,3)
  assert.equal(html.match(/src="chat.png"/g)?.length,1)
  assert.ok(!JSON.stringify(remoteNotice(recordNotice())).includes("Private title"))
  writeFileSync(png,Buffer.alloc(64))
  assert.equal(localChat(dir),undefined)
  assert.equal(read().match(/<img loading="eager"/g)?.length,2)
  if(process.platform!=="win32"){
    rmSync(png)
    symlinkSync(records()[0].path,png)
    assert.equal(localChat(dir),undefined)
  }
})
