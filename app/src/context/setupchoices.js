// Portable presets contain only working-profile instructions. Connections,
// credentials, permissions and external actions never travel with a setup.
import { defaults, videoCards, videoQuality } from "../../tools/studio/creative.mjs"
import { briefSettings, defaultBrief } from "../../tools/studio/brief.mjs"
import { onboardingSetups } from "./presetdefaults.js"
const video = ["video-creator"]
const take = (id,name,cards,style,keywords) => ({id,name,folder:"Video creation",keywords,
  mix:{workflow:video,toolWorkflows:cards,creativeStyle:style?[style]:[],creative:{...defaults,enabled:true,video:true},preferenceIntensity:"possible"}})
const generation = {
  image:{allowed:["local","copilot","gpt","gemini","qwen"]},
  video:{allowed:["local","gpt","gemini","qwen"]},
}
const reviewSidebar = level => ({
  followBrief:{enabled:true,level:"strict"}, patchHistory:true,
  antiSlop:{on:true,auto:true,guidance:true,agent:false,level,enabled:["prose","evidence","structure","code","design","motion"]},
})
export const coreSetups = [
  {id:"clean",name:"Blank",folder:"Basics",mix:{}},
  {id:"build",name:"Clanker-Code",folder:"Basics",keywords:"code feature implementation refactor fix build",mix:{workflow:[],preferences:["delivery-quality"],preferenceIntensity:"best"}},
  {id:"debug",name:"Bug investigation",folder:"Engineering",keywords:"bug failure error crash debug regression lag",mix:{logic:["systematic"],toolWorkflows:["build-test","performance"],preferences:["reproducible-work"],preferenceIntensity:"best"}},
  {id:"research",name:"Research and sources",folder:"Research",keywords:"research document paper browse sources investigate",mix:{role:["researcher"],toolSkills:["web-research"],toolWorkflows:["research","documents"],preferenceIntensity:"best"}},
  {id:"maps",name:"Terrain atlas",folder:"Research",keywords:"terrain relief map cartography geography elevation",mix:{toolWorkflows:["map","data"],preferenceIntensity:"best"}},
  {id:"audio",name:"Sound design",folder:"Audio",keywords:"sound audio score mix ambient music",mix:{toolWorkflows:["score","sfx","mix"],preferenceIntensity:"best"}},
  {id:"bot",name:"Community assistant",folder:"Automation",keywords:"discord bot interactive",mix:{toolWorkflows:["discord","discord-bot"],preferenceIntensity:"best"}},
  {id:"video",name:"VideoCreator",folder:"Video creation",keywords:"video film animate animation scene movie shot storyboard previs C++",
    mix:{workflow:["video-creator","reverse-engineer","wild-ideas","bold-creative-work","map-a-foggy-goal","think-simplify-verify","source-first"],
      creativeStyle:["avatar-korra","avatar-aang","avatar-seven-havens"],creative:{...videoQuality,generation},preferenceIntensity:"best",
      toolSkills:["cpp-animation","detail","direct","fl-studio","look","narration","rea","replace","sfx","singing","voice-bank","anti-slop","assets"],
      toolWorkflows:["direct","look","animation","detail","likeness","build-test","performance","minimal-change","singing",
        "narration","voice-bank","anti-slop","fl-studio","sfx","score","mix","rea"],
      sidebar:{...reviewSidebar("strict"),reaMedia:true}}},
  {id:"gamedev",name:"GameDev",folder:"Engineering",keywords:"game gameplay gamedev games engine mechanics arena",
    mix:{preferences:["language-order"],preferenceIntensity:"aware",
      toolWorkflows:["rea","likeness","assets","animation","detail","research","patch-history"],
      creative:{...defaults,enabled:false,video:true,generation},sidebar:reviewSidebar("balanced")}},
  {id:"blood-app",name:"Blood · development",folder:"Engineering",keywords:"blood programming language compiler test",mix:{
    workflow:[],toolSkills:["blood"],toolWorkflows:["build-test","evidence-review"],preferenceIntensity:"possible"}},
  {id:"blood-film",name:"Bloodshot · motion graphics",folder:"Video creation",keywords:"bloodshot film edit composition",mix:{
    workflow:video,toolSkills:["bloodshot","motion-planning"],toolWorkflows:[...videoCards,"evidence-review"],creativeStyle:[],
    creative:{...defaults,enabled:true,video:true,output:"animation",review:"strict",samples:24},preferenceIntensity:"possible"}},
  {id:"model3d",name:"Blender · 3D model",folder:"Video creation",keywords:"3d model modelling modeling mesh glb blender",mix:{
    workflow:[],toolWorkflows:["assets","blender"],creative:{...defaults,enabled:true,video:false,renderer:"Blender",output:"model"},preferenceIntensity:"possible"}},
  {id:"blender-film",name:"Blender · animation",folder:"Video creation",keywords:"blender animation rig keyframe turntable",mix:{
    workflow:video,toolWorkflows:["blender"],creative:{...defaults,enabled:true,video:true,renderer:"Blender",output:"animation"},preferenceIntensity:"possible"}},
  {id:"vulkan-film",name:"C++ · Vulkan animation",folder:"Video creation",keywords:"vulkan procedural shader animation cpp c++",mix:{
    workflow:video,toolWorkflows:["cpp-animation"],creative:{...defaults,enabled:true,video:true,renderer:"C++ / Vulkan",output:"animation"},preferenceIntensity:"possible"}},
  take("performance","Performance transfer",["assets","retarget","detail","animation","likeness"],null,"motion capture retarget gesture rig performance"),
  take("cut","Source edit",["assets","edit","replace","mix","likeness"],null,"cut footage composite splice replace video editing"),
  take("abstract","Impossible worlds",["direct","look","animation","likeness"],"surreal-causality","surreal abstract impossible"),
  take("pixel","Pixel animation",["assets","look","animation","likeness"],"terraria-underground-cutaway","pixel sprite"),
  take("voice","Narrated short",["direct","narration","voice-bank","mix"],null,"voice narration dubbing"),
  ...onboardingSetups,
]
export const extraModes = [
  {id:"review",name:"Review",mode:"default",keywords:"review critique audit",prompt:"Review the existing work. Prioritize concrete defects, evidence and consequences. Leave files unchanged unless the user requests changes."},
  {id:"teach",name:"Teach",mode:"default",keywords:"teach explain tutorial learn",prompt:"Explain the concept through a small worked example. Show how to check the result, then address likely misconceptions."},
  {id:"diagnose",name:"Diagnose",mode:"default",keywords:"why error crash debug trace bug",prompt:"Reproduce the symptom, isolate its cause and test a minimal correction. Preserve evidence and unrelated changes."},
  {id:"design",name:"Design",mode:"default",keywords:"design layout art storytelling",prompt:"Explore two distinct treatments against the same brief. Choose one and carry it through to a usable result."}
]
// Source-defined baselines cannot be changed through edits to a live setup,
// the memory tools, or an imported preset reusing one of these IDs.
function freezeTree(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freezeTree(child)
    Object.freeze(value)
  }
}
freezeTree(coreSetups)
freezeTree(extraModes)

