import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { setTimeout as delay } from "node:timers/promises"
import { createServerProcess } from "../src/context/server-process.js"

function launch(t, source, args = [], command = process.execPath) {
  const cwd = mkdtempSync(join(tmpdir(), "server-process-"))
  const chunks = []
  const exits = []
  const { promise, resolve } = Promise.withResolvers()
  const server = createServerProcess({
    command, args: ["-e", source, "--", ...args], cwd,
    env: { ...process.env, HOME: cwd, XDG_CONFIG_HOME: cwd, XDG_CACHE_HOME: cwd, XDG_DATA_HOME: cwd, XDG_STATE_HOME: cwd },
    onOutput(text) { chunks.push(text) },
    onExit(result) { exits.push(result); resolve(result) },
  })
  t.after(async () => {
    await server.stop()
    rmSync(cwd, { force: true, recursive: true })
  })
  async function waitFor(pattern) {
    for (let i = 0; i < 250; i++) {
      const match = chunks.join("").match(pattern)
      if (match) return match[1]
      await delay(20)
    }
    assert.fail("Missing output " + pattern + " in " + chunks.join("").slice(-300))
  }
  return { server, waitFor, chunks, exits, exit: promise }
}

const listen = `
  const server = require("node:http").createServer((req, res) => res.end("preview"))
  server.listen(0, "127.0.0.1", () => console.log("port=" + server.address().port + "!"))
`

test("preview stays reachable across callbacks, with independent input and shutdown", async t => {
  const a = launch(t, listen + `
    console.error(process.argv[1])
    process.stdin.once("data", data => console.log("input=" + data))
  `, ["$HOME && literal"])
  const b = launch(t, listen)
  const url = async p => "http://127.0.0.1:" + await p.waitFor(/port=(\d+)!/)
  const [first, second] = await Promise.all([url(a), url(b)])
  await a.waitFor(/\$HOME && literal/)
  assert.equal(a.server.write("restart\n"), true)
  await a.waitFor(/input=restart/)
  assert.equal(await (await fetch(first)).text(), "preview")
  const stopping = a.server.stop()
  assert.equal(a.server.stop(), stopping)
  assert.equal(await stopping, true)
  assert.equal(a.server.write("restart"), false)
  assert.equal(a.exits.length, 1)
  await assert.rejects(fetch(first))
  assert.equal(await (await fetch(second)).text(), "preview")
})

test("stopping a wrapper cleans up even a child ignoring TERM", async t => {
  const script = 'process.on("SIGTERM", () => {});' + listen
  const p = launch(t, `
    require("node:child_process").spawn(process.execPath, ["-e", process.argv[1]], { stdio: "inherit" })
  `, [script])
  const port = await p.waitFor(/port=(\d+)!/)
  assert.equal(await p.server.stop(), true)
  await assert.rejects(fetch("http://127.0.0.1:" + port))
  assert.equal(p.exits.length, 1)
})

test("failed launch reports one error and can be stopped safely", async t => {
  const p = launch(t, "", [], join(tmpdir(), "nonexistent-server-" + crypto.randomUUID()))
  assert.equal((await p.exit).error.code, "ENOENT")
  assert.equal(await p.server.stop(), true)
  p.server.forceStop()
  assert.equal(p.exits.length, 1)
})

test("normal exit drains output in bounded chunks", async t => {
  const p = launch(t, 'process.stdout.write("x".repeat(100000)); process.exitCode = 7')
  assert.equal((await p.exit).code, 7)
  assert.equal(p.chunks.join(""), "x".repeat(100000))
  assert.ok(p.chunks.every(text => text.length <= 16384))
})

test("forceStop shuts down a live server and tolerates repeated calls", async t => {
  const p = launch(t, listen)
  const port = await p.waitFor(/port=(\d+)!/)
  p.server.forceStop()
  p.server.forceStop()
  assert.equal(await p.server.stop(), true)
  assert.equal(p.exits.length, 1)
  await assert.rejects(fetch("http://127.0.0.1:" + port))
})

test("a wrapper exiting on its own does not leave a listening descendant", {
  skip: process.platform === "win32", timeout: 5000,
}, async t => {
  const p = launch(t, `
    const child = require("node:child_process").spawn(process.execPath, ["-e", process.argv[1]])
    child.stdout.once("data", data => process.stdout.write(data, () => process.exit(0)))
  `, [listen])
  const port = await p.waitFor(/port=(\d+)!/)
  assert.equal((await p.exit).code, 0)
  await assert.rejects(fetch("http://127.0.0.1:" + port))
})
