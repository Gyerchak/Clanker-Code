import { clankerEnv } from "../context/environment.js"
import {execFile} from "node:child_process"
import {randomUUID} from "node:crypto"
import {mkdirSync} from "node:fs"
import {basename,join} from "node:path"
import {stripVTControlCharacters} from "node:util"
import {useRenderer} from "@opentui/solid"
import {createSignal} from "solid-js"
import {toolRoot} from "../../tools/catalog.mjs"
import {active} from "../context/tabs"
import {dataDir} from "../context/paths"
import {originalPath} from "../context/originalimage"
import {chatReferences,referenceArgs,referenceInput,repeatSelection} from "../context/reference-inputs"
import {copyText} from "../context/clipboard"
import {dialog,DialogConfirm,DialogPrompt,DialogSelect} from "../ui/dialog"
import {toast} from "../ui/toast"

const sessions=new WeakMap()
const clean=value=>stripVTControlCharacters(value).replace(/[\x00-\x1f\x7f]/g," ")

// Dialog pushes temporarily unmount the previous picker. Keep its selection here.
export function openReferences(show, preferences=()=>({})) {
  const tab=active(), id=tab.store.sessionID
  const current=()=>active()===tab && !tab.disposed && tab.store.sessionID===id
  if(!sessions.has(tab) || sessions.get(tab).id!==id)
    sessions.set(tab,{id,state:createSignal({selected:[],manual:[]})})
  const [state,save]=sessions.get(tab).state
  const update=patch=>save(prev=>({...prev,...patch}))
  const candidates=chatReferences(tab.store.messages,tab.draft)
  const rows=()=>{
    const items=new Map([...candidates,...state().manual].map(item=>[item.id,item]))
    return [...items.values()]
  }
  const picked=()=>rows().filter(r=>state().selected.includes(r.id))
  const root=clankerEnv("BOX_DIR")?join(clankerEnv("BOX_DIR"),"work","references"):join(dataDir,"references")
  function toggle(key) {
    const ids=state().selected
    update({selected:ids.includes(key)?ids.filter(k=>k!==key):[...ids,key]})
  }
  function add(missing) {
    dialog.push(()=><DialogPrompt title={missing?"Missing reference":"Use a local file or own-NAME"}
      placeholder={missing?"Describe the material still needed":"Path in this workspace or own-Reed"}
      onConfirm={text=>{
        if(!current())return toast.error("Reopen References in the current tab.")
        try {
          const item=referenceInput(text,tab.store.cwd,missing)
          if(!rows().some(r=>r.id===item.id))update({manual:[...state().manual,item]})
          if(!state().selected.includes(item.id))toggle(item.id)
          dialog.pop()
        }catch(error){toast.error(error)}
      }}/>,undefined,"large")
  }
  function confirm(selected) {
    dialog.push(()=><DialogConfirm title="Prepare references locally?"
      message={selected.length+" selected · "+selected.slice(0,4).map(r=>clean(r.label)).join(", ")+(selected.length>4?"…":"")+"\n"+(preferences().reuse?"Check for an unchanged set first. ":"")+"Store new private copies and a manifest in "+root+". No upload or model request."}
      onConfirm={()=>{dialog.pop();prepare(selected)}}/>,undefined,"xlarge")
  }
  function prepare(selected,probe=false) {
    if(!current()||state().busy)return
    const out=join(root,"set-"+randomUUID().slice(0,12))
    try {
      const {reuse,continueUpload}=preferences()
      const key=reuse ? JSON.stringify(selected.map(row=>[row.id,row.label,!!row.item,!!row.isDraft])) : undefined
      const approved=reuse && continueUpload ? repeatSelection(selected,tab.store.messages) : undefined
      const prior=state()
      const previous=key && key===prior.lastKey && !prior.result?.missing && !prior.result?.warnings && prior.result?.manifest
      if(probe && (!previous || !approved || approved!==prior.approved))return confirm(selected)
      // The first pass is read-only. Only a separate confirmed call can create files.
      const args=referenceArgs(selected,out,originalPath)
      if(previous)args.push("--reuse",previous)
      if(probe)args.push("--reuse-only")
      else mkdirSync(root,{recursive:true,mode:0o700})
      update({busy:true,error:""})
      // Image and video decoding runs outside the terminal process.
      execFile(process.execPath,[join(toolRoot,"studio.mjs"),...args],{cwd:tab.store.cwd,windowsHide:true},(error,stdout,stderr)=>{
        try {
          if(error)throw Error(clean(stderr.trim()||error.message).slice(-400))
          const result=JSON.parse(stdout)
          if(probe) {
            update({busy:false})
            if(!current() || !preferences().continueUpload ||
                repeatSelection(picked(),tab.store.messages)!==approved)return
            if(!result.reused || result.manifest!==previous)return confirm(selected)
          }
          update({busy:false,result,lastKey:key,approved,selected:[],manual:[]})
          if(current())toast.show({variant:result.missing||result.warnings?"warning":"success",message:(result.reused?"Reused verified references · ":"References · ")+result.ready+" ready · "+result.missing+" missing"})
        } catch(e) {
          update({busy:false,error:e.message})
          if(current())toast.error(e)
        }
      })
    } catch(error) {update({busy:false,error:error.message});toast.error(error)}
  }

  function Picker() {
    const renderer=useRenderer()
    const menu=()=>{
      const {selected,result,error,busy}=state()
      return [
        {title:busy?"Preparing locally…":"Prepare selected…",value:"prepare",footer:String(picked().length),description:preferences().reuse?"Reuse the last verified set if files and labels still match":"Copy files and create visual sheets"},
        {title:"Add file or own-NAME…",value:"file"},
        {title:"List missing reference…",value:"need",description:"Record a request without a file"},
        ...(candidates.length>1?[{title:candidates.every(c=>selected.includes(c.id))?"Clear attachments":"Select all attachments",value:"all",footer:String(candidates.length)}]:[]),
        ...(error?[{title:"Preparation failed",description:error,value:"error"}]:[]),
        ...(result?[
          {title:result.reused?"Last reference set · reused":"Last reference set",category:"Prepared",value:"result",description:result.ready+" ready · "+result.missing+" missing · "+result.sheets+" sheets · "+result.warnings+" warnings"},
          ...(result.missing?[{title:"Copy missing list",value:"needs",category:"Prepared",footer:String(result.needs.length)}]:[]),
          {title:"Copy manifest path",value:"copy",category:"Prepared",description:basename(result.manifest)},
        ]:[]),
        ...rows().map(row=>({title:(selected.includes(row.id)?"● ":"○ ")+clean(row.label),value:row.id,
          category:row.isDraft?"Unsent draft":row.item?"Chat attachments":row.missing?"Needed":"Local files",description:row.file?clean(row.file):row.item?"Clipboard image":""})),
      ]
    }
    function select({value}) {
      if(!current())return toast.error("Reopen References in the current tab.")
      const {result,busy,error}=state()
      if(value==="error")return show("Reference preparation",error)
      if(value==="result")return show("Last reference set",[
        result.manifest,result.ready+" unique files · "+result.sheets+" picture sheets",
        result.missing+" missing · "+result.warnings+" warnings. Review the manifest before delivery.",
        ...result.needs.map(label=>"• "+clean(label)),
        result.ready?'Use Studio plan with --from '+JSON.stringify(result.manifest):"Supply the missing references before making a plan.",
      ].join("\n\n"))
      if(value==="copy" || value==="needs"){
        const text=value==="needs"?result.needs.map(label=>"• "+clean(label)).join("\n"):result.manifest
        const ok=copyText(renderer,text)
        return toast.show({variant:ok?"success":"warning",message:ok?"Copied":"Open the last set and copy manually."})
      }
      if(busy)return
      if(value==="all"){
        const selected=new Set(state().selected)
        const clear=candidates.every(c=>selected.has(c.id))
        for(const row of candidates)clear?selected.delete(row.id):selected.add(row.id)
        return update({selected:[...selected]})
      }
      if(value==="file" || value==="need")return add(value==="need")
      if(value!=="prepare")return toggle(value)
      const selected=picked()
      if(!selected.length)return toast.error("Select an attachment, file or missing reference.")
      prepare(selected,true)
    }
    return <DialogSelect title="Prepare references" options={menu()} onSelect={select}
      footer={<text>Choose inputs · local only · originals stay in place</text>}/>
  }
  dialog.replace(()=><Picker/>,undefined,"xlarge")
}