const own = (map, id) => map && Object.hasOwn(map, id) ? map[id] : undefined
export const builtInSetup = id => coreSetups.find(row => row.id === id)
export const isOnboardingSetup = id => onboardingSetups.some(row => row.id === id)

export function builtInSetupRow(settings, row) {
  const record = own(settings.builtInSetups, row.id)
  return record ? {...row, ...record.edits, id:row.id} : row
}

export function availableSetups(settings) {
  const ids=new Set(["live","fullauto",...coreSetups.map(x=>x.id)])
  const visible = coreSetups.filter(row => !own(settings.builtInSetups, row.id)?.hidden)
    .map(row => builtInSetupRow(settings,row))
  return [...visible,...(settings.agentSetups ?? []).filter(x=>{
    if(!x?.name || !x.id || !x.mix || ids.has(x.id))return false
    ids.add(x.id)
    return true
  })]
}

export function preferenceOverride(settings, item, selected = false) {
  if (!item.bundled) return item
  const record = own(settings.builtInPreferences, item.slug)
  if (!selected && record?.hidden) return
  return typeof record?.body === "string" ? {...item, body:record.body} : item
}

export function restoreBuiltInRecords(settings, all, preferenceSlugs = []) {
  let count = 0
  const patch = {}
  for (const [key, ids] of [["builtInSetups", coreSetups.map(row=>row.id)], ["builtInPreferences", preferenceSlugs]]) {
    const records = {...settings[key]}
    let changed = false
    for (const id of ids) {
      const record = own(records,id)
      if (!record || (!all && !record.hidden)) continue
      changed = true
      count++
      if (all) delete records[id]
      else {
        const {hidden, ...rest} = record
        if (Object.keys(rest).length) records[id] = rest
        else delete records[id]
      }
    }
    if (changed) patch[key] = records
  }
  return {patch,count}
}

export const isPrebuildSetup = id => isOnboardingSetup(id) || id==="video" || id==="gamedev"

export function presetChanges(settings, id, sessionId) {
  if (!isPrebuildSetup(id)) return
  const row = availableSetups(settings).find(item => item.id === id)
  if (!row) return
  if (sessionId) {
    return {sessionAgentMix:{...settings.sessionAgentMix,
      [sessionId]:useSetup(settings.sessionAgentMix?.[sessionId] ?? settings.agentMix,row)}}
  }
  return {agentMix:useSetup(settings.agentMix,row)}
}

export function presetOption(settings, sessionId, key) {
  const mix = (sessionId ? settings.sessionAgentMix?.[sessionId] : undefined) ?? settings.agentMix
  return own(mix?.presetRuntime,key)
}

