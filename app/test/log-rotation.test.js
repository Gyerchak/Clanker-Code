import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import {
  existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync,
  rmSync, statSync, symlinkSync, writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import test from "node:test"

const logger = new URL("../src/context/log.js", import.meta.url).href
const limit = 4 * 1024 * 1024
const importLogger = `import { log, logFile } from ${JSON.stringify(logger)}\n`

function fixture(t) {
  // macOS commonly exposes its temporary directory through a symlink.
  const root = mkdtempSync(path.join(realpathSync(tmpdir()), "clanker-log-test-"))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const env = {
    ...process.env,
    XDG_CONFIG_HOME: path.join(root, "config"),
    XDG_STATE_HOME: path.join(root, "state"),
    XDG_CACHE_HOME: path.join(root, "cache"),
    XDG_DATA_HOME: path.join(root, "data"),
  }
  const state = path.join(env.XDG_STATE_HOME, "clanker-code")
  const log = path.join(state, "log.txt")
  const archive = path.join(state, "log-archive")
  return { root, state, log, archive, env }
}

function run(env, code) {
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", importLogger + code], {
    env, encoding: "utf8", timeout: 10000,
  })
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
  return result
}

test("diagnostics append synchronously and survive invalid arguments", (t) => {
  const files = fixture(t)
  const result = run(files.env, `
    const circular = {}
    circular.self = circular
    log("first", circular, 42n, new Error("test failure"))
    log("second")
    log("huge", "🌿".repeat(1024 * 1024))
    console.log(logFile)
    process.exit(0)
  `)
  assert.equal(result.stdout.trim(), files.log)
  const contents = readFileSync(files.log, "utf8")
  assert.match(contents, /first \[unserializable\] \[unserializable\] Error: test failure/)
  assert.match(contents, /\] second\n/)
  assert.match(contents, / \[truncated\]\n$/)
  assert.ok(!contents.includes("\uFFFD"))
  assert.ok(statSync(files.log).size < 70 * 1024)
  if (process.platform !== "win32") assert.equal(statSync(files.log).mode & 0o777, 0o600)
})

test("keeps three archives and bounds an oversized legacy log", (t) => {
  const files = fixture(t)
  mkdirSync(files.state, { recursive: true })
  writeFileSync(files.log, Buffer.concat([Buffer.alloc(limit + 123, "a"), Buffer.from("legacy tail\n")]))
  run(files.env, 'log("new current")')
  const oldest = path.join(files.archive, "log.txt.1")
  assert.equal(statSync(oldest).size, limit)
  assert.ok(readFileSync(oldest, "utf8").endsWith("legacy tail\n"))
  assert.match(readFileSync(files.log, "utf8"), /new current/)

  run(files.env, `
    const text = "a".repeat(64 * 1024 - 100)
    for (let i = 0; i < 360; i++) log("record", i, text)
  `)
  assert.deepEqual(readdirSync(files.archive).sort(), ["log.txt.1", "log.txt.2", "log.txt.3"])
  assert.ok(statSync(files.log).size <= limit)
  for (let i = 1; i <= 3; i++) assert.ok(statSync(path.join(files.archive, `log.txt.${i}`)).size <= limit)
  const firstRecord = (file) => Number(/record (\d+)/.exec(readFileSync(file, "utf8"))[1])
  assert.ok(firstRecord(files.log) > firstRecord(path.join(files.archive, "log.txt.1")))
  assert.ok(firstRecord(path.join(files.archive, "log.txt.1")) > firstRecord(path.join(files.archive, "log.txt.2")))
})

test("independent writers recover a dead rotation owner and stay bounded", async (t) => {
  const files = fixture(t)
  const lock = path.join(files.state, ".log-rotation")
  mkdirSync(lock, { recursive: true })
  writeFileSync(files.log, Buffer.alloc(limit, "x"))
  const exited = run(files.env, "process.exit(0)")
  writeFileSync(path.join(lock, `${exited.pid}-Stale1`), "", { mode: 0o600 })

  await Promise.all(Array.from({ length: 4 }, (_, index) => new Promise((resolve, reject) => {
    const script = importLogger + `
      const data = "x".repeat(24 * 1024)
      for (let i = 0; i < 135; i++) log("worker-${index}", i, data)
    `
    const child = spawn(process.execPath, ["--input-type=module", "-e", script], {
      env: files.env, stdio: ["ignore", "ignore", "pipe"], timeout: 10000,
    })
    let stderr = ""
    child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk })
    child.on("error", reject)
    child.on("close", (code) => code === 0 ? resolve() : reject(new Error(stderr || `writer exited ${code}`)))
  })))
  assert.equal(existsSync(lock), false)
  assert.ok(readdirSync(files.archive).length > 0)
  for (const file of [files.log, ...readdirSync(files.archive).map((name) => path.join(files.archive, name))]) {
    assert.ok(statSync(file).size <= limit + 4 * 128 * 1024)
  }
  const contents = readFileSync(files.log, "utf8")
  assert.match(contents, /worker-[0-3]/)
})

test("does not follow a log symlink or mutate a suspicious archive", { skip: process.platform === "win32" }, (t) => {
  const files = fixture(t)
  const external = path.join(files.root, "external.txt")
  writeFileSync(external, "leave me alone\n")
  mkdirSync(files.state, { recursive: true })
  symlinkSync(external, files.log)
  run(files.env, 'log("do not append")')
  assert.equal(readFileSync(external, "utf8"), "leave me alone\n")

  rmSync(files.log)
  linkSync(external, files.log)
  run(files.env, 'log("do not append through a hard link")')
  assert.equal(readFileSync(external, "utf8"), "leave me alone\n")

  rmSync(files.log)
  writeFileSync(files.log, Buffer.alloc(limit, "x"))
  mkdirSync(files.archive)
  symlinkSync(external, path.join(files.archive, "log.txt.1"))
  run(files.env, 'log("do not rotate")')
  assert.equal(statSync(files.log).size, limit)
  assert.equal(readFileSync(external, "utf8"), "leave me alone\n")
  assert.deepEqual(readdirSync(files.archive), ["log.txt.1"])
})

test("refuses a symlinked state-directory ancestor", { skip: process.platform === "win32" }, (t) => {
  const files = fixture(t)
  const external = path.join(files.root, "external")
  mkdirSync(external)
  symlinkSync(external, files.env.XDG_STATE_HOME)
  run(files.env, 'log("do not create a directory or log through the link")')
  assert.deepEqual(readdirSync(external), [])
})
