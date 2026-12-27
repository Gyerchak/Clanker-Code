import {lstatSync, mkdirSync, readFileSync, renameSync} from "node:fs"
import {basename,join} from "node:path"

export function legacyPreferenceHeader(item) {
  return "---\ntitle: "+item.title+"\nsummary: "+item.summary+"\n---"
}

/** Match only the exact bundled name and the header written by v6's local-copy editor. */
export function legacyPreferenceRecovery(configDir, items) {
  const agents = join(configDir, "agents")
  const source = join(agents,"8-preferences")
  for (const dir of [configDir,agents,source]) {
    const stat = lstatSync(dir,{throwIfNoEntry:false})
    if (!stat) return {count:0,skipped:0}
    if (!stat.isDirectory()) return {count:0,skipped:1}
  }
  const files = []
  let skipped = 0
  for (const item of items) {
    if (!item.filename || basename(item.filename)!==item.filename) continue
    const file = join(source,item.filename)
    const stat = lstatSync(file,{throwIfNoEntry:false})
    if (!stat) continue
    if (!stat.isFile() || stat.nlink!==1 || stat.size>1024*1024) {skipped++;continue}
    const bytes = readFileSync(file)
    const header = /^---\n[\s\S]*?\n---(?=\n|$)/.exec(bytes.toString("utf8").replace(/\r\n?/g,"\n"))?.[0]
    if (header!==legacyPreferenceHeader(item)) {skipped++;continue}
    files.push({file,filename:item.filename,bytes})
  }
  return {count:files.length,skipped,recover:files.length ? backup => {
    const target = join(backup,"preferences")
    mkdirSync(target,{mode:0o700})
    const moved = []
    const undo = () => {
      for (const {file,saved} of moved.toReversed())
        if (!lstatSync(file,{throwIfNoEntry:false})) renameSync(saved,file)
    }
    try {
      for (const {file,filename,bytes} of files) {
        const stat = lstatSync(file)
        if (!stat.isFile() || stat.nlink!==1 || !readFileSync(file).equals(bytes))
          throw Error("A local preference changed. Try again.")
        const saved = join(target,filename)
        renameSync(file,saved)
        moved.push({file,saved})
      }
    } catch (error) {
      undo()
      throw error
    }
    return undo
  } : undefined}
}
