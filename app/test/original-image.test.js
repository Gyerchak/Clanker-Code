import test from "node:test"
import assert from "node:assert/strict"
import {execFileSync} from "node:child_process"
import {mkdtempSync,rmSync,symlinkSync,writeFileSync} from "node:fs"
import {join} from "node:path"
import {tmpdir} from "node:os"
import {imageAvailable,openChatImage} from "../src/context/originalimage.js"

function scratch(t){
  const dir=mkdtempSync(join(tmpdir(),"original-view-"))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}

test("original image lookup is opt-in and limited to one user attachment in this chat",async t=>{
  const dir=scratch(t)
  const path=join(dir,"full.PNG")
  writeFileSync(path,"original bytes")
  const item={kind:"image",name:"full.PNG",path}
  const msg={type:"user",id:"message",attachments:[item]}
  const get=(messages=[msg],query="image=message&index=0",enabled=true)=>openChatImage(messages,new URLSearchParams(query),enabled)
  assert.equal(imageAvailable(item,false),false)
  assert.equal(imageAvailable(item,true),true)
  const image=await get()
  assert.equal(image.type,"image/png")
  try {assert.equal(await image.handle.readFile("utf8"),"original bytes")} finally {await image.handle.close()}
  assert.equal(await get([],undefined,true),undefined)
  assert.equal(await get(undefined,undefined,false),undefined)
  assert.equal(await get([msg,msg]),undefined)
  assert.equal(await get([{...msg,type:"assistant"}]),undefined)
  for(const query of ["image=message&index=1","image=else&index=0","image=message&index=0&path=foo","index=0","image=message&index=../file"])
    assert.equal(await get([msg],query),undefined)
  item.kind="text"
  assert.equal(await get(),undefined)
  item.kind="image"
  item.path=join(dir,"document.svg")
  writeFileSync(item.path,"<svg/>")
  assert.equal(await get(),undefined)
  if (process.platform!=="win32"){
    item.path=join(dir,"alias.png")
    symlinkSync(path,item.path)
    assert.equal(await get(),undefined)
  }
})

test("clipboard originals are stored once in a private cache without raw bytes in metadata",t=>{
  const cwd=scratch(t)
  const moduleUrl=new URL("../src/context/originalimage.js",import.meta.url).href
  execFileSync(process.execPath,["--input-type=module","-e",`
    import assert from "node:assert/strict"
    import {readFileSync,readdirSync,statSync} from "node:fs"
    import {cacheOriginal,originalPath} from ${JSON.stringify(moduleUrl)}
    const item={kind:"image",mime:"image/png",data:Buffer.from("photo").toString("base64")}
    const originalId=cacheOriginal(item)
    assert.equal(originalId,cacheOriginal(item))
    const path=originalPath({kind:item.kind,mime:item.mime,originalId})
    assert.equal(readFileSync(path,"utf8"),"photo")
    if (process.platform!=="win32")assert.equal(statSync(path).mode&0o777,0o600)
    assert.equal(readdirSync("clanker-code/image-originals").length,1)
    assert.equal(originalPath({...item,originalId:"../other"}),undefined)
    assert.equal(cacheOriginal({...item,path:"file.png"}),undefined)
  `],{cwd,env:{...process.env,XDG_CONFIG_HOME:cwd,XDG_CACHE_HOME:cwd,XDG_STATE_HOME:cwd,XDG_DATA_HOME:cwd},stdio:"pipe"})
})
