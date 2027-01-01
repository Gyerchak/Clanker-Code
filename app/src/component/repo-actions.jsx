import { canonicalModel } from "../context/identity.js"
import { clankerEnv } from "../context/environment.js"
import path from "node:path"
import { createSignal } from "solid-js"
import { active, tabs } from "../context/tabs"
import { armRepoAuto, configureRepo, discoverRepos, isBoxWorkspace, repoControl, repoSettings, repoWorkspace, stopRepoAuto, watchBoxAuto } from "../context/repo-control.js"
import { isRemoteLinkInput } from "../context/filelinks.js"
import { planLocalRepos, planRepos, repoRoot, runRepos } from "../context/repo-actions.js"
import { copilotModel } from "../context/repo-writer.js"
import { dialog, DialogPrompt, DialogSelect } from "../ui/dialog"
import { theme } from "../context/theme"
import { toast } from "../ui/toast"

const [job, setJob] = createSignal()

export function openRepos(release) {
  if (isRemoteLinkInput()) return
  const tab=active()
  const cwd=tab.store.cwd || process.cwd()
  const state={tab,cwd,release,title:release?"Build, push & release":"Build & push",message:"Update project files"}
  const present=()=>dialog.replace(()=><RepoDialog/>,undefined,"xlarge")
  if (job()?.busy) return present()
  const pending={...state,status:"Reading local Git repositories…"}
  setJob(pending)
  present()
  repoRoot(cwd).then(folder=>planRepos(folder,release,repoSettings(cwd).remote)).then(plan=>{
    if (job()===pending) setJob({...state,plan})
  }).catch(error=>{
    if (job()===pending) setJob({...state,error:error.message})
  })
}

function RepoDialog() {
  const title=()=>job().title+" · local tool"
  const rows=()=>{
    const {plan,status,error,message,busy}=job()
    if(!plan || status || error) return [
      {title:error || status, value:"status",category:error?"Stopped":busy?"Running":"Status"},
      {title:busy?"Continue in background":"Close",value:"close"},
    ]
    return [
      {title:"Cancel",value:"close",category:"Review the targets before publishing"},
      {title:job().title+" all",value:"run",description:plan.repos.length+(plan.repos.length===1?" repository":" repositories")},
      {title:"Commit message",value:"message",description:message},
      ...plan.skipped.map(dir=>({title:"Skipped · "+path.basename(dir),value:"skip:"+dir,description:"Destination unavailable"})),
      ...plan.repos.flatMap((repo,index)=>[
        {title:destination(repo), value:"repo:"+index, category:repo.dir,
          description:repo.mirrorOf?"Checked public export":repo.build.join(" ") || "No build recipe",footer:repo.tag || "Push"},
        ...repo.files.map((file,i)=>({title:file,value:index+"-"+i,category:repo.dir})),
      ]),
    ]
  }
  async function choose({value}) {
    if(isRemoteLinkInput())return
    const state=job()
    if(value==="close")return dialog.pop()
    if(value==="message")return dialog.push(()=><DialogPrompt title="Commit and release message" value={state.message}
      onConfirm={message=>{if(isRemoteLinkInput() || !message.trim())return
        setJob({...state,message:message.trim()})
        dialog.pop()
      }}/>)
    if(value!=="run" || !state.plan || state.busy)return
    if(active()!==state.tab || (active().store.cwd || process.cwd())!==state.cwd)
      return setJob({...state,error:"The active project changed. Reopen this action."})
    const update=status=>setJob({...state,status,busy:true})
    update("Checking repositories…")
    try {
      const status=await runRepos(state.plan,state.message,update)
      setJob({...state,status})
      toast.show({variant:"success",message:status})
    } catch (error) {
      setJob({...state,error:error.message})
      toast.show({variant:"error",message:error.message,duration:9000})
    }
  }
  return <DialogSelect localOnly title={title()} options={rows()} onSelect={choose}
    footer={<text fg={theme.textMuted} wrapMode="word">Runs project build scripts and pushes to the displayed Git remotes. No AI prompt.</text>}/>
}

