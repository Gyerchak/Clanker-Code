import { test } from "node:test"
import assert from "node:assert/strict"
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { checkVersions } from "../src/context/dev-versions.js"

function fixture(t) {
  const home=mkdtempSync(join(tmpdir(),"clanker-versions-"))
  t.after(()=>rmSync(home,{recursive:true,force:true}))
  const root=join(home,"app"), dataDir=join(home,"data")
  const write=(path,data,mode=0o600)=>{
    mkdirSync(dirname(path),{recursive:true})
    writeFileSync(path,typeof data==="string"?data:JSON.stringify(data),{mode})
    return path
  }
  const module=(folder,name,version)=>write(join(folder,"node_modules",name,"package.json"),{name,version})
  const bin=join(home,"node_modules/@openai/codex/bin")
  write(join(bin,"codex"),"#!/bin/sh\ntouch "+join(home,"executed"),0o755)
  write(join(bin,"agy"),"fake",0o755)
  write(join(bin,"opencode"),"fake",0o755)
  module(home,"@openai/codex","1.2.9-rc.2")
  write(join(root,"package.json"),{name:"clanker-code",version:"1.2.10",dependencies:{
    "@opentui/core":"^0.8.4","solid-js":"^1.9.9","@modelcontextprotocol/sdk":"^1.32.0",
    "never-disclose":"secret-token",zod:"^3.0.0",
  }})
  module(root,"@opentui/core","0.8.5")
  module(root,"solid-js","1.9.9")
  module(root,"@modelcontextprotocol/sdk","1.32.1")
  module(root,"zod","3.0.0\nsecret-token")
  module(join(dataDir,"claude-sdk"),"@anthropic-ai/claude-agent-sdk","0.3.358")
  const reaCli=write(join(home,"custom","scripts/rea.mjs"),"throw Error()")
  write(join(home,"custom/package.json"),{name:"rea-agents",version:"7.2.0"})
  const windows=process.platform==="win32"
  const mediaPython=write(join(home,"media",windows?"Scripts/python.exe":"bin/python"),"fake",0o755)
  const site=join(home,"media",windows?"Lib":"lib/python3.13","site-packages")
  write(join(site,"rea_video/videomd.py"),"fixture")
  write(join(site,"rea_video-0.1.0.dist-info/METADATA"),
    "Name: rea-video\nVersion: 0.1.0\n")
  return {root,dataDir,home,env:{PATH:bin,NPM_TOKEN:"secret-token"},system:false,reaCli,mediaPython}
}
const indexed=rows=>Object.fromEntries(rows.map(r=>[r.id,r]))

test("offline mode reads only installed metadata and never executes commands",async t=>{
  const options=fixture(t)
  let calls=0
  const rows=await checkVersions({...options,network:false,fetchImpl:()=>{calls++}})
  const by=indexed(rows)
  assert.equal(calls,0)
  assert.equal(Object.keys(by).length,rows.length)
  assert.ok(rows.every(r=>!r.latest))
  for(const id of ["clanker","claude","claude-sdk","codex","codex-acp","copilot","opencode","dsh",
    "vibe","hermes","omp","antigravity","rea","rea-media","ffmpeg","blender","ollama"])assert.ok(by[id],id)
  assert.equal(by.codex.installed,"1.2.9-rc.2")
  assert.equal(by.codex.status,"offline")
  assert.equal(by.copilot.status,"missing")
  assert.equal(by.antigravity.status,"unknown")
  assert.equal(by["claude-sdk"].installed,"0.3.358")
  assert.equal(by.rea.installed,"7.2.0")
  assert.equal(by["rea-media"].installed,"0.1.0")
  assert.equal(by["rea-media"].status,"pinned")
  assert.equal(existsSync(join(options.home,"executed")),false)
  assert.doesNotMatch(JSON.stringify(rows),/clanker-versions-|secret-token|never-disclose/)
})

