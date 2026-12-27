import test from "node:test"
import assert from "node:assert/strict"
import path from "node:path"
import {tmpdir} from "node:os"
import {link,mkdir,mkdtemp,rm,symlink,utimes,writeFile} from "node:fs/promises"
import {listWork,projectFiles,scanWork,trashWork,workHint,workRoot} from "../src/context/workscope.js"

async function fixture(t) {
  const temp=await mkdtemp(path.join(tmpdir(),"clanker-clean-"))
  t.after(()=>rm(temp,{recursive:true,force:true}))
  const root=workRoot(temp)
  const other=workRoot(temp,path.join(temp,"Box"))
  async function add(name,at=root,old=true) {
    const file=path.join(at,name)
    await mkdir(path.dirname(file),{recursive:true})
    await writeFile(file,"test")
    if (old)await utimes(file,1,1)
    return file
  }
  return {root,other,add}
}

test("single and all-project scans are scoped to one work root, with age and source guards",async t=>{
  const {root,other,add}=await fixture(t)
  await add("A/notes.log")
  await add("A/out.log",root,false)
  await add("A/only-copy.blend")
  await add("A/output/final.png")
  await add("A/source.py")
  await add("A/secret.log")
  await add("A/keep/.keep")
  await add("A/keep/sample.log")
  await add("A/vendor/.git/HEAD")
  await add("A/vendor/other.log")
  await add("B/intermediate/preview.png")
  await add("A/other.log",other)
  await add("Project/code.log",path.join(root,"..","Projekt"))
  const single=await scanWork(root,"A")
  assert.deepEqual(single.choices.map(row=>row.relative),[path.join("A","notes.log")])
  assert.equal((await scanWork(root)).choices.length,2)
  assert.equal((await scanWork(other)).choices.length,1)
  await assert.rejects(scanWork(root,"../Projekt"))
  await assert.rejects(trashWork(other,single,[0],()=>assert.fail("cross-box trash")))
  assert.equal((await scanWork(root,undefined,{maxFiles:1})).partial,true)
})

test("work scans never traverse links and never trash a changed or replaced file",async t=>{
  const {root,other,add}=await fixture(t)
  const logs=await add("Sample/logs/first.log")
  const changed=await add("Sample/logs/changed.tmp")
  const hard=await add("Sample/secret/file.tmp")
  const outside=await add("Elsewhere/take.log",other)
  await link(hard,path.join(root,"Sample","other.tmp"))
  await symlink(outside,path.join(root,"Sample","link.log"))
  await symlink(other,path.join(root,"Sample","other"),"dir")
  const plan=await scanWork(root,"Sample")
  assert.equal(plan.choices.length,2)
  await writeFile(changed,"new")
  const trash=[]
  const result=await trashWork(root,plan,[0,1,0,-1,"1"],f=>trash.push(f))
  assert.deepEqual(trash,[logs])
  assert.equal(result.errors.length,1)
  await rm(logs)
  await symlink(outside,logs)
  assert.equal((await trashWork(root,plan,[0,1],()=>assert.fail("link"))).removed,0)
})

test("office inventory shows only linked project metadata, never file contents",async t=>{
  const {root,add}=await fixture(t)
  await add("20251122-1215-studio/scene.txt")
  await add("20251122-1215-studio/.env")
  const [project]=await listWork(root)
  assert.ok(workHint(project,["Edit the Studio lights"]))
  assert.equal(workHint(project,["Another task"]),false)
  const items=await projectFiles(project)
  assert.equal(items.length,1)
  assert.deepEqual(Object.keys(items[0]).sort(),["mtime","name","size"])
  assert.equal(items[0].size,4)
  assert.equal(items[0].name,"20251122-1215-studio/scene.txt")
})
