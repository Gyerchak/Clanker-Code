// Markdown is inert. Browsing, selecting and previewing a recipe never executes it.
import { clankerEnv } from "./env.mjs"
import { accessSync, constants, lstatSync, readFileSync, readdirSync, statSync } from "node:fs"
import { homedir } from "node:os"
import { join, resolve, dirname, basename, delimiter } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))
// Works both in the bundled dist/index.js and when the CLI imports this file.
export const toolRoot = resolve(here, "../tools")
export function workflowRoots(configDir, env = process.env) {
  const mainConfig = clankerEnv("MAIN_CONFIG", env)
  const boxDir = clankerEnv("BOX_DIR", env)
  const main = mainConfig && boxDir ? dirname(mainConfig) : configDir
  return [...new Set([toolRoot, main && join(main, "tools"), configDir && join(configDir, "tools"),
    boxDir && join(boxDir, "tools")].filter(Boolean).map(dir => join(dir,"workflows")))]
}

const words = s => (s || "").split(/\s+/).filter(Boolean)
// Only the shipped library can opt into a same-name skill. Local cards stay inert.
// Keep the full method in SKILL.md so native and Clanker-Code pickers agree.
function portableMethod(slug) {
  const dir=join(toolRoot,"../skills",slug)
  const source=join(dir,"SKILL.md")
  const stat=lstatSync(source)
  if(!stat.isFile() || stat.size>32768)throw Error("Invalid bundled skill")
  const raw=readFileSync(source,"utf8").replace(/\r\n?/g,"\n")
  const match=raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]+)$/)
  if(!match || !match[1].split("\n").includes("name: "+slug))throw Error("Unexpected bundled skill name")
  return {source,method:match[2].trim()+"\n\nResolve this skill’s relative links under "+JSON.stringify(dir)+"."}
}

export function readWorkflows(roots, selected, report = () => {}) {
  const entries = new Map()
  if (selected && !selected.length) return []
  for (const dir of roots) {
    let names
    try { names = readdirSync(dir).sort() } catch(e) { if(e.code !== "ENOENT")report(dir, e.message); continue }
    for (const name of names) {
      if (!/^[a-z0-9][a-z0-9-]*\.md$/.test(name)) continue
      const slug = basename(name, ".md")
      if (selected && !selected.includes(slug)) continue
      const file = join(dir,name)
      try {
        const stat = lstatSync(file)
        if (!stat.isFile() || stat.size > 32768) throw Error("Use a regular Markdown file up to 32 KiB")
        const source = readFileSync(file,"utf8").replace(/\r\n?/g,"\n")
        const match = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
        if(!match) throw Error("Expected front matter")
        const fields = Object.fromEntries(match[1].split("\n").map(line => {
          const i=line.indexOf(":")
          if(i<1) throw Error("Expected one field per line")
          return [line.slice(0,i).trim(), line.slice(i+1).trim()]
        }))
        const {title, summary, category, example, medium} = fields
        let body = match[2].trim()
        let sourceFile=file
        if(fields.portable==="true" && resolve(dir)===join(toolRoot,"workflows")) {
          const {source,method}=portableMethod(slug)
          body=method+"\n\n"+body
          sourceFile=source
        }
        const tools = words(fields.tools), optional=words(fields.optional)
        if(!title || !category || !summary || !body || ![...tools,...optional].every(t=>/^[\w.+-]+$/.test(t)))
          throw Error("Provide title, category, summary, body and valid tool names")
        // A project may add new IDs, never silently replace a trusted selection.
        if(entries.has(slug)) throw Error("Duplicate workflow ID")
        entries.set(slug,{slug,title,summary,category,body,file:sourceFile,example,medium,tools,optional,technical:words(fields.technical),keywords:fields.keywords??""})
      } catch(e) { report(file,e.message) }
    }
  }
  return [...entries.values()]
}

export function locateTool(name,env=process.env) {
  const home=env.HOME||homedir()
  const audio=clankerEnv("AUDIO_HOME", env)||join(home,".local/share/clanker-code/tools/audio")
  const paths={
    "FL-Studio":join(env.FL_ROOT||join(home,"Wine/FlStudio"),"FL64.exe"),
    "FL-Cloud":join(env.FL_ROOT||join(home,"Wine/FlStudio"),"FL Cloud Plugins/FL Cloud Plugins.exe"),
    "Pedalboard":join(audio,"venv/bin/python"),
    "MotionGuide":join(env.GUIDE_HOME||join(home,"ai-tools/cpp-motion-guide"),"engine/scene.hpp"),
    "FilmSkill":join(home,".codex/skills/cpp-content-creation/scripts/director.mjs"),
    "ComfyUI":join(home,"ComfyUI/main.py"),
    "OpenUtau":join(clankerEnv("OPENUTAU", env)||"/opt/openutau","OpenUtau.Core.dll"),
    "Kokoro":clankerEnv("KOKORO_PYTHON", env)||join(home,"ai-tools/kokoro/bin/python"),
  }
  const special=Object.hasOwn(paths,name)
  if(!/^[\w.+-]+$/.test(name)) return
  const files=special ? [paths[name]] : (env.PATH||"").split(delimiter).filter(Boolean)
    .flatMap(dir=>(process.platform==="win32"?["",".exe",".cmd",".bat"]:[""]).map(ext=>join(dir,name+ext)))
  for(const file of files) try{
    accessSync(file,special?constants.R_OK:constants.X_OK)
    if(statSync(file).isFile()) return file
  } catch{}
}
export function readiness(entry,cache=new Map()) {
  const paths = {}
  for(const name of [...entry.tools,...entry.optional]) {
    if(!cache.has(name)) cache.set(name,locateTool(name) || null)
    paths[name]=cache.get(name)
  }
  const missing=entry.tools.filter(name=>!paths[name])
  return {paths,missing,label:missing.length ? "need "+missing.join(", ") : "tools found"}
}
export function previewWorkflow(entry, state, styles=[]) {
  return [entry.summary, ...(styles.length && entry.medium ? ["Creative direction · "+styles.join(" → ")] : []),
    "## Local tools", ...Object.entries(state.paths).map(([name,path])=>"- "+name+(entry.optional.includes(name)?" (optional)":"")+" · "+(path||"not found")),
    "These are file checks. Confirm versions, models and licenses before use.",
    ...(entry.example ? ["## Starting command", "From the tools directory\n\n`"+entry.example+"`"] : []),
    "## Method",entry.body, "Source · "+entry.file].join("\n\n")
}
export function workflowPrompt(entries) {
  if(!entries.length)return ""
  return ["Local workflow library · "+JSON.stringify(join(toolRoot,"studio.mjs")),
    "For an applicable task, read its card before using the tools. Inspect local inputs and dependencies. Keep prior takes. Selecting a card never authorizes installation, paid work, uploads or account actions.",
    "Define the expected result and one failure to catch. Check the riskiest step on a representative input, inspect its output and correct the cause before scaling. Verify the delivered file independently and record evidence and remaining gaps. Studio review checks the evidence in a plan folder.",
    "Selected IDs · "+entries.map(e=>e.slug).join(" ")+" · Use node <library> show ID or plan ID … --brief TEXT --out NEW_FOLDER when useful.",
    ...entries.map(e=>"### "+e.title+"\n"+e.summary+" · "+JSON.stringify(e.file)+
      (e.tools.length?"\nCheck "+e.tools.join(", "):""))].join("\n\n")
}
