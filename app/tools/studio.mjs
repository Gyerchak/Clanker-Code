#!/usr/bin/env node
import { clankerEnv } from "./env.mjs"
import {assets,input,images,mentioned,isAssetName} from "./studio/assets.mjs"
import {media} from "./studio/media.mjs"
import {exclusions} from "./studio/prompt-review.mjs"
import {createStudy, exposureText} from "./studio/study.mjs"
import {sketch,vocal} from "./studio/arrange.mjs"
import {spawnSync} from "node:child_process"
import {homedir} from "node:os"
import {join, resolve} from "node:path"
import {parseArgs} from "node:util"
import {existsSync,mkdirSync,readFileSync,statSync,writeFileSync} from "node:fs"
import {toolRoot, readWorkflows, workflowRoots, readiness, previewWorkflow} from "./catalog.mjs"
import {plan, styles, resolveDirection, selectedQuality} from "./studio/direction.mjs"

const help = `Clanker-Code Studio · all file arguments are relative to your working directory
  creator-post --creator HANDLE --title TEXT --seconds N [--limit N] [--out NEW.mp4]
  instructions [--root DIR] [TARGET …]   list relevant project guidance for TopQuality
  assets prepare --out NEW_FOLDER [--subject LABEL] FILE|own-NAME … [--needs LABEL]
  assets init | list | find own-NAME | add FAMILY NAME FILE …
  map DEM.tif --center LON LAT --km WIDTH --title NAME --out NEW_FOLDER
  edit VIDEO [--layer FILE … --audio FILE …] --out NEW_FOLDER
  retarget VIDEO [--start SEC --seconds SEC --render] --out NEW_FOLDER
  detail SCENE.blend --object NAME [--bevel WIDTH --subdivide N --turntable] --out NEW_FOLDER
  list [term] | doctor [ID] | show ID | styles [term]
  plan ID [ID …] --brief TEXT --out NEW_FOLDER [--output model|still|turntable|animation] [--reference FILE …] [--from manifest.json]
       [--direction SESSION.json [--apply] | --style LEAD [--style SUPPORT --job PURPOSE]]
       [--pose TEXT --adapt TEXT --camera TEXT --fps 24 --frames 72] [--prompted image|video|both] [--negative TEXT]
  study (--style NAME | --direction SESSION.json [--apply]) --out NEW_FOLDER
        [--pose "one instant" --adapt "layout and materials" --camera TEXT --fps 24 --frames 72]
        [--negative TEXT] [--render --port PORT --guide LOCAL.png --look LOCAL.png --steps 4 --seed 719 --size 960x544]
  compose --out NEW_FOLDER [--style NAME | --direction SESSION.json] [--bars 8 --seed 42]
  vocal SCORE.json --lyrics "SYLLABLES" --singer ID [--phonemizer NAME] --out NEW.ustx
  compare --reference FILE --candidate FILE --out NEW_FOLDER [--motion | --audio]
  setup-tools [--list | --json | --only ID,ID | --all] [--feature voice]
  anti-slop [check | preview] [--level balanced --only prose,code] FILE …
  compact-log [FILE | -]
  blood status | new app|film --out FRESH | check|test|lint --trusted-project DIR
  blood probe|landmarks|compare|qa|validate|render|package|verify-package INPUT … --out FRESH
  continuity VIDEO --out FRESH [--at S,S,…] [--reference VIDEO --reference-at S,S,…]
  reference VIDEO --out NEW_FOLDER [--samples 12 | --direction SESSION.json] [--start SEC --seconds SEC]
  prompt-graph FILE --media image|video|both --out NEW.json [--direction FILE] [--negative TEXT] [--cfg NUMBER]
  review PROJECT [--candidate VIDEO] [--reference VIDEO] [--out NEW_FOLDER]
  diagnose --style SLUG --candidate FILE [--candidate SECOND] --out NEW_FOLDER
  atelier NEW_FOLDER [STYLE_NUMBER …]
  render-check [--json]                 check Blender, encoding and Vulkan drivers
  blender INPUT|--demo --out NEW_FOLDER [--mode model|still|turntable|animation] [--glb]
  vulkan check | render --out NEW_FOLDER [--pass beauty|guide|depth|ids --camera orbit|front|high --tempo 1]
  rehearse (--demo | --trusted-scene DIR) --out NEW_FOLDER [--at 9,11,13 --frames 72 --fps 24]
  take-review GUIDE.mp4 FINAL.mp4 --out NEW_FOLDER [--at 9,11,13 | --shots shots.json]
  film guide (--demo | --trusted-source FILE.cpp) --out NEW_FOLDER [--pass guide|wire|depth|ids|clean]
  render --direction SESSION.json|--project PLAN_DIR [--input FILE | --demo] --out NEW_FOLDER [--draft] [--paired | --pass guide|depth|ids|beauty]
  figure --out NEW_FOLDER [--size HEIGHT --samples N --render]
  rea status | list | catalog
  rea run auto|ID|ID,ID FILE [--option VALUE]
  rea project FOLDER [--option VALUE]
  rea-media status | --help             show the upstream rea-video runtime and CLI command (alias: rea-animation)
  audio | vst | voice | replace | utility | film  …     pass --help for tool options
  No installs, account changes or uploads occur when browsing. See tools/README.md.`
