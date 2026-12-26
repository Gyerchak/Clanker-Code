import test from "node:test"
import assert from "node:assert/strict"
import {join} from "node:path"
import {tmpdir} from "node:os"
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs"
import {spawnSync} from "node:child_process"
import {coreSetups} from "../src/context/setupchoices.js"
import {directionPreview} from "../src/context/filmprofile.js"
import {changeMethod,creatorState,productionMix,toggleVideo,videoCards} from "../tools/studio/creative.mjs"
import {renderArgs,renderCommand} from "../tools/studio/render.mjs"
import {toolRoot} from "../tools/catalog.mjs"

const setup=id=>coreSetups.find(item=>item.id===id).mix
function folder(t){
  const dir=mkdtempSync(join(tmpdir(),"render plan "))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}

test("video and modelling choices stay distinct, including toggling an existing model",()=>{
  const base=creatorState({})
  const model=changeMethod(base,"renderer","Blender")
  assert.equal(model.output,"model")
  assert.equal(model.video,false)
  const film=changeMethod(base,"renderer","Blender",true)
  assert.equal(film.output,"animation")
  assert.deepEqual(toggleVideo(model),film)
  assert.equal(toggleVideo(film).video,false)
  assert.equal(changeMethod(film,"output","turntable").video,true)
  const preview=directionPreview({quality:model,strengthText:"Medium",missing:[],profile:[]})
  assert.match(preview,/asset/)
  assert.doesNotMatch(preview,/rehearsal|encoded take|in the shot/i)
  assert.equal(base.renderer,"match medium")
})

test("studio presets derive one active production method without rewriting saved workflows",()=>{
  const saved=setup("blender-film")
  const old=structuredClone(saved)
  const cpp=productionMix({...saved,creative:changeMethod(saved.creative,"renderer","C++ / Vulkan")})
  assert.deepEqual(cpp.toolWorkflows,[...videoCards,"cpp-animation"])
  assert.deepEqual(productionMix(cpp),cpp)
  assert.deepEqual(saved,old)
  assert.equal(productionMix(setup("model3d")).workflow.length,0)
  assert.equal(creatorState(setup("vulkan-film")).renderer,"C++ / Vulkan")
  assert.deepEqual(productionMix({}),{})
})

test("render keeps native keyframe timing, uses the selected turntable clock and separates sample counts",()=>{
  const film={...setup("blender-film").creative,seconds:10,fps:30,renderSamples:4,samples:36,resolution:"1080x1920"}
  const opts={out:"next take",source:"studio art.blend"}
  assert.deepEqual(renderCommand(film,opts),["blender",opts.source,"--out",opts.out,"--mode","animation","--size","1080x1920","--samples","4"])
  assert.deepEqual(renderCommand(film,{...opts,draft:true}).slice(-5),["--size","270x480","--samples","2","--preview"])
  assert.deepEqual(renderCommand(film,{...opts,mode:"turntable"}).slice(-6),["--fps","30","--start","1","--end","300"])
  assert.deepEqual(renderCommand(film,{...opts,mode:"model"}).slice(-3),["--mode","model","--glb"])
  assert.throws(()=>renderCommand(film,{...opts,demo:true}),/not both/)
  assert.throws(()=>renderCommand(film,{...opts,source:"--demo"}),/path/)
  assert.throws(()=>renderCommand(film,{...opts,out:""}),/--out/)
})

test("directions supply settings only and require explicit input, method and active project",t=>{
  const dir=folder(t)
  const file=join(dir,"direction.json")
  const quality=setup("vulkan-film").creative
  const doc={version:1,quality,source:"any.blend",out:"existing",command:"run",demo:true}
  const args=["--direction",file,"--out","new"]
  writeFileSync(file,JSON.stringify(doc))
  assert.throws(()=>renderArgs(args),/input/)
  assert.throws(()=>renderArgs([...args,"--input","any.glb"]),/procedural/)
  assert.throws(()=>renderArgs([...args,"--demo","--project",dir]),/one/)
  assert.throws(()=>renderArgs([...args,"--demo","--mode","model"]),/animation/)
  assert.deepEqual(renderArgs([...args,"--demo","--draft"]),["vulkan","render","--out","new","--size","480x270","--fps","24","--frames","24","--samples","2"])
  writeFileSync(file,JSON.stringify({...doc,paused:true}))
  assert.throws(()=>renderArgs([...args,"--demo"]),/active/)
})

test("CLI creates distinct reusable plans and rejects conflicting methods or reused paths",t=>{
  const cwd=folder(t)
  const cli=(...args)=>spawnSync(process.execPath,[join(toolRoot,"studio.mjs"),...args],{cwd,encoding:"utf8",env:{...process.env,XDG_CONFIG_HOME:cwd}})
  const plan=(...args)=>cli("plan",...args,"--out","study","--brief","A brass and enamel mechanism")
  const dir=join(cwd,"study")
  const file=join(dir,"project.json")
  assert.equal(cli("render","--help").status,0)
  assert.match(plan("cpp-animation","blender").stderr,/one renderer/)
  assert.match(plan("cpp-animation","--output","still").stderr,/--output/)
  const result=plan("blender","--output","model")
  assert.equal(result.status,0,result.stderr)
  const original=readFileSync(file,"utf8")
  const project=JSON.parse(original)
  assert.equal(project.quality.renderer,"Blender")
  assert.ok(JSON.parse(readFileSync(join(dir,"evidence.json"))).model)
  assert.deepEqual(renderArgs(["--project",dir,"--demo","--out","next"]),["blender","--demo","--out","next","--mode","model","--glb"])
  assert.notEqual(plan("cpp-animation").status,0)
  assert.equal(readFileSync(file,"utf8"),original)
})
