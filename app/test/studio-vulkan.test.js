import test from "node:test"
import assert from "node:assert/strict"
import {execFileSync} from "node:child_process"
import {mkdtempSync,readFileSync,readdirSync,rmSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {fileURLToPath} from "node:url"

const script=fileURLToPath(new URL("../tools/studio/vulkan/run.mjs",import.meta.url))
function fixture(t) {
  const cwd=mkdtempSync(join(tmpdir(),"studio vulkan "))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const run=(...args)=>execFileSync(process.execPath,[script,...args],{cwd,stdio:"pipe",env:{...process.env,TMPDIR:cwd}})
  return {cwd,run}
}

test("Vulkan validates settings and protects existing takes before compiling",t=>{
  const {cwd,run}=fixture(t)
  assert.match(run("--help").toString(),/Vulkan/)
  assert.throws(()=>run("render","--out","."),/EEXIST/)
  for(const [key,value] of [["size","193x108"],["size","8192x8192"],["frames","0"],["fps","29.97"],["first","99999999"],["samples","65"],
    ["pass","wire"],["camera","constructor"],["tempo","Infinity"],["tempo","0.24"],["tempo","4.1"],["tempo","1e0"]])
    assert.throws(()=>run("render","--out","take","--"+key,value),/Choose/)
  assert.throws(()=>run("render","--out","take","--source","external.cpp"),/Unknown option/)
  assert.deepEqual(readdirSync(cwd),[])
})

test("Vulkan renders a silent moving take with editable sources",
  {skip:(process.env.CLANKER_VULKAN_RENDER_TEST ?? process.env.ACODE_VULKAN_RENDER_TEST)!=="1"},t=>{
    const {cwd,run}=fixture(t)
    assert.match(run("check").toString(),/passed/)
    run("render","--out","new take","--first","5","--frames","12","--size","192x108","--samples","2")
    const dir=join(cwd,"new take")
    const settings=JSON.parse(readFileSync(join(dir,"settings.json")))
    assert.equal(settings.first,5)
    assert.equal(settings.pass,"beauty")
    assert.equal(settings.camera,"orbit")
    assert.equal(settings.tempo,1)
    for(const name of ["scene.comp","frames.cpp","run.mjs","README.md"])
      assert.deepEqual(readFileSync(join(dir,name)),readFileSync(new URL("../tools/studio/vulkan/"+name,import.meta.url)))
    const rgb=execFileSync("ffmpeg",["-v","error","-i","take.mp4","-f","rawvideo","-pix_fmt","rgb24","pipe:1"],{cwd:dir})
    const stride=192*108*3
    assert.equal(rgb.length,12*stride)
    let moved=0
    for(let i=0;i<stride;i++) if(Math.abs(rgb[i]-rgb[i+11*stride])>30) moved++
    assert.ok(moved>stride*.01)
})

test("Vulkan guide and IDs track the same swing at absolute frames, with grayscale depth",
  {skip:(process.env.CLANKER_VULKAN_RENDER_TEST ?? process.env.ACODE_VULKAN_RENDER_TEST)!=="1"},t=>{
    const {cwd,run}=fixture(t)
    function render(pass,first,tempo,camera="front") {
      run("render","--out",pass,"--first",String(first),"--frames","1","--size","320x180","--samples","1",
        "--pass",pass,"--camera",camera,"--tempo",String(tempo))
      const settings=JSON.parse(readFileSync(join(cwd,pass,"settings.json")))
      assert.deepEqual([settings.pass,settings.camera,settings.tempo],[pass,camera,tempo])
      return execFileSync("ffmpeg",["-v","error","-i",join(cwd,pass,"take.mp4"),"-f","rawvideo","-pix_fmt","rgb24","pipe:1"])
    }
    // At 24 fps the right bob reaches its apex near frame 22, or 44 at half speed.
    const guide=render("guide",44,.5)
    const ids=render("ids",22,1)
    const depth=render("depth",22,1,"high")
    const pixel=(image,x,y)=>Array.from(image.subarray((320*y+x)*3,(320*y+x)*3+3))
    for(const image of [guide,ids]) {
      const [r,g,b]=pixel(image,275,90)
      assert.ok(r>170 && g>125 && b<70)
      assert.ok(pixel(image,45,90).every(v=>v<50))
    }
    assert.ok(pixel(ids,10,10).every(v=>v<5))
    assert.ok(pixel(guide,10,10)[2]>20)
    const gray=pixel(depth,275,90)
    assert.ok(gray[0]>80 && Math.max(...gray)-Math.min(...gray)<4)
    assert.ok(pixel(depth,10,10).every(v=>v<5))
})