export function presetReaSettings(settings, sessionId) {
  // Executable paths are global. A preset must not reactivate an unverified runtime.
  if (settings.rea?.needsCheck) return {...settings.rea,enabled:false}
  const enabled = presetOption(settings,sessionId,"rea")
  return enabled === undefined ? settings.rea : {...settings.rea,enabled}
}
export const estimateText = text => Math.ceil((text?.length ?? 0)/4)
export function breakdown(text) {
  return (text ?? "").split(/\n(?=#{1,3} )/).filter(Boolean).map(block=>({
    label:block.startsWith("#")?block.split("\n",1)[0].replace(/^#+\s*/,""):"Text",
    tokens:estimateText(block)
  }))
}
export function localChoice(rows, text, fallback) {
  const words=new Set((text??"").toLowerCase().match(/[\p{L}\p{N}]+/gu))
  let best=rows.find(x=>x.id===fallback) ?? rows[0], score=0
  for(const row of rows){
    const labels=[row.name,row.keywords,row.id].join(" ").toLowerCase()
    const matches=new Set(labels.match(/[\p{L}\p{N}]+/gu))
    const n=[...matches].filter(word=>words.has(word)).length
    if(n>score){best=row;score=n}
  }
  return best
}
export function enabledRows(rows,selected) {
  if(!Array.isArray(selected)) return rows
  return selected.flatMap(id=>rows.filter(r=>r.id===id))
}
export function cleanMix(value) {
  const {setupId,liveMix,autoSetup,setupDirty,presetRuntime,...mix}=value??{}
  return structuredClone(mix)
}
export function useSetup(mix, choice) {
  const live=cleanMix(mix?.liveMix ?? mix)
  if(choice.id==="live")return live
  const runtime = isOnboardingSetup(choice.id) ? {presetRuntime:{optionalGuidance:false,rea:choice.id!=="preset-clean"}} : {}
  return {...cleanMix(choice.mix),setupId:choice.id,liveMix:live,...runtime}
}
export function restoreSetups(settings,reason,onlySession) {
  if((settings.setupLifetime??"manual")!==reason)return false
  let changed=false
  const restore=mix=>{
    const row=availableSetups(settings).find(r=>r.id===mix?.setupId)
    if(!row||!mix.setupDirty)return mix
    changed=true
    return {...useSetup(mix,row),autoSetup:mix.autoSetup}
  }
  for(const [id,mix] of Object.entries(settings.sessionAgentMix??{}))
    if (!onlySession || onlySession === id) settings.sessionAgentMix[id]=restore(mix)
  if(!onlySession && settings.agentMix)settings.agentMix=restore(settings.agentMix)
  return changed
}

// Scope only presentation and workflow choices. A setup can never start a
// service, grant access, alter pending work or write another tab's profile.
const sidebarDefaults = {
  thinking: "show", thinkingExpanded: null, transcriptDetail: "low",
  followBrief: defaultBrief, patchHistory: false, memoryLearn: true, testingEnabled: true, testingPreferences: {}, queueBatch: "default", antiSlop: {},
}
function profileFor(settings, id) {
  const local = id && (!settings.agentMixFile || settings.agentMixFile === "prompt")
  return { local, mix: (local && settings.sessionAgentMix?.[id]) || settings.agentMix }
}
// Merge by field for partial setup overrides. A missing level must not
// cancel a saved opt-out, or vice versa.
export function followBriefFor(settings, id, selected) {
  const {mix} = profileFor(settings,id)
  const base = briefSettings(settings.followBrief)
  const parent = mix?.setupId ? mix.sidebar?.followBrief : undefined
  return briefSettings({...base,...parent,...selected?.sidebar?.followBrief})
}
export function sidebarChoice(settings, id, key) {
  if(key==="followBrief")return followBriefFor(settings,id)
  const {mix} = profileFor(settings, id)
  if (mix?.setupId && Object.hasOwn(mix.sidebar ?? {}, key)) return mix.sidebar[key]
  return settings[key] ?? sidebarDefaults[key]
}
export function saveSidebarChoice(settings, id, key, value) {
  if (!Object.hasOwn(sidebarDefaults, key)) throw new Error("Unsupported setup setting")
  const {local, mix} = profileFor(settings, id)
  if (!mix?.setupId) {
    settings[key] = value
    return
  }
  const edited = { ...mix, setupDirty:true, sidebar:{ ...mix.sidebar, [key]:value } }
  if (local) settings.sessionAgentMix = { ...settings.sessionAgentMix, [id]:edited }
  else settings.agentMix = edited
}
export function captureMix(settings, mix) {
  const sidebar = {}
  for (const [key, fallback] of Object.entries(sidebarDefaults)) {
    const value = Object.hasOwn(mix?.sidebar ?? {}, key) ? mix.sidebar[key] : settings[key] ?? fallback
    sidebar[key] = key==="followBrief" ? briefSettings({...briefSettings(settings.followBrief),...mix?.sidebar?.followBrief}) : structuredClone(value)
  }
  return { ...cleanMix(mix), sidebar }
}
