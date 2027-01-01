import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import test from "node:test"

const identity = new URL("../src/context/boxidentity.js", import.meta.url)
const creator = fileURLToPath(new URL("../bin/clanker-box", import.meta.url))
const bash = process.platform !== "win32"

function fixture(t) {
  const tests = path.join(homedir(), ".cache", "clanker-tests")
  mkdirSync(tests, { recursive: true })
  const root = mkdtempSync(path.join(realpathSync(tests), "boxes-"))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const bin = path.join(root, "bin")
  mkdirSync(bin)
  const env = {
    ...process.env,
    PATH: bin + path.delimiter + process.env.PATH,
    ACODE_SHARED_STATE: path.join(root, "shared"),
    XDG_CONFIG_HOME: path.join(root, "config"),
    XDG_STATE_HOME: path.join(root, "state"),
    XDG_DATA_HOME: path.join(root, "data"),
    XDG_CACHE_HOME: path.join(root, "cache"),
    TMPDIR: root,
    ACODE_BOX_DIR: "",
    ACODE_BOX_ID: "",
    ACODE_MAIN_CONFIG: "",
  }
  function run(binary, args, extra = {}) {
    const result = spawnSync(binary, args, { env: { ...env, ...extra }, cwd: root, encoding: "utf8", timeout: 10000 })
    assert.ifError(result.error)
    return result
  }
  function node(code, extra) {
    const result = run(process.execPath, ["--input-type=module", "-e", `import * as box from ${JSON.stringify(identity.href)}; ${code}`], extra)
    assert.equal(result.status, 0, result.stderr)
    return JSON.parse(result.stdout)
  }
  function legacy(dir) {
    const scripts = path.join(dir, "box", "scripts")
    mkdirSync(scripts, { recursive: true, mode: 0o700 })
    writeFileSync(path.join(scripts, "clanker-box.sh"), "#!/bin/sh\n", { mode: 0o700 })
  }
  return { root, bin, env, run, node, legacy }
}

test("shares box IDs and live folder names and separates an on-disk clone", (t) => {
  const { root, node, legacy } = fixture(t)
  const original = path.join(root, "First Name")
  legacy(original)
  const info = node(`console.log(JSON.stringify(box.currentBox()))`, { ACODE_BOX_DIR: original })
  assert.match(info.id, /^[a-f0-9]{32}$/)
  assert.equal(info.name, "First Name")
  const moved = path.join(root, "New Name")
  renameSync(original, moved)
  const expected = { id: info.id, name: "New Name", dir: moved, aliases: [original] }
  assert.deepEqual(node("console.log(JSON.stringify(box.listBoxes()))"), [expected])
  assert.equal(JSON.parse(readFileSync(path.join(root, "shared", "boxes", info.id + ".json"), "utf8")).dir, original)
  const updated = node(`console.log(JSON.stringify(box.currentBox()))`, {
    ACODE_BOX_DIR: moved, XDG_STATE_HOME: path.join(moved, "sessions"),
  })
  assert.deepEqual(updated, expected)
  assert.deepEqual(node("console.log(JSON.stringify(box.listBoxes()))"), [updated])

  const duplicate = path.join(root, "Copied")
  cpSync(moved, duplicate, { recursive: true })
  const clone = node(`console.log(JSON.stringify(box.registerBox(${JSON.stringify(duplicate)})))`)
  assert.notEqual(clone.id, info.id)
  assert.equal(clone.name, "Copied")
  assert.equal(readFileSync(path.join(moved, "box", "id"), "utf8").trim(), info.id)
  assert.deepEqual(node("console.log(JSON.stringify(box.listBoxes()))").map((entry) => entry.id).sort(), [info.id, clone.id].sort())
})

