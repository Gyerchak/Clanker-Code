import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"
import { exactPhraseAliases, phraseLanguages, phrasePolishPrompt, phraseUnits } from "../voice/phrase.js"

test("phrase units preserve the language and installed bank aliases are explicit", () => {
  assert.deepEqual(phraseUnits("Quiet light.", "en"), ["Quiet", "light"])
  assert.deepEqual(phraseUnits("Ciche światło.", "pl"), ["Ciche", "światło"])
  assert.deepEqual(phraseUnits("Yumuşak ışık.", "tr"), ["Yumuşak", "ışık"])
  assert.deepEqual(phraseUnits("キョウ。", "ja"), ["きょ", "う"])
  assert.deepEqual(phraseUnits("柔和的光。", "zh"), ["柔", "和", "的", "光"])
  assert.deepEqual(exactPhraseAliases(["きょ", "う"], "ja"), ["きょ", "う"])
  assert.throws(() => exactPhraseAliases(["光"], "ja"), /exact alias/)
  assert.throws(() => exactPhraseAliases(["っ"], "ja"), /exact alias/)
  assert.throws(() => exactPhraseAliases(["ışık"], "tr"), /exact alias/)
  assert.deepEqual(exactPhraseAliases(["柔", "和"], "zh", ["r ou", "h e"]), ["r ou", "h e"])
  assert.throws(() => exactPhraseAliases(["柔", "和"], "zh", ["r ou"]), /one exact/)
  assert.throws(() => phraseUnits("a", "fr"), /Choose en/)
  assert.throws(() => phraseUnits("a", "en", []), /lyric units/)
  assert.match(phrasePolishPrompt("Işık.", "tr"), /Turkish phrase[\s\S]*Original phrase:\nIşık\./)
})

const espeak = spawnSync("espeak-ng", ["--version"], { stdio: "ignore" }).status === 0

test("offline prepare writes private OpenUtau projects for all five languages", { skip: !espeak }, t => {
  const tests = path.join(homedir(), ".cache", "clanker-tests")
  mkdirSync(tests, { recursive: true })
  const root = mkdtempSync(path.join(realpathSync(tests), "voice-phrase-"))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const tool = fileURLToPath(new URL("../tools/voice/voice.mjs", import.meta.url))
  const env = {
    ...process.env, CLANKER_BOX_DIR: "", CLANKER_SINGERS: path.join(root, "singers"),
    XDG_CACHE_HOME: path.join(root, "cache"), XDG_DATA_HOME: path.join(root, "data"),
    XDG_CONFIG_HOME: path.join(root, "config"), XDG_STATE_HOME: path.join(root, "state"),
  }
  function voice(...args) {
    const result = spawnSync(process.execPath, [tool, ...args], { cwd: root, env, encoding: "utf8", timeout: 10000 })
    assert.ifError(result.error)
    return result
  }
  for (const [language, profile] of Object.entries(phraseLanguages)) {
    const input = path.join(root, language + ".txt")
    const output = path.join(root, language)
    writeFileSync(input, profile.sample)
    const result = voice("prepare", language, input, output)
    assert.equal(result.status, 0, result.stderr)
    const manifest = JSON.parse(readFileSync(path.join(output, "phrase.json"), "utf8"))
    const score = JSON.parse(readFileSync(path.join(output, "score.json"), "utf8"))
    assert.equal(manifest.language, language)
    assert.equal(manifest.localBank, true)
    assert.deepEqual(score.tracks[0].notes.map(note => note.lyric), manifest.units.map(unit => unit.alias))
    assert.ok(score.tracks[0].notes.every(note => note.midi === 60 && note.length > 0))
    const wave = readFileSync(path.join(output, "speech.wav"))
    assert.equal(wave.toString("ascii", 0, 4), "RIFF")
    assert.ok(wave.length > 44)
    assert.ok(existsSync(path.join(output, "voice.ustx")))
    assert.notEqual(voice("prepare", language, input, output).status, 0)
  }
  assert.equal(existsSync(env.CLANKER_SINGERS), false)
  const singer = path.join(env.CLANKER_SINGERS, "Custom")
  mkdirSync(singer, { recursive: true })
  writeFileSync(path.join(singer, "character.txt"), "name=Custom\n")
  writeFileSync(path.join(singer, "oto.ini"), "sample.wav=あ,0,0,0,0,0\n")
  writeFileSync(path.join(root, "kana.txt"), "あ い")
  const failure = voice("prepare", "ja", "kana.txt", "missing-alias", "--singer", "Custom")
  assert.notEqual(failure.status, 0)
  assert.match(failure.stderr, /Unavailable exact aliases.*い/)
  assert.equal(existsSync(path.join(root, "missing-alias")), false)
})
