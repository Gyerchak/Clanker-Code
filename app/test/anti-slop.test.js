import test from "node:test"
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { analyze, filters, optimize } from "../tools/anti-slop/index.mjs"

const ids = (text, options) => analyze(text, options).findings.map(f => f.id)

test("anti-slop groups and levels can be selected independently", () => {
  assert.deepEqual(filters.map(f => f.id), ["prose", "evidence", "structure", "code", "design", "motion"])
  const source = "Certainly! Research shows this game-changing process works seamlessly."
  assert.deepEqual(ids(source, { enabled: [] }), [])
  assert.deepEqual(ids(source, { enabled: ["evidence"] }), ["anonymous-source"])
  assert.deepEqual(ids(source, { enabled: ["prose"], level: "light" }), ["stock-opening"])
  assert.deepEqual(ids(source), ["stock-opening", "anonymous-source", "hype"])
  assert.ok(ids(source, { level: "strict" }).includes("vague-benefit"))
  assert.throws(() => analyze("", { enabled: ["typo"] }), /filter/)
  assert.throws(() => analyze("", { level: "typo" }), /strict/)
  assert.throws(() => analyze("", { limit: -1 }), /limit/)
})

test("anti-slop local suggestions preserve line endings, positions, capitalization and language", () => {
  const original = "Certainly! Absolutely! In order to run, use this.\r\nW chwili obecnej jest dobrze.\r\nDue to the fact that I left, they changed plans."
  const result = optimize(original)
  assert.equal(result.text, "To run, use this.\r\nTeraz jest dobrze.\r\nBecause I left, they changed plans.")
  assert.deepEqual(result.changes.map(c => [c.line, c.column]), [[1,1], [1,24], [2,1], [3,1]])
  assert.equal(optimize(result.text).changes.length, 0)
  assert.equal(optimize("Certainly! In today’s fast-paced world, it is important to note that the report may change.").text, "The report may change.")
  assert.equal(optimize("Warto zauważyć, że nasz test trwał sekundę.").text, "Nasz test trwał sekundę.")
  assert.equal(optimize(original, { enabled: [] }).text, original)
  assert.equal(optimize("It’s not X. It’s Y.").text, "It’s not X. It’s Y.")
})

test("anti-slop skips Markdown code, quotes, citations and examples", () => {
  const original = [
    "---", "Certainly! Wrong.", "---", "~~~js", "try {} catch {}", "Certainly! Wrong.", "~~~",
    "> Great question! Hello.", "    Certainly! Wrong.", "`In order to run`", "He said “Great question! Research shows this.”",
    "“A quote", "Certainly! Wrong.", "ends here.”", "Research shows this [1].", "Studies show this (Brown, 2022).",
    "Certainly! See https://example.org", "A test ran 30% faster than the previous build.",
  ].join("\n")
  assert.equal(optimize(original).text, original)
  assert.deepEqual(ids(original), ["stock-opening"])
  assert.deepEqual(ids("Badania pokazują, że to działa."), ["anonymous-source"])
  assert.deepEqual(ids("This runs 25% faster."), ["missing-baseline"])
})

test("anti-slop reports rhythm, attribution, media cues and repeated content without rewriting", () => {
  const source = ["# First", "### Third", "It’s not X. It’s Y.", "- We offer tea", "- We offer cakes", "- We offer fruit",
    "A—B—C—D.", "Use generic upbeat background music.", "The exact same point appears twice.", "The exact same point appears twice."].join("\n")
  assert.deepEqual(ids(source), ["heading-gap", "scripted-contrast", "list-rhythm", "dash-cluster", "generic-cue", "duplicate-line"])
  assert.equal(optimize(source).text, source)
})

test("anti-slop protects source and distinguishes advisory code and interface checks", () => {
  const code = [
    '// catch {}', '/*', 'try {} catch {}', '*/', 'const a = "In order to test, catch {}";', 'try { read() } catch (e) {}',
    'const input = it as unknown as Data', 'if (items.filter(x => x.active).length > 0) read()', "class AccountServiceFactory {}",
  ].join("\n")
  const report = optimize(code, { filename: "test.ts", level: "strict" })
  assert.equal(report.text, code)
  assert.deepEqual(report.findings.map(f => f.id), ["empty-catch", "double-cast", "redundant-pass", "stacked-roles"])
  assert.equal(report.findings[0].line, 6)
  const css = "/* transition: all */\nbutton { outline: none; transition: all .2s; animation: move 2s infinite; }"
  const options = { filename: "a.css", level: "strict" }
  assert.deepEqual(ids(css, options), ["focus-outline", "transition-all", "loop", "motion-preference"])
  assert.deepEqual(ids(css + "\n@media (prefers-reduced-motion: reduce) {}", options), ["focus-outline", "transition-all", "loop"])
  assert.deepEqual(ids('<div class="card bg-clip-text"><div class="card"><div class="card">'), ["gradient-text", "card-grid"])
})

test("anti-slop caps detail without losing counts or discarded text", () => {
  const report = analyze("Research shows A.\nResearch shows B.\n" + "[".repeat(9000), { limit: 1 })
  assert.equal(report.counts.evidence, 2)
  assert.equal(report.total, 2)
  assert.equal(report.findings.length, 1)
  assert.equal(report.skippedLines, 1)
  assert.equal(report.truncated, true)
  const long = "x".repeat(1024 * 1024 + 1)
  assert.equal(optimize(long).text, long)
  assert.equal(analyze(long).partial, true)
})

