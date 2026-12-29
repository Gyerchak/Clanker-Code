import { lstat, realpath } from "node:fs/promises"
import path from "node:path"
import { discoverDrives } from "./aitrash-scan.js"

// Build the choices on the host. A browser supplies only the resulting IDs.
// A drive never grants access to a nested box, app state or the installation.
export async function trashLocations({activeBox,boxes,cacheDir,stateDir,dataDir,exclude=[],discover=discoverDrives}) {
  const groups=[]
  const local=[]
  const blocked=[...exclude]
  const seen=new Set()
  async function location(id,kind,dir,protectedPaths=exclude) {
    if (!dir || !path.isAbsolute(dir)) return
    const secondary = process.platform==="win32" && kind==="drive" && /^[a-z]:\\$/i.test(dir)
      && dir.slice(0,2).toLowerCase() !== (process.env.SystemDrive || "C:").toLowerCase()
    if (dir===path.parse(dir).root && !secondary) return
    const info=await lstat(dir).catch(()=>null)
    if (!info?.isDirectory() || await realpath(dir).catch(()=>null)!==dir) return
    const identity=info.dev+":"+info.ino
    if (seen.has(identity)) return
    seen.add(identity)
    blocked.push(dir)
    return {id,kind,path:dir,dev:info.dev,ino:info.ino,exclude:[...protectedPaths]}
  }
  for(const [name,dir] of Object.entries({cache:cacheDir,state:stateDir,data:dataDir})) {
    const root=await location("clanker:"+name,"clanker",dir)
    if (root) local.push(root)
  }
  if (local.length) groups.push({id:"clanker",kind:"clanker",label:"Local Clanker-Code data",
    description:"Caches, logs and temporary work. Account, settings and chat data stay protected.", roots:local})
  const boxRoots=[]
  const active=activeBox && await realpath(activeBox).catch(()=>null)
  for(const box of boxes) {
    const dir=box.dir
    if (!dir) continue
    const keep=["box","cfg","sessions","assets","Projekt","work/.studio","memory","knowladge","tools"]
      .map(name=>path.join(dir,name))
    const root=await location("box:"+box.id,"box",dir,[...exclude,...keep])
    if (!root) continue
    boxRoots.push(root)
    if (dir===active) groups.push({id:"active",kind:"box",label:"Active box · "+box.name,path:dir,roots:[root]})
  }
  if (boxRoots.length) groups.push({id:"boxes",kind:"all",label:"All registered boxes",
    description:boxRoots.map(root=>path.basename(root.path)).join(" · "), roots:boxRoots})
  // Some machines mount one disk at two locations. Expose one choice and
  // stop each scan at the next mount point.
  const drives=await discover().catch(()=>[])
  const driveExclusions=[...blocked]
  for (const drive of drives) {
    const root=await location(drive.id,"drive",drive.path,driveExclusions)
    if (root) groups.push({...drive,kind:"drive",roots:[root]})
  }
  return groups
}
