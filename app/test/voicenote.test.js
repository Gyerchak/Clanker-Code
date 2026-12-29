import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"

const backend = new URL("../src/context/voicenote.js", import.meta.url).href
const linux = process.platform === "linux"

function fixture(t) {
  const root = mkdtempSync(path.join(realpathSync(tmpdir()), "clanker-voice-note-"))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const bin = path.join(root, "bin")
  mkdirSync(bin)
  const env = {
    ...process.env,
    PATH: bin,
    XDG_CONFIG_HOME: path.join(root, "config"),
    XDG_STATE_HOME: path.join(root, "state"),
    XDG_CACHE_HOME: path.join(root, "cache"),
    XDG_DATA_HOME: path.join(root, "data"),
    VOICE_FIXTURE: root,
  }
  function tool(name, js) {
    const file = path.join(bin, name)
    writeFileSync(file, `#!${process.execPath}\n${js}\n`, { mode: 0o700 })
    chmodSync(file, 0o700)
  }
  tool("pw-record", `
    const { writeFileSync } = require("node:fs");
    if (process.env.VOICE_FAIL) {
      console.error("Synthetic recorder unavailable");
      process.exit(1);
    }
    const count = process.env.VOICE_CAP ? 16000 * 121 : 16000;
    const pcm = Buffer.alloc(count * 2);
    for (let i = 0; i < count; i++) pcm.writeInt16LE(i % 800, i * 2);
    process.stdout.write(pcm, () => {
      writeFileSync(process.env.VOICE_FIXTURE + "/ready", "");
    });
    setInterval(() => {}, 1000);
  `)
  tool("pw-play", `
    const { writeFileSync } = require("node:fs");
    const chunks = [];
    process.stdin.on("data", (chunk) => chunks.push(chunk));
    process.stdin.on("end", () => {
      writeFileSync(process.env.VOICE_FIXTURE + "/played.pcm", Buffer.concat(chunks));
      if (process.env.VOICE_PLAY_WAIT) setInterval(() => {}, 1000);
    });
  `)
  function run(code, overrides = {}) {
    const script = `
      import assert from "node:assert/strict"
      import * as fs from "node:fs"
      import path from "node:path"
      import { setTimeout as wait } from "node:timers/promises"
      import * as note from ${JSON.stringify(backend)}
      const root = process.env.VOICE_FIXTURE
      async function waitFor(name) {
        for (let i = 0; i < 200; i++) {
          if (fs.existsSync(path.join(root, name))) return
          await wait(10)
        }
        throw new Error("Missing synthetic fixture " + name)
      }
      ${code}
    `
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
      env: { ...env, ...overrides }, encoding: "utf8", timeout: 10000,
    })
    assert.ifError(result.error)
    assert.equal(result.status, 0, result.stderr)
  }
  return { run }
}

test("generated PCM records privately and seeks on playback", { skip: !linux }, (t) => {
  fixture(t).run(`
    const recording = note.startVoiceRecording()
    assert.throws(() => note.reserveVoiceCapture(), /already recording/)
    await waitFor("ready")
    const stopped = recording.stop()
    assert.equal(stopped, recording.finished)
    const result = await stopped
    assert.deepEqual(note.validateVoiceNote(result.file), { file: result.file, duration: 1 })
    assert.ok(note.voiceNoteNamePattern.test(path.basename(result.file)))
    assert.equal(fs.statSync(result.file).mode & 0o777, 0o600)
    assert.equal(fs.statSync(path.dirname(result.file)).mode & 0o777, 0o700)
    assert.equal(result.peaks.length, 64)
    assert.ok(result.peaks.some((peak) => peak > 0 && peak < 1))

    await new Promise((resolve, reject) => {
      note.playVoiceNote(result.file, 0.53, (error) => error ? reject(error) : resolve())
    })
    const played = fs.readFileSync(path.join(root, "played.pcm"))
    assert.equal(played.length, (16000 - 8480) * 2)
    assert.equal(played.readInt16LE(0), 480)
    assert.equal(note.discardVoiceNote(result.file), true)
    assert.equal(note.validateVoiceNote(result.file), undefined)
  `)
})

