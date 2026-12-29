import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"

test("resets stay in the selected profile, app or private box, including from shared mode", async t => {
  const root = mkdtempSync(join(tmpdir(),"clanker-prebuild-"))
  t.after(() => rmSync(root,{recursive:true,force:true}))
  await build({
    bundle:true, format:"esm", platform:"node", outfile:join(root,"reset.mjs"),
    stdin:{resolveDir:fileURLToPath(new URL("../src/context/",import.meta.url)),contents:`
      export {config,restoreSettings,flushConfig} from "./config"
      export {resetCurrentSettings} from "./box"
    `},
    plugins:[{name:"no-app", setup(builder) {
      builder.onResolve({filter:/^\.\/app$/},()=>({path:"app",namespace:"fixture"}))
      builder.onLoad({filter:/.*/,namespace:"fixture"},()=>({contents:"export function exit(){throw Error('unexpected restart')}"}))
    }}],
  })
  for (const mode of ["session","options","factory","shared","shared-options","shared-new","shared-new-options","own","linked","broken","blocked"]) {
    const home = join(root,mode)
    const cfg = join(home,"config")
    const box = join(home,"box")
    const inBox = !["session","options","factory"].includes(mode)
    const result = spawnSync(process.execPath,["--input-type=module","-e",`
      import assert from "node:assert/strict"
      import {existsSync,mkdirSync,readFileSync,symlinkSync,writeFileSync} from "node:fs"
      import {dirname,join} from "node:path"
      const {HOME:home,CLANKER_MAIN_CONFIG:main,MODE:mode}=process.env
      const own = join(home,"box","cfg","clanker-code","config.json")
      const marker = join(home,"box","cfg","own-settings")
      const read = file=>JSON.parse(readFileSync(file,"utf8"))
      const write = (file,data)=>{ mkdirSync(dirname(file),{recursive:true}); writeFileSync(file,JSON.stringify(data)) }
      const state = {tabs:["one"],sessionDrafts:{one:"pending"},providers:{existing:true},promptHistory:["earlier"],
        sessionAgentMix:{one:{setupId:"preset-coding"},other:{handwritten:"keep"}}}
      const original = {...state,theme:"night",agentMix:{setupId:"preset-investigation"},autoResume:true,stopAfter:{tabs:{one:10}}}
      write(main,original)
      const privateSettings = {...original,theme:"private"}
      if (mode==="linked") {
        mkdirSync(dirname(marker),{recursive:true})
        symlinkSync(dirname(main),dirname(own),"dir")
      } else if (!mode.startsWith("shared-new")) write(own,privateSettings)
      if (mode==="own") write(marker,true)
      if (mode==="broken") writeFileSync(own,"invalid")
      if (mode==="blocked") write(join(dirname(own),"saved-settings"),"blocked")
      const {config,resetCurrentSettings,restoreSettings,flushConfig}=await import("./reset.mjs")
      const inBox = !!process.env.CLANKER_BOX_DIR
      const target = inBox ? own : main
      if (["linked","broken","blocked"].includes(mode)) {
        const before = readFileSync(target,"utf8")
        assert.throws(()=>resetCurrentSettings({factory:true}))
        assert.equal(readFileSync(target,"utf8"),before)
        assert.equal(existsSync(marker),false)
      } else {
        const factory = mode!=="session" && !mode.endsWith("options")
        const backup = resetCurrentSettings({factory,sessionId:mode==="session"?"one":undefined})
        assert.equal(dirname(backup),join(dirname(target),"saved-settings"))
        const saved = read(backup)
        const after = read(target)
        if (mode==="session") {
          assert.deepEqual(after,{...original,sessionAgentMix:{...original.sessionAgentMix,one:{}}})
          restoreSettings(backup)
          flushConfig()
          assert.deepEqual(read(main),original)
        } else {
          assert.equal(after.autoResume,false)
          assert.equal(after.chatByDefault,false)
          assert.equal(after.agentMix,undefined)
          assert.equal(after.theme,factory ? undefined : mode==="shared-options" ? "private" : "night")
          if (!mode.startsWith("shared-new")) {
            assert.equal(saved.settings.theme,inBox ? "private" : "night")
            for (const key of Object.keys(state)) assert.deepEqual(after[key],state[key])
            assert.deepEqual(after.stopAfter.tabs,original.stopAfter.tabs)
          } else {
            assert.equal(after.sessionDrafts,undefined)
            assert.equal(after.sessionAgentMix,undefined)
            assert.equal(after.promptHistory,undefined)
          }
          assert.deepEqual(after.providers,state.providers)
          assert.equal(saved.settings.providers,undefined)
          if (inBox) assert.equal(existsSync(marker),true)
          else {
            restoreSettings(backup)
            flushConfig()
            assert.deepEqual(read(main),original)
          }
        }
      }
      if (inBox) assert.deepEqual(read(main),original)
      else assert.deepEqual(read(own),privateSettings)
    `],{cwd:root,encoding:"utf8",timeout:10000,env:{
      MODE:mode,HOME:home,XDG_CONFIG_HOME:mode==="own"?join(box,"cfg"):cfg,XDG_STATE_HOME:join(home,"state"),
      XDG_DATA_HOME:join(home,"data"),XDG_CACHE_HOME:join(home,"cache"),CLANKER_MAIN_CONFIG:join(cfg,"clanker-code","config.json"),
      CLANKER_BOX_DIR:inBox?box:"",
    }})
    assert.ifError(result.error)
    assert.equal(result.status,0,mode+" "+result.stderr)
  }
})
