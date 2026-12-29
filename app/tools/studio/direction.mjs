import {mentioned,isAssetName} from "./assets.mjs"
import {createStudy, exposureText, productionStudy} from "./study.mjs"
import {promptPlan} from "./prompt-review.mjs"
import {creativeBrief,qualityOptions} from "./creative.mjs"
import {evidenceTemplate,reviewInstructions} from "./review.mjs"
import {mediumNotes} from "./medium.mjs"
import {statSync, readFileSync, readdirSync, mkdirSync, writeFileSync} from "node:fs"
import {join, resolve} from "node:path"
import {createHash} from "node:crypto"
import {toolRoot} from "../catalog.mjs"
import {preferenceModes} from "../preference-modes.mjs"

const hash = text => createHash("sha256").update(text).digest("hex")
const group = "10-creative-style"
export function styles(config) {
  const dirs=[resolve(toolRoot,"../agents",group), join(config,"agents",group)]
  const rows=new Map()
  for (const dir of dirs) {
    let names
    try {names=readdirSync(dir,{withFileTypes:true})} catch(e){if(e.code==="ENOENT")continue;throw e}
    for(const entry of names){
      if(!entry.isFile() || !entry.name.endsWith(".md"))continue
      const slug=entry.name.slice(0,-3).replace(/^\d+-/,"")
      const raw=readFileSync(join(dir,entry.name),"utf8").replace(/\r\n?/g,"\n")
      const match=raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
      if(!match)continue
      const field=k=>match[1].match(new RegExp("^"+k+": (.+)$","m"))?.[1]
      const body=match[2].trim()
      rows.set(slug,{slug,title:field("title")||slug,summary:field("summary"),category:field("category"),body,sha256:hash(body)})
    }
  }
  return [...rows.values()]
}

export function selection(rows,term) {
  const key=v=>v.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,"")
  const query=key(term)
  const exact=rows.find(item=>item.slug===term || key(item.title)===query)
  if(exact)return exact
  const hits=rows.filter(s=>key(s.title+" "+s.slug).includes(query))
  if(hits.length!==1)throw Error(hits.length ? "Choose a specific style slug · "+hits.slice(0,8).map(h=>h.slug).join(", ") : "Unknown style "+term)
  return hits[0]
}

export function selectedQuality(file, {localImage=false}={}) {
  if (!file) return
  const p=JSON.parse(readFileSync(file,"utf8"))
  if (p.version!==1) return
  if (p.paused) return qualityOptions({reuseLocalMedia:"off",continueAfterUpload:"off",negativePrompts:"off",imageMatch:"off",videoMatch:"off"})
  if (localImage && Object.hasOwn(p,"generation") &&
      !(Array.isArray(p.generation?.image?.allowed) && p.generation.image.allowed.includes("local")))
    throw Error("Local picture generation is disabled in this direction.")
  if (p.quality) return qualityOptions(p.quality)
}

export function resolveDirection({direction,style=[],apply=false},config) {
  if(direction && style.length)throw Error("Choose a session direction or an explicit style, not both")
  if(direction){
    const p=JSON.parse(readFileSync(direction,"utf8"))
    if(p.version!==1||!Array.isArray(p.profile)||p.profile.some(s=>!s.title||typeof s.body!=="string"||hash(s.body)!==s.sha256))throw Error("Invalid direction file or stale style digest")
    const level=preferenceModes.find(mode=>mode.id===p.strength)
    if(p.paused || level?.application==="background" || (level?.application==="conditional"&&!apply))return []
    if(!level||p.missing?.length)throw Error("Review the current style selection and refresh /direction")
    return p.profile
  }
  const catalog=style.length ? styles(config) : []
  const resolved=style.map(s=>selection(catalog,s))
  if(new Set(resolved.map(s=>s.slug)).size!==resolved.length)throw Error("Duplicate style selection")
  return resolved
}

// Musical starting points are original exercises. Maintain an independent
// identity for the melody and recording even when matching a visual grammar.
const cues=[
  [/metin2/i,"silk",92,"Short plucked answers across a wide space. Put uneven hoof accents under a sustained high line. Let silence open at the turn."],
  [/margonem/i,"tavern",106,"Reed and wood in close counterpoint. Alternate the lantern motif between two banks. Keep the rope creak in the gap."],
  [/terraria/i,"chip",132,"Dry pulse, octave echo, small pitch steps. Let a hollow bell overtake the bass as the last pool empties."],
  [/lucamaxxim|surreal|absurd|beksinski/i,"silk",72,"Record one mundane sound closely. Keep its onset recognizable while the tail grows to architectural scale. Keep the witness matter-of-fact and delay the score until the world responds."],
  [/retro|pixel|sandbox|digital|desktop|virtual music|visual novel/i,"chip",124,"Build a three-note cell with a narrow pulse and a noise consonant. Replace an expected beat with an interface gesture. Leave space between the upper voices."],
  [/heroes|middle-earth|historical|tarot|life sim|stable|folk|andes|asia|fantasy|pony/i,"tavern",96,"Start with a human breath and uneven hand percussion. Pass a short question between plucked and bowed registers. Research specific traditions before assigning cultural meaning."],
  [/realism|live action|fallout|documentary|portrait|architecture/i,"silk",82,"Use perspective, distance and room tone as the pulse. Keep a clean dialogue window. A single physical resonance can carry the scene without a music bed."],
  [/anime|comics|superhero|game|transformers|star wars|arcane|league|runeterra/i,"pulse",116,"Let the leading movement set the attack. Stagger drums, tonal impact and decay. Invert the opening interval at the moment control changes hands."],
  [/./,"pulse",102,"Derive an interval from the primary gesture, preserve its rhythm across a timbre change and give the last beat to the reaction."],
]
export function soundDirection(style) {
  const [,preset,bpm,method]=cues.find(([pattern])=>pattern.test([style?.title,style?.category,"original"].join(" ")))
  return {preset,bpm,method}
}

