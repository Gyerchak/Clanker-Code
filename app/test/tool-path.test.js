import test from "node:test"
import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { delimiter, dirname, join } from "node:path"
import { tmpdir } from "node:os"
import { applyToolPath, toolPathDirs, writeToolShims } from "../src/context/tool-path.js"

test("session PATH exposes installed REA and REA-Media commands without replacing existing entries", () => {
  const root = join(tmpdir(), "clanker tool path")
  const data = join(root, "data")
  const home = join(root, "home")
  const base = ["/usr/bin", "/bin"].join(delimiter)
  const env = { PATH: base, HOME: home, XDG_DATA_HOME: data }
  const settings = {
    rea: {
      cliPath: join(data, "clanker-code/tools/rea/node_modules/rea-agents/scripts/rea.mjs"),
      nodePath: join(root, "node/bin/node"),
    },
    reaAnimation: {
      pythonPath: join(data, "clanker-code/tools/rea-animation/.venv/bin/python"),
    },
  }
  const dirs = [
    join(data, "clanker-code/tools/bin"),
    join(data, "clanker-code/tools/rea-animation/.venv/bin"),
  ]
  assert.deepEqual(toolPathDirs(settings, env), dirs)
  assert.deepEqual(applyToolPath(settings, env), dirs)
  assert.equal(env.PATH, [base, ...dirs].join(delimiter))
  assert.deepEqual(applyToolPath(settings, env), dirs)
  assert.equal(env.PATH, [base, ...dirs].join(delimiter))

  const next = { ...settings, reaAnimation: { pythonPath: join(root, "other/.venv/bin/python") } }
  const nextDirs = [dirs[0], join(root, "other/.venv/bin")]
  assert.deepEqual(applyToolPath(next, env), nextDirs)
  assert.equal(env.PATH, [base, ...nextDirs].join(delimiter))
})

test("default tool folders are derived from the data directory and selected Python overrides", () => {
  const root = join(tmpdir(), "clanker default path")
  const data = join(root, "data")
  const home = join(root, "home")
  const env = { HOME: home, XDG_DATA_HOME: data, PATH: [ "/usr/bin" ].join(delimiter) }
  const defaults = toolPathDirs({}, env)
  assert.deepEqual(defaults, [
    join(data, "clanker-code/tools/bin"),
    join(data, "clanker-code/tools/rea-animation/.venv", process.platform === "win32" ? "Scripts" : "bin"),
  ])
  const overridden = toolPathDirs({}, {
    ...env,
    CLANKER_REA_ANIMATION_PYTHON: join(root, "venv/bin/python"),
  })
  assert.deepEqual(overridden, [
    join(data, "clanker-code/tools/bin"),
    join(root, "venv/bin"),
  ])
})

test("REA command shims pin the configured Node runtime and package entry point", t => {
  const root = mkdtempSync(join(tmpdir(), "clanker-shims-"))
  t.after(()=>rmSync(root,{recursive:true,force:true}))
  const node = join(root, "node/bin/node")
  mkdirSync(dirname(node),{recursive:true})
  writeFileSync(node,"")
  const cli = join(root, "tools/rea/node_modules/rea-agents/scripts/rea.mjs")
  mkdirSync(dirname(cli),{recursive:true})
  writeFileSync(cli,"")
  writeFileSync(join(dirname(dirname(cli)),"package.json"), JSON.stringify({ name:"rea-agents", version:"7.2.0" }))
  const env = { HOME:root, XDG_DATA_HOME:join(root,"data"), PATH:"/usr/bin" }
  const dir = writeToolShims({ rea:{ cliPath:cli, nodePath:node } }, env)
  assert.equal(dir, join(root,"data/clanker-code/tools/bin"))
  const file = join(dir, process.platform === "win32" ? "rea.cmd" : "rea")
  const text = readFileSync(file,"utf8")
  assert.match(text, /rea\.mjs/)
  assert.match(text, /node/)
})
