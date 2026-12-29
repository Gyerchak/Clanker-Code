import test from "node:test"
import assert from "node:assert/strict"
import {join} from "node:path"
import {tmpdir} from "node:os"
import {mkdtempSync,readFileSync,rmSync,mkdirSync,writeFileSync,symlinkSync,existsSync} from "node:fs"
import {spawnSync} from "node:child_process"
import {projectGuidance} from "../skills/topquality/scripts/scope.mjs"
import {chatReferences,referenceInput,referenceArgs} from "../src/context/reference-inputs.js"
import {coreSetups,useSetup} from "../src/context/setupchoices.js"
import {skillText} from "../src/context/toolskills.js"
import {toolRoot,readWorkflows} from "../tools/catalog.mjs"

function temp(t){
  const dir=mkdtempSync(join(tmpdir(),"research-skills-"))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  return dir
}

test("Clanker-Code and the portable skills use one method and resolve their own resources",()=>{
  for(const name of ["topquality","web-research"]){
    const [card]=readWorkflows([join(toolRoot,"workflows")],[name])
    const source=join(toolRoot,"../skills",name,"SKILL.md")
    assert.equal(card.file,source)
    const native=readFileSync(source,"utf8").split("\n---\n")[1].trim()
    const prompt=skillText([card],[],()=>undefined)
    assert.ok(prompt.includes(native))
    for(const [,file] of native.matchAll(/\]\(((?:references|scripts)\/[^)]+)\)/g))
      assert.ok(existsSync(join(toolRoot,"../skills",name,file)))
  }
})

test("choosing Research adds the web method alongside local research, and Live restores prior choices",()=>{
  const existing={toolSkills:["topquality"],workflow:[]}
  const research=useSetup(existing,coreSetups.find(row=>row.id==="research"))
  assert.ok(research.toolSkills.includes("web-research"))
  assert.ok(research.toolWorkflows.includes("research"))
  assert.deepEqual(useSetup(research,{id:"live"}),existing)
})

test("project cards cannot request access to the bundled skill tree",t=>{
  const dir=temp(t)
  writeFileSync(join(dir,"topquality.md"),"---\ntitle: Fixture\ncategory: Quality\nsummary: Own\nportable: true\n---\nCustom text")
  const [custom]=readWorkflows([dir])
  assert.equal(custom.body,"Custom text")
  assert.equal(custom.file,join(dir,"topquality.md"))
})

test("guidance map handles nested targets, proposed files and code fences without touching unrelated paths",t=>{
  const root=temp(t)
  const data="# Root\nText\n~~~md\n# example\n~~~\n## Review\n"
  writeFileSync(join(root,"AGENTS.md"),data)
  mkdirSync(join(root,"src"))
  mkdirSync(join(root,"other"))
  writeFileSync(join(root,"other","AGENTS.md"),"Other scope")
  writeFileSync(join(root,"src","AGENTS.override.md"),"## Applies here")
  const targets=["main.js",join("src","new.js")]
  const result=projectGuidance(["--root",root,...targets,targets[0]])
  assert.deepEqual(result.candidates.map(c=>c.targets),[targets,[targets[1]]])
  assert.deepEqual(result.candidates[0].headings,[{line:1,title:"Root"},{line:6,title:"Review"}])
  assert.equal(readFileSync(join(root,"AGENTS.md"),"utf8"),data)
  assert.throws(()=>projectGuidance(["--root",root,"../other"]),/outside/)
})

test("scope reports skipped linked instructions and linked target trees",{skip:process.platform==="win32"},t=>{
  const root=temp(t)
  symlinkSync(join(root,"elsewhere"),join(root,"AGENTS.md"))
  symlinkSync(tmpdir(),join(root,"linked"))
  const result=projectGuidance(["--root",root,"linked/file"])
  assert.deepEqual(result.candidates,[])
  assert.deepEqual(result.skipped,["AGENTS.md","linked"])
})

test("preparation uses only selected user inputs and active draft chips, resolving clipboard bytes only on confirmation",t=>{
  const dir=temp(t), file=join(dir,"front.png")
  const messages=[{type:"assistant",attachments:[{path:join(dir,"private.txt")}]},
    {type:"user",id:"m",attachments:[{path:file},{kind:"dir",path:dir},{kind:"image",name:"scan.png",originalId:"id"}]}]
  const draft={text:"[Image 1]",attachments:new Map([["[Image 1]",{path:file}],["[Image 2]",{path:join(dir,"deleted.png")}]])}
  const picked=chatReferences(messages,draft)
  assert.deepEqual(picked.map(r=>r.label),["front.png","scan.png"])
  assert.equal(picked[0].isDraft,true)
  const need=referenceInput("Side view",dir,true)
  assert.deepEqual(referenceArgs([picked[0],need],"take",()=>assert.fail()),["assets","prepare","--out","take","--subject","front.png",file,"--needs","Side view"])
  assert.throws(()=>referenceArgs([picked[1]],"take",()=>undefined),/unavailable/)
  assert.equal(referenceArgs([picked[1]],"take",()=>file).at(-1),file)
  assert.throws(()=>referenceInput("https://example.com/image.jpg",dir),/local file/)
  assert.equal(referenceInput("own-Reed",dir).file,"own-Reed")
  assert.deepEqual(chatReferences([]),[])
})

test("CLI carries verified snapshots and open needs into plans and refuses changed copies",t=>{
  const cwd=temp(t)
  const run=(...args)=>spawnSync(process.execPath,[join(toolRoot,"studio.mjs"),...args],{cwd,encoding:"utf8",
    env:{...process.env,XDG_CONFIG_HOME:cwd,CLANKER_BOX_DIR:cwd}})
  writeFileSync(join(cwd,"notes.md"),"User-provided field notes")
  const prepare=run("assets","prepare","--out","Refs","--subject","City","notes.md","--needs","West elevation")
  assert.equal(prepare.status,0,prepare.stderr)
  const {manifest,needs}=JSON.parse(prepare.stdout)
  assert.deepEqual(needs,["West elevation"])
  rmSync(join(cwd,"notes.md"))
  const plan=dir=>run("plan","web-research","--brief","Compare materials","--from",manifest,"--out",dir)
  const result=plan("A")
  assert.equal(result.status,0,result.stderr)
  assert.match(result.stderr,/1 missing/)
  const project=JSON.parse(readFileSync(join(cwd,"A","project.json"),"utf8"))
  assert.equal(project.prepared.missing,1)
  assert.equal(project.prepared.manifest,manifest)
  const [copy]=project.references
  assert.equal(readFileSync(copy,"utf8"),"User-provided field notes")
  writeFileSync(copy,"changed")
  assert.notEqual(plan("B").status,0)
  assert.equal(existsSync(join(cwd,"B")),false)
})
