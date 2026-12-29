import test from "node:test"
import assert from "node:assert/strict"
import {createHash} from "node:crypto"
import {linkSync,mkdtempSync,readFileSync,renameSync,rmSync,statSync,symlinkSync,writeFileSync,existsSync,truncateSync} from "node:fs"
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

function cached(t){
  const {dir,source,prepare}=fixture(t)
  const args=["--subject","Room",source,"--subject","Detail",source]
  const previous=prepare(...args)
  const next=join(dir,"next")
  const run=(inputs=args)=>prepareReferences(["--reuse",previous.manifest,"--out",next,...inputs])
  return {dir,source,args,previous,next,run}
}

test("cache exact groups reuse one verified copy without creating output",t=>{
  const {previous,next,run}=cached(t)
  assert.deepEqual(run(),{...previous,reused:true})
  assert.equal(existsSync(next),false)
})

test("reuse-only returns the verified result and leaves an existing output alone",t=>{
  const {args,next,previous}=cached(t)
  const probe=()=>prepareReferences(["--reuse-only","--reuse",previous.manifest,"--out",next,...args])
  assert.deepEqual(probe(),{...previous,reused:true})
  assert.equal(existsSync(next),false)
  writeFileSync(next,"keep this")
  assert.deepEqual(probe(),{reused:false})
  assert.equal(readFileSync(next,"utf8"),"keep this")
})

test("reuse-only misses on missing or corrupt cache and changed bytes without writing",t=>{
  const {dir,args,next,previous,source}=cached(t)
  const probe=(manifest=previous.manifest)=>prepareReferences(["--reuse-only","--reuse",manifest,"--out",next,...args])
  const stamp=join(dir,"prepared","manifest.sha256")
  const validStamp=readFileSync(stamp)
  assert.deepEqual(probe(join(dir,"absent","manifest.json")),{reused:false})
  renameSync(stamp,join(dir,"saved-stamp"))
  assert.deepEqual(probe(),{reused:false})
  writeFileSync(stamp,"invalid")
  assert.deepEqual(probe(),{reused:false})
  assert.equal(readFileSync(stamp,"utf8"),"invalid")
  writeFileSync(stamp,validStamp)
  const [copy]=readPrepared(previous.manifest)
  const original=readFileSync(source,"utf8")
  writeFileSync(source,original.toUpperCase())
  assert.deepEqual(probe(),{reused:false})
  writeFileSync(source,original)
  writeFileSync(copy,original.toUpperCase())
  assert.deepEqual(probe(),{reused:false})
  assert.equal(readFileSync(copy,"utf8"),original.toUpperCase())
  assert.equal(existsSync(next),false)
})

test("reuse-only requires --reuse and enforces option and path guards",t=>{
  const {dir,args,next,previous}=cached(t)
  const probe=(options,inputs=args,out=next)=>prepareReferences(["--reuse-only","--out",out,...options,...inputs])
  const reuse=["--reuse",previous.manifest]
  assert.throws(()=>probe([]),/requires --reuse/)
  assert.throws(()=>probe([...reuse,"--reuse-only"]),/once/)
  assert.throws(()=>probe(reuse,["--subject","Empty"]),/--subject/)
  assert.throws(()=>probe(["--reuse","https://example.invalid/manifest.json"]),/local path/)
  assert.throws(()=>probe(reuse,["//remote/share/input.md"]),/local path/)
  assert.throws(()=>probe(reuse,args,join(dir,"absent","next")),/ENOENT/)
  assets(["init"])
  assert.throws(()=>probe(reuse,args,join(dir,"assets","next")),/outside/)
  assert.equal(existsSync(next),false)
})

test("reuse-only misses for named assets, needs, and different roles or source paths",t=>{
  const {dir,args,next,previous,source}=cached(t)
  const probe=(inputs,manifest=previous.manifest)=>prepareReferences(["--reuse-only","--reuse",manifest,"--out",next,...inputs])
  assets(["add","own-places","Harbor",source])
  const named=prepareReferences(["--out",join(dir,"named"),"own-Harbor"])
  assert.deepEqual(probe(["own-Harbor"],named.manifest),{reused:false})
  assert.deepEqual(probe(["--needs","Room"]),{reused:false})
  assert.deepEqual(probe([...args,"--needs","Side view"]),{reused:false})
  assert.deepEqual(probe(["--subject","Light",source,...args.slice(3)]),{reused:false})
  const other=join(dir,"other.md")
  writeFileSync(other,readFileSync(source))
  assert.deepEqual(probe([...args.slice(0,-1),other]),{reused:false})
  assert.equal(existsSync(next),false)
})

