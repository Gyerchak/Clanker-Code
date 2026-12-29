import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"
import { buildSync } from "esbuild"
import { applyVoiceLinks, voiceLinks } from "../src/context/voicelinks.js"
import { espeakSettings, polishSpeechText } from "../voice/espeak.js"

const notes = new URL("../src/context/voicenote.js", import.meta.url).href
const web = new URL("../src/context/voiceweb.js", import.meta.url).href
const espeak = new URL("../voice/espeak.js", import.meta.url).href

test("assistant clips survive replay without binding to duplicate prompts or changed answers", () => {
  const spoken = { file: "valid", duration: 1, peaks: [0.2] }
  const assistant = (id, text) => ({ id, type: "assistant", end: 0, parts: [{ type: "text", text }] })
  const raw = [{ id: "shared", type: "user", text: "The answer." }, { ...assistant("shared", "The answer."), voiceNotes: [spoken] }]
  const links = voiceLinks(raw)
  assert.equal(links.length, 1)
  assert.equal(links[0].role, "assistant")
  const validate = file => file === "valid" ? { file, duration: 1 } : undefined
  const replay = [{ id: "shared", type: "user", text: "The answer." }, assistant("replayed", "The  answer.")]
  applyVoiceLinks(replay, links, validate)
  assert.equal(replay[0].voiceNotes, undefined)
  assert.deepEqual(replay[1].voiceNotes, [spoken])
  assert.equal(applyVoiceLinks([assistant("shared", "Different answer.")], links, validate)[0].voiceNotes, undefined)
  const repeats = applyVoiceLinks([assistant("first", "The answer."), assistant("second", "The answer.")], links, validate)
  assert.ok(repeats.every(row => !row.voiceNotes))
})

function isolated(t, code, configure = () => ({})) {
  const tests = path.join(homedir(), ".cache", "clanker-tests")
  mkdirSync(tests, { recursive: true })
  const root = mkdtempSync(path.join(realpathSync(tests), "spoken-replies-"))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const fixture = path.join(root, "home")
  mkdirSync(fixture)
  const overrides = configure(root)
  const script = `
    import assert from "node:assert/strict"
    import * as fs from "node:fs"
    import { spawnSync } from "node:child_process"
    import path from "node:path"
    import * as notes from ${JSON.stringify(notes)}
    import { messageWav } from ${JSON.stringify(web)}
    import { espeakSettings } from ${JSON.stringify(espeak)}
    ${code}
  `
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    cwd: root, encoding: "utf8", timeout: 35000,
    env: { ...process.env, HOME: fixture, XDG_DATA_HOME: path.join(root, "data"),
      XDG_STATE_HOME: path.join(root, "state"), XDG_CONFIG_HOME: path.join(root, "config"), XDG_CACHE_HOME: path.join(root, "cache"), ...overrides },
  })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
}

test("monthly retention is local, calendar-based, and leaves unrelated files alone", { skip: process.platform === "win32" }, t => {
  isolated(t, `
    const old = notes.storeVoicePCM(Buffer.from([0, 0, 1, 0]))
    const current = notes.storeVoicePCM(Buffer.from([0, 0, 2, 0]))
    const jan = new Date(2027, 0, 28, 12)
    const feb = new Date(2027, 1, 2, 12)
    fs.utimesSync(old.file, jan, jan)
    fs.utimesSync(current.file, feb, feb)
    fs.writeFileSync("unrelated.wav", "leave this alone")
    const external = path.resolve("unrelated.wav")
    const suspicious = path.join(notes.voiceNotesDir, "f".repeat(32) + ".wav")
    fs.symlinkSync(external, suspicious)
    const invalid = path.join(notes.voiceNotesDir, "e".repeat(32) + ".wav")
    fs.writeFileSync(invalid, "not audio", { mode: 0o600 })
    fs.writeFileSync(path.join(notes.voiceNotesDir, "family.wav"), "unrelated name")

    assert.equal(await notes.runScheduledVoiceCleanup({ now: new Date(2027, 1, 5) }), undefined)
    assert.equal(await notes.runScheduledVoiceCleanup({ enabled: false, now: new Date(2027, 1, 6) }), undefined)
    assert.equal((await notes.voiceCleanupInventory()).count, 2)
    assert.equal((await notes.runScheduledVoiceCleanup({ now: new Date(2027, 1, 6) })).deleted, 1)
    assert.equal(notes.validateVoiceNote(old.file), undefined)
    assert.ok(notes.validateVoiceNote(current.file))
    assert.equal(await notes.runScheduledVoiceCleanup({ now: new Date(2027, 1, 18) }), undefined)
    assert.equal((await notes.cleanVoiceNotes()).deleted, 1)
    assert.equal(fs.readFileSync(external, "utf8"), "leave this alone")
    assert.equal(fs.readFileSync(invalid, "utf8"), "not audio")
    assert.equal(fs.readFileSync(path.join(notes.voiceNotesDir, "family.wav"), "utf8"), "unrelated name")
    assert.ok(fs.lstatSync(suspicious).isSymbolicLink())
  `)
})