test("fixed registry targets, bounded concurrency, release ordering and compatibility ranges",async t=>{
  const requests=[]
  let active=0,peak=0
  const options=fixture(t)
  const fetchImpl=async(url,params)=>{
    requests.push({url,params})
    peak=Math.max(peak,++active)
    await new Promise(resolve=>setTimeout(resolve,2))
    active--
    if(url.includes("nodejs.org"))return Response.json([{version:"v30.0.0-alpha.1"},{version:"v29.2.1"}])
    if(url.includes("github.com"))return Response.json({tag_name:"v1.2.9"})
    if(url.includes("pypi.org"))return Response.json({info:{name:"mistral-vibe",version:"3.0.7"}})
    if(url.includes("run.app"))return Response.json({version:"1.2.3"})
    const name=decodeURIComponent(new URL(url).pathname.split("/")[1])
    const version={
      "@openai/codex":"1.2.9-rc.10","rea-agents":"7.3.0","@opentui/core":"0.9.1","solid-js":"2.0.1",
      "@modelcontextprotocol/sdk":"1.32.1","@anthropic-ai/claude-agent-sdk":"0.3.357",
    }[name]||"1.0.0"
    return Response.json({name,version})
  }
  const by=indexed(await checkVersions({...options,fetchImpl}))
  assert.ok(peak>1 && peak<=6)
  for(const {url,params} of requests){
    assert.match(url,/^https:\/\/(?:api\.github\.com|registry\.npmjs\.org|pypi\.org|nodejs\.org|antigravity-cli-auto-updater-974169037036\.us-central1\.run\.app)\//)
    assert.doesNotMatch(url,/secret-token|never-disclose|pypi\.org.*rea-video|clanker-versions-/)
    assert.equal(params.credentials,"omit")
    assert.equal(params.redirect,"error")
    assert.equal(params.body,undefined)
    assert.deepEqual(params.headers,{accept:"application/json"})
  }
  assert.equal(by.node.latest,"29.2.1")
  assert.equal(by.clanker.status,"ahead")
  assert.equal(by.codex.status,"available")
  assert.equal(by["claude-sdk"].status,"ahead")
  for(const id of ["rea","@opentui/core","solid-js"])assert.equal(by[id].status,"pinned")
  assert.equal(by["@modelcontextprotocol/sdk"].status,"current")
  assert.match(by.opencode.url,/anomalyco\/opencode/)
  assert.equal(by["rea-media"].status,"pinned")
  assert.equal(by["rea-media"].latest,"1.2.9")
  assert.equal(by.vibe.latest,"3.0.7")
  assert.equal(by.antigravity.latest,"1.2.3")
  assert.equal(by.antigravity.installed,"")
})

test("malformed metadata, failures and aborts never surface untrusted text",async t=>{
  const options=fixture(t)
  const rows=await checkVersions({...options,fetchImpl:async url=>{
    if(url.includes("codex"))return Response.json({name:"@openai/codex",version:"1.1.1\nsecret-token"})
    if(url.includes("github.com"))return new Response("secret-token",{status:429})
    if(url.includes("rea-agents"))return Response.json({name:"unrelated",version:"9.9.9"})
    if(url.includes("opentui"))return new Response(" ".repeat(1024*1024+1))
    throw Error("secret-token")
  }})
  assert.ok(rows.every(r=>!r.latest))
  assert.equal(indexed(rows).codex.status,"unknown")
  assert.doesNotMatch(JSON.stringify(rows),/secret-token/)
  const controller=new AbortController()
  let calls=0
  await assert.rejects(checkVersions({...options,signal:controller.signal,fetchImpl:async()=>{
    calls++
    controller.abort()
    throw controller.signal.reason
  }}),{name:"AbortError"})
  assert.equal(calls,1)
})

test("one timed out release feed does not prevent other checks",async t=>{
  const options=fixture(t)
  const rows=await checkVersions({...options,timeoutMs:10,fetchImpl:async(url,{signal})=>{
    if(url.includes("opentui"))return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>resolve(Response.json({name:"@opentui/core",version:"0.8.9"})),500)
      signal.addEventListener("abort",()=>{clearTimeout(timer);reject(signal.reason)},{once:true})
    })
    return Response.json({tag_name:"v1.2.10"})
  }})
  const by=indexed(rows)
  assert.equal(by["@opentui/core"].status,"unknown")
  assert.equal(by.clanker.status,"current")
})

test("the optional cache stores only successful releases and keeps local discovery live",async t=>{
  const cache=new Map(), calls=[]
  const options={...fixture(t),cache,fetchImpl:async url=>{
    calls.push(url)
    return Response.json(url.includes("Gyerchak/Clanker-Code") ? {tag_name:"v1.2.11"} : {})
  }}
  assert.equal(indexed(await checkVersions(options)).clanker.status,"available")
  assert.equal(cache.size,1)
  const [url,saved]=[...cache.entries()][0]
  assert.deepEqual(Object.keys(saved).sort(),["latest","time"])
  assert.equal(saved.latest,"1.2.11")
  writeFileSync(join(options.root,"package.json"),JSON.stringify({name:"clanker-code",version:"1.2.11"}))
  calls.length=0
  assert.equal(indexed(await checkVersions(options)).clanker.status,"current")
  assert.ok(calls.length>0 && !calls.includes(url))
  calls.length=0
  assert.equal(indexed(await checkVersions({...options,network:false})).clanker.latest,"")
  assert.equal(calls.length,0)
  saved.time-=3600000
  await checkVersions(options)
  assert.ok(calls.includes(url))
})