const config=join(process.env.XDG_CONFIG_HOME || join(homedir(),".config"),"clanker-code")
function launch(cmd,file,args) {
  const env={...process.env,PYTHONDONTWRITEBYTECODE:"1"}
  const tessdata=join(homedir(),".local/share/clanker-code/tools/tessdata")
  if(file.endsWith("utility/run.mjs") && !env.TESSDATA_PREFIX && existsSync(join(tessdata,"pol.traineddata")))env.TESSDATA_PREFIX=tessdata
  const scratch = clankerEnv("BOX_SCRATCH", env)
  if(scratch) {
    mkdirSync(scratch,{recursive:true})
    env.TMPDIR=scratch
    env.XDG_CACHE_HOME=join(scratch,"studio-cache")
    env.DOTNET_CLI_HOME=join(scratch,"studio-dotnet")
  }
  const proc=spawnSync(cmd,[file,...args],{stdio:"inherit",env})
  if(proc.error)throw proc.error
  process.exitCode=proc.status??1
}

async function run([command,...args]) {
  if(command==="creator-post"){
    const {creatorPost}=await import("./studio/creator-post.mjs")
    const match=await creatorPost(args)
    console.log(JSON.stringify(match,null,2))
    return
  }
  if(command==="prompt-graph"){
    const {negativeGraph}=await import("./studio/negative.mjs")
    const str={type:"string"}
    const {values:v,positionals:files}=parseArgs({args,allowPositionals:true,options:{
      media:str,direction:str,out:str,negative:str,"image-negative":str,"video-negative":str,cfg:str}})
    if(files.length!==1 || !v.out || !["image","video","both"].includes(v.media))
      throw Error("Use prompt-graph FILE --media image|video|both --out NEW.json")
    const settings=selectedQuality(v.direction)
    const input=JSON.parse(readFileSync(files[0],"utf8"))
    const prompts={}
    for(const kind of ["image","video"]){
      const specific=v[kind+"-negative"]
      if(v.media!==kind && v.media!=="both"){
        if(specific!==undefined)throw Error("Choose --media "+kind+" or both for --"+kind+"-negative")
        continue
      }
      const custom=specific??v.negative
      if(settings?.negativePrompts==="off" && custom===undefined)
        throw Error("Automatic negatives are off. Supply explicit --negative text or leave the graph unchanged.")
      prompts[kind]=exclusions(kind,"",custom)
    }
    const {graph,changes}=negativeGraph(input,{...prompts,cfg:v.cfg===undefined?undefined:Number(v.cfg)})
    writeFileSync(v.out,JSON.stringify(graph,null,2)+"\n",{flag:"wx",mode:0o600})
    console.log(JSON.stringify({out:v.out,changes},null,2))
    return
  }
  if(command==="blood" || command==="bloodshot"){
    const {bloodCommand}=await import("./blood/index.mjs")
    const result=await bloodCommand(args)
    if(result?.ok===false)process.exitCode=1
    return console.log(typeof result==="string"?result:JSON.stringify(result,null,2))
  }
  if(command==="continuity"){
    const {continuity}=await import("./studio/continuity.mjs")
    return console.log(continuity(args))
  }
  if(command==="reference" || command==="review"){
    const {inspect}=await import("./studio/review.mjs")
    const result=inspect(command,args)
    console.log(result.summary)
    if(result.incomplete)process.exitCode=2
    return
  }
  if(command==="instructions"){
    const {projectGuidance}=await import("../skills/topquality/scripts/scope.mjs")
    const report=projectGuidance(args)
    return console.log(typeof report==="string"?report:JSON.stringify(report,null,2))
  }
  if(command==="assets"){
    const result=args[0]==="prepare" ? (await import("./studio/prepare.mjs")).prepareReferences(args.slice(1)) : assets(args)
    return console.log(typeof result==="string"?result:JSON.stringify(result,null,2))
  }
  if(["edit","retarget","detail"].includes(command))return console.log(media(command,args))
  const js=process.execPath, py=clankerEnv("PYTHON")||"python3"
  const local=clankerEnv("AUDIO_HOME")||join(homedir(),".local/share/clanker-code/tools/audio")
  if(command==="setup-tools") {
    const {setupCommand}=await import("./setup/index.mjs")
    return setupCommand(args)
  }
  if(command==="take-review" || command==="rehearse"){
    const result=command==="take-review" ? (await import("./studio/take-review.mjs")).reviewTake(args)
      : await (await import("./studio/rehearse.mjs")).rehearse(args)
    return console.log(typeof result==="string"?result:result.summary)
  }
  if(command==="render"){
    if(args.length===1 && ["--help","-h"].includes(args[0]))return console.log(
      "render (--project PLAN_DIR | --direction SESSION.json) (--input FILE | --demo) --out NEW_FOLDER [--draft] [--paired | --pass guide|depth|ids|beauty] [--mode model|still|turntable|animation]\n"+
      "Blender accepts trusted local models or the Meridian demo. C++ / Vulkan renders the Exchange demo. Use --draft for a small preview or --paired --draft for a full-duration guide and finish comparison.")
    const {renderArgs}=await import("./studio/render.mjs")
    return run(renderArgs(args))
  }
  const commands={
    blender:[js,"studio/blender.mjs"],vulkan:[js,"studio/vulkan/run.mjs"],"render-check":[js,"studio/render-check.mjs"],
    "anti-slop":[js,"anti-slop/cli.mjs"], "compact-log":[js,"quality/compact.mjs"],
    diagnose:[py,"studio/diagnose.py"], atelier:[js,"studio/atelier.mjs"],
    figure:[js,"studio/figure.mjs"], rea:[js,"rea/index.js"], map:[py,"studio/terrain.py"],
    "rea-media":[js,"rea-animation/index.js"], "rea-animation":[js,"rea-animation/index.js"],
    voice:[js,"voice/voice.mjs"],audio:[js,"audio/audio.js"],replace:[py,"replacement/replace.py"],
    compare:[py,"visual/compare.py"],utility:[js,"utility/run.mjs"],vst:[join(local,"venv/bin/python"),"fl/render.py"]
  }
  if(Object.hasOwn(commands,command)){
    const [cmd,file]=commands[command]
    return launch(cmd,join(toolRoot,file),args)
  }
  if(command==="vocal"){
    const str={type:"string"}
    const {values:v,positionals:files}=parseArgs({args,allowPositionals:true,options:{singer:str,lyrics:str,phonemizer:str,out:str,transpose:str}})
    if(files.length!==1 || !v.out?.endsWith(".ustx"))throw Error("Use vocal SCORE.json --singer ID --lyrics TEXT --out NEW.ustx")
    const project=vocal(JSON.parse(readFileSync(files[0],"utf8")),{...v,transpose:Number(v.transpose??0)})
    const manifest=v.out+".json"
    if(existsSync(v.out))throw Error("Use a fresh output")
    writeFileSync(manifest,JSON.stringify(project,null,2)+"\n",{flag:"wx"})
    return launch(js,join(toolRoot,"voice/voice.mjs"),["project",manifest,v.out])
  }
  if(command==="film"){
    const [tool,...rest]=args
    if(tool==="guide")return launch(js,join(toolRoot,"studio/film-guide.mjs"),rest)
    const names=["guide","director","board","motion","vulkan-take","look"]
    if(!tool||tool==="--help")return console.log("film "+names.join(" | ")+" …")
    if(!names.includes(tool))throw Error("Unknown film command")
    const file=join(homedir(),".codex/skills",tool==="look"?"cpp-content-creation-local":"cpp-content-creation","scripts",tool+".mjs")
    if(!existsSync(file))throw Error("Install the optional film skill or use the Blender and FFmpeg routes")
    return launch(js,file,rest)
  }
  if(!command||["help","--help","-h"].includes(command))return console.log(help)
  const filter=row=>!args.length||JSON.stringify(row).toLowerCase().includes(args.join(" ").toLowerCase())
  if(command==="styles")return styles(config).filter(filter).forEach(s=>console.log(s.slug+" · "+s.title))
  const at=workflowRoots(config)
  const rows=readWorkflows(at,undefined,(file,message)=>console.error("Skipped",file,message))
  const card=id=>{ const item=rows.find(r=>r.slug===id); if(!item)throw Error("Unknown workflow "+id);return item }
  if(command==="list")return rows.filter(filter).forEach(r=>console.log(r.slug+" · "+r.category+" · "+r.title))
  if(command==="doctor"){
    const cache=new Map()
    return console.log(JSON.stringify((args.length?args.map(card):rows).map(r=>({id:r.slug,...readiness(r,cache)})),null,2))
  }
  if(command==="show"){
    const r=card(args[0]);return console.log(previewWorkflow(r,readiness(r)))
  }
  if(command==="study"){
    const str={type:"string"}, flag={type:"boolean"}
    const {values:v}=parseArgs({args,options:{style:{...str,multiple:true,default:[]},direction:str,apply:flag,pose:str,camera:str,adapt:str,out:str,
      frames:str,fps:str,render:flag,port:str,look:str,guide:str,steps:str,seed:str,size:str,negative:str}})
    if(!v.out)throw Error("Choose a fresh --out directory")
    const choices=resolveDirection(v,config)
    if(choices.length!==1)throw Error("Study needs one active lead. Use plan for blends, or choose a single --style.")
    if(!v.render && [v.port,v.guide,v.look,v.steps,v.seed,v.size].some(x=>x!==undefined))throw Error("Rendering options require --render")
    const quality=selectedQuality(v.direction,{localImage:v.render})
    const fps=Number(v.fps??quality?.fps??24)
    const item=createStudy(choices[0],{subject:v.pose,camera:v.camera,override:v.adapt,quality,negative:v.negative,fps,frames:Number(v.frames??(quality?.seconds??3)*fps)})
    const refs=mentioned([v.pose,v.adapt].join(" "))
    if(refs.length)item.assets=refs
    const output=resolve(v.out)
    const file=join(homedir(),".codex/skills/cpp-content-creation-local/scripts/look.mjs")
    if(v.render){
      if(!existsSync(file))throw Error("Rendering needs the local C++ film skill and an already running trusted local ComfyUI server.")
      const port=Number(v.port)
      if(!Number.isInteger(port)||port<1||port>65535)throw Error("Supply the local ComfyUI --port")
      for(const field of ["guide","look"])if(isAssetName(v[field]))v[field]=input(v[field],images)
      if([v.guide,v.look].some(f=>f!==undefined && !statSync(f,{throwIfNoEntry:false})?.isFile()))throw Error("Missing local guide or look file")
      const {steps="4",seed="719",size="960x544"}=v
      if(!/^\d+$/.test(steps)||Number(steps)<1||Number(steps)>100||!/^\d+$/.test(seed)||!Number.isSafeInteger(Number(seed)))
        throw Error("Use 1–100 steps and a nonnegative integer seed")
      if(!/^\d+x\d+$/.test(size)||!size.split("x").every(n=>n>=64&&n<=2048&&n%16===0))
        throw Error("Use --size WIDTHxHEIGHT with multiples of 16 from 64 to 2048")
    }
    mkdirSync(output,{mode:0o700})
    writeFileSync(join(output,"study.json"),JSON.stringify(item,null,2)+"\n",{flag:"wx",mode:0o600})
    writeFileSync(join(output,"direction.md"),"# "+choices[0].title+"\n\n"+exposureText(item)+"\n",{flag:"wx",mode:0o600})
    console.log(output)
    if(v.render)return launch(js,file,[String(Number(v.port)),v.guide?resolve(v.guide):"-",join(output,"frame.png"),item.still,
      v.seed??"719",v.size??"960x544","--steps",v.steps??"4",
      ...(item.promptReview?.image?.negative ? ["--negative",item.promptReview.image.negative] : ["--no-negative"]),
      ...(v.look?["--look",resolve(v.look)]:[])])
    return
  }
  if(!["plan","compose"].includes(command))throw Error(help)
  const multi={type:"string",multiple:true,default:[]},str={type:"string"}
  const {values:v,positionals:ids}=parseArgs({args,allowPositionals:true,options:{
    prompted:str,negative:str,output:str,from:str,style:multi,job:multi,reference:multi,pose:str,camera:str,adapt:str,frames:str,fps:str,brief:str,out:str,direction:str,apply:{type:"boolean"},seed:str,bars:str,bpm:str,key:str,
  }})
  if(!v.out)throw Error("Choose a new --out folder")
  if(new Set(ids).size!==ids.length)throw Error("Duplicate workflow selection")
  const profile=resolveDirection(v,config)
  if(command==="compose" && (ids.length||v.style?.length>1||v.job.length||v.reference.length||[v.brief,v.pose,v.adapt,v.camera,v.frames,v.fps,v.output,v.from,v.prompted,v.negative].some(x=>x!==undefined)))throw Error("Use compose with a single lead style. Use plan for blends and reference files.")
  if(command==="plan" && [v.seed,v.bars,v.key,v.bpm].some(value=>value!==undefined))throw Error("Use compose to set bars, seed, key or tempo")
  if(command==="compose"){
    const options=Object.fromEntries(["bars","bpm","seed"].filter(k=>v[k]!==undefined).map(k=>[k, Number(v[k])]))
    const score=sketch(profile[0],{...options,key:v.key})
    const {exportSong}=await import("./audio/export.mjs")
    console.log(JSON.stringify(exportSong(v.out,score),null,2))
    return
  }
  let quality=selectedQuality(v.direction)
  if(v.output!==undefined) {
    if(!["model","still","turntable","animation"].includes(v.output) || !ids.some(id=>["blender","cpp-animation"].includes(id)) ||
      (ids.includes("cpp-animation") && v.output!=="animation"))
      throw Error("Use --output model, still, turntable or animation with blender, or animation with cpp-animation.")
    quality={...quality,output:v.output}
  }
  const prepared=v.from===undefined ? undefined : (await import("./studio/prepare.mjs")).preparedInfo(v.from)
  if(prepared?.missing)console.error("Incomplete reference set · "+prepared.missing+" missing. See the manifest before delivery.")
  console.log(plan({quality,prompted:v.prompted,negative:v.negative,prepared,brief:v.brief,out:v.out,entries:ids.map(card),profile,references:v.reference,jobs:v.job,pose:v.pose,camera:v.camera,adapt:v.adapt,
    frames:v.frames===undefined?undefined:Number(v.frames),fps:v.fps===undefined?undefined:Number(v.fps)}))
}
try {await run(process.argv.slice(2))}catch(e){console.error(e.message);process.exitCode=1}
