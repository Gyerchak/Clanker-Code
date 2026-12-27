import test from "node:test"
import assert from "node:assert/strict"
import {resolve} from "node:path"
import {tools,jobFields,jobCommand,resultFile,localInput} from "../src/context/bloodjobs.js"
import {coreSetups,useSetup} from "../src/context/setupchoices.js"
import {readWorkflows,toolRoot} from "../tools/catalog.mjs"

test("the Blood menus construct explicit argument lists for all local actions",()=>{
  const cwd=process.cwd(),out=resolve(cwd,"output")
  const args={source:"work/one;two",other:"work/second",fps:"24",at:"0.5, 1",referenceAt:"3,6"}
  for(const rows of Object.values(tools)){
    for(const [key] of rows){
      const params=jobCommand(key,args,cwd,out)
      assert.ok(params.length>=2)
      if(["check","test","lint"].includes(key)){
        assert.deepEqual(params,["blood",key,"--trusted-project",resolve(cwd,args.source)])
      }else {
        assert.ok(params.includes(out))
        assert.ok(resultFile(key,out).startsWith(out))
      }
    }
  }
  assert.deepEqual(jobCommand("match",args,cwd,out),["continuity",resolve(cwd,args.source),"--out",out,
    "--reference",resolve(cwd,args.other),"--at","0.5,1","--reference-at","3,6"])
  assert.deepEqual(jobFields("app"),[])
  assert.equal(jobFields("match").length,4)
  assert.throws(()=>localInput("https://example.test/a",cwd),/local/)
  assert.throws(()=>jobCommand("qa",{...args,fps:"Infinity"},cwd,out),/rate/)
  assert.throws(()=>jobCommand("continuity",{...args,at:"--other"},cwd,out),/seconds/)
  assert.throws(()=>jobCommand("install",{},cwd,out),/Unknown/)
})

test("Blood setups select real recipes and switching to Live restores original choices",()=>{
  const cards=readWorkflows([resolve(toolRoot,"workflows")])
  const base={workflow:["source-first"],creativeStyle:["private"]}
  for(const [id,card] of [["blood-app","blood"],["blood-film","bloodshot"]]){
    const setup=coreSetups.find(x=>x.id===id)
    const mix=useSetup(base,setup)
    assert.ok(mix.toolSkills.includes(card))
    for(const name of mix.toolSkills)assert.ok(cards.find(item=>item.slug===name))
    assert.ok(!mix.creativeStyle?.length)
    assert.deepEqual(useSetup(mix,{id:"live"}),base)
  }
})