const actions={commit:"Commit locally",push:"Build, commit & push",release:"Build, push & release"}
const triggers={change:"After changes settle",version:"On a new version",timer:"On a timer"}
const writers={copilot:"GitHub Copilot · Auto",agent:"Subagent",local:"Local Git summary"}
const writerKey=s=>!s.writer?"local":s.model===copilotModel?"copilot":"agent"
const notify=(variant,message)=>toast.show({variant,message,duration:variant==="error"?10000:4800})
const here=()=>repoWorkspace(active().store.cwd || process.cwd())
const idle=cwd=>!tabs().some(t=>!t.disposed &&
  repoWorkspace(t.store.cwd||process.cwd())===cwd && (t.store.status==="running" || t.store.pause))
export function restoreBoxAuto() {
  watchBoxAuto(()=>idle(clankerEnv("BOX_DIR")),notify)
}
const local=cwd=>!isRemoteLinkInput() && cwd===here()
const targetLabel=target=>target.label+" · "+target.name
const schedule=s=>s.trigger==="timer"?"Every "+s.minutes+" min":triggers[s.trigger]
function destination(repo) {
  if(repo.local)return path.basename(repo.dir)+" · "+repo.branch
  let target=repo.remote
  // Show enough to distinguish destinations without URLs containing credentials.
  try {
    const url=new URL(repo.url)
    if(url.hostname)target+=" ("+url.hostname+url.pathname+")"
  } catch {
    const ssh=repo.url.match(/^(?:[^@/]+@)?([\w.-]+):([\w./-]+)$/)
    if(ssh)target+=" ("+ssh[1]+"/"+ssh[2]+")"
  }
  return path.basename(repo.dir)+" · "+repo.branch+" → "+target
}
const filesOf=plan=>plan.repos.flatMap(r=>r.files)
const apply=(cwd,patch)=>{
  if(!local(cwd))return
  const was=repoControl(cwd).on
  configureRepo(cwd,patch)
  if(was)notify("info","Options changed. Review the new settings to turn Auto back on.")
}

export async function openGitRemote(push=false) {
  if(isRemoteLinkInput())return
  const cwd=here(), owner=dialog.top
  try {
    const {targets}=await discoverRepos(cwd)
    if(owner!==dialog.top || !local(cwd))return
    if(!targets.length)throw Error("No Git remotes found. Add a remote to this project first.")
    const show=()=><DialogSelect localOnly title="Git destination" current={repoControl(cwd).remote}
      options={targets.map(target=>({title:targetLabel(target),value:target.name}))}
      onSelect={row=>{
        const target=targets.find(t=>t.name===row.value)
        if(!target||!local(cwd))return
        if(repoSettings(cwd).remote!==target.name)apply(cwd,{remote:target.name,label:target.label})
        dialog.pop()
      }}
      footer={<text fg={theme.textMuted}>Push and Release use this named remote. Repositories without it are skipped.</text>}/>
    if(push)dialog.push(show)
    else dialog.replace(show)
  } catch(error) { notify("error",error.message) }
}

export function toggleGitAuto() {
  if(isRemoteLinkInput())return
  const cwd=here()
  if(repoControl(cwd).on) {
    stopRepoAuto(cwd)
    notify("info",isBoxWorkspace(cwd)?"Git Auto off · all box sessions":"Git Auto off")
  } else reviewAuto(cwd)
}

