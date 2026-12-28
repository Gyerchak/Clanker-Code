import path from "node:path"
import { createSignal } from "solid-js"
import { active, tabs } from "../context/tabs"
import { armRepoAuto, configureRepo, discoverRepos, repoControl, repoSettings, stopRepoAuto } from "../context/repo-control.js"
import { isRemoteLinkInput } from "../context/filelinks.js"
import { planRepos, repoRoot, runRepos } from "../context/repo-actions.js"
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
const notify=(variant,message)=>toast.show({variant,message,duration:variant==="error"?10000:4800})
const here=()=>active().store.cwd || process.cwd()
const local=cwd=>!isRemoteLinkInput() && cwd===here()
const targetLabel=target=>target.label+" · "+target.name
const schedule=s=>s.trigger==="timer"?"Every "+s.minutes+" min":triggers[s.trigger]
function destination(repo) {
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
    notify("info","Git Auto off")
  } else reviewAuto(cwd)
}

async function reviewAuto(cwd) {
  if(!local(cwd))return
  const owner=dialog.top
  try {
    const {folder,targets}=await discoverRepos(cwd)
    const saved=repoSettings(cwd)
    const target=saved.remote?targets.find(t=>t.name===saved.remote):targets[0]
    if(!target)throw Error("Choose an available Git destination first.")
    const options={...saved,remote:target.name,label:target.label}
    const plan=await planRepos(folder,false,target.name)
    if(!local(cwd)||owner!==dialog.top)return
    const pending=filesOf(plan).length
    const writer=options.writer?options.model+" · "+options.effort:"Local Git summary"
    const publishing=options.action!=="commit"
    const run=()=>{
      if(!local(cwd) || JSON.stringify(repoSettings(cwd))!==JSON.stringify(saved))
        return notify("error","Workspace or settings changed. Review Git Auto again.")
      configureRepo(cwd,options)
      armRepoAuto(cwd,plan,options,()=>!tabs().some(t=>!t.disposed &&
        ((t.store.cwd||process.cwd())===cwd) && (t.store.status==="running" || t.store.pause)),notify)
      dialog.clear()
      notify("success","Git Auto on · "+schedule(options))
    }
    dialog.push(()=><DialogSelect localOnly title={"Review Git Auto · "+targetLabel(target)}
      options={[
        {title:"Cancel",value:"back",category:"This window only"},
        {title:"Enable Auto",value:"enable",description:actions[options.action]},
        {title:schedule(options),value:"when",description:options.idle?"Wait for idle":"Including while agents work"},
        {title:"Commit subject",value:"subject",description:writer},
        {title:pending+" pending files",value:"pending",description:options.trigger==="timer"?"Included on the first timer":"Included with the next trigger"},
        ...plan.repos.map(r=>({category:publishing?"Approved branches and destinations":"Local repositories",
          title:destination(r),description:r.mirrorOf?"Checked public export":r.build.join(" ")||"No build recipe",value:r.dir})),
        ...plan.skipped.map(dir=>({category:"Skipped · remote unavailable",title:path.basename(dir),value:dir})),
      ]}
      onSelect={row=>{if(row.value==="enable")run();else if(row.value==="back")dialog.pop()}}
      footer={<text fg={theme.textMuted} wrapMode="word">{"Runs local builds and "+(publishing?"publishes":"commits")+" future changes in these repositories."+
        (options.writer?" Sends up to 24 relative filenames to the selected model. No diffs.":" No model call.")}</text>}/>,undefined,"xlarge")
  } catch(error){notify("error",error.message)}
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
  function Settings(){
    const options=()=>{
      const s=repoSettings(cwd), ui=repoControl(cwd)
      return [
        {title:ui.on?"Turn Auto off":"Review & enable Auto",value:"toggle",description:ui.on?"On · this window":"Off"},
        {title:"Destination",value:"remote",description:ui.label+(ui.remote?" · "+ui.remote:"")},
        {title:"Action",value:"action",description:actions[s.action]},
        {title:"When",value:"trigger",description:schedule(s)},
        ...(s.trigger==="timer"?[{title:"Interval in minutes",value:"minutes",description:String(s.minutes)}]:[]),
        {title:"Wait for idle",value:"idle",description:s.idle?"On":"Off"},
        {title:"Commit writer",value:"writer",description:s.writer?"Subagent":"Local Git summary",category:"Commit messages"},
        {title:"Writer model",value:"model",description:s.model.replace(/^acode\//,"clanker/"),category:"Commit messages"},
        {title:"Reasoning effort",value:"effort",description:s.effort,category:"Commit messages"},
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
      if(value==="writer"||value==="idle")return save({[value]:!s[value]})
      if(value==="effort")return chooseEffort(s.model,s.effort)
      if(value==="model")return picker.pick(s.model,(model,level)=>{
        if(!local(cwd))return
        dialog.pop()
        chooseEffort(model,level||s.effort)
      })
    }
    return <DialogSelect title="Git Auto settings" localOnly options={options()} onSelect={choose}
      footer={<text fg={theme.textMuted} wrapMode="word">Changes wait for two stable checks. Version watches package.json or a new vX.Y.Z tag. Editing settings turns Auto off.</text>}/>
  }
  dialog.replace(()=><Settings/>,undefined,"large")
  void discoverRepos(cwd).catch(()=>{})
}