test("reuse-only misses on restamped provenance edits",t=>{
  const {dir,args,next,previous}=cached(t)
  const doc=load(previous.manifest)
  doc.subjects[0].sources[0].source=join(dir,"unselected.md")
  const data=JSON.stringify(doc,null,2)+"\n"
  writeFileSync(previous.manifest,data)
  writeFileSync(join(dir,"prepared","manifest.sha256"),createHash("sha256").update(data).digest("hex")+"\n")
  assert.deepEqual(prepareReferences(["--reuse-only","--reuse",previous.manifest,"--out",next,...args]),{reused:false})
  assert.equal(existsSync(next),false)
})

test("cache is off by default and cannot authorize remote paths",t=>{
  const {args,next,previous}=cached(t)
  assert.throws(()=>prepareReferences(["--out",next,"--reuse","https://example.invalid/manifest.json",...args]),/local path/)
  const fresh=prepareReferences(["--out",next,...args])
  assert.deepEqual(fresh,{...previous,manifest:join(next,"manifest.json")})
  assert.throws(()=>prepareReferences(["--out",next,"--reuse",previous.manifest,...args]),/EEXIST/)
})

test("cache rejects a different role or a different path with identical bytes",t=>{
  const {dir,source,args,next,run,previous}=cached(t)
  const other=join(dir,"other.md")
  writeFileSync(other,readFileSync(source))
  const changed=run([...args.slice(0,-1),other])
  assert.equal(changed.manifest,join(next,"manifest.json"))
  assert.equal(load(changed.manifest).subjects[1].sources[0].source,other)
  const role=prepareReferences(["--out",join(dir,"role"),"--reuse",previous.manifest,...args.slice(0,4),"Light",source])
  assert.equal(load(role.manifest).subjects[1].label,"Light")
})

test("cache detects same-size source changes and preserves the old snapshot",t=>{
  const {source,previous,next,run}=cached(t)
  const old=readFileSync(source,"utf8")
  const changed=old.toUpperCase()
  writeFileSync(source,changed)
  const fresh=run()
  assert.equal(fresh.manifest,join(next,"manifest.json"))
  assert.equal(readFileSync(readPrepared(fresh.manifest)[0],"utf8"),changed)
  assert.equal(readFileSync(readPrepared(previous.manifest)[0],"utf8"),old)
})

test("cache discards damaged snapshot bytes and missing sources",t=>{
  const {dir,previous,source,run,next}=cached(t)
  writeFileSync(readPrepared(previous.manifest)[0],"damaged")
  const fresh=run()
  assert.equal(fresh.manifest,join(next,"manifest.json"))
  assert.deepEqual(readFileSync(readPrepared(fresh.manifest)[0]),readFileSync(source))
  renameSync(source,join(dir,"moved.md"))
  const missing=prepareReferences(["--out",join(dir,"missing"),"--reuse",fresh.manifest,"--subject","Room",source,"--subject","Detail",source])
  assert.equal(missing.missing,2)
  assert.equal(missing.ready,0)
})

test("cache rejects a bad stamp and restamped provenance edits",t=>{
  const {previous,dir,args,run,next,source}=cached(t)
  const {manifest}=previous
  const stamp=join(dir,"prepared","manifest.sha256")
  writeFileSync(stamp,"invalid")
  assert.equal(run().manifest,join(next,"manifest.json"))
  const doc=load(manifest)
  doc.subjects[0].sources[0].source=join(dir,"unselected.md")
  const data=JSON.stringify(doc,null,2)+"\n"
  writeFileSync(manifest,data)
  writeFileSync(stamp,createHash("sha256").update(data).digest("hex")+"\n")
  const fresh=prepareReferences(["--reuse",manifest,"--out",join(dir,"fresh"),...args])
  assert.equal(load(fresh.manifest).subjects[0].sources[0].source,source)
})

test("cache refuses linked sources and replaces linked snapshots",{skip:process.platform==="win32"},t=>{
  const {dir,source,previous,run,next}=cached(t)
  const copy=readPrepared(previous.manifest)[0]
  const moved=join(dir,"original.md")
  renameSync(source,moved)
  symlinkSync(moved,source)
  assert.throws(()=>run(),/Linked paths/)
  rmSync(source)
  linkSync(moved,source)
  assert.throws(()=>run(),/without links/)
  rmSync(moved)
  rmSync(copy)
  symlinkSync(source,copy)
  assert.equal(run().manifest,join(next,"manifest.json"))
})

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
  const next=join(dir,"again")
  const again=prepareReferences(["--reuse",manifest,"--out",next,image])
  assert.equal(again.reused,true)
  assert.equal(again.manifest,manifest)
  assert.equal(again.sheets,1)
  assert.equal(existsSync(next),false)
  writeFileSync(join(out,"study-1.md"),"Changed report")
  const revised=prepareReferences(["--reuse",manifest,"--out",next,image])
  assert.equal(revised.manifest,join(next,"manifest.json"))
  assert.equal(revised.reused,undefined)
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
