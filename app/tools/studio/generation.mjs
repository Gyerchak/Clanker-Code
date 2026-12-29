import { apiMediaChoices, generateViaApi } from "./generation-api.mjs"
import { localChoices, generateLocal } from "./generation-local.mjs"
import { generateViaMcp } from "./generation-mcp.mjs"
import { activeSource, sourceTitles } from "./generation-policy.mjs"
import { matchCriteria } from "./brief.mjs"
import { exclusions } from "./prompt-review.mjs"

const custom = {models:["server-default"],settings:{aspectRatio:["1:1","16:9","9:16"]},mcpOnly:true}
export const generationChoices = {
  image:{
    local:localChoices.image,
    copilot:{models:["gpt-image-2.5-flare"],settings:{aspectRatio:["1:1","16:9","9:16","4:3","3:4"]}},
    ...apiMediaChoices.image,
    other:custom,
  },
  video:{
    local:localChoices.video,
    gpt:{...custom,settings:{aspectRatio:["16:9","9:16"]}},
    ...apiMediaChoices.video,
    other:{...custom,settings:{aspectRatio:["16:9","9:16"],duration:[5,4,6,8,10]}},
  },
}

export const hasSeed = source => source === "qwen" || source === "local"
export const validModel = value => typeof value === "string" && /^[a-z0-9][a-z0-9_./-]{0,100}$/i.test(value)
export const serverName = source => "media-" + source

// Resolve only an enabled source. The tool can't supply model parameters,
// executable names, connection URLs, filenames or the output directory.
export function generationPlan(state,kind,source,hasMcp=false) {
  const saved = activeSource(state,kind,source)
  const spec = generationChoices[kind][source]
  const model = saved.model ?? spec.models[0]
  if (!(spec.mcpOnly ? validModel(model) : spec.models.includes(model))) throw Error("Select an available model in Advanced.")
  const settings = {}
  for (const [id,values] of Object.entries(spec.settings)) {
    const value = saved.settings?.[id] ?? values[0]
    if (!values.includes(value)) throw Error("Review this source's advanced settings.")
    settings[id] = value
  }
  if (hasSeed(source) && saved.settings?.seed != null) {
    const seed = saved.settings.seed
    if (!Number.isInteger(seed) || seed < 0 || seed > 2147483647) throw Error("Choose a valid seed.")
    settings.seed = seed
  }
  if (source==="local" && kind==="image" && saved.settings?.checkpoint) {
    if (!/^[\p{L}\p{N}_][\p{L}\p{N}_. ()-]{0,180}\.safetensors$/iu.test(saved.settings.checkpoint))
      throw Error("Choose an installed checkpoint.")
    settings.checkpoint = saved.settings.checkpoint
  }
  const route = spec.mcpOnly ? "mcp" : saved.route ?? "auto"
  if (!["mcp","auto","direct"].includes(route)) throw Error("Choose a supported connection.")
  const method = route==="mcp" || (route==="auto" && hasMcp) ? "mcp" :
    source==="local" ? "comfy" : source==="copilot" ? "cli" : "api"
  return {kind,source,model,method,settings}
}

export async function generateMedia(input,services,signal) {
  const {kind,source} = input
  if (typeof input.prompt!=="string" || !input.prompt.trim() || input.prompt.length>8000 ||
      input.negative !== undefined && (typeof input.negative!=="string" || input.negative.length>1500))
    throw Error("Provide a short generation prompt and optional exclusions.")
  const prepare = () => {
    const {state,web} = services.current()
    const saved = activeSource(state,kind,source)
    const entry = saved.route==="direct" && !generationChoices[kind][source].mcpOnly ? undefined : services.connection(source)
    const plan = generationPlan(state,kind,source,!!entry)
    if (!web && plan.method!=="comfy") throw Error("This harness has web access off.")
    if (plan.method==="mcp" && !entry) throw Error("Configure and share "+serverName(source)+" in /mcps for this source.")
    if (plan.method==="api" && !services.key(source)) throw Error("Connect "+sourceTitles[source]+" in Advanced first.")
    const negative = input.negative?.trim() || (state.negativePrompts==="always" ? exclusions(kind,input.prompt) : "")
    return {entry,plan:{...plan,prompt:input.prompt.trim(),negative,review:state[kind+"Match"]}}
  }
  signal.throwIfAborted()
  const initial = prepare()
  if (!await services.approve(initial.plan,signal)) throw Error("Generation cancelled.")
  signal.throwIfAborted()
  const {entry,plan} = prepare()
  if (JSON.stringify(initial) !== JSON.stringify({entry,plan})) throw Error("Generation settings changed. Review the request again.")
  const args = {...plan,signal}
  let media
  if (plan.method==="mcp") media = await (services.mcp ?? generateViaMcp)({...args,entry})
  else if (plan.method==="cli") media = await services.copilot(args)
  else if (plan.method==="comfy") media = await (services.local ?? generateLocal)(args)
  else media = await (services.api ?? generateViaApi)({...args,key:services.key(source)})
  signal.throwIfAborted()
  const {mime,bytes,negativeMode} = media
  if (!Buffer.isBuffer(bytes) || !bytes.length ||
      !(kind==="image" ? ["image/png","image/jpeg"].includes(mime) : mime==="video/mp4")) throw Error("Invalid media response.")
  return {bytes,mime,plan,negativeMode,checks:matchCriteria(kind,plan.review)}
}

// A review is an observation about an actual take, never a score derived
// from the text of the request. Missing evidence is not a pass.
export function assessTake(take,observations) {
  const criteria=matchCriteria(take.kind,take.review)
  if (!criteria.length) throw Error("Automatic review is off for this medium.")
  const failures=[], evidence={}
  for (const [id] of criteria) {
    const row=observations?.[id]
    const observed=typeof row?.observed==="string" ? row.observed.trim() : ""
    if (typeof row?.pass!=="boolean" || !observed || observed.length>2000 ||
        /^(?:todo|tbd|pending|n\/?a|\.\.\.|pass|ok|yes|no)[.!]?$/i.test(observed))
      throw Error("Provide the observed detail for "+id+".")
    if (take.kind==="video" && ["motion","continuity"].includes(id) && !/\b(?:frame\s*#?\s*\d+|f\d+|\d+:\d+|\d+(?:\.\d+)?\s*s(?:ec(?:onds?)?)?)\b/i.test(observed))
      throw Error("Include a timestamp or frame number for "+id+".")
    evidence[id]={pass:row.pass,observed}
    if (!row.pass) failures.push(id)
  }
  return {passed:!failures.length,failures,evidence}
}