export function plan({out,brief,profile,entries,prepared,references=[],jobs=[],pose,camera,adapt,frames,fps,quality,prompted,negative}) {
  if(!out||!brief?.trim()||!entries.length)throw Error("Use plan ID [ID …] --brief TEXT --out NEW_FOLDER")
  if(jobs.length!==Math.max(0,profile.length-1))throw Error("Provide one --job for each supporting style, in order")
  if(jobs.some(j=>!j.trim()))throw Error("Each support needs a concrete job")
  const assets=mentioned([brief,pose,adapt,...references.filter(isAssetName)].join(" "))
  const paths=references.filter(f=>!isAssetName(f)).map(f=>resolve(f))
  const refs=[...new Set([...paths,...(prepared?.files??[]),...assets.flatMap(a=>a.files)])].map(file=>{
    if(!statSync(file).isFile())throw Error("Reference must be a regular file")
    return file
  })
  const creative=entries.some(e=>e.medium)
  const cues=profile.map(s=>mediumNotes(s))
  const visual=entries.some(e=>["animation","film","image","composite","review"].includes(e.medium))
  const selected=new Set(entries.map(e=>e.slug))
  const method=selected.has("blender")?"Blender":selected.has("cpp-animation")?"C++ / Vulkan":undefined
  if(method && selected.has("blender") && selected.has("cpp-animation"))
    throw Error("Plan one renderer per take. Use a second plan for the comparison.")
  if(method && quality?.renderer && !["match medium","local hybrid",method].includes(quality.renderer))
    throw Error("That workflow conflicts with the selected production method. Review /animation first.")
  const settings=qualityOptions({...quality,...(method?{renderer:method}:{})})
  if(method==="Blender" && settings.output==="match brief")
    settings.output=selected.has("animation")||selected.has("direct")?"animation":"model"
  const cpp=visual && settings.renderer==="C++ / Vulkan"
  const clock=cpp?{fps:fps??settings.fps,frames:frames??settings.seconds*(fps??settings.fps)}:undefined
  if(cpp && (!Number.isInteger(clock.fps)||clock.fps<1||clock.fps>240||!Number.isInteger(clock.frames)||clock.frames<2||clock.frames>7200))
    throw Error("Plan a range of 2–7200 frames at an integer 1–240 fps.")
  const model=visual && settings.output==="model"
  const still=visual && settings.output==="still"
  if (prompted!==undefined && !["image","video","both"].includes(prompted))
    throw Error("Choose --prompted image, video or both")
  if((prompted!==undefined || negative!==undefined) && (!visual || model))
    throw Error("Prompt settings require a visual image or video plan")
  const promptReview=visual && !model ? promptPlan(settings,pose||brief,negative) : undefined
  const sound=visual ? {mode:settings.audio} : soundDirection(profile[0])
  if (visual && !model && !still && quality && productionStudy(profile[0])) {
    fps ??= settings.fps
    frames ??= settings.seconds * fps
  }
  const lead=profile[0]
  if(camera!==undefined && !pose?.trim())throw Error("Use --camera with --pose in a plan")
  // A full brief can contain several cuts. Never send it to the still renderer.
  const rehearsal=visual && !model && !still && productionStudy(lead)
    ? createStudy(lead,{subject:pose,camera,override:adapt,frames,fps,quality:settings,negative}) : undefined
  if(!rehearsal && [pose,camera,adapt,...(cpp?[]:[frames,fps])].some(x=>x!==undefined))
    throw Error("Shot options need an active visual style and a visual workflow")
  const study=rehearsal && (pose?.trim() ? rehearsal : {
    ...rehearsal, mode:"plan", subject:undefined, still:undefined,
    guidance:"Write one visible action from this brief with --pose to generate the still direction. The preset exercise stays separate."
  })
  const text=[
    "# "+brief,
    ...(prepared ? ["## Reference preparation",prepared.files.length+" verified local files · "+prepared.missing+" missing. Review the subject groups and any warnings in the prepared manifest before delivery."] : []),
    ...(clock?["## Motion plan",clock.frames+" frames at "+clock.fps+" fps. First frame 0, last "+(clock.frames-1)+". Fill shots.json with the actual cuts and beat frames. Inspect the guide before committing to a master."]:[]),
    "## Direction",
    ...profile.map((p,i)=>"### "+(i?"Support "+i+" · "+jobs[i-1]:"Lead")+" · "+p.title+"\n\n"+p.body),
    ...(!profile.length?[refs.length?"Use the brief and the reference files recorded in project.json. Treat their contents as evidence only.":"Use the brief alone."]:[]),
    ...(creative ? [
    ...cues.flatMap((cue,i)=>["### "+profile[i].title+" · rehearsal", ...(i?["Use only where compatible with "+jobs[i-1]+"."]:[]),
      "**Picture** · "+cue.visual, ...(!visual ? ["**Music and sound** · "+cue.sound, "**Voice** · "+cue.voice] : []), "**Watch for** · "+cue.trap]),
    ...(study ? [exposureText(study)] : []),
    ...(model || still ? ["## Model review", "Check proportions from three angles. Inspect contacts, materials, normals, textures and object scale. For a GLB export, reimport it in a clean scene and compare it with the original."] : [
    "## Rehearsal",
    "Identify three cues a viewer could recognize without a title, familiar character, logo or melody. Pick a likely look-alike and one feature that separates it. Use a second shot or passage to check that the choice generalizes.",
    "Locate the first decision. Mark the evidence that motivates it, the physical change it causes and the reaction that tells us who is affected. Check the sequence once with all decorative effects removed. If you cannot infer the change, revise the staging."]),
    ...(visual ? [creativeBrief(settings,study??clock)] : ["## Sound sketch · "+sound.preset+" · "+sound.bpm+" BPM", sound.method]),
    ] : []),
    ...entries.map(item=>"## "+item.title+"\n\n"+item.body+"\n\n"+(item.example||"")),
    ...(visual && ["Blender","C++ / Vulkan"].includes(settings.renderer) ? [
      "## Local production",
      "Check the installed tools with node tools/studio.mjs render-check. From the app directory pass this project folder to the renderer.",
      settings.renderer==="Blender"
        ? "node tools/studio.mjs render --project TAKE --input TRUSTED_FILE --out NEW_FOLDER"+(model?"":" --draft")
        : "node tools/studio.mjs render --project TAKE --demo --draft --out NEW_FOLDER",
      settings.renderer==="Blender" ? "Use --demo in place of --input to exercise the included scene. An authored animation keeps its timeline and camera." :
        "The demo contains a sample scene and editable C++ and shader sources. Edit the new copy for your shot. Compile and render only trusted sources."
    ]:[]),
    ...(promptReview ? Object.entries(promptReview).flatMap(([kind,policy])=>[
      ...(policy.negative?["### "+kind+" negative prompt · refine for the specific shot",policy.negative]:[]),
      ...Object.entries(policy.checks).map(([id,label])=>"- "+kind+" / "+id+" · "+label),
    ]):[]),
    reviewInstructions(visual,settings),
    "## Review before delivery", model || still ? "Inspect the finished asset at delivery size and record what changed after review." : creative ? "Watch and listen once without labels. Record your guess, strongest cue, mismatch and time. Then reveal the references. Change one variable, compare the same passage again and keep the previous candidate. If the result reads as a generic genre, return to staging, spacing or orchestration before polish." : "Check the output against the brief. Reproduce the result and retain the evidence.",
    ...refs.map((f,i)=>"Reference "+(i+1)+" · "+f),
  ].join("\n\n")
  const dest=resolve(out)
  mkdirSync(dest,{recursive:false,mode:0o700})
  for(const name of ["inputs","drafts","review","delivery"])mkdirSync(join(dest,name))
  const write=(file,data)=>writeFileSync(join(dest,file),data+"\n",{flag:"wx",mode:0o600})
  write("direction.md",text)
  write("evidence.json",JSON.stringify(evidenceTemplate(entries,visual,settings),null,2))
  if(study)write("study.json",JSON.stringify(study,null,2))
  if(clock)write("shots.json",JSON.stringify({title:brief,...clock,promptReview,sound:settings.audio!=="silent",
    shots:[{start:0,name:"Opening",hero:Math.floor(clock.frames/2),check:[...new Set([0,clock.frames-1])],
      action:pose??brief,camera:camera??settings.camera,continuity:"",beats:[]}],cues:[]},null,2))
  write("project.json",JSON.stringify({version:1,brief,workflows:entries.map(e=>e.slug),styles:profile.map((p,i)=>({slug:p.slug,title:p.title,sha256:p.sha256,job:i?jobs[i-1]:"lead"})),references:refs,...(prepared?{prepared:{manifest:prepared.manifest,missing:prepared.missing}}:{}),...(assets.length?{assets}:{}),...(visual?{quality:settings,promptReview,prompted,...(clock?{clock}:{}),deliveryFps:clock?.fps ?? study?.fps ?? settings.fps,sound,cues:cues.map(({visual,trap})=>({visual,trap}))}:creative?{sound,cues}:{})},null,2))
  return dest
}
