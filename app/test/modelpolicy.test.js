import test from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { buildSync } from "esbuild"
import { allowedProvider, checkDispatch, eligibleEndpoint, excludedClaudeRoute, excludedModel, routeExcluded } from "../src/context/modelpolicy.js"
import { currentClaudeModels, currentProviderModels, selectableModels, upgradeFavorites } from "../src/context/modelpicker.js"
import { customProviderId, fallbackModels, providerEndpoint } from "../src/context/customprovider.js"

test("route exclusions cover gateway prefixes, tagged local models, tuple selectors and provider endpoints", () => {
  for (const id of ["grok", "GroK4", "opencode/x-ai/standard", "acode/ollama/grok-4:latest",
    "dsh/[\"x.ai\",\"other\"]", "dsh/[\"\\u0078ai\",\"other\"]", "cursor-agent", "CursorAI",
    "grok-code-fast#high", "proxy/x%2Dai/model", "Cursor/Composer", "grok4fast"]) {
    assert.ok(excludedModel(id), id)
    assert.throws(() => checkDispatch({}, id), /excluded/)
  }
  for (const id of ["agrok", "grokking", "cursorial", "precursor", "xair", "Cursorless", "composer", "foxai"]) {
    assert.equal(excludedModel(id), false, id)
    assert.doesNotThrow(() => checkDispatch({}, id))
  }
  assert.equal(excludedModel({ id:"plain", description:"A movable cursor" }), false)
  assert.ok(excludedClaudeRoute({ ANTHROPIC_MODEL:"xai/model" }))
  assert.equal(excludedClaudeRoute({ ANTHROPIC_MODEL:"xai/model" }, { ANTHROPIC_MODEL:"other" }), false)
  assert.equal(excludedClaudeRoute({ SOME_OTHER_KEY:"xai" }), false)
  assert.equal(allowedProvider("other", {name:"xAI"}), false)
  for (const url of ["https://api.x.ai./v1", "https://api.cursor.sh", "https://gateway.test/xai/v1",
    "https://gateway.test/%63ursor/v1", "https://api.grok.com/v1"]) {
    assert.equal(eligibleEndpoint(url), false)
    assert.throws(() => providerEndpoint(url))
    assert.throws(() => customProviderId(url))
    assert.throws(() => checkDispatch({baseURL:url}, "other"))
  }
  const providers = { bridge:{ baseURL:"https://test.invalid/grok/v1" } }
  assert.ok(routeExcluded("opencode/bridge/opaque", providers))
  assert.ok(routeExcluded("acode/bridge/opaque", providers))
  assert.ok(routeExcluded("clanker/bridge/opaque", providers))
  assert.throws(() => fallbackModels("plain, x-ai/opaque"))
})

test("picker and favorite upgrades ignore excluded metadata before comparing release numbers", () => {
  const sources = [{id:"opencode",models:[
    { id:"gateway/gpt-9", label:"Cursor" }, { id:"gateway/gpt-6" }, { id:"xai/gpt-10" },
  ]}, { id:"other", name:"Cursor", models:[{id:"gpt-10"}] }]
  assert.deepEqual(currentProviderModels(sources), [{id:"opencode", models:[{id:"gateway/gpt-6"}]}])
  assert.deepEqual(selectableModels(["xai/name","other/name"],"opencode",{}),["other/name"])
  const ids = ["opencode/gateway/gpt-5","xai/gpt-7","acode/ollama/grok:latest"]
  const result = upgradeFavorites(ids, {"xai/gpt-7":["medium"]}, sources)
  assert.deepEqual(result.favorites, ["opencode/gateway/gpt-6"])
  assert.deepEqual(result.favoriteVariants,{})
  assert.equal(ids.length,3)
  const plain = { value:"claude-opus-5", displayName:"Opus 5" }
  assert.deepEqual(currentClaudeModels([plain, {value:"claude-opus-9",displayName:"Cursor"}]),[plain])
})

