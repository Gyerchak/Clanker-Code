import test from "node:test"
import assert from "node:assert/strict"
import {spawnSync} from "node:child_process"
import {mkdirSync,mkdtempSync,readdirSync,rmSync,writeFileSync} from "node:fs"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {fileURLToPath} from "node:url"
import {checkRenderers} from "../tools/studio/render-check.mjs"

const cli=fileURLToPath(new URL("../tools/studio/render-check.mjs",import.meta.url))
const find=(report,id)=>report.checks.find(check=>check.id===id)

function fixture(t) {
  const cwd=mkdtempSync(join(tmpdir(),"render check "))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const scratch=join(cwd,"scratch"), bin=join(cwd,"bin")
  mkdirSync(scratch)
  mkdirSync(bin)
  const env={...process.env,PATH:bin,HOME:cwd,CLANKER_BOX_SCRATCH:scratch,TMPDIR:scratch}
  const fake=(name,body)=>writeFileSync(join(bin,name),"#!/bin/sh\n"+body+"\n",{mode:0o700})
  return {cwd,scratch,env,fake}
}

test("render-check returns JSON with remediation when tools are missing",t=>{
  const {cwd,scratch,env}=fixture(t)
  const result=spawnSync(process.execPath,[cli,"--json"],{cwd,env,encoding:"utf8"})
  assert.equal(result.status,1)
  const report=JSON.parse(result.stdout)
  assert.equal(report.ok,false)
  for(const id of ["blender","ffmpeg","ffprobe","compiler","glslc","spirv-val","vulkaninfo"]) {
    assert.equal(find(report,id).status,"missing")
    assert.ok(find(report,id).hint)
  }
  assert.equal(find(report,"vulkan").status,process.platform==="linux"?"skipped":"unsupported")
  assert.deepEqual(readdirSync(scratch),[])
})

test("render-check distinguishes devices, unsupported Blender and a missing encoder",
  {skip:process.platform==="win32"},async t=>{
    const {scratch,env,fake}=fixture(t)
    fake("blender","echo Blender 3.6.1")
    fake("ffmpeg","echo Unknown encoder libx264 >&2; exit 1")
    fake("ffprobe","echo ffprobe version 8")
    fake("vulkaninfo",`echo 'GPU0:
  deviceType = PHYSICAL_DEVICE_TYPE_CPU
  deviceName = llvmpipe
  driverName = Mesa
  driverVersion = 1.0
GPU1:
  deviceType = PHYSICAL_DEVICE_TYPE_INTEGRATED_GPU
  deviceName = Integrated Graphics'`)
    const report=await checkRenderers({env})
    assert.equal(report.ok,false)
    assert.match(find(report,"blender").detail,/4\.2/)
    assert.equal(find(report,"ffmpeg").status,"failed")
    assert.match(find(report,"ffmpeg").detail,/libx264/)
    assert.equal(find(report,"ffprobe").status,"ok")
    assert.deepEqual(report.devices.map(d=>d.type),["software","hardware"])
    assert.equal(report.devices[0].driver,"Mesa")
    assert.equal(report.devices[0].version,"1.0")
    assert.deepEqual(readdirSync(scratch),[])
  })

test("render-check times out a stalled tool and removes temporary files",
  {skip:process.platform==="win32",timeout:5000},async t=>{
    const {scratch,env,fake}=fixture(t)
    fake("blender","/bin/sleep 30")
    const report=await checkRenderers({env,timeoutMs:100})
    assert.match(find(report,"blender").detail,/timed out/)
    assert.deepEqual(readdirSync(scratch),[])
  })

test("render-check exercises installed Blender, H.264 and Vulkan",
  {skip:(process.env.CLANKER_RENDER_CHECK_TEST ?? process.env.ACODE_RENDER_CHECK_TEST)!=="1"},async t=>{
    const {scratch,env}=fixture(t)
    const report=await checkRenderers({env:{...env,PATH:process.env.PATH}})
    assert.ok(report.ok,JSON.stringify(report))
    assert.match(find(report,"vulkan").detail,/verified two frames/)
    assert.deepEqual(readdirSync(scratch),[])
  })