test("Polish speech expands common abbreviations and uses a measured pace", () => {
  assert.equal(polishSpeechText("Na przykład np. światło, m.in. lampy itd."), "Na przykład na przykład światło, między innymi lampy i tak dalej")
  assert.equal(polishSpeechText("pl.example/np. i www.np."), "pl.example/np. i www.np.")
  const profile = espeakSettings({ language: "pl", speed: 1, volume: 1 })
  assert.equal(profile.args[profile.args.indexOf("-v") + 1], "pl")
  assert.equal(profile.args[profile.args.indexOf("-s") + 1], "145")
})

const localAudio = ["espeak-ng", "ffmpeg"].every(bin => spawnSync(bin, [bin === "ffmpeg" ? "-version" : "--version"], { stdio: "ignore" }).status === 0)
test("a locally synthesized Polish reply becomes a canonical replayable message", { skip: !localAudio }, t => {
  isolated(t, `
    const profile = espeakSettings({ language: "pl" })
    const wav = path.resolve("spoken.wav")
    const result = spawnSync("espeak-ng", [...profile.args, "-w", wav, "--stdin"], {
      input: profile.text("W ogrodzie kwitną np. róże i tulipany."), encoding: "utf8", timeout: 10000,
    })
    assert.equal(result.status, 0, result.stderr)
    const clip = await notes.storeRenderedVoiceNote(wav)
    assert.ok(clip.duration > 1)
    assert.ok(clip.peaks.some(peak => peak > 0.1))
    const row = { id: "answer", type: "assistant", end: 1, voiceNotes: [clip] }
    const audio = messageWav([row], "answer", "0")
    assert.equal(audio?.toString("ascii", 0, 4), "RIFF")
    assert.equal(audio.readUInt32LE(24), 16000)
    assert.equal(messageWav([{ ...row, end: undefined }], "answer", "0"), undefined)
    assert.equal(notes.discardVoiceNote(clip.file), true)
    assert.equal(messageWav([row], "answer", "0"), undefined)
  `)
})

test("speaking retains only accepted clips and reports when its local player ran", { skip: !localAudio || process.platform === "win32" }, t => {
  isolated(t, `
    const { speak, stopSpeaking, voicePlayback } = await import("./test-voice.mjs")
    let accepted
    const output = { engine: "espeak", language: "pl" }
    await speak("Dzień dobry, to krótka próbka.", undefined, { output, onClip: note => {
      assert.equal(voicePlayback().playing, false)
      accepted = note
      return true
    } })
    assert.ok(accepted?.duration > 0)
    assert.ok(notes.validateVoiceNote(accepted.file))
    assert.equal(voicePlayback().playing, false)
    assert.ok(voicePlayback().endedAt >= voicePlayback().startedAt)

    let refused
    await speak("Kolejna próbka.", undefined, { output, onClip: note => {
      refused = note
      return false
    } })
    assert.ok(refused?.file)
    assert.equal(notes.validateVoiceNote(refused.file), undefined)

    const pending = speak("Anuluj.", undefined, { output, onClip: () => assert.fail("Cancelled speech persisted") })
    stopSpeaking()
    await pending
    assert.equal((await notes.voiceCleanupInventory()).count, 1)
  `, root => {
    symlinkSync(fileURLToPath(new URL("../node_modules", import.meta.url)), path.join(root, "node_modules"), "junction")
    const bin = path.join(root, "bin")
    mkdirSync(bin)
    writeFileSync(path.join(bin, "pw-play"), "#!/bin/sh\nexit 0\n", { mode: 0o700 })
    buildSync({
      bundle: true, format: "esm", platform: "node", packages: "external",
      outfile: path.join(root, "test-voice.mjs"),
      stdin: { resolveDir: fileURLToPath(new URL("../src/context/", import.meta.url)),
        contents: 'export { speak, stopSpeaking, voicePlayback } from "./voice.js"' },
    })
    return { PATH: bin + path.delimiter + process.env.PATH }
  })
})
