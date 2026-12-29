import { qualityOptions } from "./creative.mjs"
import { promptPlan } from "./prompt-review.mjs"
import { calibrationHint } from "./calibrate.mjs"

// The still prompt describes one physical instant. Camera moves, cuts and
// diagnostic alternatives stay in the director's notes outside the image.
const techniques = {
  cel:"A hand-inked production cel against a painted environment. A decisive silhouette, held local colors, one controlled shadow shape.",
  graphic:"Flat graphic staging with shape interlocks, large areas of negative space and carefully weighted contours.",
  ink:"Drawn ink illustration. Vary line pressure with volume. Reserve connected spot blacks and group small marks.",
  pixel:"Low-resolution pixel art. Connected square clusters, stepped edges, short color ramps, readable tiny silhouettes with sharply placed highlights.",
  painted:"A painted narrative illustration. Broad marks in the distance, broken contours around turns, one intricate patch in focus.",
  dimensional:"A cinematic frame built from sculpted three-dimensional forms, designed silhouettes, specific surface response and grounded contact shadows.",
  tactile:"Handcrafted physical materials. Visible friction, fibers or tool traces at contact points, real depth along overlapping edges.",
  photographic:"Observed live-action cinematography. Natural exposure, consistent lens perspective, signs of real use and light from a visible source.",
  collage:"Mixed-media cut-paper collage with separate grain scales, purposeful junctions and shadows from the lifted paper edges.",
}

const pigment = hex => {
  const [r,g,b] = hex.match(/../g).map(c=>parseInt(c,16)/255)
  const max=Math.max(r,g,b), min=Math.min(r,g,b), range=max-min, light=(max+min)/2
  if (range<.07 || light<.095) return light<.17?"ink black":light<.38?"charcoal":light<.65?"stone gray":light<.88?"mist gray":"ivory"
  const h=((max===r?(g-b)/range:max===g?2+(b-r)/range:4+(r-g)/range)+6)%6
  const colors=["red","vermilion","orange","amber","yellow","lime","yellow green","grass green",
    "leaf green","emerald","jade","sea green","turquoise","cyan","sky blue","azure",
    "blue","indigo","violet","purple","magenta","fuchsia","rose","crimson"]
  const shade=light<.25?"deep ":light>.74?"pale ":range<.26?"muted ":light>.6?"light ":""
  return shade+colors[Math.round(4*h)%24]
}

export function studyPrompt(style, recipe, {subject, camera, override}={}) {
  const pose=subject?.trim() || recipe?.pose
  if (!pose) throw Error("Give one visible instant with --pose")
  const colors=recipe?.palette?.map(pigment)
  return [
    "One continuous full-bleed composition. "+(techniques[recipe?.technique]||style.summary||""),
    pose,
    override?.trim() || (!subject && recipe?.construction),
    camera?.trim(),
    calibrationHint(style.slug),
    colors && "Anchor the darkest edges in "+colors[0]+". Use "+colors[2]+" for the main surfaces, "+colors[1]+" for shadows, "+colors[3]+" for the light and a small "+colors[4]+" accent.",
  ].filter(Boolean).map(s=>/[.!?]$/.test(s)?s:s+".").join(" ")
}

// Phase positions are fractions of a requested interval. They are rehearsal
// choices, never measurements of a film. Slow/fast layers remain independent.
const curves = {
  hold:    [[0,.44,.53,.66,1], "Hold the composition. Let a single sharp change land before the face or background responds."],
  snap:    [[0,.23,.32,.49,1], "Keep the loading pose readable, cross the gap fast, and preserve the landing longer than the travel."],
  glide:   [[0,.18,.57,.84,1], "Space the middle evenly. Lead the stop with the weight-bearing part and allow one trailing edge to settle."],
  stagger: [[0,.24,.43,.70,1], "Offset adjacent parts. Use the same change of direction twice, with a different delay on the return."],
  spring:  [[0,.27,.39,.56,1], "Compress opposite the action. Pass the resting point once, then settle with diminishing travel."],
  weight:  [[0,.37,.56,.77,1], "Shift support before lifting. Keep the planted contact fixed and let the load carry through the arrest."],
  strobe:  [[0,.19,.28,.74,1], "Use discrete pose changes over a continuous camera. Keep exposure constant and break the rhythm with one pause."],
  drift:   [[0,.20,.63,.89,1], "Let one small change escape notice. Anchor the frame with a stationary detail until the displacement becomes clear."],
}
const craft = {
  cel:"Flip the two extreme drawings. Check that the shadow boundary traverses the actual cheek or sleeve and returns to the same landmark.",
  graphic:"Fill the subject with solid black. The action and the negative space between moving parts should survive at postage-stamp size.",
  ink:"Compare a near stroke with a distant one at 100%. Change pressure or spacing where both read at the same depth.",
  pixel:"Review at the native grid before enlargement. Step the camera one pixel. Contact tiles and outlines must remain stable.",
  painted:"Inspect a focus edge and a lost edge at equal magnification. Paint texture must follow the rotating volume instead of sliding across it.",
  dimensional:"Check a clay pass and a reverse view. Verify the support polygon, parallax at overlaps and contact shadows before lighting polish.",
  tactile:"Inspect raking light across a join. Distinguish compression from a texture change by watching the thickness at the silhouette.",
  photographic:"Follow one light source through several materials. Check the focus plane, reflected environment, surface wear and the scale of grain.",
  collage:"Hold a crossing between materials. Inspect cut edges, cast shadows, registration and relative movement of the two layers.",
}

