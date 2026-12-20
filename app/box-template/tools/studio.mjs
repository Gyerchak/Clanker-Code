// Use the same version of Studio as the local Agent Code installation.
import {existsSync,realpathSync} from "node:fs"
import {resolve,dirname,join,delimiter} from "node:path"
import {homedir} from "node:os"
import {fileURLToPath,pathToFileURL} from "node:url"
const root=resolve(dirname(fileURLToPath(import.meta.url)),"..")
const bin=[join(homedir(),".local/bin/acode"),...(process.env.PATH || "").split(delimiter).filter(Boolean).map(d=>join(d,"acode"))]
const candidates=[
  process.env.ACODE_STUDIO,
  ...bin.filter(existsSync).map(file=>resolve(dirname(realpathSync(file)),"../tools/studio.mjs")),
  join(homedir(),"agent-code/tools/studio.mjs"),
  join(homedir(),".local/share/agentcode/app/tools/studio.mjs")
]
const tool=candidates.find(file=>file&&existsSync(file)&&realpathSync(file)!==fileURLToPath(import.meta.url))
if(!tool)throw Error("Install Agent Code or set ACODE_STUDIO to its tools/studio.mjs")
process.env.ACODE_BOX_DIR=root
process.env.ACODE_BOX_SCRATCH ||= join(root,"work",".studio")
await import(pathToFileURL(resolve(tool)).href)