test("capture auto-finishes and caps the recorded sample count", { skip: !linux }, (t) => {
  fixture(t).run(`
    const recording = note.startVoiceRecording()
    const result = await recording.finished
    assert.equal(result.duration, 120)
    assert.equal(fs.statSync(result.file).size, 44 + 16000 * 2 * 120)
    assert.equal(await recording.stop(), result)
  `, { VOICE_CAP: "1" })
})

test("validates browser PCM and returns canonical owned WAV bytes", (t) => {
  fixture(t).run(`
    for (const invalid of ["hello", Buffer.alloc(0), Buffer.alloc(3), Buffer.alloc(3840002)]) {
      assert.throws(() => note.storeVoicePCM(invalid), /16-bit PCM/)
    }
    const pcm = Buffer.from([0, 0, 255, 127, 0, 128, 255, 255])
    const saved = note.storeVoicePCM(pcm)
    assert.equal(saved.duration, 4 / 16000)
    assert.equal(Math.max(...saved.peaks), 1)
    const wav = note.voiceNoteWav(saved.file)
    assert.equal(wav.toString("ascii", 0, 4), "RIFF")
    assert.equal(wav.readUInt32LE(24), 16000)
    assert.equal(wav.readUInt32LE(40), pcm.length)
    assert.deepEqual(wav.subarray(44), pcm)
    assert.deepEqual(wav, fs.readFileSync(saved.file))
    assert.equal(note.discardVoiceNote(saved.file), true)
    assert.throws(() => note.voiceNoteWav(saved.file))
  `)
})

test("capture cancellation and early failures leave no partial notes", { skip: !linux }, (t) => {
  const { run } = fixture(t)
  run(`
    const release = note.reserveVoiceCapture()
    assert.throws(() => note.startVoiceRecording(), /already recording/)
    release()
    const recording = note.startVoiceRecording()
    await waitFor("ready")
    recording.cancel()
    await assert.rejects(recording.finished, /cancelled/)
    assert.deepEqual(fs.readdirSync(note.voiceNotesDir), [])
    note.reserveVoiceCapture()()
  `)
  run(`
    const recording = note.startVoiceRecording()
    await assert.rejects(recording.finished, /Synthetic recorder unavailable/)
    assert.deepEqual(fs.readdirSync(note.voiceNotesDir), [])
  `, { VOICE_FAIL: "1" })
})

test("playback stop is idempotent and callbacks for rejected paths are asynchronous", { skip: !linux }, (t) => {
  fixture(t).run(`
    const recording = note.startVoiceRecording()
    await waitFor("ready")
    const result = await recording.stop()
    let called = false
    const stop = note.playVoiceNote(result.file, 0, () => { called = true })
    await waitFor("played.pcm")
    stop()
    stop()
    await wait(20)
    assert.equal(called, false)

    const outside = path.join(root, path.basename(result.file))
    fs.copyFileSync(result.file, outside)
    assert.equal(note.validateVoiceNote(outside), undefined)
    await assert.rejects(note.transcribeVoiceNote(outside), /Invalid local voice note path/)
    const symlink = path.join(note.voiceNotesDir, "0".repeat(32) + ".wav")
    fs.symlinkSync(outside, symlink)
    assert.equal(note.validateVoiceNote(symlink), undefined)
    assert.equal(note.discardVoiceNote(symlink), false)
    const hardlink = path.join(note.voiceNotesDir, "1".repeat(32) + ".wav")
    fs.linkSync(outside, hardlink)
    assert.equal(note.validateVoiceNote(hardlink), undefined)
    const malformed = path.join(note.voiceNotesDir, "2".repeat(32) + ".wav")
    fs.writeFileSync(malformed, Buffer.alloc(46), { mode: 0o600 })
    assert.equal(note.validateVoiceNote(malformed), undefined)
    let sync = true
    const invalid = new Promise((resolve) => note.playVoiceNote(symlink, 0, (error) => {
      assert.equal(sync, false)
      resolve(error)
    }))
    sync = false
    assert.match((await invalid).message, /Invalid local voice note file/)
  `, { VOICE_PLAY_WAIT: "1" })
})
