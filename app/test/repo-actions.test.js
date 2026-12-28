import assert from "node:assert/strict"
import test from "node:test"
import {execFileSync} from "node:child_process"
import {mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from "node:fs"
import path from "node:path"
import {tmpdir} from "node:os"
import {autoScope, repoAutoTask, startRepoAuto} from "../src/context/repo-auto.js"
import {listRepoRemotes, planRepos, runRepos, repoBusy} from "../src/context/repo-actions.js"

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

test("remote choices use push hosts without credentials and constrain the reviewed plan",async t=>{
  const {folder,add}=project(t)
  const {dir,remote}=add("Service")
  const other=add("Other")
  const fork=path.join(path.dirname(remote),"fork.git")
  git(dir,"init","--bare","-q","-b","main",fork)
  git(dir,"remote","add","fork",fork)
  git(dir,"remote","add","upstream","git@github.com:fixture/service.git")
  git(dir,"remote","set-url","--push","upstream","https://fixture:example@gitlab.com/fixture/service.git")
  git(other.dir,"remote","remove","origin")
  assert.deepEqual(await listRepoRemotes(folder),[
    {name:"origin",label:"Git"},{name:"fork",label:"Git"},{name:"upstream",label:"GitLab"}
  ])
  await assert.rejects(planRepos(folder,false,"missing"),/No repository/)
  const plan=await planRepos(folder,false,"fork")
  assert.deepEqual(plan.skipped,[other.dir])
  assert.equal(plan.repos[0].remote,"fork")
  await runRepos(plan,"Send to fork")
  assert.equal(git(fork,"rev-parse","main"),git(dir,"rev-parse","main"))
  git(dir,"remote","set-url","fork",remote)
  await assert.rejects(runRepos(plan,"Stale target"),/changed/)
})

async function automation(folder,options={},signal=new AbortController().signal) {
  const plan=await planRepos(folder,false,"origin")
  const tick=repoAutoTask({folder,scope:autoScope(plan),remote:"origin",action:"push",trigger:"change",...options},signal)
  await tick(0)
  return tick
}

test("change waits for quiet and idle, sends only names to the message worker and skips repeats",async t=>{
  const {folder,add}=project(t)
  const {dir,remote}=add("First")
  const other=add("Other")
  writeFileSync(path.join(other.dir,"file.txt"),"Pending at startup\n")
  const sent=[],summaries=[]
  let idle=false
  const tick=await automation(folder,{shouldRun:()=>idle,onSuccess:value=>summaries.push(value),
    generateMessage:async(payload,signal)=>{
      sent.push([payload,signal.aborted])
      return "Describe the update"
    }})
  writeFileSync(path.join(dir,"file.txt"),"One\n")
  await tick(5000)
  idle=true
  await tick(10000)
  writeFileSync(path.join(dir,"file.txt"),"Two\n")
  await tick(15000)
  assert.equal(sent.length,0)
  await tick(20000)
  await tick(25000)
  await tick(30000)
  assert.deepEqual(sent,[[{action:"push",count:1,files:["file.txt"]},false]])
  assert.deepEqual(summaries,["1 repository pushed"])
  assert.equal(git(remote,"log","-1","--format=%s"),"Describe the update")
  assert.equal(git(remote,"show","main:file.txt"),"Two")
  assert.equal(git(other.remote,"show","main:file.txt"),"initial")
})

test("timer handles pending files, commits locally with a fallback and leaves the remote alone",async t=>{
  const {folder,add}=project(t)
  const {dir,remote}=add("First")
  writeFileSync(path.join(dir,"file.txt"),"Pending\n")
  const tick=await automation(folder,{trigger:"timer",minutes:1,action:"commit",generateMessage:async()=>{throw Error("Unavailable")}})
  await tick(45000)
  await tick(60000)
  assert.equal(git(dir,"show","HEAD:file.txt"),"initial")
  await tick(65000)
  assert.equal(git(dir,"log","-1","--format=%s"),"Update 1 file")
  assert.equal(git(dir,"show","HEAD:file.txt"),"Pending")
  assert.equal(git(remote,"show","main:file.txt"),"initial")
})

test("version release uses the observed manifest and existing clean tags without bumping twice",async t=>{
  const {folder,add}=project(t)
  const {dir,remote}=add("First")
  const tick=await automation(folder,{trigger:"version",action:"release"})
  const manifest=path.join(dir,"package.json")
  writeFileSync(path.join(dir,"file.txt"),"Pending\n")
  await tick(5000)
  await tick(10000)
  assert.equal(git(remote,"tag"),"")
  function version(v) {
    const pkg=JSON.parse(readFileSync(manifest))
    writeFileSync(manifest,JSON.stringify({...pkg,version:v}))
  }
  version("1.3.0")
  await tick(15000)
  await tick(20000)
  assert.equal(git(remote,"tag"),"v1.3.0")
  assert.equal(JSON.parse(git(remote,"show","main:package.json")).version,"1.3.0")
  version("1.4.0")
  git(dir,"commit","-qam","Version")
  git(dir,"tag","v1.4.0")
  await tick(25000)
  await tick(30000)
  await tick(35000)
  await tick(40000)
  assert.equal(git(remote,"tag"),"v1.3.0\nv1.4.0")
  assert.equal(git(remote,"rev-parse","v1.4.0"),git(dir,"rev-parse","HEAD"))
})

test("new repos, stale branches, changed URLs and private files interrupt Auto",async t=>{
  const {folder,add}=project(t)
  const {dir,remote}=add("First")
  const tick=await automation(folder)
  git(dir,"switch","-qc","other")
  await assert.rejects(tick(5000),/Review Auto/)
  git(dir,"switch","-q","main")
  git(dir,"remote","set-url","origin",remote+".new")
  await assert.rejects(tick(10000),/Review Auto/)
  git(dir,"remote","set-url","origin",remote)
  writeFileSync(path.join(dir,".env"),"PRIVATE=fixture\n")
  await assert.rejects(tick(15000),/Private/)
  rmSync(path.join(dir,".env"))
  add("New")
  await assert.rejects(tick(20000),/Review Auto/)
  assert.equal(git(remote,"show","main:file.txt"),"initial")
})

test("worker cancellation and checkout locks stop an unattended push",async t=>{
  const {folder,add}=project(t)
  const {dir,remote}=add("First")
  const controller=new AbortController()
  const tick=await automation(folder,{generateMessage:async()=>controller.abort()},controller.signal)
  writeFileSync(path.join(dir,"file.txt"),"Uncommitted\n")
  await tick(5000)
  const lock=path.join(dir,".git","clanker-action.lock")
  writeFileSync(lock,"another process")
  await assert.rejects(tick(10000),/Another action/)
  assert.equal(readFileSync(lock,"utf8"),"another process")
  rmSync(lock)
  await assert.rejects(tick(15000),{name:"AbortError"})
  assert.equal(repoBusy(),false)
  assert.equal(git(dir,"rev-parse","HEAD"),git(remote,"rev-parse","main"))
  let error
  const stop=startRepoAuto({folder,onError:err=>{error=err}})
  stop()
  assert.match(error.message,/Review the Auto/)
})

test("two windows observing one edit publish one patch and never follow other tags",async t=>{
  const {folder,add}=project(t)
  const {dir,remote}=add("First")
  git(dir,"config","push.followTags","true")
  git(dir,"tag","-a","draft","-m","Keep this tag local")
  const published=[]
  const options={action:"release",onSuccess:summary=>published.push(summary)}
  const one=await automation(folder,options)
  const two=await automation(folder,options)
  writeFileSync(path.join(dir,"file.txt"),"One edit\n")
  await one(5000)
  await two(5000)
  await one(10000)
  await two(10000)
  await one(15000)
  await two(15000)
  assert.equal(published.length,1)
  assert.equal(git(remote,"tag"),"v1.2.4")
  assert.equal(git(remote,"rev-list","--count","main"),"2")
})
