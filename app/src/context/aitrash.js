// AiTrash owns a private inventory. The model and the UI can select IDs,
// but neither can specify the path for a filesystem operation.
import { createHash, randomUUID } from "node:crypto"
import { constants } from "node:fs"
import { lstat, mkdir, open, readdir, realpath, rename, writeFile } from "node:fs/promises"
import path from "node:path"
import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { prepareRecheck, scanCandidates, trashCategories } from "./aitrash-scan.js"
import { reviewTrash } from "./aitrash-review.js"

const run = promisify(execFile)
const identifier = /^[a-f0-9]{32}$/
const day = 86400000
const digest = value => createHash("sha256").update(value).digest("hex").slice(0,32)
const size = items => items.reduce((n,item)=>n+item.size,0)
const unique = items => Array.isArray(items) && items.length && new Set(items).size === items.length
const checked = (ok,message) => { if (!ok) throw new TrashRequestError(message) }
export class TrashRequestError extends Error {}

// No shell expansion, user-derived command names, recursive deletion or
// permanent-delete fallback. Unsupported volumes must report a failure.
export async function systemTrash(file) {
  const options = { timeout:20000, windowsHide:true, maxBuffer:8192 }
  if (process.platform === "win32") {
    const { recycleWindows } = await import("./aitrash-windows.js")
    return recycleWindows(file)
  } else if (process.platform === "darwin") {
    const script = 'ObjC.import("Foundation"); function run(argv){const url=$.NSURL.fileURLWithPath(argv[0]); if (!$.NSFileManager.defaultManager.trashItemAtURLResultingItemURLError(url,null,null)) throw Error("Trash unavailable")}'
    await run("/usr/bin/osascript",["-l","JavaScript","-e",script,file],options)
  } else {
    await run("gio",["trash","--",file],options)
  }
}

function settingsFor(input, roots) {
  const {rootIds,categories,minDays=null,maxDays=null,mode,learn=false} = input ?? {}
  checked(unique(rootIds) && rootIds.every(id=>roots.some(root=>root.id===id)), "Choose available locations.")
  checked(unique(categories) && categories.every(id=>trashCategories.some(row=>row.id===id)), "Choose file types.")
  checked((minDays===null && maxDays===null) ||
    [minDays,maxDays].every(n=>Number.isSafeInteger(n) && n>=0 && n<=36500) && minDays<=maxDays,
    "Choose Any time or a valid range of days.")
  checked(mode==="prompt" || mode==="local","Choose a review method.")
  const prompt = mode==="prompt" && typeof input.prompt==="string" ? input.prompt.trim() : ""
  checked(mode==="local" || (prompt && prompt.length<=2000),"Enter a prompt of up to 2,000 characters.")
  return {rootIds:[...rootIds],categories:[...categories],minDays,maxDays,mode,prompt,learn:mode==="local" && learn===true}
}

function resolveRoots(groups, ids) {
  const roots = new Map()
  for (const group of groups) if (ids.includes(group.id)) {
    for (const root of group.roots) roots.set(root.path,root)
  }
  return [...roots.values()]
}

async function privateDir(dir) {
  await mkdir(dir,{recursive:true,mode:0o700})
  const stat = await lstat(dir)
  if (!stat.isDirectory() || await realpath(dir)!==dir ||
      (process.getuid && (stat.uid!==process.getuid() || (stat.mode & 0o077))))
    throw new TrashRequestError("AiTrash needs a private, unlinked report directory.")
}

async function readPrivate(file, limit=8*1024*1024) {
  const handle = await open(file,constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0))
  try {
    const info = await handle.stat()
    if (!info.isFile() || info.nlink!==1 || info.size>limit || (process.getuid &&
        (info.uid!==process.getuid() || (info.mode & 0o077))) || await realpath(file)!==file)
      throw new TrashRequestError("Cannot verify this saved file.")
    return await handle.readFile("utf8")
  } finally { await handle.close() }
}

const save = (file,text) => writeFile(file,text,{mode:0o600,flag:"wx"})
const reportPath = (dir,id) => path.join(dir,id+".json")
async function readReport(dir,id) {
  checked(typeof id==="string" && identifier.test(id),"Invalid report ID.")
  await privateDir(dir)
  const file = reportPath(dir,id), raw = await readPrivate(file)
  checked(digest(raw)===id,"Report changed. Run a fresh scan.")
  const report = JSON.parse(raw)
  checked(report.version===1 && Array.isArray(report.roots) && Array.isArray(report.settings?.categories) && Array.isArray(report.items) && report.items.length<=400 &&
    report.items.every(item=>typeof item.path==="string" && path.isAbsolute(item.path) &&
      typeof item.id==="string" && report.roots.some(root=>root.id===item.rootId) &&
      report.settings.categories.includes(item.category) && Number.isFinite(item.mtimeMs) &&
      Number.isSafeInteger(item.size) && item.size>=0) &&
    new Set(report.items.map(item=>item.id)).size===report.items.length,"Invalid saved report.")
  return {...report,id,path:file,count:report.items.length,bytes:size(report.items)}
}
async function recentReports(dir) {
  await privateDir(dir)
  const rows = []
  for (const file of await readdir(dir)) {
    if (!/^[a-f0-9]{32}\.json$/.test(file)) continue
    const info = await lstat(path.join(dir,file)).catch(()=>null)
    if (info?.isFile()) rows.push({file, time:info.mtimeMs})
  }
  const summaries = []
  for (const {file} of rows.sort((a,b)=>b.time-a.time).slice(0,30)) {
    try {
      const {id,path,created,count,bytes,settings} = await readReport(dir,file.slice(0,-5))
      summaries.push({id,path,created,count,bytes,mode:settings.mode})
    } catch { /* Changed, unreadable and incomplete reports cannot be opened. */ }
  }
  return summaries
}

