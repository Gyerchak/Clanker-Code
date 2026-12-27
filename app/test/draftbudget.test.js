import test from "node:test"
import assert from "node:assert/strict"
import {draftTokens,draftWarning} from "../src/context/draftbudget.js"

test("the draft estimate counts active text chips once without reading media bytes",()=>{
  const pastes = new Map([["[paste]","x".repeat(4_000_000)],["[removed]","do not count"]])
  const files = new Map([["[file]",{text:"y".repeat(600)}],["[image]",{get data(){throw Error("media access")}}]])
  const size = draftTokens("draft [paste] [file] [image]",pastes,files)
  assert.equal(size,Math.ceil(("draft  [file] [image]".length+4_000_000+602)/4))
  assert.equal(draftTokens("only text",pastes,files),3)
  assert.equal(draftTokens(" /export",pastes,files),0)
  assert.equal(draftTokens("",pastes,files),0)
})

test("warnings distinguish near, full, a large first prompt, and a user-defined limit",()=>{
  assert.equal(draftWarning(89,0,100),undefined)
  assert.deepEqual(draftWarning(89,1,100),{text:"next ≈90%",full:false})
  assert.deepEqual(draftWarning(95,5,100),{text:"next ≈100%",full:true})
  assert.deepEqual(draftWarning(0,1100,1000),{text:"next ≈110%",full:true})
  assert.equal(draftWarning(81,8,100),undefined)
  assert.equal(draftWarning(90,1,100),undefined)
  assert.equal(draftWarning(900,200,undefined),undefined)
  assert.deepEqual(draftWarning(900,100,undefined,1000),{text:"next ≈limit",full:false})
})
