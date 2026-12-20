import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, statSync, readFileSync, rmSync, readdirSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { createHash } from "node:crypto"
import { directionPreview, filmProfile, saveFilmProfile } from "../src/context/filmprofile.js"

const mode = { id: "possible", text: "Use where applicable." }
const choices = ["rim", "ink", "unused"].map(slug => ({slug, title: slug.toUpperCase(), body: slug + " detail", extra: "private"}))
const mix = { creativeStyle: ["ink","missing","rim","ink"], preferences: ["private"] }

test("direction follows selection order and reports unavailable presets without passing other preferences", () => {
  const view = filmProfile(mix, choices, mode)
  assert.deepEqual(view.profile.map(p => p.slug), ["ink","rim"])
  assert.deepEqual(view.missing, ["missing"])
  assert.equal(view.profile[0].sha256, createHash("sha256").update("ink detail").digest("hex"))
  assert.doesNotMatch(JSON.stringify(view), /private|unused/)
  assert.match(directionPreview(view), /Lead · INK[\s\S]+Support 1 · RIM/)
  assert.equal(view.strength, mode.id)
})

test("pausing drops style content and missing labels", () => {
  const view = filmProfile({...mix, preferencesPaused: true}, choices, mode)
  assert.deepEqual(view.profile, [])
  assert.deepEqual(view.missing, [])
  assert.doesNotMatch(directionPreview(view), /INK|RIM/)
})

test("private files are per session, stable on repeat and replaced on pause", t => {
  const dir = mkdtempSync(path.join(tmpdir(), "film-"))
  t.after(() => rmSync(dir, {recursive:true,force:true}))
  const data = filmProfile(mix, choices, mode)
  assert.equal(saveFilmProfile(dir, "", data), undefined)
  assert.deepEqual(readdirSync(dir), [])
  const first = saveFilmProfile(dir, "../one", data)
  const other = saveFilmProfile(dir, "two", data)
  assert.equal(path.dirname(first), path.join(dir,"film-profiles"))
  assert.notEqual(first,other)
  const stat = statSync(first)
  if (process.platform !== "win32") assert.equal(stat.mode & 0o777, 0o600)
  saveFilmProfile(dir, "../one", data)
  assert.equal(statSync(first).ino, stat.ino)
  saveFilmProfile(dir, "../one", filmProfile({...mix,preferencesPaused:true}, choices, mode))
  assert.deepEqual(JSON.parse(readFileSync(first)).profile, [])
  assert.equal(JSON.parse(readFileSync(other)).profile.length, 2)
  assert.equal(readdirSync(path.dirname(first)).length, 2)
})
