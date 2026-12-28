import assert from "node:assert/strict"
import test from "node:test"
import {execFileSync} from "node:child_process"
import {mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from "node:fs"
import path from "node:path"
import {tmpdir} from "node:os"
import {planRepos, runRepos, repoBusy} from "../src/context/repo-actions.js"

const git=(cwd,...args)=>execFileSync("git",args,{cwd,encoding:"utf8",stdio:["ignore","pipe","pipe"]}).trim()
function project(t) {
  const temp=mkdtempSync(path.join(tmpdir(),"clanker-repos-"))
  t.after(()=>rmSync(temp,{recursive:true,force:true}))
  const folder=path.join(temp,"Workspace")
  mkdirSync(folder)
  function add(name,cmd="node -e \"process.exit(0)\"",pkg="fixture") {
    const dir=path.join(folder,name)
    const remote=path.join(temp,name+".git")
    mkdirSync(dir)
    git(dir,"init","-q","-b","main")
    git(dir,"config","user.name","Fixture")
    git(dir,"config","user.email","fixture@users.noreply.github.com")
    git(dir,"init","--bare","-q","-b","main",remote)
    git(dir,"remote","add","origin",remote)
    writeFileSync(path.join(dir,"package.json"),JSON.stringify({name:pkg,version:"1.2.3",scripts:{build:cmd}}))
    writeFileSync(path.join(dir,"file.txt"),"initial\n")
    git(dir,"add",".")
    git(dir,"commit","-qm","Initial")
    git(dir,"push","-q","origin","main")
    return {dir,remote}
  }
  return {folder,add}
}

test("workspace push and patch release use reviewed files and the current branch in both repos",async t=>{
  const {folder,add}=project(t)
  const repos=[add("First"),add("Second library")]
  for(const {dir} of repos) writeFileSync(path.join(dir,"file.txt"),"Milestone\n")
  const push=await planRepos(folder)
  assert.equal(push.repos.length,2)
  await runRepos(push,"Update the library")
  for(const {remote} of repos) {
    assert.equal(git(remote,"show","main:file.txt"),"Milestone")
    assert.equal(git(remote,"tag"),"")
  }
  const plan=await planRepos(folder,true)
  const running=runRepos(plan,"Publish changes")
  await assert.rejects(runRepos(plan,"Overlap"),/already running/)
  await running
  assert.equal(repoBusy(),false)
  for(const {dir,remote} of repos) {
    assert.equal(git(remote,"tag"),"v1.2.4")
    assert.equal(git(remote,"rev-parse","v1.2.4^{}"),git(dir,"rev-parse","HEAD"))
    assert.match(git(remote,"show","main:CHANGELOG.md"),/Publish changes/)
  }
})

test("stale files, private paths and a failed build stop publishing",async t=>{
  const {folder,add}=project(t)
  const {dir,remote}=add("Service","node -e \"process.exit(1)\"")
  const original=git(remote,"rev-parse","main")
  const initial=await planRepos(folder)
  writeFileSync(path.join(dir,"file.txt"),"changed\n")
  await assert.rejects(runRepos(initial,"Stale"),/changed/)
  await assert.rejects(runRepos(await planRepos(folder),"Bad build"),/failed/)
  writeFileSync(path.join(dir,".env"),"PRIVATE=not-a-secret\n")
  await assert.rejects(planRepos(folder),/Private/)
  assert.equal(git(remote,"rev-parse","main"),original)
  assert.equal(readFileSync(path.join(dir,"file.txt"),"utf8"),"changed\n")
  assert.equal(repoBusy(),false)
})

test("the public mirror only receives the filtered export and the same release tag", async t=>{
  const {folder,add}=project(t)
  const {dir}=add("Studio",undefined,"clanker-code")
  const pub=add("Studio-public")
  mkdirSync(path.join(dir,"scripts"))
  mkdirSync(path.join(dir,"public"))
  const pkg=JSON.parse(readFileSync(path.join(dir,"package.json")))
  pkg.scripts["public:export"]="node scripts/export-public.mjs"
  writeFileSync(path.join(dir,"package.json"),JSON.stringify(pkg))
  writeFileSync(path.join(dir,"scripts/export-public.mjs"),
    'import {mkdirSync,cpSync} from "node:fs";const out=process.argv[2];mkdirSync(out+"/app");cpSync("package.json",out+"/app/package.json");cpSync("public/CHANGELOG.md",out+"/CHANGELOG.md")')
  const plan=await planRepos(dir,true)
  assert.equal(plan.repos[1].mirrorOf,dir)
  await runRepos(plan,"Export review")
  assert.equal(git(pub.remote,"tag"),"v1.2.4")
  assert.equal(git(pub.remote,"ls-tree","-r","--name-only","main"),"CHANGELOG.md\napp/package.json")
  assert.equal(JSON.parse(git(pub.remote,"show","main:app/package.json")).version,"1.2.4")
})
