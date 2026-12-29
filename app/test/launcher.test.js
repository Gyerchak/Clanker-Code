import test from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { closeSync, openSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

test("help and version exit without loading a session or creating state", t => {
  const cwd = mkdtempSync(path.join(tmpdir(), "clanker-flag-"))
  t.after(() => rmSync(cwd, { force: true, recursive: true }))
  const cli = fileURLToPath(new URL("../scripts/start.mjs", import.meta.url))
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url)))
  const run = flag => {
    const file = path.join(cwd, "stdout")
    const fd = openSync(file, "w")
    try {
      execFileSync(process.execPath, [cli, flag], {
        cwd, stdio: ["ignore", fd, "inherit"], timeout: 5000,
        env: { HOME: cwd, USERPROFILE: cwd, XDG_CONFIG_HOME: cwd, XDG_STATE_HOME: cwd, XDG_DATA_HOME: cwd },
      })
    } finally { closeSync(fd) }
    return readFileSync(file, "utf8").trim()
  }
  assert.equal(run("--version"), pkg.version)
  assert.equal(run("-v"), pkg.version)
  assert.match(run("--help"), /Usage: clanker/)
  assert.deepEqual(readdirSync(cwd), ["stdout"])
})
