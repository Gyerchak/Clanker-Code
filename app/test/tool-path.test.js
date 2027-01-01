import test from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs"
import { delimiter, dirname, join } from "node:path"
import { tmpdir } from "node:os"
import { syncToolPath, writeToolShims } from "../src/context/tool-path.js"

const windows = process.platform === "win32"
const commandSuffix = windows ? ".exe" : ""
const base = dirname(process.execPath)

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "clanker tool path "))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return { root, env: { HOME: root, XDG_DATA_HOME: join(root, "data"), PATH: base } }
}

function script(file, text = "fixture") {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, text, { mode: 0o755 })
  return file
}

function reaFixture(root, label) {
  const packageRoot = join(root, label, "rea-agents")
  const cliPath = script(join(packageRoot, "scripts", "rea.mjs"), "console.log(JSON.stringify({ file: import.meta.filename, args: process.argv.slice(2) }))")
  writeFileSync(join(packageRoot, "package.json"), JSON.stringify({ name: "rea-agents", version: "7.2.0" }))
  const nodePath = windows ? process.execPath : script(join(root, "fixture node"),
    "#!/bin/sh\nif [ \"$1\" = -v ]; then echo v26.12.1; exit; fi\nexec " +
    "'" + process.execPath.replaceAll("'", "'\\''") + "' \"$@\"\n")
  return { cliPath, nodePath }
}

function mediaFixture(dir) {
  const pythonPath = script(join(dir, "python" + commandSuffix))
  script(join(dir, "rea-video" + commandSuffix))
  script(join(dir, "videomd" + commandSuffix))
  return { pythonPath }
}

test("PATH refresh preserves user entries, including empty segments and a preselected media directory", t => {
  const { root, env } = fixture(t)
  const media = join(root, "media")
  const userPath = [base, "", media, base, ""].join(delimiter)
  env.PATH = userPath
  const reaAnimation = mediaFixture(media)
  assert.deepEqual(syncToolPath({ reaAnimation }, env), [])
  assert.equal(env.PATH, userPath)
  assert.deepEqual(syncToolPath({}, env), [])
  assert.equal(env.PATH, userPath)
})

test("PATH refresh replaces inherited managed paths and removes unavailable runtimes", { skip: windows }, t => {
  const { root, env } = fixture(t)
  const mediaA = join(root, "media-a")
  const mediaB = join(root, "media-b")
  const rea = reaFixture(root, "a")
  const first = syncToolPath({ rea, reaAnimation: mediaFixture(mediaA) }, env)
  assert.equal(first.length, 2)
  assert.equal(first[1], mediaA)

  const settings = { reaAnimation: mediaFixture(mediaB) }
  const moduleUrl = new URL("../src/context/tool-path.js", import.meta.url)
  const child = spawnSync(process.execPath, ["--input-type=module", "-e",
    'import { syncToolPath } from ' + JSON.stringify(moduleUrl.href) +
    '; syncToolPath(JSON.parse(process.argv[1])); console.log(process.env.PATH)', JSON.stringify(settings)],
    { env, encoding: "utf8" })
  assert.equal(child.status, 0, child.stderr)
  assert.equal(child.stdout.trimEnd(), [base, mediaB].join(delimiter))

  const inherited = { ...env }
  assert.deepEqual(syncToolPath(settings, inherited), [mediaB])
  assert.equal(inherited.PATH, [base, mediaB].join(delimiter))
  rmSync(join(mediaB, "rea-video" + commandSuffix))
  rmSync(join(mediaB, "videomd" + commandSuffix))
  assert.deepEqual(syncToolPath({ reaAnimation: { pythonPath: join(mediaB, "python" + commandSuffix) } }, inherited), [])
  assert.equal(inherited.PATH, base)
  assert.equal(env.PATH, [base, ...first].join(delimiter))
  assert.deepEqual(syncToolPath({ rea: { ...rea, needsCheck: true } }, env), [])
  assert.equal(env.PATH, base)
})

test("parallel REA configurations keep distinct launchers and forward arguments", { skip: windows }, t => {
  const { root, env } = fixture(t)
  const reaA = reaFixture(root, "first's directory")
  const reaB = reaFixture(root, "second")
  const firstDir = writeToolShims({ rea: reaA }, env)
  const file = join(firstDir, "rea")
  const initialStat = statSync(file)
  assert.equal(writeToolShims({ rea: reaA }, env), firstDir)
  assert.equal(statSync(file).ctimeMs, initialStat.ctimeMs)
  const secondDir = writeToolShims({ rea: reaB }, { ...env })
  assert.notEqual(firstDir, secondDir)
  for (const [dir, rea] of [[firstDir, reaA], [secondDir, reaB]]) {
    const args = ["a space", "a'quote", ""]
    const childEnv = { ...env, PATH: [base, dir].join(delimiter) }
    for (const command of ["rea", "rea-agents"]) {
      const result = spawnSync(command, args, { env: childEnv, encoding: "utf8" })
      assert.equal(result.status, 0, result.stderr)
      assert.deepEqual(JSON.parse(result.stdout), { file: rea.cliPath, args })
    }
  }
})

test("available default and overridden media commands append without changing an unset user PATH", t => {
  const { root, env } = fixture(t)
  delete env.PATH
  const defaultDir = join(env.XDG_DATA_HOME, "clanker-code/tools/rea-animation/.venv", windows ? "Scripts" : "bin")
  mediaFixture(defaultDir)
  assert.deepEqual(syncToolPath({}, env), [defaultDir])
  assert.equal(env.PATH, defaultDir)

  const overrideDir = join(root, "override")
  const { pythonPath } = mediaFixture(overrideDir)
  rmSync(join(overrideDir, "rea-video" + commandSuffix))
  env.CCODE_REA_ANIMATION_PYTHON = pythonPath
  assert.deepEqual(syncToolPath({}, env), [overrideDir])
  assert.equal(env.PATH, overrideDir)

  rmSync(pythonPath)
  assert.deepEqual(syncToolPath({}, env), [])
  assert.equal(Object.hasOwn(env, "PATH"), false)
})
