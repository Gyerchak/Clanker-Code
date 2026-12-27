import {join,resolve} from "node:path"
import {homedir} from "node:os"

export const tools = {
  app: [
    ["app","New Blood project","Editable shot timing utility and tests"],
    ["check","Check project","Types and ownership"],
    ["test","Run tests","Use a trusted package only"],
    ["lint","Lint project","Find code issues without applying fixes"],
  ],
  film: [
    ["film","New Bloodshot film","Signal Bloom · editable timeline and native scene"],
    ["validate","Validate project","Check the timeline and references"],
    ["render","Render silent movie","Trusted generator-only project · MP4"],
    ["probe","Inspect media","Image, video or audio metadata"],
    ["landmarks","Find timing landmarks","Cuts, transitions and sound events"],
    ["compare","Compare two images","Side by side, grid and heatmap"],
    ["qa","Run quality checks","Numbered frame directory or a WAV file"],
    ["package","Package project","Collect references in a portable folder"],
    ["verify-package","Verify handoff","Check the inventory and hashes"],
  ],
  continuity: [
    ["continuity","Inspect a take","Six frames around each marked or detected transition"],
    ["match","Compare with reference","Mark the two clips independently"],
  ],
}

export const pages={app:"Blood",film:"Bloodshot",continuity:"Continuity review"}
const developer=new Set(["check","test","lint"])
const fields={
  probe:"Local media file",landmarks:"Local video or audio file",qa:"Frame directory or WAV file",
  "verify-package":"Portable package directory",compare:"Reference image",match:"Finished video",continuity:"Finished video",
}
export function localInput(value,cwd) {
  const name=value.trim().replace(/^(["'])(.*)\1$/,"$2")
  if(!name || /[\x00-\x1f]/.test(name) || /^[\\/]{2}/.test(name) || /^[a-z][a-z0-9+.-]*:\/\//i.test(name))
    throw Error("Choose a local file or folder.")
  return name.startsWith("~/")?resolve(homedir(),name.slice(2)):resolve(cwd,name)
}

export function jobFields(action) {
  if(Object.hasOwn(pages,action) && action!=="continuity" || action==="status")return []
  const fieldsForJob=[[developer.has(action)?"Trusted Blood project directory":fields[action]??"Local Bloodshot JSON project","source"]]
  if(action==="compare")fieldsForJob.push(["Candidate image","other"])
  if(action==="match")fieldsForJob.push(["Reference video","other"])
  if(action==="match"||action==="continuity")fieldsForJob.push(["Take marks in seconds · blank for automatic","at"])
  if(action==="match")fieldsForJob.push(["Reference marks in seconds · blank for automatic","referenceAt"])
  if(action==="landmarks"||action==="qa")fieldsForJob.push(["Frames per second","fps"])
  return fieldsForJob
}

export function jobCommand(action,values,cwd,out) {
  if(action==="status")return ["blood","status"]
  if(action==="app"||action==="film")return ["blood","new",action,"--out",out]
  if(!Object.values(tools).some(rows=>rows.some(([key])=>key===action)))throw Error("Unknown tool")
  const source=localInput(values.source,cwd)
  if(developer.has(action))return ["blood",action,"--trusted-project",source]
  if(action==="continuity"||action==="match") {
    const args=["continuity",source,"--out",out]
    if(action==="match")args.push("--reference",localInput(values.other,cwd))
    for(const [name,key] of [["at","--at"],["referenceAt","--reference-at"]]){
      const marks=values[name]?.trim()
      if(!marks)continue
      if(!/^\d+(?:\.\d+)?(?:\s*,\s*\d+(?:\.\d+)?)*$/.test(marks))throw Error("Use seconds separated by commas.")
      args.push(key,marks.replace(/\s/g,""))
    }
    return args
  }
  const args=["blood",action,source]
  if(action==="compare")args.push(localInput(values.other,cwd))
  if(["qa","landmarks"].includes(action) && values.fps?.trim()){
    if(!/^\d+$/.test(values.fps) || +values.fps<1 || +values.fps>240)throw Error("Use an integer frame rate from 1 to 240.")
    args.push("--fps",values.fps)
  }
  return [...args,"--out",out]
}

export function resultFile(action,out) {
  if(action==="match" || action==="continuity")return join(out,"continuity.md")
  if(action==="app" || action==="film")return join(out,"README.md")
  if(action==="render")return join(out,"render.mp4")
  if(action==="compare")return join(out,"comparison","compare.png")
  if(action==="package")return join(out,"package")
  if(action!=="status" && !developer.has(action))return join(out,"report.json")
}
