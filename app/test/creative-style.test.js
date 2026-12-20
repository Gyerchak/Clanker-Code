import test from "node:test"
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { indexStyles } from "../src/context/stylecatalog.js"
import { preferenceSection } from "../src/context/profiletext.js"

const styles = { key: "creativeStyle", heading: "CreativieStyle" }
const technical = { key: "preferences", heading: "Preferences" }
const mode = { title: "When best", text: "Follow a preference when it is the best fit for the task." }

test("creative profiles honor preference strength and keep all selected text quoted", () => {
  const section = preferenceSection(styles, "### Second\n\nOne\n### First\n\nTwo", {}, mode)
  assert.ok(section.startsWith("## CreativieStyle · When best\n\n" + mode.text))
  assert.ok(section.includes("the first selection leads"))
  assert.ok(section.endsWith("> ### Second\n> \n> One\n> ### First\n> \n> Two"))
  assert.doesNotMatch(preferenceSection(technical, "Language order", {}, mode), /first selection leads/)
})

test("empty or paused preferences do not contribute instructions", () => {
  for (const layer of [styles, technical]) {
    assert.equal(preferenceSection(layer, "Test", { preferencesPaused: true }, mode), undefined)
    assert.equal(preferenceSection(layer, "", {}, mode), undefined)
  }
})

test("the style library has distinct choices, with preview-only notes outside the picker", () => {
  const dir = new URL("../agents/10-creative-style/", import.meta.url)
  const files = readdirSync(dir).filter(name => name.endsWith(".md"))
  const names = new Set()
  for (const file of files) {
    const text = readFileSync(new URL(file, dir), "utf8")
    const meta = text.match(/^---\ntitle: (.+)\nsummary: (.{1,64})\n(?:category: (.+)\n)?---\n/)
    assert.ok(meta, file)
    names.add(meta[1])
    assert.doesNotMatch(text, /instagram\.com|Combining styles/)
  }
  assert.ok(names.size >= 290)
  assert.equal(names.size, files.length)
  assert.match(readFileSync(new URL("references/examples.md", dir), "utf8"), /Combining styles/)
})

const folder = new URL("../agents/10-creative-style/", import.meta.url)
const items = readdirSync(folder).filter(file => file.endsWith(".md")).map(file => {
  const text = readFileSync(new URL(file, folder), "utf8")
  const slug = file.replace(/^\d+-/, "").slice(0, -3)
  const field = name => text.match(new RegExp("^" + name + ": (.+)$", "m"))?.[1]
  return { slug, title: field("title"), category: field("category"), summary: field("summary") }
})
const library = indexStyles(items)

test("style families cover the catalog without duplicate slugs or empty categories", () => {
  assert.equal(library.bySlug.size, items.length)
  const groups = library.rows("", [])
  assert.equal(groups.reduce((sum, group) => sum + group.count, 0), items.length)
  for (const { family, count } of groups) {
    assert.ok(count > 0)
    assert.equal(library.rows("", [], family).length, count)
  }
  assert.ok(library.rows("", [], "Runeterra").length >= 13)
  assert.ok(library.rows("", [], "My Little Pony").length >= 17)
  assert.ok(library.rows("", [], "Star Stable Online").length >= 9)
  assert.ok(library.rows("", [], "Transformers").length >= 20)
  for (const item of library.rows("", [], "lucamaxxim")) assert.match(item.title, /^lucamaxxim-/)
})

test("search crosses families and ignores punctuation, diacritics and common alternate spellings", () => {
  for (const term of ["Beksinski","Suur Toll","Pokemon","MLP G3","SSO gen 1.5","kasae teto","jojos bizzare",
    "League of Legends Zaun","tarrot","lucamaxiim","Sinbad","samruai jack","Avatar seven heavens","Star Wars Clone Wars season 7"])
    assert.ok(library.rows(term, [], "Realism").length, term)
  assert.equal(library.rows("Teen Titans", [])[0].title, "Teen Titans")
  assert.equal(library.rows("zznonexistent", []).length, 0)
})

test("only saved choices appear above the directory and stay in prompt order", () => {
  const picks = ["lucamaxxim-surreal-cinema", "hyperrealism"]
  const rows = library.rows("", picks)
  assert.deepEqual(rows.slice(0, 2).map(row => row.slug), picks)
  assert.ok(rows[2].family)
  assert.equal(library.rows("", [picks[0]])[0].title, "lucamaxxim-Surreal cinema")
})

test("faction searches distinguish Heroes III and V even when towns share names", () => {
  const versions = [
    ["Heroes III", "HoMM3", ["Castle", "Rampart", "Tower", "Inferno", "Necropolis", "Dungeon", "Stronghold", "Fortress", "Conflux"]],
    ["Heroes V", "HoMM5", ["Haven", "Sylvan", "Academy", "Dungeon", "Necropolis", "Inferno", "Fortress", "Stronghold"]],
  ]
  for (const [family, alias, towns] of versions) {
    for (const town of towns) {
      const expected = family + " · " + town
      for (const query of [family, alias, "Heroes of Might and Magic " + alias.at(-1)]) {
        const matches = library.rows(query + " " + town, [])
        assert.equal(matches[0]?.title, expected, query + " " + town)
        assert.ok(matches.every(m => m.category === family))
      }
    }
  }
  assert.deepEqual(library.rows("HotA", []).map(m => m.title.split(" · ")[1]).sort(), ["Bulwark", "Cove", "Factory"])
})

test("game styles can be found by title, abbreviation and alternate spellings", () => {
  const titles = [
    "Witcher", "Cyberpunk 2077", "Cyberpunk Netflix series", "Gothic 2", "Total War Atilla", "Mount and Blade Bannerlord",
    "Minecraft", "SMITE", "SMITE 2", "GTA 6", "Genshin Impact", "Roblox", "ME2", "Mass Effect 3", "Fallout NV",
    "Red Ded Redemption", "RDR2", "Warcraft 3", "Dota2", "Stardew Walley", "LEGO", "Overwatch", "Team Fortres2",
    "Doki Doki Literature Club!", "Needy Streamer Overload", "Yandere", "Battlefield 1 animations", "World of Warcraft",
    "Ratchet and Clank", "Marvel Rivals", "Fortnite", "Need for Speed Carbon", "TF2", "DDLC", "NFS Carbon", "WoW",
  ]
  for (const title of titles) assert.ok(library.rows(title, []).length, title)
  assert.equal(library.rows("LOTR", []).length, library.rows("", [], "Middle-earth").length)
  assert.ok(library.rows("", [], "Middle-earth").length >= 14)
  assert.ok(library.rows("", [], "Fallout").length >= 10)
  assert.match(library.rows("SMITE 2", [])[0].title, /^SMITE 2 /)
  assert.match(library.rows("Cyberpunk Netflix", [])[0].title, /Edgerunners/)
  assert.match(library.rows("GTA6", [])[0].title, /Grand Theft Auto VI/)
})

test("the three game camera styles are searchable across families", () => {
  for (const [query, slug, category] of [
    ["Metin2", "metin2-martial-fantasy", "Role-playing games"],
    ["Metin 2", "metin2-martial-fantasy", "Role-playing games"],
    ["Terraria", "terraria-underground-cutaway", "Sandbox games"],
    ["Margonem", "margonem-pixel-fantasy", "Role-playing games"],
  ]) {
    const match = library.rows(query, [], "Realism")[0]
    assert.equal(match?.slug, slug, query)
    assert.equal(match.category, category)
  }
})