// Exercise the real discovery and dispatch boundaries in a fresh process.
// No current user configuration, login stores, binaries or network access.
test("ACP aliases, automatic metadata refresh, custom routes and streams reject excluded requests before fetch", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "clanker-policy-"))
  t.after(() => rmSync(dir, {recursive:true, force:true}))
  symlinkSync(fileURLToPath(new URL("../node_modules", import.meta.url)),path.join(dir,"node_modules"),"junction")
  buildSync({bundle:true,format:"esm",platform:"node",packages:"external",outfile:path.join(dir,"policy.mjs"),
    stdin:{resolveDir:fileURLToPath(new URL("../src/context/", import.meta.url)),contents:`
      export {config} from "./config"
      export {acpModels,harnessLaunch} from "./harnesses"
      export {modelDirectory,refreshProviders,modelRoutes,directProvider,providerEnv,routerEnv} from "./providers"
      export {streamProvider,proxyURL} from "./proxy"
      export {routeExcluded} from "./modelpolicy"
      export {modelVariants} from "./variants"
    `}})
  const result = spawnSync(process.execPath, ["--conditions=browser", "--input-type=module", "-e", `
    import assert from "node:assert/strict"
    const requests=[]
    globalThis.fetch=async url=>{
      requests.push(url)
      if(url==="https://models.dev/api.json")return Response.json({xai:{},opencode:{models:{plain:{},other:{name:"Grok"}}}})
      if(url==="https://mock.invalid/v1/models")return Response.json({data:[{id:"plain"},{id:"opaque",owned_by:"xAI"},{id:"cursor/abc"}]})
      return Response.json({})
    }
    const p=await import("./policy.mjs")
    const models=p.acpModels({configOptions:[{id:"model",currentValue:"opaque",options:[
      {group:"xai",name:"Backend",options:[{value:"opaque"}]}, {value:"safe",name:"Ordinary"}
    ]}]})
    assert.deepEqual(models.list,[{id:"safe",name:"Ordinary"}])
    const update=p.acpModels({configOptions:[{id:"model",currentValue:"opaque"}]},models)
    assert.ok(p.routeExcluded(update.current,{},update))
    assert.equal(p.acpModels({models:{availableModels:[{modelId:"unknown",name:"Cursor"}]}}).list.length,0)
    assert.throws(()=>p.harnessLaunch({id:"opencode"},null,"xai/grok"),/excluded/)
    Object.assign(p.config,{providersImported:true,providers:{
      mock:{name:"Custom",custom:true,baseURL:"https://mock.invalid",protocol:"chat"},
      hidden:{name:"Hidden",custom:true,baseURL:"https://api.x.ai"},
    }})
    const directory=await p.modelDirectory()
    assert.deepEqual(Object.keys(directory),["opencode"])
    assert.deepEqual(Object.keys(directory.opencode.models),["plain"])
    await p.refreshProviders({discover:false})
    assert.ok(requests.every(url=>!url.includes("x.ai")))
    assert.ok(p.routeExcluded("opencode/mock/opaque"))
    assert.deepEqual(p.modelRoutes("clanker").filter(r=>r.value.startsWith("clanker/mock/")).map(r=>r.value),["clanker/mock/plain"])
    requests.length=0
    assert.deepEqual(p.modelVariants("ollama/grok:latest"),[])
    for (const call of [
      ()=>p.directProvider("mock/grok"),
      ()=>p.directProvider("mock/opaque"),
      ()=>p.streamProvider({baseURL:"https://mock.invalid",model:"mock/opaque#high"},{model:"opaque"}),
      ()=>p.providerEnv("hidden/name"),
      ()=>p.routerEnv("thread","cursor/model"),
      ()=>p.streamProvider({baseURL:"https://mock.invalid",model:"mock/plain"},{model:"x-ai/model"}),
      ()=>p.proxyURL({baseURL:"https://api.cursor.sh",model:"other"})
    ]) await assert.rejects(call,/excluded/)
    assert.equal(requests.length,0)
  `], {encoding:"utf8",cwd:dir,timeout:12000,env:{HOME:dir,USERPROFILE:dir,XDG_CONFIG_HOME:dir,XDG_STATE_HOME:dir,
    XDG_CACHE_HOME:dir,XDG_DATA_HOME:dir,PATH:path.dirname(process.execPath),SystemRoot:process.env.SystemRoot}})
  assert.ifError(result.error)
  assert.equal(result.status,0,result.stderr)
})
