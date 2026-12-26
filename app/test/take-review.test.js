import test from "node:test"
import assert from "node:assert/strict"
import {join} from "node:path"
import {tmpdir} from "node:os"
import {mkdtempSync,readFileSync,rmSync,existsSync} from "node:fs"
import {execFileSync,spawnSync} from "node:child_process"
import {reviewTake} from "../tools/studio/take-review.mjs"

const skip=["ffmpeg","ffprobe"].some(tool=>spawnSync(tool,["-version"]).status!==0)
function fixture(t){
  const dir=mkdtempSync(join(tmpdir(),"take review "))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const clip=(name,source="color=black",fps=12,filter="null",frames=8)=>{
    const file=join(dir,name+".mkv")
    execFileSync("ffmpeg",["-nostdin","-v","error","-f","lavfi","-i",source+":s=128x72:r="+fps,
      "-vf",filter,"-frames:v",String(frames),"-fps_mode","passthrough","-c:v","ffv1",file])
    return file
  }
  return {clip,out:join(dir,"review")}
}

test("take review checks options before opening movies",()=>{
  assert.match(reviewTake(["--help"]),/zero-based/)
  assert.throws(()=>reviewTake(["a","b","--out","unused","--at","2,-1"]),/--at/)
  assert.throws(()=>reviewTake(["https://example.invalid/a.mp4","b","--out","unused"]),/ENOENT|local file/)
})

test("paired review exposes a frozen final and a cut, keeps contact handles and refuses overwrite",{skip},t=>{
  const {clip,out}=fixture(t)
  const guide=clip("moving","testsrc2=duration=1",12,"negate=enable='gte(n,5)'")
  const final=clip("held")
  const args=[guide,final,"--out",out,"--at","2"]
  const {summary,report,sheet}=reviewTake(args)
  assert.equal(report.frames,8)
  assert.equal(report.counts.finalRepeats,7)
  assert.ok(report.counts.finalHoldsDuringChange>0)
  assert.ok(report.selected.find(row=>row.frame===5).cues.some(c=>c.includes("cut")))
  for(const frame of [1,2,3,4,5,6])assert.ok(report.selected.some(r=>r.frame===frame))
  assert.deepEqual(JSON.parse(readFileSync(join(out,"review.json"))),report)
  assert.match(readFileSync(summary,"utf8"),/contact/)
  const png=readFileSync(sheet)
  assert.equal(png.toString("ascii",1,4),"PNG")
  assert.equal(png.readUInt32BE(16),772)
  assert.equal(png.readUInt32BE(20),250*report.selected.length-4)
  assert.throws(()=>reviewTake(args),/new output/)
})

test("matching static pictures stay quiet and shifted edges have a signed offset",{skip},t=>{
  const {clip,out}=fixture(t)
  const box=x=>clip("box"+x,"color=black",12,`drawbox=x=${x}:y=12:w=20:h=20:c=white:t=fill`)
  const a=box(10),b=box(74)
  const {report}=reviewTake([a,b,"--out",out])
  assert.equal(report.counts.finalHoldsDuringChange,0)
  assert.equal(report.counts.guideRepeats,7)
  assert.equal(report.counts.possibleCuts,0)
  assert.ok(Math.abs(report.selected[0].offset[0]-.5)<.01)
})

test("reject timing drift, unequal lengths, fps and out-of-range checks before writing",{skip},t=>{
  const {clip,out}=fixture(t)
  const guide=clip("guide")
  const check=(file,...args)=>()=>reviewTake([guide,file,"--out",out,...args])
  assert.throws(check(guide,"--at","8"),/0 to 7/)
  assert.throws(check(clip("short",undefined,12,"null",7)),/counts differ/)
  assert.throws(check(clip("fast",undefined,24)),/rates differ/)
  assert.throws(check(clip("late",undefined,12,"setpts=PTS+1")),/PTS differ/)
  assert.throws(check(clip("drift",undefined,12,"setpts='PTS+gte(N,3)'")),/Irregular PTS/)
  assert.equal(existsSync(out),false)
})

test("sub-millisecond rounding in a 240 fps MKV preserves its native clock",{skip},t=>{
  const {clip,out}=fixture(t)
  const movie=clip("fast","testsrc2=duration=1",240,"null",24)
  const result=reviewTake([movie,movie,"--out",out])
  assert.equal(result.report.frames,24)
  assert.equal(result.report.fps,240)
})
