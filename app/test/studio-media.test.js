import test from "node:test"
import assert from "node:assert/strict"
import {execFileSync,spawnSync} from "node:child_process"
import {mkdtempSync,mkdirSync,readFileSync,rmSync,statSync,symlinkSync,writeFileSync} from "node:fs"
import {join} from "node:path"
import {tmpdir} from "node:os"
import {toolRoot} from "../tools/catalog.mjs"
import {assets,catalog,library,lookup} from "../tools/studio/assets.mjs"

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),"studio-media-"))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const env={...process.env,CLANKER_BOX_DIR:join(dir,"box"),XDG_DATA_HOME:join(dir,"data"),XDG_CONFIG_HOME:join(dir,"config")}
  delete env.CLANKER_MAIN_CONFIG
  const run=(...args)=>execFileSync(process.execPath,[join(toolRoot,"studio.mjs"),...args],{cwd:dir,env,encoding:"utf8",stdio:"pipe"})
  return {dir,run,env,root:library(env)}
}

test("assets stay scoped, reject unsafe paths and never replace an existing source",t=>{
  const {dir,env,root}=fixture(t)
  assert.equal(root,join(dir,"box/assets"))
  assert.equal(library({...env,CLANKER_BOX_DIR:""}),join(dir,"data/clanker-code/assets"))
  const src=join(dir,"a.png")
  writeFileSync(src,"source")
  const [copy]=assets(["add","own-characters","Żaba",src],root).files
  assert.equal(lookup("OWN-ŻABA",catalog(root)).files[0],copy)
  if(process.platform!=="win32")assert.equal(statSync(copy).mode&0o777,0o600)
  writeFileSync(src,"different")
  assert.throws(()=>assets(["add","own-characters","Żaba",src],root))
  assert.throws(()=>assets(["add","own-places","../escape",src],root))
  assert.throws(()=>assets(["add","own-places","Żaba",src],root))
  assert.equal(readFileSync(copy,"utf8"),"source")
  if(process.platform!=="win32"){
    symlinkSync(dir,join(root,"own-places","own-Hill"),"dir")
    assert.throws(()=>assets(["add","own-places","Hill",src],root))
    assert.equal(catalog(root).length,1)
  }
})

test("plan resolves only named entries and stops on unknown or ambiguous names",t=>{
  const {dir,run,root}=fixture(t)
  writeFileSync(join(dir,"guide.png"),"test")
  writeFileSync(join(dir,"other.wav"),"test")
  run("assets","add","own-pictures","Ink","guide.png")
  run("assets","add","own-sound","Noise","other.wav")
  run("plan","assets","--brief","Use own-Ink, own-INK and shown-Ink.","--out","take")
  const project=JSON.parse(readFileSync(join(dir,"take/project.json")))
  assert.deepEqual(project.assets.map(a=>a.name),["own-Ink"])
  assert.deepEqual(project.references,project.assets[0].files)
  assert.throws(()=>run("plan","assets","--brief","own-NoSuch","--out","missing"),/Unknown private asset/)
  mkdirSync(join(root,"own-photos","own-Ink"))
  writeFileSync(join(root,"own-photos","own-Ink","other.png"),"test")
  assert.throws(()=>run("assets","find","own-Ink"),/Ambiguous/)
})

test("edit layers local video and sound and preserves the source",t=>{
  if(["ffmpeg","ffprobe"].some(tool=>spawnSync(tool,["-version"]).status!==0))return t.skip("FFmpeg tools unavailable")
  if(!execFileSync("ffmpeg",["-v","error","-encoders"],{encoding:"utf8"}).includes("libx264 "))return t.skip("libx264 unavailable")
  const {dir,run}=fixture(t)
  execFileSync("ffmpeg",["-v","error","-f","lavfi","-i","color=blue:s=128x96:r=12:d=1","-f","lavfi","-i","anullsrc=d=1","-c:v","libx264","-c:a","aac","clip.mp4"],{cwd:dir})
  const src=readFileSync(join(dir,"clip.mp4"))
  run("assets","add","own-videos","Clip","clip.mp4")
  run("edit","own-Clip","--layer","clip.mp4","--audio","clip.mp4","--seconds","0.5","--out","cut")
  const result=JSON.parse(execFileSync("ffprobe",["-v","error","-of","json","-show_entries","stream=codec_type:format=duration","cut/edit.mp4"],{cwd:dir}))
  assert.deepEqual(result.streams.map(s=>s.codec_type),["video","audio"])
  assert.ok(Math.abs(Number(result.format.duration)-.5)<.05)
  assert.deepEqual(readFileSync(join(dir,"clip.mp4")),src)
  assert.throws(()=>run("edit","clip.mp4","--out","cut"),/EEXIST/)
  assert.throws(()=>run("edit","clip.mp4","--crop","8:8:200:0","--out","bad"),/inside the image/)
})

test("workspace links stay local and a repeat setup preserves existing contents", async t => {
  const {workspace}=await import("../tools/workspace.mjs")
  const {dir}=fixture(t)
  const app=join(dir,"app"),data=join(dir,"profiles")
  mkdirSync(app)
  writeFileSync(join(app,"work"),"existing")
  workspace(app,data)
  writeFileSync(join(app,"assets/own-photos/source.txt"),"original")
  workspace(app,data)
  assert.equal(readFileSync(join(app,"work"),"utf8"),"existing")
  assert.equal(readFileSync(join(data,"assets/own-photos/source.txt"),"utf8"),"original")
  for(const name of ["Projekt","memory","sessions","knowledge","knowladge"])assert.ok(statSync(join(app,name)).isDirectory())
})
