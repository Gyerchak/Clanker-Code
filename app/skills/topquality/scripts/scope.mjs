// List project-local candidates for explicit targets. The active harness decides precedence.
import {lstatSync, readFileSync, realpathSync} from "node:fs"
import {isAbsolute, join, relative, resolve, sep} from "node:path"
import {parseArgs} from "node:util"

function headings(text) {
  const result=[]
  let fence
  for(const [index,line] of text.split(/\r?\n/).entries()){
    const mark=line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/)
    if(mark && !fence)fence=mark[1]
    else if(mark && fence && mark[1].startsWith(fence) && !mark[2].trim())fence=undefined
    else if(!fence){
      const title=line.match(/^ {0,3}#{1,6}\s+(.+)/)
      if(title)result.push({line:index+1,title:title[1].trim().slice(0,120)})
    }
  }
  return result
}

export function projectGuidance(args) {
  const {values,positionals}=parseArgs({args,allowPositionals:true,options:{root:{type:"string"},help:{type:"boolean"}}})
  if(values.help)return "Usage: node scope.mjs [--root DIR] [TARGET …]\nPaths are relative to the project root. Lists candidate AGENTS.md and AGENTS.override.md files. Reads no other files."
  const root=realpathSync(values.root || ".")
  if(!lstatSync(root).isDirectory())throw Error("Choose a project directory.")
  const files=new Map(), skipped=new Set()
  function visit(dir,target){
    for(const name of ["AGENTS.md","AGENTS.override.md"]){
      const full=join(dir,name), file=relative(root,full)
      if(!files.has(file)){
        const stat=lstatSync(full,{throwIfNoEntry:false})
        if(!stat)continue
        if(!stat.isFile() || stat.size>512*1024){skipped.add(file);continue}
        const text=readFileSync(full,"utf8")
        files.set(file,{file,targets:[],headings:headings(text)})
      }
      files.get(file).targets.push(target)
    }
  }
  const targets=new Set((positionals.length?positionals:["."]).map(arg=>relative(root,resolve(root,arg)) || "."))
  for(const target of targets){
    if(isAbsolute(target) || target===".." || target.startsWith(".."+sep))throw Error("Target outside project root.")
    visit(root,target)
    if(target===".")continue
    let dir=root
    for(const part of target.split(sep)){
      dir=join(dir,part)
      const stat=lstatSync(dir,{throwIfNoEntry:false})
      if(!stat)break
      if(stat.isSymbolicLink()){skipped.add(relative(root,dir));break}
      if(!stat.isDirectory())break
      visit(dir,target)
    }
  }
  return {candidates:[...files.values()],skipped:[...skipped]}
}

if(import.meta.main) {
  try {
    const result=projectGuidance(process.argv.slice(2))
    console.log(typeof result==="string"?result:JSON.stringify(result,null,2))
  } catch(error) {console.error(error.message);process.exitCode=1}
}
