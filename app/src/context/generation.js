import { mkdir, mkdtemp, lstat, realpath, writeFile } from "node:fs/promises"
import path from "node:path"
import { config } from "./config"
import { currentMix } from "./workerprofiles.js"
import { accessFor } from "./access"
import { apiKeyFor } from "./providers"
import { mediaConnection } from "./mcp"
import { copilotImage } from "./copilot.js"
import { creatorState } from "../../tools/studio/creative.mjs"
import { assessTake, generateMedia, serverName } from "../../tools/studio/generation.mjs"
import { activeSource, generationInstruction } from "../../tools/studio/generation-policy.mjs"

const keys = {
  gpt:["openai","OPENAI_API_KEY"],
  gemini:["google","GEMINI_API_KEY","GOOGLE_API_KEY"],
  qwen:["dashscope","DASHSCOPE_API_KEY"],
}
export function mediaKey(source) {
  if (!Object.hasOwn(keys,source)) return
  const [id,...variables] = keys[source]
  return apiKeyFor("media-"+source) || variables.map(name=>process.env[name]).find(Boolean) || apiKeyFor(id)
}

export function mediaState(store) {
  const mix = currentMix(config,store.sessionID)
  return mix.preferencesPaused ? {enabled:false} : creatorState(mix)
}

export function mediaGuidance(context) {
  const store = context.session?.store
  if (!store) return
  const state = mediaState({sessionID:context.sessionId ?? store.sessionID})
  if (!state.enabled) return
  return "# Generation sources\n"+generationInstruction(state,accessFor(store).web)
}

async function outputRoot(cwd) {
  const root=await realpath(cwd)
  const work=path.join(root,"work")
  try { await mkdir(work,{mode:0o700}) }
  catch (error) { if (error.code!=="EEXIST") throw error }
  if (!(await lstat(work)).isDirectory() || await realpath(work)!==work) throw Error("Choose a workspace with a regular work folder.")
  return work
}

async function saveResult(work,result,signal,previous) {
  if (await realpath(work)!==work) throw Error("The workspace output folder changed.")
  const dir=await mkdtemp(path.join(work,"generation-"))
  if (await realpath(dir)!==dir) throw Error("Output path changed. Generation was stopped.")
  const {plan,mime,bytes,negativeMode,checks}=result
  const file=path.join(dir,"result." + (mime==="video/mp4" ? "mp4" : mime==="image/jpeg" ? "jpg" : "png"))
  const options={signal,flag:"wx",mode:0o600}
  await writeFile(file,bytes,options)
  const record={...plan,previous,negativeMode,artifact:path.basename(file),checks:Object.fromEntries(checks),
    status:checks.length ? "review required" : "generated"}
  await writeFile(path.join(dir,"generation.json"),JSON.stringify(record,null,2)+"\n",options)
  const limitation = plan.negative && negativeMode!=="native" ?
    "Dedicated negative conditioning "+(negativeMode==="instruction"?"unavailable. Exclusions were sent as instructions.":"unverified.") : ""
  const id=path.basename(dir)
  const review = checks.length ? "Review "+id+" · "+plan.review+". Inspect the actual "+plan.kind+
    " and call creative_review with evidence for "+checks.map(([key,label])=>key+" ("+label+")").join(", ")+
    ". Include a revised prompt on a mismatch. Stop on stalled progress or budget limits." : ""
  return {id,plan,dir,message:[file,limitation,review].filter(Boolean).join("\n")}
}

const pending=new WeakSet(), takes=new WeakMap()
export function mediaTools(session,{tool,z}) {
  const history=takes.get(session) ?? new Map()
  takes.set(session,history)
  const run = async (input,extra)=>{
    const reply=(text,isError=false)=>({isError,content:[{type:"text",text}]})
    if (pending.has(session)) return reply("A generation is already pending in this tab.",true)
    pending.add(session)
    try {
      const {store}=session
      const id=store.sessionID, cwd=store.cwd
      const deadline=AbortSignal.timeout(20*60_000)
      const signal=extra?.signal ? AbortSignal.any([deadline,extra.signal]) : deadline
      const current=()=>{
        signal.throwIfAborted()
        if (session.disposed || id!==store.sessionID || cwd!==store.cwd || store.mode==="plan" ||
            store.approvalOption?.currentValue==="read-only" || store.pause)
          throw Error("Generation needs an active writable session.")
        return {state:mediaState(store),web:accessFor(store).web}
      }
      const {state}=current()
      let request=input
      if (input.id) {
        const take=history.get(input.id)
        if (!take || take.sessionID!==id || take.cwd!==cwd) throw Error("Choose a pending take from this tab.")
        const {kind,source,prompt,negative,review}=take.plan
        activeSource(state,kind,source)
        if (state[kind+"Match"]!==review) throw Error("Review level changed. Use the current checks on a new take.")
        const result=assessTake(take.plan,input.checks)
        const revision=input.revision?.trim()
        if (!result.passed && revision && revision===prompt && (input.negative?.trim() || negative)===negative)
          throw Error("Revise the prompt or exclusions before generating another take.")
        if (await realpath(take.dir)!==take.dir) throw Error("Review folder changed.")
        await writeFile(path.join(take.dir,"review.json"),JSON.stringify(result,null,2)+"\n",{signal,flag:"wx",mode:0o600})
        history.delete(input.id)
        if (result.passed) return reply("All requested checks passed according to the supplied observations.")
        if (!revision) return reply("Unresolved checks · "+result.failures.join(", ")+". Revise with creative_generate if authorized or report the gaps.")
        request={kind,source,prompt:revision,negative:input.negative ?? negative}
      }
      activeSource(state,request.kind,request.source)
      const work=await outputRoot(cwd)
      const result=await generateMedia(request,{
        current,key:mediaKey,copilot:copilotImage,
        connection:source=>mediaConnection(store.engine,serverName(source)),
        approve:(plan,signal)=>session.approveGeneration(plan,signal),
      },signal)
      current()
      const take=await saveResult(work,result,signal,input.id)
      if (result.checks.length) {
        if (history.size>=32) history.delete(history.keys().next().value)
        history.set(take.id,{...take,sessionID:id,cwd})
      }
      return reply(take.message)
    } catch(error) {
      return reply(error.message || "Generation failed.",true)
    } finally {pending.delete(session)}
  }
  const negative=z.string().max(1500).optional()
  return [
    tool("creative_generate","Generate one approved image or video using a checked source. Inspect it before claiming a match.",
      {kind:z.enum(["image","video"]),source:z.enum(["local","copilot","gpt","gemini","qwen","other"]),
       prompt:z.string().min(1).max(8000),negative},run),
    tool("creative_review","Record observed checks for one take. Cite frames or times for motion and continuity. On failure a revision requests one more take from the same source.",
      {id:z.string().min(1).max(80),checks:z.record(z.string(),z.object({pass:z.boolean(),observed:z.string().min(1).max(2000)})),
       revision:z.string().min(1).max(8000).optional(),negative},run),
  ]
}
