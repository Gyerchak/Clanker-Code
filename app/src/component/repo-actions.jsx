import path from "node:path"
import { createSignal } from "solid-js"
import { active } from "../context/tabs"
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
  repoRoot(cwd).then(folder=>planRepos(folder,release)).then(plan=>{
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
      ...plan.repos.flatMap((repo,index)=>[
        {title:path.basename(repo.dir)+" · "+repo.branch+" → "+repo.remote, value:"repo:"+index, category:repo.dir,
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
