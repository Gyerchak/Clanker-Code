import test from "node:test"
import assert from "node:assert/strict"
import {execFileSync} from "node:child_process"
import {existsSync, mkdtempSync, readFileSync, rmSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {fileURLToPath} from "node:url"

const script = fileURLToPath(new URL("../tools/studio/figure.mjs",import.meta.url))
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),"studio courier "))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const run = (...args)=>execFileSync(process.execPath,[script,...args],{cwd:dir,stdio:"pipe",
    env:{...process.env,HOME:dir,XDG_CONFIG_HOME:dir,XDG_CACHE_HOME:dir,TMPDIR:dir}})
  return {dir,run}
}

test("figure protects existing takes and validates before creating an output", t=>{
  const {dir,run} = fixture(t)
  assert.match(run("--help").toString(),/pose sheet/)
  assert.throws(()=>run("--out","."), /EEXIST/)
  for (const [option,value] of [["--samples","0"],["--size","241"],["--size","5000"]])
    assert.throws(()=>run("--out","new",option,value),/Choose/)
  assert.ok(!existsSync(join(dir,"new")))
})

test("figure exports planted feet, readable acting beats and a Studio bone map",
  {skip:(process.env.CLANKER_FIGURE_RENDER_TEST ?? process.env.ACODE_FIGURE_RENDER_TEST)!=="1"}, t=>{
    const {dir,run} = fixture(t)
    run("--out","take","--size","320","--samples","2")
    const read = name=>readFileSync(join(dir,"take",name))
    const {frames,poses} = JSON.parse(read("review.json"))
    assert.equal(frames.length,48)
    const at = label=>frames[poses[label]-1]
    assert.ok(at("Watch").hips[2]-at("Brace").hips[2]>.14)
    assert.ok(at("Signal").signal_hand[2]>1.8)
    for (const row of frames) {
      for (const side of ["L","R"]) {
        const {drift,sole_z} = row.contacts[side]
        assert.ok(drift<.0001 && Math.abs(sole_z)<.0001)
      }
    }
    const {bones,armature} = JSON.parse(read("bones.json"))
    assert.equal(armature,"Courier")
    for (const role of ["head","spine","upper_arm.L","forearm.R","thigh.L","shin.R","foot.R"])
      assert.equal(bones[role], role)
    const sheet = read("poses.png")
    assert.equal(sheet.readUInt32BE(16),960)
    assert.equal(sheet.readUInt32BE(20),320)
    assert.ok(read("figure.blend").length>0)
  })