async function reviewAuto(cwd) {
  if(!local(cwd))return
  const saved=repoSettings(cwd)
  const publishing=saved.action!=="commit"
  const shared=!publishing && isBoxWorkspace(cwd)
  const scope=shared?"All sessions in this box":"This window"
  const [review,setReview]=createSignal()
  let cancelled=false
  const dismiss=()=>{cancelled=true}
  const close=()=>{if(dialog.top===owner)dialog.pop()}
  function enable(plan,options) {
    if(cancelled || dialog.top!==owner || !local(cwd) || JSON.stringify(repoSettings(cwd))!==JSON.stringify(saved))
      return notify("error","Workspace or settings changed. Review Git Auto again.")
    try {
      configureRepo(cwd,options)
      armRepoAuto(cwd,plan,options,()=>idle(cwd),notify)
      dialog.clear()
      notify("success","Git Auto on · "+(shared?"all box sessions · ":"")+schedule(options))
    } catch(error) {setReview({error:error.message})}
  }
  function Review() {
    const rows=()=>{
      const {plan,options,error}=review()??{}
      if(!plan)return [
        {title:error||"Checking local repositories…",value:"status",category:scope},
        {title:error?"Close":"Cancel",value:"back"},
      ]
      const pending=filesOf(plan).length
      return [
        {title:"Cancel",value:"back",category:scope},
        {title:"Enable Auto",value:"enable",description:actions[options.action]},
        {title:schedule(options),value:"when",description:options.idle?"Wait for idle":"Including while agents work"},
        {title:"Commit subject",value:"subject",description:writerKey(options)==="agent"?options.model+" · "+options.effort:writers[writerKey(options)]},
        {title:pending+" pending files",value:"pending",description:!publishing && options.trigger==="change"?"Only files edited after review":options.trigger==="timer"?"Included on the first timer":"Included with the next trigger"},
        ...plan.repos.map(r=>({category:publishing?"Approved branches and destinations":"Local repositories",
          title:destination(r),description:r.waiting || (r.local?"Commit only":r.mirrorOf?"Checked public export":r.build.join(" ")||"No build recipe"),value:r.dir})),
        ...plan.skipped.map(dir=>({category:publishing?"Skipped · remote unavailable":"Skipped · checkout needs review",title:path.basename(dir),value:dir})),
      ]
    }
    const choose=row=>{
      if(!local(cwd))return
      if(row.value==="back" || !review()?.plan)return close()
      if(row.value==="enable")enable(review().plan,review().options)
    }
    return <DialogSelect localOnly title={"Review Git Auto · "+(review()?.label||scope)}
      options={rows()} onSelect={choose}
      footer={<text fg={theme.textMuted} wrapMode="word">{(publishing?"Runs builds and publishes future changes.":shared?
        "Local commits stay on across box sessions and restarts. No push.":"Local commits only. No push.")+
        (saved.writer?" Sends up to 24 relative filenames to the selected model. No diffs.":" No model call.")}</text>}/>
  }
  dialog.push(()=><Review/>,dismiss,"xlarge")
  const owner=dialog.top
  try {
    let plan,options={...saved},label="Local commits"
    if(publishing) {
      const {folder,targets}=await discoverRepos(cwd)
      const target=saved.remote?targets.find(t=>t.name===saved.remote):targets[0]
      if(!target)throw Error("Choose an available Git destination first.")
      options={...saved,remote:target.name,label:target.label}
      label=targetLabel(target)
      plan=await planRepos(folder,false,target.name)
    } else {
      plan=await planLocalRepos(await repoRoot(cwd))
      if(!plan.repos.length)throw Error("No eligible Git repositories. Check out a branch and try again.")
    }
    if(cancelled)return
    if(!local(cwd))throw Error("The workspace changed. Review Git Auto again.")
    setReview({plan,options,label})
  } catch(error) {if(!cancelled)setReview({error:error.message})}
}