test("concurrent first launches agree on the same legacy box identity", async (t) => {
  const { root, env, legacy } = fixture(t)
  const folder = path.join(root, "Legacy")
  legacy(folder)
  const ids = await Promise.all(Array.from({ length: 5 }, () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [fileURLToPath(identity), "register", folder], { env, stdio: ["ignore", "pipe", "pipe"] })
    let stdout = ""
    let stderr = ""
    child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk })
    child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk })
    child.once("error", reject)
    child.once("close", (code) => code === 0 ? resolve(stdout) : reject(new Error(stderr)))
  })))
  assert.equal(new Set(ids).size, 1)
  assert.match(ids[0], /^[a-f0-9]{32}$/)
})

test("creates anywhere and opens a moved desktop launcher without replacing user shortcuts", { skip: !bash }, (t) => {
  const { root, bin, run } = fixture(t)
  symlinkSync(creator, path.join(bin, "clanker-box"))
  writeFileSync(path.join(bin, "gio"), "#!/bin/sh\nexit 0\n", { mode: 0o700 })
  writeFileSync(path.join(bin, "clanker"), [
    "#!/bin/sh",
    'printf "%s\\n" "$CLANKER_BOX_ID" "$CLANKER_BOX_DIR" "$CLANKER_SHARED_STATE" "$CLANKER_BOX_SCRATCH"',
    "",
  ].join("\n"), { mode: 0o700 })
  const parent = path.join(root, "My projects")
  mkdirSync(parent)
  const create = run(creator, ["First Box", "--at", parent])
  assert.equal(create.status, 0, create.stderr)
  const old = path.join(parent, "First Box")
  const id = readFileSync(path.join(old, "box", "id"), "utf8").trim()
  assert.match(id, /^[a-f0-9]{32}$/)
  assert.ok(existsSync(path.join(old, "AGENTS.md")))
  const collision = run(creator, ["First Box", "--at", parent])
  assert.notEqual(collision.status, 0)

  const moved = path.join(root, "New box")
  renameSync(old, moved)
  const desktop = path.join(moved, "First Box.desktop")
  assert.match(readFileSync(desktop, "utf8"), /%k desktop/)
  const custom = path.join(moved, "New box.desktop")
  writeFileSync(custom, "[Desktop Entry]\nName=My shortcut\n")
  assert.notEqual(run(creator, ["--launch", id]).status, 0)
  const launched = run(creator, ["--open-desktop", id, pathToFileURL(desktop).href, "run"])
  assert.equal(launched.status, 0, launched.stderr)
  assert.ok(launched.stdout.includes(moved + "\n"))
  const scratch = path.join(root, "clanker-box", id)
  assert.ok(launched.stdout.includes(scratch))
  const doctor = run(path.join(moved, "box", "scripts", "clanker-box.sh"), ["doctor"])
  assert.equal(doctor.status, 0, doctor.stderr)
  assert.ok(doctor.stdout.includes(scratch))
  // The hidden integration is installed on demand when a Claude tab starts.
  cpSync(new URL("../box-template/.claude", import.meta.url), path.join(moved, ".claude"), {recursive: true})
  const checkWrite = file => {
    const result = spawnSync(path.join(moved, ".claude", "hooks", "boundary.sh"), [], {
      env: { ...process.env, TMPDIR: root, CLAUDE_PROJECT_DIR: moved },
      input: JSON.stringify({ tool_input: { file_path: file } }),
    })
    assert.ifError(result.error)
    return result.status
  }
  assert.equal(checkWrite(path.join(scratch, "work.md")), 0)
  assert.equal(checkWrite(path.join(moved, "note.md")), 0)
  assert.equal(checkWrite(path.join(root, "clanker-box", "other", "work.md")), 2)
  symlinkSync(parent, path.join(scratch, "escape"))
  assert.equal(checkWrite(path.join(scratch, "escape", "work.md")), 2)
  assert.equal(readFileSync(custom, "utf8"), "[Desktop Entry]\nName=My shortcut\n")
  assert.equal(existsSync(desktop), false)
  const current = path.join(moved, "Clanker-Code Box.desktop")
  assert.match(readFileSync(current, "utf8"), /^Name=New box$/m)
  assert.equal(run(creator, ["--launch", id]).status, 0)
})
