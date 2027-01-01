import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { runInNewContext } from "node:vm"
import { transform } from "esbuild"
import * as policy from "../src/context/rea-policy.js"
import * as formats from "../tools/rea/formats.js"

test("download fallback defaults on independently of inspection and respects web access", () => {
  for (const settings of [undefined, {}, { enabled:false }, { enabled:true }, { downloadFallback:null },
    { enabled:false, downloadFallback:true }]) {
    assert.equal(policy.downloadFallback(settings), true)
    assert.match(policy.downloadGuidance(settings), /download/i)
    assert.equal(policy.downloadGuidance(settings, true), policy.downloadGuidance(settings))
    assert.ok(!policy.downloadGuidance(settings, false))
  }
  for (const enabled of [false, true]) {
    const off = { enabled, downloadFallback:false }
    assert.equal(policy.downloadFallback(off), false)
    assert.ok(!policy.downloadGuidance(off))
    assert.ok(!policy.downloadGuidance(off, true))
    assert.equal(policy.reaInstructions(off), policy.reaInstructions({ enabled }))
  }
  assert.equal(policy.reaInstructions({ enabled:false, downloadFallback:true }), undefined)
  assert.doesNotMatch(policy.reaInstructions({ enabled:true, downloadFallback:false }), /Download fallback|official cross-posts|unofficial mirror/i)
})

test("fallback guidance limits escalation and requires verifiable downloads", () => {
  const text = policy.downloadGuidance().replace(/\s+/g, " ")
  assert.match(text, /(?:official|trusted|safe).{0,80}(?:cross.post|alternative|source|mirror|site).{0,70}(?:before|first)/i)
  assert.match(text, /(?:one|single) (?:concise|brief|short|compact) (?:result|answer|response|reply|message)/i)
  assert.match(text, /(?:permission|approval|consent).{0,30}(?:granted|saved|given)|(?:saved|existing|prior) (?:exemption|approval|permission|consent)/i)
  assert.match(text, /(?:avoid|never|do not|don.t|without).{0,90}(?:ask\w* again|re-?ask|repeat\w* (?:requests|questions))/i)
  assert.match(text, /(?:respect|honor|keep|avoid|skip).{0,40}(?:excluded|blocked|forbidden) (?:hosts?|domains?|sites?)/i)
  assert.match(text, /(?:ask|approval|permission|consent).{0,40}before.{0,40}(?:unofficial|third.party)/i)
  assert.match(text, /(?:verif|check|validat).{0,80}(?:creator|author|title|identity)/i)
  assert.match(text, /(?:duration|length|runtime)/i)
  assert.match(text, /(?:decoded? streams?|frames?|playback)/i)
})

// Render the real dialog and dispatch its callback without mounting the installation probe.
async function reaDialog() {
  const config = { rea:{ enabled:false, analysis:"api" } }
  const saved = [], refreshed = []
  let dialog
  const reloaded = []
  const all = ["one","two"].map(id => ({
    store:{sessionID:id,cwd:"."}, refreshProfile:()=>refreshed.push(id), reloadMcp:()=>reloaded.push(id)
  }))
  const tab = all[0]
  const mocks = {
    "../context/rea-policy.js":policy,
    "../../tools/rea/formats.js":formats,
    "../context/patch-history":{patchHistoryControl:()=>({on:false})},
    "../context/access.js":{ accessFor:store => store.access },
    "../context/config":{ config, configRevision() {}, saveConfig:() => saved.push({ ...config.rea }) },
    "../context/tabs":{
      active:() => tab,
      tabs:() => all,
    },
    "../context/setupchoices.js":{ presetReaSettings:(c,id) => c.sessionAgentMix?.[id]?.presetRuntime ?? c.rea, presetOption:() => undefined },
    "../context/setup-tools":{ setupOption:() => [] },
    "../../tools/rea/index.js":{ reaCapabilities:formats.reaCapabilities },
    "solid-js":{ createSignal:value => [() => value, next => { value = next }], onMount() {} },
    "../ui/dialog":{ dialog:{ replace:render => { dialog = render() } }, DialogSelect:props => props },
  }
  const source = await readFile(new URL("../src/component/rea.jsx", import.meta.url), "utf8")
  const { code } = await transform(source, { loader:"jsx", format:"cjs", jsxFactory:"h" })
  const module = { exports:{} }
  runInNewContext(code, { module, require:id => mocks[id] ?? {}, h:(component, props) => component(props) })
  const { openRea, registerRea } = module.exports
  const prompts = new Map(), tools = []
  registerRea({ lifecycle:{ onDispose() {} } }, id => tools.push(id), (id, part) => prompts.set(id, part))
  assert.deepEqual(tools, [])
  assert.ok(prompts.has("rea"))
  const extra = [...prompts].filter(([id]) => id !== "rea")
  assert.equal(extra.length, 1)
  return { config, saved, refreshed, reloaded, guidance:extra[0][1], open() { openRea(); return dialog } }
}

test("/rea toggles a separate guidance prompt, saves and refreshes both profiles", async () => {
  const { open, saved, refreshed, reloaded, guidance } = await reaDialog()
  const access = { web:true, downloads:true }
  const context = { session:{ store:{ sessionID:"one", access } }, reaAvailable:false }
  assert.equal(guidance(context), policy.downloadGuidance({ enabled:false }))
  for (const permission of ["web","downloads"]) {
    access[permission] = false
    assert.ok(!guidance(context), permission)
    access[permission] = true
  }
  for (const enabled of [false, true]) {
    const dialog = open()
    const choice = dialog.options.find(item => item.value === "downloadFallback")
    assert.equal(choice?.title, "Download fallback")
    assert.equal(choice.footer, enabled ? "off" : "on")
    await dialog.onSelect(choice)
    assert.deepEqual(saved.splice(0), [{ enabled:false, analysis:"api", downloadFallback:enabled }])
    assert.deepEqual(refreshed.splice(0), ["one","two"])
    assert.deepEqual(reloaded, [])
    assert.equal(Boolean(guidance(context)), enabled)
  }
})

test("/rea reconnects only tabs whose effective MCP selection changed", async () => {
  const {config,open,reloaded} = await reaDialog()
  config.rea.enabled = true
  config.sessionAgentMix = {two:{presetRuntime:{rea:true}}}
  const menu = open()
  await menu.onSelect(menu.options.find(row => row.value === "enabled"))
  assert.equal(config.rea.enabled,false)
  assert.deepEqual(reloaded,["one"])
})