// Optional local feedback can suppress a recommendation, never promote
// an ordinary user file or make it eligible for an unattended operation.
function lessonKey(item,root,created) {
  const days = (created-item.mtimeMs)/day
  const suffix = path.extname(item.path).toLowerCase().slice(1)
  return [root.kind,item.category,/^[a-z0-9]{1,10}$/.test(suffix) ? suffix : "-",days<7?"new":days<30?"week":days<90?"month":"old"].join("/")
}
const rulesFile = dir => path.join(dir,"choices.json")
async function readRules(dir) {
  try {
    const entries = JSON.parse(await readPrivate(rulesFile(dir),262144))
    return new Map(entries.filter(([key,v])=>typeof key==="string" && Number.isSafeInteger(v) && Math.abs(v)<=20))
  } catch { return new Map() }
}
async function writeRules(dir,ratings) {
  await privateDir(dir)
  const file=rulesFile(dir), temp=file+"."+randomUUID()
  await save(temp,JSON.stringify([...ratings]))
  await rename(temp,file)
}

export async function createTrashSession({directory,groups,model="",scan=scanCandidates,review=reviewTrash,
  prepare=prepareRecheck,move=systemTrash,now=Date.now,allowed=()=>true,prompt=""}) {
  await privateDir(directory)
  let ratings=await readRules(directory), job, pending, busy=false, closed=false
  const base = {model, prompt, categories:trashCategories, roots:groups.map(({roots,...row})=>({
    ...row,paths:roots.map(r=>r.path)
  }))}
  let state = {phase:"setup",reports:await recentReports(directory)}
  function snapshot() {
    return {...base,...state,learned:ratings.size}
  }
  function ensure() { checked(!closed && allowed(),"This local session has ended. Reopen /memoryclean.") }
  async function inventory(settings,controller) {
    const {signal} = controller
    const roots=resolveRoots(groups,settings.rootIds)
    const byId=new Map(roots.map(root=>[root.id,root]))
    const created=now()
    const result=await scan({...settings,roots,signal,now:created})
    signal.throwIfAborted()
    ensure()
    let warning="", suggested = new Set()
    if (settings.mode==="prompt" && result.items.length) {
      state.progress="Reviewing "+result.items.length+" candidates with "+model+"…"
      try {
        const response=await review({items:result.items,model,prompt:settings.prompt,signal,
          onProgress(n,total) {if (!signal.aborted) state.progress="Reviewed "+n+" of "+total+" files…"}})
        suggested = new Set(response.ids)
      } catch {
        signal.throwIfAborted()
        warning="Model review could not finish. Nothing is selected. Review the paths yourself or start over with local rules."
      }
    }
    signal.throwIfAborted()
    ensure()
    const items=result.items.map(item=>{
      const local=settings.mode==="local"
      const learned=local && settings.learn && (ratings.get(lessonKey(item,byId.get(item.rootId),created)) ?? 0)<0
      const recommended=local ? item.confidence==="high" && !learned : suggested.has(item.id)
      const reason=learned ? "Similar files were previously kept." :
        !local && recommended ? "Suggested by "+model+". "+item.reason : item.reason
      return {...item,recommended,reason}
    }).sort((a,b)=>Number(b.recommended)-Number(a.recommended) || b.size-a.size || a.path.localeCompare(b.path))
    const record = {version:1,created,nonce:randomUUID(),settings,model:settings.mode==="prompt"?model:undefined,
      roots:roots.map(({id,path,kind,dev,ino})=>({id,path,kind,dev,ino})),visited:result.visited,skipped:result.skipped,
      truncated:result.truncated,warning,items}
    await privateDir(directory)
    const raw=JSON.stringify(record,null,2)+"\n", id=digest(raw)
    checked(Buffer.byteLength(raw)<=8*1024*1024,"Report too large. Narrow the scan.")
    signal.throwIfAborted()
    await save(reportPath(directory,id),raw)
    if (!signal.aborted) state={phase:"review",report:{...record,id,path:reportPath(directory,id),count:items.length,bytes:size(items)},settings,warning}
  }

  async function act(input) {
    ensure()
    const action=input?.action
    if (action==="state") return snapshot()
    checked(!busy,"Wait for the current action to finish.")
    if (action==="cancel" && state.phase==="scanning") {
      job?.abort()
      state={phase:"setup",reports:state.reports}
      return snapshot()
    }
    checked(state.phase!=="scanning","Wait for the scan or cancel it first.")
    busy=true
    try {
      if (action==="reset") {
        pending=undefined
        state={phase:"setup",reports:await recentReports(directory)}
      } else if (action==="forget" && state.phase==="setup") {
        await writeRules(directory,new Map())
        ratings.clear()
      } else if (action==="open" && state.phase==="setup") {
        checked(state.reports.some(r=>r.id===input.id),"Select an available report.")
        const report=await readReport(directory,input.id)
        const settings=settingsFor(report.settings,groups)
        const roots=resolveRoots(groups,settings.rootIds)
        checked(report.roots.every(old=>roots.some(r=>r.id===old.id && r.path===old.path && r.kind===old.kind && r.dev===old.dev && r.ino===old.ino)),
          "Locations changed since this scan. Run a new scan.")
        let result
        try { result=JSON.parse(await readPrivate(path.join(directory,report.id+".result.json"))) }
        catch (error) { if (error.code!=="ENOENT") throw error }
        checked(!result?.started,"This report was already submitted. Check Trash and run a fresh scan.")
        state={phase:result ? "done" : "review",report,settings,warning:report.warning,result}
      } else if (action==="scan" && state.phase==="setup") {
        checked(input.confirmed===true,"Confirm the scan first.")
        const settings=settingsFor(input.settings,groups)
        checked(settings.mode==="local" || !!model,"Choose a model or use local rules.")
        job=new AbortController()
        const current=job
        state={phase:"scanning",progress:"Checking locations…",reports:state.reports,settings}
        inventory(settings,current).catch(()=>{
          if (!current.signal.aborted) state={phase:"setup",reports:state.reports,warning:"Scan did not complete. Check the locations and try again."}
        })
      } else if (action==="preview" && state.phase==="review") {
        const {report}=state
        const ids=input.selected
        checked(input.id===report.id && unique(ids) && ids.every(id=>report.items.some(row=>row.id===id)),
          "Review a nonempty selection from this report.")
        pending={ticket:randomUUID(),ids:[...ids],expires:now()+5*60000}
        return {ticket:pending.ticket}
      } else if (action==="trash" && state.phase==="review") {
        const approved=pending
        pending=undefined
        checked(input.confirmed===true && approved && approved.expires>now() && input.ticket===approved.ticket &&
          input.id===state.report.id && JSON.stringify(input.selected)===JSON.stringify(approved.ids),
          "Selection changed or confirmation expired. Review the selected files again.")
        const report=await readReport(directory,input.id)
        const roots=resolveRoots(groups,state.settings.rootIds)
        const byId=new Map(roots.map(root=>[root.id,root]))
        const selected=new Set(approved.ids)
        const recheck=await prepare(roots)
        const receipt=path.join(directory,report.id+".result.json")
        ensure()
        await save(receipt,JSON.stringify({started:true,selected:approved.ids})).catch(()=>{
          throw new TrashRequestError("This report was already submitted or cannot be saved. Check Trash before scanning again.")
        })
        const result={moved:0,bytes:0,skipped:0,failed:0,details:[]}
        const moved=new Set()
        for (const item of report.items) {
          if (!selected.has(item.id)) continue
          const root=byId.get(item.rootId)
          const age=Math.floor((now()-item.mtimeMs)/day)
          const {minDays,maxDays}=report.settings
          let safe=false
          if (root && !closed && allowed() && age>=(minDays??0) && age<=(maxDays??Infinity)) {
            try { safe=await recheck(item,root) } catch { /* Treat unverifiable paths as skipped. */ }
          }
          if (!safe || closed || !allowed()) {
            result.skipped++
            result.details.push({path:item.path,status:"Skipped",message:"File changed, missing, in use or protected."})
            continue
          }
          try {
            await move(item.path)
            result.moved++
            result.bytes+=item.size
            moved.add(item.id)
            result.details.push({path:item.path,status:"Moved"})
          } catch {
            result.failed++
            result.details.push({path:item.path,status:"Failed",message:"System Trash unavailable or move refused."})
          }
        }
        let warning=""
        if (state.settings.mode==="local" && state.settings.learn) {
          for (const item of report.items) {
            if (selected.has(item.id) && !moved.has(item.id)) continue
            const key=lessonKey(item,byId.get(item.rootId),report.created)
            ratings.set(key,Math.min(20,Math.max(-20,(ratings.get(key) ?? 0)+(moved.has(item.id)?1:-1))))
          }
          try { await writeRules(directory,ratings) }
          catch { warning="The move results are below. Local learning could not be saved." }
        }
        try {
          const temp=receipt+"."+randomUUID()
          await save(temp,JSON.stringify(result,null,2)+"\n")
          await rename(temp,receipt)
        } catch { warning+=" The receipt could not be updated. Check system Trash." }
        state={phase:"done",report,settings:state.settings,result,warning}
      } else throw new TrashRequestError("This action is unavailable. Reopen AiTrash.")
      return snapshot()
    } finally { busy=false }
  }
  return {act,close(){ closed=true;job?.abort();pending=undefined }}
}
