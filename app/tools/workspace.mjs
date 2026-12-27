import {lstatSync, mkdirSync, symlinkSync} from "node:fs"
import {join,resolve} from "node:path"
import {homedir} from "node:os"
import {fileURLToPath} from "node:url"

export function workspace(root=resolve(fileURLToPath(new URL("..",import.meta.url))), data=join(process.env.XDG_DATA_HOME || join(homedir(),".local/share"),"clanker-code")) {
  for (const dir of ["Projekt","work","memory","knowladge","sessions","assets"]) {
    const target=join(data,dir), link=join(root,dir)
    mkdirSync(target,{recursive:true,mode:0o700})
    if (!lstatSync(link,{throwIfNoEntry:false})) symlinkSync(target,link,"junction")
  }
  for(const name of ["characters","places","pictures","music","sound","photos","videos"])
    mkdirSync(join(data,"assets","own-"+name),{recursive:true,mode:0o700})
  if (!lstatSync(join(root,"knowledge"),{throwIfNoEntry:false})) symlinkSync(join(root,"knowladge"),join(root,"knowledge"),"junction")
  return data
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(workspace())