export function productionStudy(style) {
  const block=style?.body?.split("\n## Production study\n").at(1)
  if (!block) return
  const get=label=>block.split("**"+label+".** ")[1]?.split("\n")[0]?.trim()
  const [technique,timing,colors]=get("Working key")?.split(" · ")??[]
  const palette=colors?.split(" ").map(s=>s.replace(/^#/,""))
  const fields={construction:get("Frame design"), pose:get("One instant"), motion:get("Motion"), repair:get("Correction")}
  if(!Object.hasOwn(techniques,technique) || !Object.hasOwn(curves,timing) || palette?.length!==5 ||
     palette.some(c=>!/^[0-9a-f]{6}$/i.test(c)) || !Object.values(fields).every(Boolean))return
  return {technique,timing,palette,...fields,observation:get("Reference cue")}
}

export function intervals(recipe, frames, fps) {
  if(!Number.isSafeInteger(frames)||frames<12||frames>1e6||!Number.isInteger(fps)||fps<1||fps>240)
    throw Error("Use 12 to 1,000,000 frames and integer fps from 1 to 240")
  const [positions,advice]=curves[recipe.timing]
  const beats=positions.map((t,i)=>{
    const frame=Math.round(t*(frames-1))
    return {frame, seconds:+(frame/fps).toFixed(4), phase:["Establish","Load","Change","Response","Consequence"][i]}
  })
  return {frames,fps,beats,advice,check:craft[recipe.technique]}
}

export function createStudy(style, {subject,camera,frames=72,fps=24,override,quality,negative}={}) {
  const recipe=productionStudy(style)
  if(!recipe)throw Error("Choose a preset with a production study or add a working key to your own")
  for(const [name,value] of Object.entries({pose:subject,camera,adapt:override}))
    if(value!==undefined && !value.trim())throw Error("--"+name+" needs a description")
  if(override && !subject)throw Error("Use --adapt with --pose to transfer the exercise to your shot")
  const timing=intervals(recipe,frames,fps)
  return {
    version:1, slug:style.slug, profileHash:style.sha256, technique:recipe.technique, timing:recipe.timing,
    mode:subject?"shot":"exercise", camera:camera?.trim(),
    palette:Object.fromEntries(["ink","shadow","local","light","accent"].map((role,i)=>[role,"#"+recipe.palette[i]])),
    subject:subject?.trim()||recipe.pose, sourceCue:recipe.observation, calibration:calibrationHint(style.slug),
    still:studyPrompt(style,recipe,{subject,camera,override}),
    promptReview:promptPlan(qualityOptions(quality),subject||recipe.pose,negative),
    construction:override?.trim()||recipe.construction, motion:recipe.motion, repair:recipe.repair, ...timing,
  }
}

export function exposureText(study) {
  return [
    "## One-frame direction",study.still || study.guidance,
    study.still && study.promptReview?.image?.negative && "Image negative prompt · "+study.promptReview.image.negative,
    "## Construction",study.construction,
    study.mode!=="exercise" && "Transfer the relationship to the requested forms. Keep example props and actions out of the shot. Use --adapt with --pose to supply a new construction.",
    study.calibration && "Measured adjustment for the next trial · "+study.calibration,
    study.sourceCue && "Reference observation · "+study.sourceCue,
    "Suggested colors · "+Object.entries(study.palette).map(([role,hex])=>role+" "+hex).join(" · "),
    "## Exposure sheet · "+study.frames+" frames at "+study.fps+" fps",
    "Suggested rehearsal timing. Retain the requested action and adjust these marks to the performance.",
    study.motion, study.advice,
    "| Frame | Seconds | Beat |\n| --- | --- | --- |\n"+study.beats.map(b=>"| "+b.frame+" | "+b.seconds+" | "+b.phase+" |").join("\n"),
    "## Stress test",study.check,study.repair,
    "Check the frame before and after the change. Repeat with a different subject or a reverse angle. Cover the signature accent and check if the style still reads.",
  ].filter(Boolean).join("\n\n")
}
