import test from "node:test"
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const launcher = fileURLToPath(new URL("../bin/clanker-window", import.meta.url))
function mock(t, terminal) {
  const cwd = mkdtempSync(join(tmpdir(), "clanker-window-"))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  mkdirSync(join(cwd, "alacritty-config"))
  const config = join(cwd, "alacritty-config")
  writeFileSync(join(cwd, terminal), '#!/bin/sh\nprintf "%s\\n" "$@"\n', { mode: 0o755 })
  const env = {
    PATH: cwd + ":" + process.env.PATH, HOME: cwd, XDG_CONFIG_HOME: config,
    CLANKER_NODE: process.execPath, TERMINAL: terminal,
  }
  const args = ["--title", "Test box", "command path", "one argument"]
  const launch = (base = "") => execFileSync(launcher, args, {
    cwd, env: { ...env, CLANKER_WINDOW_BASE: base }, encoding: "utf8",
  }).trimEnd().split("\n")
  return { config, launch }
}

test("Alacritty adds the original sidebar once and preserves configured rows", { skip: process.platform !== "linux" }, t => {
  try { execFileSync("python3", ["-I", "-c", "import tomllib"]) }
  catch { return t.skip("Python tomllib unavailable") }
  const { config, launch } = mock(t, "alacritty")
  writeFileSync(join(config, "base.toml"), "[window]\ndimensions = { columns = 100, lines = 30 }\n")
  writeFileSync(join(config, "alacritty.toml"), '[general]\nimport = ["base.toml"]\n')
  const args = launch()
  assert.ok(args.includes("window.dimensions.columns=136"))
  assert.ok(args.includes("window.dimensions.lines=30"))
  assert.deepEqual(args.slice(-5), ["--title", "Test box", "-e", "command path", "one argument"])
  assert.ok(!launch("off").some(arg => arg.includes("dimensions")))
  writeFileSync(join(config, "alacritty.toml"), "[window.dimensions]\ncolumns=0\nlines=0\n")
  assert.ok(!launch().some(arg => arg.includes("dimensions")))
})

test("explicit normal geometry uses the sidebar at that width", { skip: process.platform !== "linux" }, t => {
  const { launch } = mock(t, "foot")
  assert.equal(launch("80x24")[0], "--window-size-chars=110x24")
  assert.equal(launch("120x40")[0], "--window-size-chars=162x40")
  assert.deepEqual(launch("invalid"), ["--title", "Test box", "command path", "one argument"])
})
