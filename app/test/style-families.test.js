import test from "node:test"
import assert from "node:assert/strict"
import {join} from "node:path"
import {toolRoot} from "../tools/catalog.mjs"
import {styles} from "../tools/studio/direction.mjs"
import {indexStyles} from "../src/context/stylecatalog.js"

const library = indexStyles(styles(join(toolRoot, "test-fixture")))

test("material, period and popular styles can be found outside their families", () => {
  for (const [family, terms] of [
    ["Goth", ["Trad goth", "Romantic goth", "Cybergoth", "Gothic Lolita", "Deathrock"]],
    ["Architecture", ["Gothic architecture", "Flamboyant Gothic", "Romanesque"]],
    ["Art history", ["Early Renaissance", "Northern Renaissance", "Ukiyo-e"]],
    ["Historical animation", ["Pinscreen", "Paint on glass", "Phenakistoscope"]],
    ["Mythology", ["Greek mythology", "Roman mythology", "Tengrism", "Tengrist"]],
    ["Ancient cultures", ["Jomon", "Nasca", "Nazca", "BMAC", "Urartian", "Chama"]],
    ["Meme formats", ["Giga Chad", "Two buttons", "Expanding brain"]],
    ["Pop music and pop culture", ["K-pop", "Bubblegum pop", "Synthpop"]],
  ]) {
    for (const term of terms) {
      const hits = library.rows(term, [], "Realism")
      assert.ok(hits.some(item => item.category === family), term)
    }
  }
})
