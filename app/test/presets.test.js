import assert from "node:assert/strict"
import {test} from "node:test"
import {existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync} from "node:fs"
import {spawnSync} from "node:child_process"
import {tmpdir} from "node:os"
import {join} from "node:path"
import {fileURLToPath} from "node:url"
import {buildSync} from "esbuild"
import {freshProfileDefaults} from "../src/context/presetdefaults.js"
import {availableSetups, preferenceOverride, presetChanges, presetOption, presetReaSettings, restoreBuiltInRecords} from "../src/context/setupchoices.js"
import {legacyPreferenceHeader, legacyPreferenceRecovery} from "../src/context/builtinpreference-recovery.js"
import {inspectionReminders} from "../src/context/rea-policy.js"

test("fresh profiles omit optional guidance and automatic follow-ups", () => {
  const clean=freshProfileDefaults()
  for (const key of ["optionalGuidance","preferTools","installTools","downloads","memoryUse","memoryLearn","subagents",
    "chatByDefault","planning","autoModel","autoSetupsEnabled","autoModesEnabled","autoResume","autoLimitReset"]) assert.equal(clean[key],false,key)
  assert.equal(clean.rea.enabled,false)
  assert.equal(clean.reaAnimation.enabled,false)
  assert.equal(clean.fableFallback.enabled,false)
  assert.equal(clean.antiSlop.on,false)
})

test("presets alter only the chosen profile scope and effective REA follows it", () => {
  const original = {agentMix:{preferences:["previous"]},sessionAgentMix:{existing:{handwritten:"An existing draft"},other:{}},
    rea:{enabled:false,analysis:"api"},autoResume:true,preferTools:true,memoryUse:true}
  const scoped=presetChanges(original,"preset-coding","existing")
  assert.deepEqual(Object.keys(scoped),["sessionAgentMix"])
  assert.equal(scoped.sessionAgentMix.other,original.sessionAgentMix.other)
  assert.equal(scoped.sessionAgentMix.existing.liveMix.handwritten,"An existing draft")
  assert.equal(scoped.sessionAgentMix.existing.sidebar.antiSlop.level,"light")
  assert.equal(presetOption({...original,...scoped},"existing","optionalGuidance"),false)
  assert.deepEqual(presetReaSettings({...original,...scoped},"existing"),{analysis:"api",enabled:true})
  assert.equal(presetReaSettings({...original,...scoped},"other").enabled,false)
  const reminders=[{id:"rea",text:"Inspect this file"}]
  assert.deepEqual(inspectionReminders({...original,...scoped},reminders,undefined,"existing"),["Inspect this file"])
  assert.deepEqual(inspectionReminders({...original,...scoped},reminders,undefined,"other"),[])
  const planned=presetChanges(original,"preset-investigation")
  assert.deepEqual(Object.keys(planned),["agentMix"])
  assert.equal(presetReaSettings({...original,...planned},"initializing").enabled,true)
  assert.equal(presetReaSettings({...original,...planned},"other").enabled,false)
  assert.equal(presetReaSettings({...original,...presetChanges(original,"preset-clean","existing")},"existing").enabled,false)
  assert.equal(presetChanges(original,"build"),undefined)
})

test("restore unhides built-ins while restoreall also clears edits and preserves personal records", () => {
  const custom={id:"my-setup",name:"Mine",mix:{handwritten:"Personal"}}
  const settings={agentSetups:[custom],builtInSetups:{"preset-coding":{hidden:true,edits:{name:"Edited"}},build:{edits:{name:"Build edit"}},
    unrelated:{hidden:true,edits:{name:"Unrelated"}}},builtInPreferences:{"delivery-quality":{hidden:true,body:"Edited preference"},unrelated:{body:"Personal"}}}
  assert.equal(availableSetups(settings).some(row=>row.id==="preset-coding"),false)
  const recovered={...settings,...restoreBuiltInRecords(settings,false,["delivery-quality"]).patch}
  assert.equal(availableSetups(recovered).find(row=>row.id==="preset-coding").name,"Edited")
  assert.deepEqual(recovered.builtInPreferences["delivery-quality"],{body:"Edited preference"})
  const originals={...settings,...restoreBuiltInRecords(settings,true,["delivery-quality"]).patch}
  assert.equal(availableSetups(originals).find(row=>row.id==="preset-coding").name,"Coding")
  assert.equal(availableSetups(originals).find(row=>row.id===custom.id),custom)
  assert.equal(originals.builtInSetups.unrelated.hidden,true)
  assert.equal(originals.builtInPreferences.unrelated.body,"Personal")
  const preference={slug:"delivery-quality",bundled:true,body:"Original"}
  assert.equal(preferenceOverride(settings,preference),undefined)
  assert.equal(preferenceOverride(settings,preference,true).body,"Edited preference")
  assert.equal(preferenceOverride(settings,{...preference,bundled:false}).body,"Original")
})

