import test from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { closeSync, copyFileSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"

const sdk = "@anthropic-ai/claude-agent-sdk"
async function fixture(t, platform = "linux") {
  const root = mkdtempSync(path.join(tmpdir(), "clanker doctor "))
  t.after(() => rmSync(root, { recursive:true, force:true }))
  const file = name => path.join(root, name)
  const put = (name, value = "throw Error('Do not execute the fixture')", mode = 0o644) => {
    mkdirSync(path.dirname(file(name)), {recursive:true})
    writeFileSync(file(name), value, {mode})
  }
  for (const name of ["scripts/start.mjs", "scripts/doctor.mjs", "src/context/help.js", "src/context/acpclients.js", "src/context/sdk-loader.js"]) {
    mkdirSync(path.dirname(file(name)), {recursive:true})
    copyFileSync(new URL("../" + name, import.meta.url),file(name))
  }
  put("package.json", JSON.stringify({ type:"module", version:"1.2.3" }))
  mkdirSync(file("empty home"))
  const command = name => put("fake bin/" + name + (platform === "win32" ? ".cmd" : ""), "exit 97", 0o755)
  const pkg = name => {
    put("node_modules/" + name + "/package.json", JSON.stringify({ name, main:"index.js" }))
    put("node_modules/" + name + "/index.js")
  }
  const install = () => {
    for (const name of ["npm","clanker"]) command(name)
    const native = "@opentui/core-" + platform + "-x64"
    for (const name of ["@opentui/core","@opentui/solid","diff","solid-js","zod",native]) pkg(name)
    put("node_modules/" + native + "/" + (platform === "win32" ? "opentui.dll" : "libopentui.so"))
    for (const name of ["mcp","stdio"]) put("node_modules/@modelcontextprotocol/sdk/server/" + name + ".js")
    put("dist/live.json", JSON.stringify({ version:"1.2.3" }))
    for (const name of ["dist/index.js","dist/web/index.html","dist/web/app.js","dist/web/style.css",
      "dist/web/icon.svg","scripts/renderer-ffi.cjs"]) put(name)
  }
  const { diagnose } = await import(pathToFileURL(file("scripts/doctor.mjs")))
  const env = { PATH:file("fake bin"), HOME:file("empty home"), USERPROFILE:file("empty home") }
  const check = changes => diagnose({ platform, arch:"x64", env, home:env.HOME, node:"26.4.0",
    executable:file("node/bin/node"), systemDirs:[], ...changes })
  return { file, env, check, install, put, command, pkg }
}

test("doctor detects optional ACP executables alongside built-in Clanker-Code", async t => {
  for (const bin of ["vibe-acp", "hermes", "omp", "agy"]) {
    const { install, command, check } = await fixture(t)
    install()
    assert.equal(check().ok, true)
    assert.match(check().lines.join("\n"), /Clanker-Code · built in/)
    command(bin)
    const report = check()
    assert.equal(report.ok, true)
    assert.ok(report.lines.some(line => line.includes("[OK]") && line.endsWith(bin + " found")))
  }
})

test("fresh --doctor and direct entry work without dependencies, startup, credentials or state", async t => {
  const {file,env} = await fixture(t)
  for (const args of [["scripts/start.mjs","--doctor"],["scripts/doctor.mjs"]]) {
    const fd = openSync(file("output"), "w")
    try {
      const result = spawnSync(process.execPath, args, {cwd:file("."),stdio:["ignore",fd,fd], timeout:5000,
        env:{...env, OPENAI_API_KEY:"PRIVATE_FIXTURE", XDG_CONFIG_HOME:env.HOME, XDG_STATE_HOME:env.HOME,
          XDG_DATA_HOME:env.HOME, SystemRoot:process.env.SystemRoot} })
      assert.ifError(result.error)
      assert.equal(result.status,1)
    } finally { closeSync(fd) }
    const report = readFileSync(file("output"),"utf8")
    assert.match(report,/Clanker-Code 1\.2\.3/)
    assert.match(report,/npm run setup/)
    assert.match(report,/dist\/live.json/)
    assert.doesNotMatch(report,/PRIVATE_FIXTURE|Do not execute/)
    assert.deepEqual(readdirSync(env.HOME),[])
  }
})

test("doctor checks both Codex commands, version floor and build consistency", async t => {
  const { check, install, put, command } = await fixture(t)
  install()
  command("codex")
  assert.equal(check().ok,true)
  assert.match(check().lines.join("\n"),/codex found, codex-acp missing/)
  command("codex-acp")
  assert.equal(check().ok,true)
  assert.equal(check({node:"26.3.9"}).ok,false)
  assert.equal(check({node:"27.0.0"}).ok,true)
  put("dist/live.json",'{"version":"1.0.1"}')
  assert.equal(check().ok,false)
  assert.match(check().lines.join("\n"),/differs from package/)
})

test("a Claude SDK needs an executable, and an explicit missing path prevents bundled fallback", async t => {
  const { check, install, put, pkg, env } = await fixture(t)
  install()
  pkg(sdk)
  assert.match(check().lines.join("\n"), /Claude Code · SDK found, claude missing/)
  put("node_modules/" + sdk + "-linux-x64/claude","exit 97",0o755)
  assert.equal(check().ok,true)
  assert.match(check().lines.join("\n"),/bundled runtime found/)
  const invalid = check({env:{...env, CLAUDE_CODE_PATH:"missing-override"}})
  assert.match(invalid.lines.join("\n"), /configured executable missing/)
  assert.doesNotMatch(invalid.lines.join("\n"),/missing-override/)
})

test("Windows PATH accepts quoted directories and .cmd shims, checking both remaining harnesses", async t => {
  const { check, install, command, env } = await fixture(t,"win32")
  install()
  command("opencode")
  command("dsh")
  const report = check({env:{ Path:'"'+env.PATH+'";', PATHEXT:".EXE;.CMD" }})
  assert.equal(report.ok,true)
  assert.match(report.lines.join("\n"),/opencode found/)
  assert.match(report.lines.join("\n"),/dsh found/)
  assert.match(report.lines.join("\n"),/clanker on PATH/)
})

test("prebuilt installs work without host npm and can load a separate per-user SDK", async t => {
  const {check,install,put,file,env}=await fixture(t)
  install()
  rmSync(file("fake bin/npm"))
  put("runtime/node","fixture",0o755)
  const data = file("empty home/.local/share/clanker-code/claude-sdk/node_modules/")
  put(path.relative(file("."), path.join(data,sdk,"package.json")), JSON.stringify({name:sdk,main:"index.js"}))
  put(path.relative(file("."), path.join(data,sdk,"index.js")))
  put("fake bin/claude","exit 97",0o755)
  const report=check()
  assert.equal(report.ok,true)
  assert.match(report.lines.join("\n"),/Bundled runtime · npm optional/)
  assert.match(report.lines.join("\n"),/Claude Code · SDK found/)
  assert.match(check({env:{...env,XDG_DATA_HOME:file("another-account")}}).lines.join("\n"),/Claude Code · SDK missing/)
})
