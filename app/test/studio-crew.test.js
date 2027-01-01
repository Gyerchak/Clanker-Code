import assert from "node:assert/strict"
import test from "node:test"
import { studioSeats, studioWorkers } from "../src/context/studio-crew.js"
import { studioAction, studioDetails, studioIndex } from "../src/context/studio-protocol.js"

function entry(i,active=false) {
  return {type:"assistant", parts:[{id:"internal-"+i,type:"tool",name:"Agent",
    start:10000+i, end:active?undefined:10001+i, status:active?"running":"completed",
    workerContext:{name:"Unit "+i, role:"Reviewer"},
    input:{description:"Check "+i,prompt:"PRIVATE INSTRUCTION"},output:"PRIVATE TOOL RESULT"}]}
}
test("Studio shows only running workers up to the configured count and then falls back to recent workers", () => {
  const data={engine:"clanker",messages:[entry(1,true),entry(4),entry(2,true),entry(6),entry(3,true)]}
  const workers=studioWorkers(data)
  assert.deepEqual(studioSeats("Lead","Running",workers,2).agents,["Lead","Unit 3","Unit 2"])
  assert.deepEqual(studioSeats("Lead","Running",workers,5).agents,["Lead","Unit 3","Unit 2","Unit 1"])
  assert.deepEqual(studioSeats("Lead","Saved",studioWorkers(data,[],false),2).agents,["Lead","Unit 6","Unit 4"])
  assert.equal(workers[0].model,"Clanker-Code")
  const index=studioIndex()
  const msg=index.write({sessions:[{id:"hidden",title:"Test",...studioSeats("Lead","Running",workers,2)}]})
  assert.ok(msg.includes("N\t1\tUnit 3\tRunning\t"+workers[0].key))
  assert.ok(!msg.includes("Unit 4"))
  const details=studioDetails("1",{crew:workers})
  assert.ok(details.indexOf("Unit 6")<details.indexOf("Unit 3"))
  assert.ok(!details.includes("PRIVATE")&&!details.includes("internal-"))
  assert.equal(studioAction("SEND\ttext"),undefined)
  assert.equal(studioAction("ASK\t1\tfree form text\t0"),undefined)
})
test("Factory keeps workers older than the activity panel including saved Claude launches", () => {
  const first={type:"assistant",timestamp:"2024-01-02T03:04:05Z",message:{content:[
    {type:"tool_use",id:"claude-1",name:"Agent",input:{subagent_type:"Design",description:"First assignment"}},
  ]}}
  const messages=[first, ...Array.from({length:650},(_,i)=>entry(i))]
  const crew=studioWorkers({messages},[],false)
  assert.equal(crew.length,651)
  const worker=crew.find(w=>w.name==="Design")
  assert.equal(worker.time,Date.parse(first.timestamp))
  assert.equal(worker.key,studioWorkers({messages:[first]},[],false)[0].key)
  assert.equal(crew.filter(w=>w.running).length,0)
})
test("live and indexed entries for the same worker stay on one seat", () => {
  const data=entry(0,true)
  data.parts[0].id="acp:unit"
  const workers=studioWorkers({engine:"codex",messages:[data]},[{id:"unit",agent_nickname:"Index worker",running:true}])
  assert.equal(workers.length,1)
  assert.equal(workers[0].name,"Unit 0")
})

test("restored tabs merge saved launches without replaying archived workers as active",()=>{
  const crew=studioWorkers({engine:"clanker",messages:[entry(2,true)]},[],true,[entry(1,true),entry(2)])
  assert.deepEqual(crew.map(w=>[w.name,w.status]),[["Unit 2","Running"],["Unit 1","Recorded"]])
  assert.deepEqual(studioSeats("Lead","Running",crew,3).agents,["Lead","Unit 2"])
})
