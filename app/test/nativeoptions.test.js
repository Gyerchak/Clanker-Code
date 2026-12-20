import test from "node:test"
import assert from "node:assert/strict"
import { nativeOptions, nativeOptionSetter, optionRequest } from "../src/context/nativeoptions.js"

const compact = { id: "compact", name: "Compact output", type: "boolean", currentValue: false }
const choice = (value, name) => ({ value, name })
const size = {
  id: "context_size", name: "Context size", category: "model_config", type: "select", currentValue: "small",
  options: [
    { group: "standard", name: "Standard", options: [choice("small", "Small")] },
    { group: "long", name: "Long context", options: [{ ...choice("large", "Large"), description: "More context" }] },
  ],
}

test("ACP options preserve order, group labels and boolean types without copying adapter metadata", () => {
  const snapshot = nativeOptions([{ ...size, _meta: { private: "hidden" } }, compact])
  assert.deepEqual(snapshot.options.map(item => item.id), ["context_size", "compact"])
  assert.deepEqual(snapshot.options[0].options.map(item => item.group), ["Standard", "Long context"])
  assert.equal(snapshot.options[0].options[1].description, "More context")
  assert.equal(JSON.stringify(snapshot).includes("hidden"), false)
  assert.deepEqual(snapshot.options[1].options, [choice(false, "Off"), choice(true, "On")])
  assert.deepEqual(optionRequest("s", snapshot.options[1], false), { sessionId:"s", configId:"compact", type:"boolean", value:false })
  assert.equal(optionRequest("s", snapshot.options[1], "false"), undefined)
  assert.deepEqual(optionRequest("s", snapshot.options[0], "large"), { sessionId:"s", configId:"context_size", value:"large" })
  assert.equal(optionRequest("s", snapshot.options[0], "other"), undefined)
})

test("dedicated controls stay out of extra options, including either kind of speed", () => {
  const ids = ["model", "mode", "effort", "collaboration_mode", "custom_effort"]
  const { options, speed } = nativeOptions([...ids.map(id => ({ ...size, id })),
    { ...size, id:"agent", category:"mode" }, { ...size, id:"deep", category:"thought_level" },
    { ...compact, id:"fast-mode", category:"speed" }, compact], ["custom_effort"])
  assert.deepEqual(options.map(row => row.id), ["compact"])
  assert.deepEqual(optionRequest("s", speed, true), { sessionId:"s", configId:"fast-mode", type:"boolean", value:true })
  const tier = nativeOptions([{...size,id:"tier",category:"speed"}]).speed
  assert.equal(tier.options.length,2)
  assert.equal(optionRequest("s", tier, "small").type,undefined)
  const legacy = nativeOptions([{ id:"fast-mode", currentValue:"normal", options:[{value:"normal"},{value:"fast"}] }])
  assert.equal(legacy.speed.options[1].name,"fast")
  assert.equal(legacy.options.length,0)
})

test("omit protected, disabled, malformed and ambiguous controls", () => {
  for (const option of [
    null, { ...compact, id:"sandbox_mode" }, { ...compact, id:"approvalPolicy" },
    { ...compact, category:"permissions" }, { ...compact, id:"brave_mode" },
    { ...compact, description:"Skip confirmation prompts" }, { ...size, options:[choice("small","Full access")] },
    { ...compact, currentValue:"false" }, { ...compact, readOnly:true },
    { ...size, options:[] }, { ...size, options:[null] }, { ...size, options:[choice("small","S"), size.options[0]] },
    { ...size, type:"text" }, { ...size, options:[choice("small","S"), choice("small","M")] },
  ]) assert.equal(nativeOptions([option]).options.length, 0)
  assert.deepEqual(nativeOptions([size, size, compact]).options.map(item => item.id),["compact"])
})

function fixture(request) {
  const store = { sessionID:"one", ready:true, status:"running" }
  const harness = { id:"one", client:{request} }
  const warnings = []
  const learn = result => { store.nativeOptions = nativeOptions(result.configOptions).options }
  learn({ configOptions:[size,compact] })
  let owner = harness
  const set = nativeOptionSetter({ store, session:() => owner, learn,
    pending:id => { store.nativeOptionPending = id }, warn:message => warnings.push(message) })
  return { set, store, warnings, learn, replace:() => { owner = { ...harness } } }
}

test("only advertised values are written and complete replies replace dependent options", async () => {
  const calls = []
  const { set, store, warnings } = fixture(async (method,params) => {
    calls.push({ method,params })
    return { configOptions:[{ ...compact, currentValue:true }] }
  })
  assert.equal(await set("compact", false), true)
  assert.equal(await set("compact", "true"), false)
  assert.equal(await set("mode", "anything"), false)
  assert.equal(await set("compact", true, "stale"), false)
  assert.equal(await set("compact", true), true)
  assert.deepEqual(calls, [{ method:"session/set_config_option",
    params:{sessionId:"one",configId:"compact",value:true,type:"boolean"} }])
  assert.equal(store.nativeOptions.length, 1)
  assert.equal(await set("context_size", "large"), false)
  assert.equal(store.nativeOptionPending, undefined)
  assert.deepEqual(warnings,[])
})

test("rejections, absent confirmation and removed settings cannot become optimistic changes", async () => {
  for (const request of [async () => { throw Error("Rejected") }, async () => ({}), async () => ({configOptions:[]})]) {
    const {set,store,warnings} = fixture(request)
    assert.equal(await set("compact", true), false)
    assert.equal(store.nativeOptions.some(row => row.id==="compact" && row.currentValue),false)
    assert.equal(store.nativeOptionPending,undefined)
    assert.equal(warnings.length,1)
  }
})

test("a live notification can confirm a change while the RPC is still pending", async () => {
  const reply = Promise.withResolvers()
  const {set,store,learn,warnings} = fixture(() => reply.promise)
  const writing = set("context_size","large")
  assert.equal(store.nativeOptions[0].currentValue,"small")
  learn({configOptions:[{...size,currentValue:"large"}]})
  reply.resolve({})
  assert.equal(await writing,true)
  assert.equal(store.nativeOptions.length,1)
  assert.equal(store.nativeOptionPending,undefined)
  assert.deepEqual(warnings,[])
})

test("a stale write cannot reach another thread or complete over a new adapter's pending state", async () => {
  const deferred = Promise.withResolvers()
  const {set,store,warnings,replace} = fixture(() => deferred.promise)
  store.child="worker"
  assert.equal(await set("compact", true), false)
  store.child=undefined
  store.ready=false
  assert.equal(await set("compact", true), false)
  store.ready=true
  const writing = set("compact", true)
  assert.equal(store.nativeOptionPending,"compact")
  assert.equal(await set("context_size","large"),false)
  replace()
  store.nativeOptionPending="context_size"
  deferred.resolve({configOptions:[]})
  assert.equal(await writing,false)
  assert.equal(store.nativeOptionPending,"context_size")
  assert.equal(store.nativeOptions.length,2)
  assert.deepEqual(warnings,[])
})
