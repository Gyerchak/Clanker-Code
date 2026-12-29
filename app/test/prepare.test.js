import test from "node:test"
import assert from "node:assert/strict"
import {createHash} from "node:crypto"
import {mkdtempSync,readFileSync,rmSync,statSync,symlinkSync,writeFileSync,existsSync,truncateSync} from "node:fs"
import {join} from "node:path"
import {tmpdir} from "node:os"
import {spawnSync,execFileSync} from "node:child_process"
import {assets} from "../tools/studio/assets.mjs"
import {prepareReferences,readPrepared} from "../tools/studio/prepare.mjs"

function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),"studio-prepare-"))
  const prior=process.env.CLANKER_BOX_DIR
  process.env.CLANKER_BOX_DIR=dir
  t.after(()=>{
    if(prior===undefined)delete process.env.CLANKER_BOX_DIR
    else process.env.CLANKER_BOX_DIR=prior
    rmSync(dir,{recursive:true,force:true})
  })
  const out=join(dir,"prepared")
  const source=join(dir,"my notes.md")
  writeFileSync(source,"User-supplied research")
  return {dir,out,source,prepare:(...args)=>prepareReferences(["--out",out,...args])}
}
const load=file=>JSON.parse(readFileSync(file,"utf8"))

test("groups named and direct inputs, records missing material and reuses a single private copy",t=>{
  const {dir,out,source,prepare}=fixture(t)
  assets(["add","own-places","Harbor",source])
  const result=prepare("--subject","Room","own-Harbor",source,"--subject","Other","own-Unknown",join(dir,"absent.png"),"--needs","Side view")
  assert.equal(result.ready,1)
  assert.equal(result.missing,3)
  const {subjects}=load(result.manifest)
  assert.deepEqual(subjects.map(s=>s.label),["Room","Other","Side view"])
  assert.equal(subjects[0].sources[0].asset,"own-Harbor")
  assert.equal(subjects[0].sources[1].source,source)
  assert.equal(subjects[0].sources.length,2)
  assert.equal(subjects[1].missing.length,2)
  assert.throws(()=>prepare(source),/EEXIST/)
  rmSync(source)
  rmSync(join(dir,"assets"),{recursive:true})
  const paths=readPrepared(result.manifest)
  assert.equal(paths.length,1)
  assert.equal(readFileSync(paths[0],"utf8"),"User-supplied research")
  if(process.platform!=="win32"){
    assert.equal(statSync(out).mode&0o777,0o700)
    for(const file of [paths[0],result.manifest])assert.equal(statSync(file).mode&0o777,0o600)
  }
  writeFileSync(paths[0],"changed")
  assert.throws(()=>readPrepared(result.manifest),/reference changed/)
})

test("needs work without files and cannot silently create an empty plan",t=>{
  const {prepare}=fixture(t)
  assert.match(prepareReferences(["--help"]),/--needs/)
  const {manifest,ready,missing}=prepare("--needs","Room","--needs","Light")
  assert.equal(ready,0)
  assert.equal(missing,2)
  assert.throws(()=>readPrepared(manifest),/No prepared references/)
})

test("edited manifests cannot redirect Studio even when the checksum is replaced",t=>{
  const {out,source,prepare}=fixture(t)
  const {manifest}=prepare(source)
  const doc=load(manifest)
  assert.equal(doc.subjects[0].label,"my notes.md")
  doc.subjects[0].sources[0].file="../my notes.md"
  const data=JSON.stringify(doc)
  writeFileSync(manifest,data)
  assert.throws(()=>readPrepared(manifest),/manifest changed/)
  writeFileSync(join(out,"manifest.sha256"),createHash("sha256").update(data).digest("hex")+"\n")
  assert.throws(()=>readPrepared(manifest),/Invalid prepared reference/)
  truncateSync(manifest,1024**2+1)
  assert.throws(()=>readPrepared(manifest),/Size limit/)
})

test("refuses unsafe inputs, disguised playlists and excessive groups without partial output",t=>{
  const {dir,out,source,prepare}=fixture(t)
  assert.throws(()=>prepare("https://example.invalid/photo.jpg"),/local path/)
  assert.throws(()=>prepare("--subject","Missing"),/--subject/)
  assert.throws(()=>prepare(...Array(129).fill("own-None")),/128/)
  const playlist=join(dir,"fake.mp4")
  writeFileSync(playlist,"#EXTM3U\n#EXTINF:10,\nhttps://example.invalid/segment.ts")
  assert.throws(()=>prepare(source,playlist),/header/)
  assert.equal(existsSync(out),false)
  assets(["init"])
  assert.throws(()=>prepareReferences(["--out",join(dir,"assets","bad"),source]),/outside/)
  truncateSync(source,1024**3+1)
  assert.throws(()=>prepare(source),/Size limit/)
  assert.equal(existsSync(out),false)
})

test("reject links on preparation and reuse", {skip:process.platform==="win32"},t=>{
  const {dir,source,prepare}=fixture(t)
  const link=join(dir,"link.md")
  symlinkSync(source,link)
  assert.throws(()=>prepare(link),/Linked paths/)
  const {manifest}=prepare(source)
  const [copy]=readPrepared(manifest)
  rmSync(copy)
  symlinkSync(source,copy)
  assert.throws(()=>readPrepared(manifest),/Linked paths/)
})

test("real local picture gets a private sheet, separate from inputs",t=>{
  if(["ffmpeg","ffprobe"].some(tool=>spawnSync(tool,["-version"]).status!==0))return t.skip("FFmpeg unavailable")
  const {dir,out,prepare}=fixture(t)
  const image=join(dir,"fixture.png")
  execFileSync("ffmpeg",["-v","error","-f","lavfi","-i","color=green:s=160x90","-frames:v","1","-threads","1",image])
  const {manifest,sheets,warnings}=prepare(image)
  assert.equal(sheets,1)
  assert.equal(warnings,0)
  const [source]=load(manifest).subjects[0].sources
  assert.equal(readFileSync(join(out,source.sheet)).toString("ascii",1,4),"PNG")
  assert.deepEqual(readPrepared(manifest),[join(out,source.file)])
})

test("a named video produces one study even when reused for another subject",t=>{
  if(["ffmpeg","ffprobe"].some(tool=>spawnSync(tool,["-version"]).status!==0))return t.skip("FFmpeg unavailable")
  const {dir,out,prepare}=fixture(t)
  const clip=join(dir,"clip.mp4")
  execFileSync("ffmpeg",["-v","error","-f","lavfi","-i","testsrc2=s=160x90:r=8:d=1","-c:v","mpeg4",clip])
  assets(["add","own-videos","Clip",clip])
  const {manifest,sheets,ready}=prepare("own-Clip","--subject","Motion",clip)
  assert.equal(ready,1)
  assert.equal(sheets,1)
  const {subjects}=load(manifest)
  assert.equal(subjects[0].label,"own-Clip")
  assert.equal(subjects[0].sources[0].sheet,subjects[1].sources[0].sheet)
  assert.ok(load(join(out,"study-1.json")).decoded>1)
  assert.equal(readPrepared(manifest).length,1)
})