test("restoreall moves only verified legacy preference copies into recoverable storage", t=>{
  const folder=mkdtempSync(join(tmpdir(),"preset-recovery-"))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  const source=join(folder,"agents","8-preferences")
  const backup=join(folder,"recovery")
  mkdirSync(source,{recursive:true})
  mkdirSync(backup)
  const edited={filename:"07-delivery-quality.md",title:"Quality",summary:"Check the delivery"}
  const manual={filename:"11-reproducible-work.md",title:"Reproducible",summary:"Run useful checks"}
  const linked={filename:"00-language-order.md",title:"Language",summary:"Choose the project language"}
  const contents=legacyPreferenceHeader(edited)+"\n\nEdited content\n"
  writeFileSync(join(source,edited.filename),contents)
  writeFileSync(join(source,manual.filename),"---\ntitle: My note\n---\n\nPersonal\n")
  writeFileSync(join(source,"extra.md"),"Personal extra")
  symlinkSync(join(source,"extra.md"),join(source,linked.filename))
  const plan=legacyPreferenceRecovery(folder,[edited,manual,linked])
  assert.equal(plan.count,1)
  assert.equal(plan.skipped,2)
  const undo=plan.recover(backup)
  assert.equal(existsSync(join(source,edited.filename)),false)
  assert.equal(readFileSync(join(backup,"preferences",edited.filename),"utf8"),contents)
  assert.match(readFileSync(join(source,manual.filename),"utf8"),/My note/)
  assert.equal(readFileSync(join(source,linked.filename),"utf8"),"Personal extra")
  undo()
  assert.equal(readFileSync(join(source,edited.filename),"utf8"),contents)
})

test("first-use defaults leave installed profiles alone and catalog changes back up current disk values", t=>{
  const root=mkdtempSync(join(tmpdir(),"preset-config-"))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  symlinkSync(fileURLToPath(new URL("../node_modules",import.meta.url)),join(root,"node_modules"))
  buildSync({bundle:true,format:"esm",platform:"node",packages:"external",outfile:join(root,"config.mjs"),
    stdin:{resolveDir:fileURLToPath(new URL("../src/context/",import.meta.url)),
      contents:'export {config,configDir,updateProfileSettings} from "./config";'}})
  const check=(name,body)=>{
    const scratch=join(root,name)
    mkdirSync(scratch)
    const result=spawnSync(process.execPath,["--conditions=browser","--input-type=module","-e",body],{
      cwd:root,encoding:"utf8",timeout:10000,env:{...process.env,XDG_CONFIG_HOME:scratch,XDG_DATA_HOME:scratch,
        XDG_STATE_HOME:scratch,XDG_CACHE_HOME:scratch},
    })
    assert.ifError(result.error)
    assert.equal(result.status,0,result.stderr)
  }
  check("fresh",`
    import assert from "node:assert/strict"
    const {config}=await import("./config.mjs")
    assert.equal(config.optionalGuidance,false)
    assert.equal(config.chatByDefault,false)
  `)
  check("installed",`
    import assert from "node:assert/strict"
    import {mkdirSync,writeFileSync,readFileSync} from "node:fs"
    import {join} from "node:path"
    const dir=join(process.env.XDG_CONFIG_HOME,"clanker-code")
    const file=join(dir,"config.json")
    mkdirSync(dir)
    writeFileSync(file,JSON.stringify({chatByDefault:true,custom:"before",agentMix:{preferences:["old"]},providers:{privateFixture:true}}))
    const {config,updateProfileSettings}=await import("./config.mjs")
    assert.equal(config.optionalGuidance,undefined)
    assert.equal(config.chatByDefault,true)
    const manual=JSON.parse(readFileSync(file,"utf8"))
    manual.custom="changed on disk"
    manual.agentMix={preferences:["manual edit"]}
    writeFileSync(file,JSON.stringify(manual))
    const backup=updateProfileSettings("preset",settings=>{
      assert.equal(settings.custom,"changed on disk")
      return {patch:{agentMix:{preferences:["new"]}}}
    })
    const receipt=JSON.parse(readFileSync(join(backup,"settings.json"),"utf8"))
    assert.deepEqual(receipt.settings,{agentMix:{preferences:["manual edit"]}})
    const stored=JSON.parse(readFileSync(file,"utf8"))
    assert.deepEqual(stored.providers,{privateFixture:true})
    assert.equal(stored.chatByDefault,true)
    assert.equal(stored.custom,"changed on disk")
    assert.deepEqual(stored.agentMix,{preferences:["new"]})
    writeFileSync(file,"manual invalid contents")
    assert.throws(()=>updateProfileSettings("preset",()=>({patch:{agentMix:{}}})))
    assert.equal(readFileSync(file,"utf8"),"manual invalid contents")
  `)
})

test("GameDev and VideoCreator isolate the selected profile and preserve global choices",()=>{
  const config={agentMix:{preferences:["previous"]},sessionAgentMix:{one:{},other:{role:["researcher"]}},
    autoAllow:false,rea:{enabled:false},memoryLearn:false,patchHistory:false}
  const before=structuredClone(config)
  for(const id of ["gamedev","video"]){
    const patch=presetChanges(config,id,"one")
    assert.deepEqual(Object.keys(patch),["sessionAgentMix"])
    assert.equal(patch.sessionAgentMix.other,config.sessionAgentMix.other)
    const mix=patch.sessionAgentMix.one
    assert.equal(mix.setupId,id)
    assert.equal(mix.presetRuntime,undefined)
    assert.equal(mix.sidebar.patchHistory,true)
    assert.equal(mix.sidebar.antiSlop.level,id==="video"?"strict":"balanced")
    assert.equal(mix.sidebar.antiSlop.enabled.length,6)
    if(id==="gamedev"){
      assert.deepEqual(mix.preferences,["language-order"])
      assert.deepEqual(mix.toolWorkflows,["rea","likeness","assets","animation","detail","research","patch-history"])
      assert.equal(mix.creative.enabled,false)
      assert.equal(mix.creative.video,true)
    }
    mix.creative.generation.image.allowed.length=0
    const defaults=presetChanges(config,id)
    assert.deepEqual(Object.keys(defaults),["agentMix"])
    assert.equal(defaults.agentMix.creative.generation.image.allowed.length,5)
    assert.equal(presetChanges({builtInSetups:{[id]:{hidden:true}}},id),undefined)
  }
  assert.deepEqual(config,before)
})
