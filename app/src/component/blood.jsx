import {execFile} from "node:child_process"
import {randomUUID} from "node:crypto"
import {existsSync} from "node:fs"
import {join,resolve} from "node:path"
import {stripVTControlCharacters} from "node:util"
import {createSignal} from "solid-js"
import {active} from "../context/tabs"
import {creatorState} from "../../tools/studio/creative.mjs"
import {toolRoot} from "../../tools/catalog.mjs"
import {currentMix} from "../context/workerprofiles"
import {config} from "../context/config"
import {tools,pages,jobFields,jobCommand,resultFile} from "../context/bloodjobs"
import {isRemoteLinkInput,openLinkedFile} from "../context/filelinks"
import {dialog,DialogConfirm,DialogPrompt,DialogSelect} from "../ui/dialog"
import {toast} from "../ui/toast"
import {openToolSetup} from "./tool-setup"

const work=new WeakMap()
const clean=text=>stripVTControlCharacters(text||"").replace(/[\x00-\x09\x0b-\x1f\x7f]/g," ").trim().slice(-6000)

// Local creators run as separate processes. Selections never enter the prompt.
export function openBlood(page,show) {
  const tab=active(),id=tab.store.sessionID,cwd=tab.store.cwd
  if(!work.has(tab)||work.get(tab).id!==id)work.set(tab,{id,state:createSignal({})})
  const [state,save]=work.get(tab).state
  const allowed=()=>active()===tab && !tab.disposed && tab.store.sessionID===id && !isRemoteLinkInput()
  function run(action,args,out,title){
    if(!allowed()||state().busy)return
    save({busy:true,title})
    execFile(process.execPath,[join(toolRoot,"studio.mjs"),...args],{cwd,timeout:600000,maxBuffer:2**20,windowsHide:true},(error,stdout,stderr)=>{
      const result=resultFile(action,out)
      let details=clean(stdout)
      if(error)details=clean([details,stderr||error.message].join("\n"))
      if(!error&&action==="status"){
        try{
          const info=JSON.parse(stdout)
          details=["blood","bloodshot"].map(k=>pages[k==="blood"?"app":"film"]+" · "+(info[k].version||"unavailable")+"\n"+(info[k].path||"Check /setup-tools")).join("\n\n")
        }catch{}
      }
      const file=result&&existsSync(result)?result:undefined
      save({title,error:!!error,file,folder:existsSync(out)?out:undefined,details})
      if(!allowed())return
      if(action==="status")show("Installed tools",details)
      else toast.show({variant:error?"warning":"success",message:title+(error?" · check results":" · finished")})
    })
  }
  function prepare(action,title){
    const inputs=jobFields(action),values={}
    const out=resolve(cwd,"Studio-"+(page==="app"?"Blood":page==="film"?"Bloodshot":"Continuity")+"-"+randomUUID().slice(0,8))
    const last=state().folder
    function step(index){
      if(!allowed())return
      if(index===inputs.length){
        let args
        try{args=jobCommand(action,values,cwd,out)}catch(e){return toast.error(e)}
        if(action==="status")return run(action,args,out,title)
        const trusted=args.includes("--trusted-project")
        const message=[trusted?"Run only in a project you trust. Project tools and tests can execute local code.":"Local operation · select trusted inputs only.",
          ...inputs.map(([name,key])=>values[key]?name+" · "+values[key]:""),!trusted&&"New folder · "+out].filter(Boolean).join("\n")
        return dialog.push(()=><DialogConfirm title={title+"?"} message={message} onConfirm={()=>{dialog.pop();run(action,args,out,title)}}/>,undefined,"xlarge")
      }
      const [name,key]=inputs[index],marks=key==="at"||key==="referenceAt"
      let initial=""
      if(key==="fps")initial=String(creatorState(currentMix(config,id)).fps)
      if(key==="source" && last){
        if(page==="app" && existsSync(join(last,"package.blood")))initial=last
        if(["render","validate","package"].includes(action) && existsSync(join(last,"signal-bloom.json")))initial=join(last,"signal-bloom.json")
        if(action==="verify-package" && existsSync(join(last,"package","manifest.json")))initial=join(last,"package")
      }
      dialog.push(()=><DialogPrompt title={name} value={initial} placeholder={marks?"4.57,6.90,7.70":"Path relative to this tab or absolute"}
        onConfirm={text=>{if(!marks&&!text.trim())return toast.error("Enter a value.");values[key]=text.trim();dialog.pop();step(index+1)}}/>,undefined,"xlarge")
    }
    step(0)
  }
  function rows(){
    const job=state()
    return [
      ...(job.busy?[{title:"Running · "+job.title,value:"busy"}]:[]),
      ...(job.details?[{title:job.error?"Check last result":"Last result",value:"result",description:job.title}]:[]),
      ...(job.file?[{title:"Open result",value:"file",description:job.file}]:[]),
      ...(job.folder?[{title:"Open folder",value:"folder",description:job.folder}]:[]),
      ...tools[page].map(([value,title,description])=>({value,title:title+"…",description,category:pages[page]})),
      ...Object.keys(pages).filter(k=>k!==page).map(k=>({title:pages[k]+"…",value:"page-"+k,category:"Related tools"})),
      {title:"Check installed versions",value:"status",category:"Local setup"},
      {title:"Set up missing tools…",value:"setup",category:"Local setup"},
    ]
  }
  function select({value,title}){
    if(!allowed())return toast.error("Open these tools in the local window.")
    if(value.startsWith("page-"))return openBlood(value.slice(5),show)
    if(value==="result")return show(state().title,state().details)
    if(value==="folder"||value==="file"){
      const path=state()[value]
      if(path)void openLinkedFile(path,cwd,value==="file"?"file":"directory").then(ok=>{if(!ok)toast.error("Could not open this local path.")})
      return
    }
    if(state().busy)return
    if(value==="setup")return openToolSetup(page==="app"?"development":"creator")
    prepare(value,title.replace(/…$/,""))
  }
  dialog.replace(()=><DialogSelect title={pages[page]} options={rows()} onSelect={select} footer={<text>Local tools · inspect inputs before running</text>}/>,undefined,"xlarge")
}
