// Startup probes read device metadata only. Never execute a binary from
// the workspace, start a model or request elevation during discovery.
import { execFile } from "node:child_process"
import { availableParallelism, homedir, totalmem } from "node:os"
import { existsSync, readdirSync, readFileSync, statfsSync } from "node:fs"
import { join } from "node:path"
const read = file => { try { return readFileSync(file, "utf8").trim() } catch { return "" } }
const list = dir => { try { return readdirSync(dir) } catch { return [] } }
const bus = id => id.toLowerCase().replace(/^0000([0-9a-f]{4}:)/, "$1")
const clean = name => String(name || "").replace(/[^ \w().+-]/g,"").trim().slice(0,80)
const metric = n => Number.isFinite(+n) && +n>0 ? Math.floor(+n) : 0
const run = (binary,args) => new Promise(resolve=>{
  if (!existsSync(binary)) return resolve("")
  execFile(binary,args,{cwd:homedir(),timeout:2200,maxBuffer:160*1024,windowsHide:true},
    (error,out)=>resolve(error?"":out.trim()))
})

export function nvidiaDevices(output) {
  return output.split(/\r?\n/).flatMap(line=>{
    const [pci,name,total,free,driver]=line.split(/,\s*/)
    if (!name || !/^[0-9a-f]{4,8}:[0-9a-f]{2}:[0-9a-f]{2}\.\d$/i.test(pci)) return []
    return [{pci:bus(pci),name:clean(name),vramMiB:metric(total),freeMiB:metric(free),driver:clean(driver)}]
  })
}

export function targetState(pci, init, targets) {
  if (init!=="live") return "absent"
  if (!targets || !pci) return "unknown"
  return targets==="all" || targets.split(/[,\s]+/).some(t=>bus(t)===bus(pci)) ? "targeted" : "other"
}
async function graphics(platform) {
  const linux = platform==="linux"
  const win = platform==="win32"
  if (platform==="darwin") {
    try {
      const data=JSON.parse(await run("/usr/sbin/system_profiler",["SPDisplaysDataType","-json"]))
      return data.SPDisplaysDataType.map(d=>({name:clean(d.sppci_model||d._name),metal:!!d.spdisplays_metal}))
    } catch {return []}
  }
  if (!linux && !win) return []
  const sys="/sys/bus/pci/devices"
  const video=linux ? list(sys).filter(id=>read(join(sys,id,"class")).startsWith("0x03")) : []
  const cards=video.filter(id=>read(join(sys,id,"vendor"))==="0x10de")
  const results=[]
  if (win || cards.some(id=>read(join(sys,id,"power","runtime_status"))!=="suspended")) {
    const command=linux ? "/usr/bin/nvidia-smi" : join(process.env.SystemRoot||"C:\\Windows","System32","nvidia-smi.exe")
    const output=await run(command,["--query-gpu=pci.bus_id,name,memory.total,memory.free,driver_version","--format=csv,noheader,nounits"])
    results.push(...nvidiaDevices(output))
  }
  if(win && !results.length){
    const command=join(process.env.SystemRoot||"C:\\Windows","System32","WindowsPowerShell","v1.0","powershell.exe")
    const out=await run(command,["-NoLogo","-NoProfile","-NonInteractive","-Command","Get-CimInstance Win32_VideoController | Select-Object -ExpandProperty Name"])
    for(const line of out.split(/\r?\n/))if(clean(line))results.push({name:clean(line)})
  }
  for(const id of video) {
    if(results.some(row=>row.pci===id))continue
    const vendor=read(join(sys,id,"vendor"))
    const brand=({"0x10de":"NVIDIA","0x1002":"AMD","0x8086":"Intel"})[vendor]
    if(!brand)continue
    const model=brand==="NVIDIA" && read("/proc/driver/nvidia/gpus/"+id+"/information").match(/^Model:\s*(.+)$/m)?.[1]
    const drm=join(sys,id,"drm")
    const card=list(drm).find(n=>/^card\d+$/.test(n))
    const vram=card?metric(+read(join(drm,card,"device","mem_info_vram_total"))/1048576):0
    results.push({name:clean(model||brand+" GPU"),pci:id,vramMiB:vram})
  }
  if(linux) {
    const init=read("/sys/module/gpu_unlock/initstate")
    const targets=read("/sys/module/gpu_unlock/parameters/targets")
    for(const row of results) if(/nvidia|geforce/i.test(row.name))
      row.unlock=targetState(row.pci,init,targets)
  }
  return results
}

export async function machine() {
  let diskMiB
  try {
    const disk=statfsSync(homedir())
    diskMiB=metric(disk.bavail*disk.bsize/1048576)
  } catch {}
  const platform=process.platform
  const dist=platform==="linux" ? read("/etc/os-release").match(/^ID="?([\w.-]+)/m)?.[1] : ""
  return {platform,arch:process.arch,dist,ramMiB:metric(totalmem()/1048576),cpuCount:availableParallelism(),
    diskMiB,gpus:await graphics(platform)}
}
const gib=mb=>(mb/1024).toFixed(1)+" GiB"
export function hardwareSummary(hardware, live=false) {
  const {platform,arch,dist,cpuCount,ramMiB,gpus=[],diskMiB}=hardware
  return [[dist || platform, arch].filter(Boolean).join(" "),cpuCount && cpuCount+" CPUs",ramMiB && gib(ramMiB)+" RAM",
    ...gpus.map(g=>[clean(g.name),g.vramMiB?gib(g.vramMiB):"",live && g.freeMiB?gib(g.freeMiB)+" free":"",g.driver?"driver "+clean(g.driver):"",
      live && g.unlock==="targeted"?"GPU Unlock already targeted":""].filter(Boolean).join(" ")),
    live && diskMiB && gib(diskMiB)+" free disk"].filter(Boolean).join(" · ")
}

export function gpuTasks({platform,arch,gpus=[]}){
  if (platform!=="linux" || arch!=="x64") return []
  const candidates=gpus.filter(g=>/\bGeForce RTX (?:20[678]0|30(?:50|60|70|80|90)|40(?:50|60|70|80|90))\b/i.test(g.name) && g.unlock!=="targeted")
  if(!candidates.length)return []
  return [{id:"gpu-check",group:"Acceleration",features:["gpu","local","voice","creator"],kind:"setup",recommended:false,
    title:"GPU Unlock · compatibility check", reason:candidates.map(g=>clean(g.name)).join(", ")+" · no active target confirmed.",
    risk:"Read-only module check. No firmware or boot changes.",
    steps:["Verify the installed NVIDIA driver, exact card, free VRAM and power headroom. Recheck the PCI address against the loaded gpu_unlock module's target list, if present. A loaded module alone does not establish a performance gain.",
      "Keep firmware, boot files, kernel modules and power settings unchanged. For local inference choose a supported CUDA backend only when runtime and memory checks pass. Use CPU otherwise."],
    verify:"Run a small local tensor calculation in the chosen environment. Record the selected device and whether the existing module targets it. Say unknown when the status cannot be established."}]
}
