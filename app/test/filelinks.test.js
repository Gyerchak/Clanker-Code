import assert from "node:assert/strict"
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"
import { pathToFileURL } from "node:url"
import { hasRenderedFileLink, isRemoteLinkInput, linkedFileTarget, withRemoteLinkInput } from "../src/context/filelinks.js"
import { markdown } from "../web/markdown.js"

test("the browser recognizes only file links emitted by its Markdown renderer", () => {
  const source = [
    "- [720p mobile version](<exports/mobile copy.mp4#L4>)",
    "- [`Silent 1080p`](exports/silent%20copy.mp4)",
    "- [Interactive review](file:///tmp/interactive.html)",
    "- [Editable project](exports/preview (edit).blend)",
    "- [Web](https://example.test/a?x=1&y=2)",
    "- [Dangerous](custom://open/exports/file)",
    "- [Network file](file://somewhere/exports/file)",
    "- `[Inline code](exports/code.txt)`",
    "",
    "```md",
    "[Fenced example](exports/fenced.txt)",
    "```",
    "  ~~~md",
    "[Another fenced example](exports/tilde.txt)",
    "  ~~~",
  ].join("\n")
  const hrefs = []
  const html = markdown(source, (href, label) => {
    hrefs.push(href)
    return `<a href="#">${label}</a>`
  })
  assert.deepEqual(hrefs, ["exports/mobile copy.mp4#L4", "exports/silent%20copy.mp4", "file:///tmp/interactive.html", "exports/preview (edit).blend"])
  assert.match(html, /<a href="#"><code>Silent 1080p<\/code><\/a>/)
  assert.match(html, /href="https:\/\/example\.test\/a\?x=1&amp;y=2"/)
  for (const href of hrefs) assert.equal(hasRenderedFileLink(source, href), true)
  for (const href of ["exports/mobile copy.mp4", "exports/code.txt", "exports/fenced.txt", "exports/tilde.txt", "custom://open/exports/file", "file://somewhere/exports/file"])
    assert.equal(hasRenderedFileLink(source, href), false)
})

test("opening a link resolves a regular file or its existing parent folder", (t) => {
  const cwd = mkdtempSync(path.join(os.tmpdir(), "clanker-file-links-"))
  t.after(() => rmSync(cwd, { force: true, recursive: true }))
  const dir = path.join(cwd, "exports")
  const file = path.join(dir, "mobile copy.mp4")
  mkdirSync(dir)
  writeFileSync(file, "")
  assert.equal(linkedFileTarget("./exports/mobile%20copy.mp4#L42", cwd, "file"), file)
  assert.equal(linkedFileTarget("exports/mobile copy.mp4:42:8", cwd, "directory"), dir)
  assert.equal(linkedFileTarget(pathToFileURL(file).href, cwd, "file"), file)
  writeFileSync(path.join(cwd, "README.md"), "")
  assert.equal(linkedFileTarget("README.md:42", cwd, "file"), path.join(cwd, "README.md"))
  assert.equal(linkedFileTarget(pathToFileURL(dir).href, cwd, "directory"), dir)
  assert.equal(linkedFileTarget("exports/missing.mp4", cwd, "directory"), undefined)
  assert.equal(linkedFileTarget("https://example.test", cwd, "file"), undefined)
  assert.equal(linkedFileTarget("file://remote/exports/copy.mp4", cwd, "file"), undefined)
  assert.equal(linkedFileTarget("%00", cwd, "file"), undefined)

  const launcher = path.join(dir, "launcher.desktop")
  writeFileSync(launcher, "[Desktop Entry]\nType=Application\nExec=anything")
  assert.equal(linkedFileTarget(launcher, cwd, "file"), undefined)
  assert.equal(linkedFileTarget(launcher, cwd, "directory"), dir)
  if (process.platform !== "win32") {
    const disguised = path.join(dir, "launcher.mp4")
    symlinkSync(launcher, disguised)
    assert.equal(linkedFileTarget(disguised, cwd, "file"), undefined)
    chmodSync(file, 0o700)
    assert.equal(linkedFileTarget(file, cwd, "file"), undefined)
    assert.equal(linkedFileTarget(file, cwd, "directory"), dir)
  }
})

test("events from a paired terminal stream remain marked through async dispatch", async () => {
  assert.equal(isRemoteLinkInput(), false)
  await withRemoteLinkInput(async () => {
    await Promise.resolve()
    assert.equal(isRemoteLinkInput(), true)
  })
  assert.equal(isRemoteLinkInput(), false)
})
