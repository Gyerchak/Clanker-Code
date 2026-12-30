import assert from "node:assert/strict"
import { mkdtemp, open, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"
import { renderModel } from "../src/context/studio-model.js"

test("Studio rejects non-model and cancelled requests before opening Blender",async()=>{
  await assert.rejects(renderModel({extension:"txt",width:544,height:306}),/Invalid model/)
  await assert.rejects(renderModel({extension:"obj",signal:AbortSignal.abort()}),{name:"AbortError"})
})

test("Studio renders a lit OBJ from one read-only handle and rotates the model",
  {skip:(process.env.CLANKER_BLENDER_RENDER_TEST ?? process.env.ACODE_BLENDER_RENDER_TEST)!=="1"},async t=>{
    const temp=await mkdtemp(path.join(tmpdir(),"studio-model-"))
    t.after(()=>rm(temp,{recursive:true,force:true}))
    const file=path.join(temp,"object.obj")
    await writeFile(file,"v 0 0 0\nv 2 0 0\nv 0 1 0\nv 0 0 1\nf 1 3 2\nf 1 2 4\nf 1 4 3\nf 2 3 4\n")
    const handle=await open(file)
    t.after(()=>handle.close())
    const render=angle=>renderModel({handle,extension:"obj",width:544,height:306,angle})
    const frame=await render(0)
    assert.equal(frame.length,544*306*4)
    assert.ok(frame.some((channel,i)=>i%4===0 && channel>frame[0]+30))
    assert.ok(!frame.equals(await render(60)))
  })