test("anti-slop CLI handles spaced paths, JSON, stdin, malformed arguments and never writes back", t => {
  const cli = fileURLToPath(new URL("../tools/anti-slop/cli.mjs", import.meta.url))
  const run = (args, input = "") => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", input })
  const folder = mkdtempSync(join(tmpdir(), "anti slop "))
  t.after(() => rmSync(folder, { force: true, recursive: true }))
  const file = join(folder, "some text.md")
  const input = "In order to start, click Run.\n"
  writeFileSync(file, input)
  const check = run(["check", "--json", file])
  assert.equal(check.status, 1)
  assert.equal(JSON.parse(check.stdout).total, 1)
  const preview = run(["preview", file])
  assert.equal(preview.status, 0)
  assert.match(preview.stdout, /\+To start, click Run\./)
  assert.equal(readFileSync(file, "utf8"), input)
  assert.equal(JSON.parse(run(["preview", "--json", "-"], input).stdout).text, "To start, click Run.\n")
  const fenced = "~~~js\ntry {} catch {}\n~~~"
  assert.equal(run(["check"], fenced).status, 0)
  const code = run(["check", "--json", "--code-blocks"], fenced)
  assert.equal(code.status, 1)
  assert.equal(JSON.parse(code.stdout).findings[0].line, 2)
  assert.equal(run(["--only", "motion"], input).status, 0)
  assert.equal(run(["--level", "typo"]).status, 2)
  assert.equal(run([], "\0").status, 2)
})

test("anti-slop opt-in fenced source checks retain parent coordinates and never edit blocks", () => {
  const text = [
    "In order to run the task, press Enter.",
    "  ~~~JavaScript title=demo", "  try {} catch {}", "  ~~~~",
    "````typescript", "const value = data as unknown as Entry", "````",
    "```tsx", '<button className="transition-all">In order to run</button>', "```",
    "~~~html", '<h1 class="bg-clip-text">Research shows this.</h1>', "~~~",
    "```css", ".x { outline: none; }", "```",
    "Certainly! Done.",
  ].join("\r\n")
  assert.deepEqual(ids(text), ["wordy-purpose", "stock-opening"])
  const result = optimize(text, { codeBlocks: true, filename: "reply.md" })
  assert.deepEqual(result.findings.map(f => [f.id, f.line, f.column]), [
    ["wordy-purpose", 1, 1], ["empty-catch", 3, 10], ["double-cast", 6, 20],
    ["transition-all", 9, 20], ["gradient-text", 12, 12], ["focus-outline", 15, 6], ["stock-opening", 17, 1],
  ])
  assert.equal(result.text, text.replace("In order to", "To").replace("Certainly! ", ""))
  assert.equal(result.changes.length, 2)
  assert.deepEqual(ids(text, { codeBlocks: true, enabled: ["motion"] }), ["transition-all"])
  assert.throws(() => analyze(text, { codeBlocks: "false" }), /boolean/)
})

test("anti-slop isolates code block comments, quotes, visual state and review limits", () => {
  const source = [
    "~~~js", "/* catch {}", "~~~", "~~~ts", "catch {}", "~~~",
    "~~~html", "<!--", '<div class="transition-all">', "-->", '<div class="card"><div class="card">', "~~~",
    "~~~jsx", '<div className="card">', "~~~",
    "~~~css", "@media (prefers-reduced-motion: reduce) {}", "~~~",
    "~~~css", ".a { animation: pulse 2s infinite; }", "~~~",
    "~~~mjs", 'const s = "catch {}";', "try {} catch {}",
  ].join("\n")
  const opts = { codeBlocks: true, level: "strict" }
  assert.deepEqual(ids(source, opts), ["empty-catch", "loop", "motion-preference", "empty-catch"])
  const report = analyze(source, { ...opts, limit: 1 })
  assert.equal(report.total, 4)
  assert.equal(report.counts.code, 2)
  assert.equal(report.findings.length, 1)
  assert.equal(report.truncated, true)
})

test("anti-slop skips untyped, unknown, quoted and oversized code samples", () => {
  const source = [
    "> ```js", "> try {} catch {}", "> ```",
    "“An example", "~~~ts", "try {} catch {}", "~~~", "ends here.”",
    "~~~", "Certainly! Example.", "try {} catch {}", "~~~",
    "````text", "```js", "try {} catch {}", "```", "````",
    "~~~unrecognized", "In order to run, continue.", "try {} catch {}", "~~~",
    "~~~js", "catch(".repeat(2000), "~~~",
  ].join("\n")
  const result = optimize(source, { codeBlocks: true })
  assert.equal(result.skippedLines, 1)
  assert.equal(result.total, 0)
  assert.equal(result.text, source)
})

test("anti-slop handles repeated incomplete delimiters and applies one global report cap", () => {
  const lines = [
    "a".repeat(8192), "[x](".repeat(2048), "~~~js", "catch(".repeat(1365), "~~~",
    "~~~html", "<!--".repeat(2048), "~~~",
  ]
  const source = lines.join("\n") + "\n" + "~~~ts\ntry {} catch {}\n~~~\n".repeat(600)
  const report = optimize(source, { codeBlocks: true, limit: 999, level: "strict" })
  assert.equal(report.total, 600)
  assert.equal(report.findings.length, 500)
  assert.equal(report.findings[0].line, 10)
  assert.equal(report.text, source)
})