export function openGitSettings(picker) {
  if(isRemoteLinkInput())return
  const cwd=here()
  const save=patch=>apply(cwd,patch)
  const select=(title,choices,current,done)=>dialog.push(()=><DialogSelect localOnly title={title}
    current={current} options={Object.entries(choices).map(([value,title])=>({value,title}))}
    onSelect={row=>{if(local(cwd)){dialog.pop();done(row.value)}}}/>)
  const chooseEffort=(model,prior)=>{
    const levels=picker.levels(model)
    const choices=["default",...levels.filter(l=>l!=="default")]
    select("Commit writer effort",Object.fromEntries(choices.map(l=>[l,l==="default"?"Model default":l])),
      levels.includes(prior)?prior:"default",effort=>save({model,effort,writer:true}))
  }
  const chooseModel=s=>picker.pick(s.model,(model,level)=>{
    if(!local(cwd))return
    dialog.pop()
    chooseEffort(model,level||s.effort)
  })
  function Settings(){
    const options=()=>{
      const s=repoSettings(cwd), ui=repoControl(cwd)
      return [
        {title:ui.on?"Turn Auto off":"Review & enable Auto",value:"toggle",description:ui.on?(isBoxWorkspace(cwd)&&s.action==="commit"?"On · all box sessions":"On · this window"):"Off"},
        {title:"Destination",value:"remote",description:s.action==="commit"?"Local only":ui.label+(ui.remote?" · "+ui.remote:"")},
        {title:"Action",value:"action",description:actions[s.action]},
        {title:"When",value:"trigger",description:schedule(s)},
        ...(s.trigger==="timer"?[{title:"Interval in minutes",value:"minutes",description:String(s.minutes)}]:[]),
        {title:"Wait for idle",value:"idle",description:s.idle?"On · wait for all tabs":"Off · work during active turns"},
        {title:"Commit writer",value:"writer",description:writers[writerKey(s)],category:"Commit messages"},
        ...(writerKey(s)==="agent"?[
          {title:"Writer model",value:"model",description:canonicalModel(s.model),category:"Commit messages"},
          {title:"Reasoning effort",value:"effort",description:s.effort,category:"Commit messages"},
        ]:[]),
        ...(ui.status?[{title:ui.status,category:ui.error?"Stopped":"Last activity",value:"status"}]:[]),
      ]
    }
    function choose({value}) {
      if(!local(cwd))return
      const s=repoSettings(cwd)
      if(value==="toggle")return toggleGitAuto()
      if(value==="remote")return openGitRemote(true)
      if(value==="action")return select("Automatic Git action",actions,s.action,action=>save({action}))
      if(value==="trigger")return select("Automatic Git schedule",triggers,s.trigger,trigger=>save({trigger}))
      if(value==="minutes")return dialog.push(()=><DialogPrompt title="Interval in minutes · 1–1440" value={String(s.minutes)}
        onConfirm={text=>{
          if(!local(cwd))return
          const minutes=Number(text)
          if(!Number.isInteger(minutes)||minutes<1||minutes>1440)return notify("error","Choose 1 to 1440 minutes.")
          save({minutes});dialog.pop()
        }}/>)
      if(value==="idle")return save({idle:!s.idle})
      if(value==="writer")return select("Commit writer",writers,writerKey(s),writer=>{
        if(writer===writerKey(s))return
        if(writer==="local")return save({writer:false})
        if(writer==="copilot")return save({writer:true,model:copilotModel,effort:"default"})
        if(s.model!==copilotModel)return save({writer:true})
        chooseModel(s)
      })
      if(value==="effort")return chooseEffort(s.model,s.effort)
      if(value==="model")return chooseModel(s)
    }
    return <DialogSelect title="Git Auto settings" localOnly options={options()} onSelect={choose}
      footer={<text fg={theme.textMuted} wrapMode="word">{(writerKey(repoSettings(cwd))==="copilot"?
        "Copilot uses your signed-in CLI and falls back to a local summary. ":"")+
        "Changes wait for two stable checks. Version watches package.json or a new vX.Y.Z tag. Editing settings turns Auto off."}</text>}/>
  }
  dialog.replace(()=><Settings/>,undefined,"large")
}
