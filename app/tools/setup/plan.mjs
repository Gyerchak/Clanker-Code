import { hardwareSummary } from "./gpu.mjs"

// The visible checkboxes represent intent plus prerequisites. The prompt
// always uses a topological ordering of *missing* items, even across columns.
export function resolveSelection(rows, requested) {
  const available=new Map(rows.map(row=>[row.id,row]))
  const selected=new Set(), required=new Set(), visiting=new Set(), ordered=[]
  function visit(id,dependency=false) {
    const row=available.get(id)
    if(!row)return
    if(dependency)required.add(id)
    if(selected.has(id))return
    if(visiting.has(id))throw Error("Circular tool dependency: "+id)
    visiting.add(id)
    for(const dep of row.depends??[])visit(dep,true)
    visiting.delete(id)
    selected.add(id)
    ordered.push(row)
  }
  for(const kind of ["install","setup"])for(const row of rows)
    if(row.kind===kind && requested.has(row.id))visit(row.id)
  return {ordered,selected,required}
}

export function changeSelection(rows, requested, id) {
  const next=new Set(requested)
  if(!resolveSelection(rows,next).selected.has(id)) {
    if(rows.some(row=>row.id===id))next.add(id)
    return next
  }
  // Unchecking a prerequisite also drops choices which require it. A shared
  // dependency remains checked as long as another selected item needs it.
  for(const key of requested)
    if(resolveSelection(rows,new Set([key])).selected.has(id))next.delete(key)
  return next
}

export function scopeRows(rows,feature) {
  if(!feature)return rows
  const keep=resolveSelection(rows,new Set(rows.filter(r=>r.features.includes(feature)).map(r=>r.id))).selected
  return rows.filter(r=>keep.has(r.id))
}

export function selectionFor(rows,mode="recommended") {
  return new Set(rows.filter(r=>mode==="all" || (mode==="recommended" && r.recommended)).map(r=>r.id))
}

function setupBounds(access) {
  if(!access)return []
  const blocked=[["installTools","software installation"],["downloads","downloads"],["web","web access"],["runTests","test execution"]]
    .filter(([key])=>access[key]===false).map(([,label])=>label)
  return blocked.length ? ["This session has disabled "+blocked.join(", ")+". For blocked operations, provide exact manual steps. Continue with the allowed checks. Do not change access settings."] : []
}

export function setupPrompt({hardware,rows},requested,access) {
  const {ordered} = resolveSelection(rows,requested)
  if(!ordered.length)return ""
  const numbers=new Map(ordered.map((r,i)=>[r.id,i+1]))
  return [
    "Set up the following "+ordered.length+" selected local Clanker-Code component"+(ordered.length===1?"":"s")+". Work in this machine’s native environment.",
    "Machine observed by Clanker-Code · "+hardwareSummary(hardware),
    "## Scope",
    "Work only on the numbered items and their necessary dependencies. Do not sign in, connect accounts, inspect keys, change providers or alter existing projects. Keep user preferences, model choices and working installs intact.",
    ...setupBounds(access),
    "Match current stable releases to the supported harness and adapter versions. Respect exact integration pins such as REA. For Studio media, verify FFmpeg has fd input and ffprobe before reporting video and sound support.",
    "## Procedure",
    "1. Confirm the OS, package manager, architecture, free disk and available RAM. Locate the active Clanker-Code installation and resolve paths relative to its app directory. In a box respect its configured paths. Use the bundled runtime if the portable install supplies one.",
    "2. Recheck each item in order, first as the current user. This list was based on file and command detection. Reuse an existing installation when it works. If only configuration is missing, fix that part. Skip the item if already ready.",
    "3. Use official packages and project-local environments. Before elevation, system changes, installs over 500 MB, downloads over 5 GB, login or license gates, or software outside official repositories and registries, explain the exact action and size and ask for approval. Never run downloaded scripts through a shell pipe. Save a backup before editing settings.",
    ...(ordered.some(r=>r.features.some(f=>["creator","voice","gpu","local"].includes(f)))?
      ["4. For compute work, check the device, runtime and free memory again just before use. Prefer an existing compatible accelerated backend with headroom. Fall back to a smaller local model or CPU if needed. Avoid changing drivers, firmware or boot settings."]:[]),
    "## Ordered work",
    ...ordered.map((row,i)=>{
      const required=(row.depends??[]).map(id=>numbers.get(id)).filter(Boolean)
      return [
        (i+1)+". "+(row.kind==="install"?"Install":"Set up")+" · "+row.title+" ["+row.id+"]",
        "Detected · "+row.reason,
        required.length?"Requires completed item(s) "+required.join(", "):"",
        row.risk?"Check first · "+row.risk:"",
        ...row.steps.map((step,n)=>"  "+(i+1)+"."+(n+1)+" "+step),
        row.source?"Official reference · "+row.source:"",
        "Verify · "+row.verify,
      ].filter(Boolean).join("\n")
    }),
    "## Finish",
    "Check the actual feature from the environment Clanker-Code uses. On failure record the command, error and one targeted fix. Stop that branch if its prerequisite is blocked and continue independent items.",
    "Rescan with /setup-tools → Check again, or from the app directory run node tools/studio.mjs setup-tools --list with the available Node runtime. Report each selected item as verified, already ready, blocked or unverified. Include install location, rollback steps and any restart needed. Leave unselected suggestions alone."
  ].join("\n\n")
}
