import test from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

test("local diagnosis keeps takes separate, omits unsupported scores and refuses overwrite", t => {
  if (spawnSync("python3", ["-c", "import numpy, PIL"]).status !== 0)
    return t.skip("Requires Python, NumPy and Pillow")
  const dir = mkdtempSync(path.join(tmpdir(), "clanker-diagnose-"))
  t.after(() => rmSync(dir, {recursive:true, force:true}))
  const cli = fileURLToPath(new URL("../tools/studio/diagnose.py", import.meta.url))
  const images = ["workflow.png", "phone.png"].map(file =>
    ["../public/", "../../"].map(base => fileURLToPath(new URL(base+file, import.meta.url))).find(p=>existsSync(p)))
  if (!images.every(Boolean)) return t.skip("Public screenshots unavailable")
  const run = (style, out) => spawnSync("python3", [cli, "--style", style,
    ...images.flatMap(file=>["--candidate",file]), "--out",out], {cwd:dir, encoding:"utf8", timeout:15000})
  const read = folder => readFileSync(path.join(dir,folder,"diagnosis.json"),"utf8")
  const first = run("avatar-korra", "measured")
  assert.equal(first.status, 0, first.stderr)
  const text = read("measured")
  const result = JSON.parse(text)
  assert.equal(result.status, "single-reference")
  assert.equal(result.takes.length, 2)
  for (const take of result.takes) {
    assert.equal(take.samples.length, 1)
    assert.equal(take.samples[0].seconds, null)
    assert.ok(Number.isFinite(take.distance))
    assert.ok(take.differences.length && take.differences.length <= 3)
  }
  assert.notEqual(run("jojo-ova","measured").status, 0)
  assert.equal(read("measured"),text)
  const missing = run("jojo-ova","missing")
  assert.equal(missing.status, 0, missing.stderr)
  const fallback = JSON.parse(read("missing"))
  assert.equal(fallback.targets, null)
  assert.ok(fallback.cue)
  assert.ok(fallback.takes.every(take=>!("distance" in take) && !take.differences.length))
})
