import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

// Exercise the assembled app without host Node, npm, real providers, or a home
// directory shared with any running session.
const app = resolve(process.argv[2])
const expected = process.argv[3]
const suffix = process.platform === "win32" ? ".exe" : ""
const home = mkdtempSync(join(tmpdir(),"clanker-code-check-"))
try {
  assert.ok(expected)
  const bin = join(app,"bin")
  const exe = join(bin,"clanker"+suffix)
  const runtime = join(app,"runtime","node"+suffix)
  const cwd = join(home,"empty project")
  mkdirSync(cwd)
  const env = {
    PATH:home, HOME:home, USERPROFILE:home, XDG_DATA_HOME:home, XDG_CONFIG_HOME:home,
    XDG_CACHE_HOME:home, XDG_STATE_HOME:home, APPDATA:home, TEMP:home, TMPDIR:home,
    SystemRoot:process.env.SystemRoot, LANG:"en_US.UTF-8", TERM:"xterm-256color",
  }
  writeFileSync(join(home, "opencode" + (suffix ? ".cmd" : "")), "exit 93\n", {mode:0o755})
  const run = (binary,args,dir = cwd) => execFileSync(binary, args, {cwd:dir,env,encoding:"utf8",timeout:30000}).trim()
  assert.equal(run(exe,["--version"]),expected)
  assert.match(run(exe,["--help"]),/Usage: clanker/)
  assert.match(run(exe,["--doctor"]),/Runtime dependencies and native renderer found/)
  assert.ok(!existsSync(join(app,"personal")))
  for (const name of ["web/launch.mjs","src/remote/client.js","src/terminal/ptybridge.py","runtime/LICENSE","dist/web/index.html",
    "bin/clanker-web"+suffix,"bin/clanker-connect"+suffix]) assert.ok(existsSync(join(app,name)),name)
  assert.equal(JSON.parse(readFileSync(join(app,"package.json"))).version,expected)
  assert.match(run(runtime,["--experimental-ffi","--no-warnings","--input-type=module","-e",`
    import { readdirSync } from "node:fs"
    import { createTestRenderer } from "@opentui/core/testing"
    if (!readdirSync("src/themes").some(x => x.endsWith(".json"))) throw Error("No themes")
    const { renderer } = await createTestRenderer({width:136,height:30,exitSignals:[]})
    renderer.destroy()
    console.log("Renderer ready")
  `],app),/Renderer ready/)
  console.log("Validated",expected,process.platform,process.arch)
} finally { rmSync(home,{recursive:true,force:true}) }
