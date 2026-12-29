import test from "node:test"
import assert from "node:assert/strict"
import {execFileSync} from "node:child_process"
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {fileURLToPath} from "node:url"

const script = fileURLToPath(new URL("../tools/studio/blender.mjs",import.meta.url))
// Off-center, asymmetric cut stone.
const stone = `o Cut
v 4 0 0
v 6 0 0
v 6 2 0
v 4 2 0
v 5 1 1
v 5 1 -1.6
f 1 2 5
f 2 3 5
f 3 4 5
f 4 1 5
f 2 1 6
f 3 2 6
f 4 3 6
f 1 4 6
`

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(),"studio blender "))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const opts = {cwd, stdio:"pipe", env:{...process.env,HOME:cwd,XDG_CONFIG_HOME:cwd,XDG_CACHE_HOME:cwd,TMPDIR:cwd}}
  const run = (...args)=>execFileSync(process.execPath,[script,...args],opts)
  const read = path=>readFileSync(join(cwd,path))
  writeFileSync(join(cwd,"cut stone.obj"),stone)
  return {cwd,run,read,opts}
}

test("blender rejects scripts, invalid render settings and existing destinations", t=>{
  const {cwd,run,read} = fixture(t)
  assert.match(run("--help").toString(),/turntable/)
  writeFileSync(join(cwd,"scene.py"),"")
  assert.throws(()=>run("scene.py","--out","new"),/regular file/)
  assert.throws(()=>run("cut stone.obj","--out","."),/EEXIST/)
  for (const args of [
    ["--demo"],["--preview"],["--mode","animation","--preview","--fps","12"],
    ["--mode","custom"],["--fps","12"],["--samples","0"],["--mode","model","--start","1"],
    ["--mode","animation","--size","241x240"],["--mode","turntable","--start","3","--end","2"]
  ]) assert.throws(()=>run("cut stone.obj","--out","new",...args))
  assert.ok(!existsSync(join(cwd,"new")))
  assert.equal(read("cut stone.obj").toString(),stone)
})

test("blender saves editable copies, renders a GLB orbit and replays its authored timeline",
  {skip:(process.env.CLANKER_BLENDER_RENDER_TEST ?? process.env.ACODE_BLENDER_RENDER_TEST)!=="1"}, t=>{
    const {run,read,opts} = fixture(t)
    run("cut stone.obj","--out","model","--mode","model","--glb")
    assert.equal(read("cut stone.obj").toString(),stone)
    assert.equal(read("model/model.glb").toString("ascii",0,4),"glTF")
    const original = read("model/scene.blend")
    run("model/scene.blend","--out","portrait","--size","128x160","--samples","1")
    assert.deepEqual(read("model/scene.blend"),original)
    const still = read("portrait/still.png")
    assert.equal(still.readUInt32BE(16),128)
    assert.equal(still.readUInt32BE(20),160)
    run("model/model.glb","--out","orbit","--mode","turntable","--start","5","--end","7",
      "--size","160x128","--fps","12","--samples","2")
    run("orbit/scene.blend","--out","replay","--mode","animation","--preview","--samples","2")
    for (const dir of ["orbit","replay"]) {
      const {start,end,fps,size} = JSON.parse(read(dir+"/render.json"))
      assert.deepEqual([start,end,fps,size],[5,7,12,[160,128]])
      const {streams} = JSON.parse(execFileSync("ffprobe",["-v","error","-show_streams","-of","json",dir+"/video.mp4"],opts))
      assert.equal(streams.length,1)
      assert.equal(streams[0].codec_name,"h264")
      assert.equal(streams[0].nb_frames,"3")
      assert.equal(streams[0].avg_frame_rate,"12/1")
      const pixels = execFileSync("ffmpeg",["-v","error","-i",dir+"/video.mp4","-pix_fmt","gray","-f","rawvideo","-"],opts)
      const n = 160*128
      assert.ok(pixels.subarray(0,n).some((value,i)=>Math.abs(value-pixels[i+n])>30))
    }
  })

test("blender demo includes a moving orrery and previews one authored second",
  {skip:(process.env.CLANKER_BLENDER_RENDER_TEST ?? process.env.ACODE_BLENDER_RENDER_TEST)!=="1"}, t=>{
    const {run,read}=fixture(t)
    run("--demo","--mode","animation","--preview","--size","128x72","--samples","1","--glb","--out","demo")
    const {start,end,fps,scene}=JSON.parse(read("demo/render.json"))
    assert.deepEqual([start,end,fps,scene],[1,24,24,"Meridian"])
    const glb=read("demo/model.glb")
    const model=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)))
    assert.ok(model.animations.flatMap(a=>a.channels).length>=3)
    assert.ok(!model.nodes.some(node=>node.name==="Bench"))
    run("demo/model.glb","--out","imported","--size","128x128","--samples","1")
    assert.equal(read("imported/still.png").readUInt32BE(16),128)
  })
