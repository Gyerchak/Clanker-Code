import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { copyFileSync, mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import test from "node:test"

const builder = fileURLToPath(new URL("./launcher.mjs", import.meta.url))
const windows = process.platform === "win32"
const suffix = windows ? ".exe" : ""

test("portable launchers use bundled Node and preserve the invocation", () => {
  const cache = path.join(homedir(), ".cache", "clanker-tests")
  mkdirSync(cache, { recursive: true })
  const scratch = mkdtempSync(path.join(cache, "portable-launcher-"))
  try {
    const staged = path.join(scratch, "staged")
    const cwd = path.join(scratch, "cwd")
    mkdirSync(cwd)
    mkdirSync(path.join(staged, "runtime"), { recursive: true })
    copyFileSync(process.execPath, path.join(staged, "runtime", "node" + suffix))
    for (const [launcher, entry] of [
      ["clanker", "scripts/start.mjs"],
      ["clanker-web", "web/launch.mjs"],
      ["clanker-connect", "src/remote/client.js"],
    ]) {
      const file = path.join(staged, entry)
      mkdirSync(path.dirname(file), { recursive: true })
      writeFileSync(file, `
        console.log(JSON.stringify({
          launcher: ${JSON.stringify(launcher)}, cwd: process.cwd(), runtime: process.execPath,
          args: process.argv.slice(2), flags: process.execArgv,
          display: process.env.WAYLAND_DISPLAY, recover: process.env.CLANKER_RECOVER_LAUNCH,
          legacyRecover: process.env.ACODE_RECOVER_LAUNCH,
        }))
        process.exitCode = 37
      `)
    }

    execFileSync(process.execPath, [builder, staged], { cwd, stdio: "inherit" })
    const root = path.join(scratch, "relocated Clanker-Code żółć")
    renameSync(staged, root)
    const args = ["", "with spaces", 'double"quote', "line\nbreak", 'backslash\\"quote', "trailing\\", "雪", "%PATH% & |"]
    const env = {
      ...process.env, PATH: cwd, CLANKER_RECOVER_LAUNCH: "1", ACODE_RECOVER_LAUNCH: "1",
      WAYLAND_DISPLAY: "", CLANKER_WAYLAND_DISPLAY: "stub-wayland", ACODE_WAYLAND_DISPLAY: "old-wayland",
    }
    // Set just one PATH spelling when the host uses a case-insensitive environment.
    for (const key of Object.keys(env)) {
      if (key !== "PATH" && key.toUpperCase() === "PATH") delete env[key]
    }
    const run = (binary, launcher) => {
      const result = spawnSync(binary, args, { cwd, env, encoding: "utf8" })
      assert.ifError(result.error)
      assert.equal(result.status, 37, result.stderr)
      const report = JSON.parse(result.stdout)
      assert.equal(report.launcher, launcher)
      assert.equal(report.cwd, cwd)
      assert.equal(report.runtime, path.join(root, "runtime", "node" + suffix))
      assert.deepEqual(report.args, args)
      assert.deepEqual(report.flags, launcher === "clanker" ? ["--experimental-ffi", "--no-warnings"] : [])
      assert.equal(report.recover, launcher === "clanker-connect" ? "1" : undefined)
      assert.equal(report.legacyRecover, launcher === "clanker-connect" ? "1" : undefined)
      if (launcher === "clanker" && !windows) assert.equal(report.display, "stub-wayland")
    }
    for (const launcher of ["clanker", "clanker-web", "clanker-connect"]) {
      run(path.join(root, "bin", launcher + suffix), launcher)
    }
    if (!windows) {
      delete env.CLANKER_WAYLAND_DISPLAY
      delete env.CCODE_WAYLAND_DISPLAY
      env.ACODE_WAYLAND_DISPLAY = "stub-wayland"
      run(path.join(root, "bin", "clanker"), "clanker")
      symlinkSync(path.relative(cwd, path.join(root, "bin", "clanker-web")), path.join(cwd, "first"))
      symlinkSync("first", path.join(cwd, "clanker-alias"))
      run("clanker-alias", "clanker-web")
    }
  } finally {
    // A just-exited launcher can keep its directory locked briefly on Windows.
    rmSync(scratch, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 })
  }
})
