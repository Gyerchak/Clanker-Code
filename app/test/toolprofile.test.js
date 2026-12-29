import test from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync, readdirSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { inventoryRoot, localInventory, toolPrompt, toolkitSections, searchToolkit } from "../src/context/toolprofile.js"
import { preferenceSection, profileIntro, selectedSlugs } from "../src/context/profiletext.js"

function setup(t) {
  const temp = mkdtempSync(path.join(tmpdir(), "toolkit-"))
  t.after(() => rmSync(temp, { recursive: true, force: true }))
  const root = inventoryRoot(temp, {})
  mkdirSync(root, { recursive: true })
  const put = (name, value) => writeFileSync(path.join(root, name + ".md"), value)
  return { temp, root, put }
}

test("no catalog is required, oversized, empty and missing reports add no context", t => {
  const { root, put } = setup(t)
  assert.equal(localInventory(root), undefined)
  put("summary", "Partial")
  assert.equal(localInventory(root), undefined)
  put("index", "## Image\nFile")
  for (const text of ["", "a".repeat(421), "short\n\n" + "x".repeat(8192)]) {
    put("summary", text)
    assert.equal(localInventory(root), undefined)
  }
  assert.doesNotMatch(toolPrompt(), /Local snapshot|\.md/)
})

test("only the first paragraph is eligible for the model, with the index path", t => {
  const { root, put } = setup(t)
  put("summary", "One\r\nline\r\n\r\nPrivate detail")
  put("index", "## Images\nPrivate path")
  put("notes", "## Audio\nPrivate voice")
  const prompt = toolPrompt(localInventory(root))
  assert.match(prompt, /> One line\n/)
  assert.ok(prompt.includes(JSON.stringify(path.join(root, "index.md"))))
  assert.doesNotMatch(prompt, /Private/)
  put("summary", "Updated")
  assert.match(toolPrompt(localInventory(root)), /Updated/)
})

test("search covers long reports, user notes, multiple terms and stable selection indices", t => {
  const { root, put } = setup(t)
  put("summary", "Summary")
  put("index", "# Machine\nToday\n## Environments\n" + "x".repeat(4000) + "\n- Solver-GPU in VENV\n## Draw\nSVG")
  put("notes", "## Audio and speech\n- Local narration")
  const rows = toolkitSections(localInventory(root))
  const [hit] = searchToolkit(rows,"Venv SolVER")
  assert.equal(rows[Number(hit.value)].title,"Environments")
  assert.match(hit.description,/Solver-GPU/)
  assert.match(hit.match,/Solver-GPU/)
  assert.equal(searchToolkit(rows,"audio narration")[0].title,"Audio and speech")
  assert.equal(searchToolkit(rows,"absent").length,0)
  assert.equal(searchToolkit(rows,"").length,rows.length)
})

test("boxes can override the machine catalog, normal sessions stay within their configuration", t => {
  const {root, temp} = setup(t)
  const box = path.join(temp,"box")
  const env = { CLANKER_MAIN_CONFIG: path.join(temp,"config.json") }
  const own = inventoryRoot(box, env)
  assert.notEqual(own, root)
  env.CLANKER_BOX_DIR = box
  assert.equal(inventoryRoot(box,env),root)
  mkdirSync(own,{recursive:true})
  assert.equal(inventoryRoot(box,env),own)
})

test("alias duplicates preserve the first pick and quoted sections share one strength", () => {
  assert.deepEqual(selectedSlugs(["old","ink","new","ink"],{old:"new"}),["new","ink"])
  const mode={title:"Be aware",text:"Background only."}
  const a=preferenceSection({key:"preferences",heading:"Preferences"},"A",{},mode)
  const b=preferenceSection({key:"creativeStyle",heading:"Style"},"B",{},mode,true)
  assert.equal((a+b).split(mode.text).length,2)
  assert.match(b,/first selection leads/)
  assert.equal(preferenceSection({key:"preferences"},"A",{preferencesPaused:true},mode), undefined)
  assert.match(profileIntro(["workflow","knowledge"]),/evidence of success.*changing facts/)
  assert.doesNotMatch(profileIntro(["preferences"]),/evidence of success|reference notes/)
})

test("non-creative options keep unique names, complete picker summaries and real content", () => {
  const base = new URL("../agents/",import.meta.url)
  for(const name of readdirSync(base).filter(dir=>/^[1-9]-/.test(dir))) {
    const dir = new URL(name+"/",base)
    const keys = new Set()
    for(const file of readdirSync(dir).filter(file=>file.endsWith(".md"))) {
      const slug=file.replace(/^\d+-/,"").slice(0,-3)
      assert.ok(!keys.has(slug),slug)
      keys.add(slug)
      const raw=readFileSync(new URL(file,dir),"utf8").replaceAll("\r\n","\n")
      const match=raw.match(/^---\ntitle: (.+)\nsummary: (.+)\n(?:production: video\n)?---\n([\s\S]*)$/)
      assert.ok(match && match[2].length<=64 && match[3].trim(), file)
    }
  }
})
