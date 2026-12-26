import test from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { readFileSync } from "node:fs"
import { compactLog } from "../tools/quality/compact.mjs"

const repeat = (size, fn) => Array.from({length: size}, (_, i) => fn(i)).join("\n")

test("cargo preserves source locations, separate errors, and final outcome", () => {
  const log = [
    repeat(1000, i => "   Compiling pkg-" + i),
    "\x1b[31merror[E0308]: mismatched types\x1b[0m",
    "  --> src/one.rs:2:5", "  2 | f(x)", "    |   ^ expected bool",
    repeat(500, i => "test suite::check_" + i + " ... ok"),
    "error[E0308]: mismatched types",
    "  --> src/two.rs:7:1", "  7 | g(y)", "    |   ^ expected i32",
    "error: could not compile app due to 2 previous errors",
  ].join("\r\n") + "\r\n"
  const out = compactLog(log)
  assert.equal(out.originalLines, 1509)
  assert.equal(out.originalChars, log.length)
  assert.equal(out.omittedLines, 1500)
  assert.equal(out.omittedDiagnostics, 0)
  assert.equal(out.text.match(/error\[E0308\]/g).length, 2)
  assert.match(out.text, /one\.rs:2:5[\s\S]*expected bool[\s\S]*two\.rs:7:1[\s\S]*expected i32/)
  assert.match(out.text, /2 previous errors$/)
  assert.doesNotMatch(out.text, /\x1b|\r|Compiling|suite::/)
})

test("npm strips terminal progress, collapses repeats and keeps cause, path and exit status", () => {
  const log = ["[ 12%] step\r[ 50%] step", "npm http fetch GET 200 cache",
    ...Array(200).fill("npm warn deprecated old package"),
    "npm ERR! code EACCES", "npm ERR! path /tmp/repo/a", "Caused by: permission denied", "exit code 1"].join("\n")
  const out = compactLog(log)
  assert.equal(out.text.match(/deprecated/g).length, 1)
  assert.match(out.text, /EACCES\nnpm ERR! path \/tmp\/repo\/a\nCaused by: permission denied\nexit code 1$/)
  assert.equal(out.omittedLines, 202)
})

test("pytest keeps contextual assertions and summary ahead of ordinary lines", () => {
  const noise = repeat(1000, i => "fixture " + i)
  const out = compactLog([noise, "test_math.py::test_green PASSED [ 50%]", ">   assert val == 42",
    "E   assert 19 == 42", "tests/test_math.py:18: AssertionError", noise, "FAILED test_math.py::test_val",
    "=== 1 failed, 1 passed in 0.1s ==="].join("\n"), {maxLines: 8})
  assert.match(out.text, /assert val == 42\nE   assert 19 == 42\ntests\/test_math.py:18/)
  assert.match(out.text, /FAILED test_math.py::test_val\n=== 1 failed, 1 passed/)
  assert.doesNotMatch(out.text, /test_green/)
  assert.equal(out.omittedDiagnostics, 0)
})

test("bounded output accounts for diagnostics and clips giant lines visibly", () => {
  const log = repeat(100, i => "error: failure " + i) + "\nProcess stopped"
  const out = compactLog(log, {maxLines: 4})
  assert.equal(out.omittedDiagnostics, 97)
  assert.match(out.text, /97 omitted, 97 diagnostics/)
  assert.match(out.text, /Process stopped$/)
  const huge = "error: " + "🔥".repeat(9000) + " src/app.js:321"
  const clipped = compactLog(huge, {maxChars: 80})
  assert.equal(clipped.truncatedLines, 1)
  assert.match(clipped.text, /error: .*….*src\/app.js:321$/)
  for (const maxChars of [1, 2, 3, 10, 32, 63, 64, 80, 512]) {
    const result = compactLog(huge + "\n" + log, {maxChars, maxLines: 3})
    assert.ok(result.text.length <= maxChars)
    assert.ok(result.text.split("\n").length <= 3)
    assert.ok(result.text.isWellFormed())
    assert.match(result.text, /…/)
  }
  assert.throws(() => compactLog("", {maxLines: 0}), /maxLines/)
  assert.throws(() => compactLog("", {maxChars: NaN}), /maxChars/)
})

test("diagnostics inside progress lines survive filtering", () => {
  const log = "[ 10%] compiling\n[ 50%] file.c:19:2: note: declared here\nnpm verbose stack at main (index.js:44:9)\nChecking dependency failed"
  const out = compactLog(log)
  assert.equal(out.omittedLines, 1)
  assert.match(out.text, /file.c:19:2[\s\S]*index.js:44:9[\s\S]*dependency failed/)
})

test("empty, short and progress-only logs", () => {
  assert.equal(compactLog("").originalLines, 0)
  assert.equal(compactLog("ok\n").text, "ok")
  assert.equal(compactLog("one\ntwo").text, "one\ntwo")
  assert.match(compactLog("Compiling a\nCompiling b").text, /Compiling b$/)
})

test("CLI reads stdin or a file, ordinary imports do not run it", () => {
  const module = new URL("../tools/quality/compact.mjs", import.meta.url)
  const file = fileURLToPath(import.meta.url)
  const run = (...args) => spawnSync(process.execPath, args, {input: "example\nexample\n", encoding: "utf8"})
  const cli = fileURLToPath(module)
  assert.equal(run(cli).stdout, "[… 1 omitted] example\n")
  assert.equal(run(cli, file).stdout, compactLog(readFileSync(file, "utf8")).text + "\n")
  assert.equal(run(cli, file, file).status, 2)
  const imported = run("--input-type=module", "-e", "import " + JSON.stringify(module.href))
  assert.equal(imported.status, 0)
  assert.equal(imported.stdout, "")
})
