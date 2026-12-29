import test from "node:test"
import assert from "node:assert/strict"
import {execFileSync} from "node:child_process"
import {mkdtempSync,readFileSync,readdirSync,rmSync,symlinkSync,writeFileSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {fileURLToPath} from "node:url"

const script=fileURLToPath(new URL("../tools/studio/film-guide.mjs",import.meta.url))
const renderTest={skip:(process.env.CLANKER_GUIDE_RENDER_TEST ?? process.env.ACODE_GUIDE_RENDER_TEST)!=="1"}
function fixture(t) {
  const cwd=mkdtempSync(join(tmpdir(),"studio guide "))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const run=(...args)=>execFileSync(process.execPath,[script,...args],{cwd,stdio:"pipe",env:{...process.env,TMPDIR:cwd}})
  const settings=out=>JSON.parse(readFileSync(join(cwd,out,"settings.json")))
  return {cwd,run,settings}
}

test("film guide requires explicit trust and rejects invalid settings before building",t=>{
  const {cwd,run}=fixture(t)
  assert.match(run("--help").toString(),/native code/)
  assert.throws(()=>run("--out","take"),/exactly one/)
  assert.throws(()=>run("--out","take","--demo","--trusted-source","film.cpp"),/exactly one/)
  assert.throws(()=>run("--out","take","--source","film.cpp"),/Unknown option/)
  assert.throws(()=>run("--out","take","--trusted-source","project.json"),/FILE.cpp/)
  assert.throws(()=>run("--out","take","--trusted-source","missing.cpp"),/Missing file/)
  for(const [key,value] of [["pass","beauty"],["first","1.5"],["frames","0"],["frames","10000001"]])
    assert.throws(()=>run("--demo","--out","take","--"+key,value),/Choose/)
  assert.throws(()=>run("--demo","--out","."),/EEXIST/)
  symlinkSync("absent",join(cwd,"link"))
  assert.throws(()=>run("--demo","--out","link"),/EEXIST/)
  assert.deepEqual(readdirSync(cwd),["link"])
})

test("film guide samples across the starter cut using absolute frames",renderTest,t=>{
  const {cwd,run,settings}=fixture(t)
  const out="starter cut"
  run("--demo","--out",out,"--first","47","--frames","2")
  const s=settings(out)
  assert.deepEqual([s.pass,s.first,s.frames,s.fps,s.totalFrames],["guide",47,2,24,96])
  assert.deepEqual(s.shots,[{name:"Wide",first:0,frames:48},{name:"Track",first:48,frames:48}])
  assert.deepEqual(readdirSync(join(cwd,out)).sort(),["guide.mp4","settings.json"])
  const frames=execFileSync("ffmpeg",["-v","error","-i",join(cwd,out,"guide.mp4"),"-vf","scale=160:90",
    "-f","rawvideo","-pix_fmt","rgb24","pipe:1"])
  const stride=160*90*3
  assert.equal(frames.length,2*stride)
  function orange(start) {
    let count=0
    for(let i=start;i<start+stride;i+=3) if(frames[i]>frames[i+1]*1.6 && frames[i]>100) count++
    return count
  }
  assert.ok(orange(0)>100 && orange(stride)>orange(0)*3)
})

test("film guide uses the trusted film's own timing and renders through its end",renderTest,t=>{
  const {cwd,run,settings}=fixture(t)
  const source=join(cwd,"custom film.cpp")
  writeFileSync(source,`#include "film.hpp"
void stage(Scene& s, Beat& t) {
  s.camera({0,2,6},{0,1,0},42);
  s.box({},{0,0,0},{6,.2,6},0x339999);
  if (!s.empty || t.frame!=3 || t.shot!=1) throw runtime_error("Wrong pass or clock");
}
const Film film{30,{{"First shot",3,stage},{"Hold",1,stage}}};`)
  const args=["--trusted-source",source,"--out","plate","--first","3","--pass","clean"]
  assert.throws(()=>run(...args,"--frames","2"),/within film frames/)
  assert.deepEqual(readdirSync(cwd),["custom film.cpp"])
  run(...args)
  const s=settings("plate")
  assert.deepEqual([s.source,s.first,s.frames,s.fps,s.pass],[source,3,1,30,"clean"])
})
