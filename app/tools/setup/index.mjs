import { scanCatalog } from "./catalog.mjs"
import { gpuTasks, hardwareSummary, machine } from "./gpu.mjs"
import { scopeRows, selectionFor, setupPrompt } from "./plan.mjs"
import { parseArgs } from "node:util"

export async function scanTools(options={}) {
  const hardware=options.hardware ?? await machine()
  const rows=await scanCatalog({...options,hardware})
  rows.push(...gpuTasks(hardware))
  return {hardware,rows}
}

export async function setupCommand(args) {
  const {values:v}=parseArgs({args,options:{list:{type:"boolean"},json:{type:"boolean"},all:{type:"boolean"},
    only:{type:"string"},feature:{type:"string"},help:{type:"boolean"}}})
  if(v.help)return console.log("setup-tools [--feature voice] [--list | --json | --only ID,ID | --all]\nList and print only. Nothing is installed or sent.")
  if([v.only!==undefined,v.all,v.json,v.list].filter(Boolean).length>1)throw Error("Choose one output mode.")
  if(v.feature==="rea-media")v.feature="rea-animation"
  if(v.feature!==undefined && !["development","voice","creator","audio","analysis","desktop","documents","local","rea","rea-animation","bots","gpu"].includes(v.feature))
    throw Error("Unknown setup feature. Choose development, voice, creator, audio, analysis, desktop, documents, local, rea, rea-media, bots or gpu.")
  const {hardware,rows:all}=await scanTools()
  const rows=scopeRows(all,v.feature)
  if(v.json)return console.log(JSON.stringify({hardware,rows},null,2))
  if(v.only!==undefined || v.all) {
    const requested=v.all?selectionFor(rows,"all"):new Set(v.only.split(",").map(key=>key.trim()))
    const absent=[...requested].filter(id=>!rows.some(r=>r.id===id))
    if(absent.length)throw Error("Unavailable or already set up: "+absent.join(", ")+". Check --list.")
    return console.log(setupPrompt({hardware,rows},requested)||"Nothing to do.")
  }
  console.log(hardwareSummary(hardware,true))
  if(!rows.length)console.log("All checked tools are ready.")
  for(const kind of ["install","setup"]) {
    const items=rows.filter(r=>r.kind===kind)
    if(items.length)console.log("\n"+(kind==="install"?"Install":"Set up"))
    for(const item of items)console.log([item.recommended?"*":"-",item.id,item.title,"·",item.reason].join(" "))
  }
}
