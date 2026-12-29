// Box approvals live in user data, outside the repositories and settings exports.
// A short-lived SQLite transaction elects one scheduler, even across windows.
import { clankerEnv } from "./environment.js"
import { createHash, randomUUID } from "node:crypto"
import { existsSync, mkdirSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"
import path from "node:path"

export function boxWorkspace(cwd, box=clankerEnv("BOX_DIR")) {
  if(!box || !cwd)return cwd
  const rel=path.relative(box,cwd)
  return rel===".." || rel.startsWith(".."+path.sep) || path.isAbsolute(rel) ? cwd : path.resolve(box)
}

function alive(pid) {
  if(!Number.isSafeInteger(pid) || pid<=0)return false
  try { process.kill(pid,0);return true } catch(error) { return error.code==="EPERM" }
}

export function boxApproval(dataDir,box,boxId="") {
  const name=createHash("sha256").update(path.resolve(box)+"\0"+boxId).digest("hex")
  const dir=path.join(dataDir,"repo-auto")
  const file=path.join(dir,name+".sqlite")
  let db
  function database(create=false) {
    if(db)return db
    if(!create && !existsSync(file))return
    mkdirSync(dir,{recursive:true,mode:0o700})
    const open=new DatabaseSync(file,{timeout:500})
    try {
      open.exec("CREATE TABLE IF NOT EXISTS approval (id INTEGER PRIMARY KEY CHECK(id=1), revision TEXT, settings TEXT, owner INTEGER, status TEXT)")
      db=open
      return db
    } catch(error){open.close();throw error}
  }
  const read=()=>{
    const row=database()?.prepare("SELECT revision,settings,owner,status FROM approval WHERE id=1").get()
    if(!row)return
    const saved=JSON.parse(row.settings)
    if(saved.action!=="commit" || !Array.isArray(saved.targets) || !saved.targets.length)throw Error("Invalid local Git Auto review.")
    return {...saved,revision:row.revision,owner:row.owner,status:row.status}
  }
  return {
    read,
    enable(settings,targets){
      if(settings.action!=="commit" || !targets.length)throw Error("Review local repositories first.")
      const {action,trigger,idle,minutes,writer,model,effort}=settings
      const record=JSON.stringify({action,trigger,idle,minutes,writer,model,effort,targets})
      const revision=randomUUID()
      database(true).prepare("INSERT OR REPLACE INTO approval VALUES (1,?,?,?,?)")
        .run(revision,record,process.pid,"Watching all box sessions")
      return revision
    },
    claim(row){
      if(row.owner===process.pid)return true
      if(alive(row.owner))return false
      return !!database().prepare("UPDATE approval SET owner=? WHERE id=1 AND revision=? AND owner=?")
        .run(process.pid,row.revision,row.owner).changes
    },
    update(revision,status){
      database()?.prepare("UPDATE approval SET status=? WHERE id=1 AND revision=? AND owner=?")
        .run(status,revision,process.pid)
    },
    disable(revision){
      database()?.prepare("DELETE FROM approval WHERE id=1 AND revision=?").run(revision)
    },
    release(revision){
      database()?.prepare("UPDATE approval SET owner=0 WHERE id=1 AND revision=? AND owner=?")
        .run(revision,process.pid)
    },
    close(){db?.close();db=undefined},
  }
}
