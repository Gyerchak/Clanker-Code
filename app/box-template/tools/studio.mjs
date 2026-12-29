// Use the same version of Studio as the local Clanker-Code installation.
import {existsSync,realpathSync} from "node:fs"
import {resolve,dirname,join,delimiter} from "node:path"
import {homedir} from "node:os"
import {fileURLToPath,pathToFileURL} from "node:url"
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..")
const bin=[join(homedir(),".local/bin/clanker"),...(process.env.PATH || "").split(delimiter).filter(Boolean).map(d=>join(d,"clanker"))]
const candidates=[
  process.env.CLANKER_STUDIO || process.env.ACODE_STUDIO,
  ...bin.filter(existsSync).map(file=>resolve(dirname(realpathSync(file)),"../tools/studio.mjs")),
  join(homedir(),"Clanker-Code/tools/studio.mjs"),
  join(homedir(),".local/share/clanker/app/tools/studio.mjs"),
  join(homedir(),".local/share/ccode/app/tools/studio.mjs"),
  join(homedir(),".local/share/agentcode/app/tools/studio.mjs")
]
const tool=candidates.find(file=>file&&existsSync(file)&&realpathSync(file)!==fileURLToPath(import.meta.url))
if(!tool)throw Error("Install Clanker-Code or set CLANKER_STUDIO to its tools/studio.mjs")
process.env.CLANKER_BOX_DIR=process.env.ACODE_BOX_DIR=root
process.env.CLANKER_BOX_SCRATCH ||= process.env.ACODE_BOX_SCRATCH || join(root,"work",".studio")
process.env.ACODE_BOX_SCRATCH=process.env.CLANKER_BOX_SCRATCH
await import(pathToFileURL(resolve(tool)).href)
