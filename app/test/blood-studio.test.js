import assert from "node:assert/strict"
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"
import { bloodCommand } from "../tools/blood/index.mjs"

async function workspace(t) {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "blood-studio-test-")))
  t.after(() => rm(root, { force: true, recursive: true }))
  return root
}

test("Blood Studio returns serializable availability and useful help", async () => {
  assert.match(await bloodCommand([]), /blood render PROJECT\.json/)
  assert.match(await bloodCommand(["--help"]), /--trusted-project/)
  const status = await bloodCommand(["status"])
  assert.equal(status.ok, status.blood.available && status.bloodshot.available)
  for (const installed of [status.blood, status.bloodshot]) {
    assert.equal(typeof installed.available, "boolean")
    if (installed.available) {
      assert.equal(path.isAbsolute(installed.path), true)
      assert.ok(installed.version)
    }
  }
  assert.deepEqual(JSON.parse(JSON.stringify(status)), status)
  await assert.rejects(bloodCommand(["status", "--update"]), /Usage/)
})

test("Blood templates copy hidden files and refuse overwrites and traversal", async (t) => {
  const root = await workspace(t)
  const app = path.join(root, "first app")
  const film = path.join(root, "first film")
  const createdApp = await bloodCommand(["new", "app", "--out", app])
  assert.equal(createdApp.out, app)
  assert.ok(createdApp.files.includes(".gitignore"))
  assert.ok((await readFile(path.join(app, ".gitignore"), "utf8")).trim())
  assert.ok((await readFile(path.join(app, "README.md"), "utf8")).trim())
  const createdFilm = await bloodCommand(["new", "film", "--out", film])
  assert.equal(createdFilm.out, film)
  assert.ok(createdFilm.files.includes("signal-bloom.json"))
  assert.ok(createdFilm.files.includes("README.md"))
  const original = await readFile(path.join(app, "package.blood"), "utf8")
  await assert.rejects(bloodCommand(["new", "film", "--out", app]), { code: "EEXIST" })
  assert.equal(await readFile(path.join(app, "package.blood"), "utf8"), original)
  await assert.rejects(bloodCommand(["new", "../app", "--out", film]), /Choose the app or film template/)
  await assert.rejects(bloodCommand(["new", "film", "--out", film + "/../escape"]), /parent traversal/)
  if (process.platform !== "win32") {
    const link = path.join(root, "link")
    await symlink(app, link)
    await assert.rejects(bloodCommand(["new", "app", "--out", link]), { code: "EEXIST" })
    await assert.rejects(bloodCommand(["new", "app", "--out", path.join(link, "child")]), /regular parent/)
  }
})

test("compiler operations require explicit trust and run the installed Blood on the app template", async (t) => {
  const root = await workspace(t)
  const app = path.join(root, "app")
  await bloodCommand(["new", "app", "--out", app])
  await assert.rejects(bloodCommand(["test", app]), /--trusted-project/)
  await assert.rejects(bloodCommand(["lint", "--trusted-project", app, "--fix"]), /Usage/)
  await assert.rejects(bloodCommand(["check", "--trusted-project", root]), /Expected package\.blood or workspace\.blood/)
  const status = await bloodCommand(["status"])
  if (!status.blood.available) return t.skip("Blood compiler unavailable")
  for (const action of ["test", "check", "lint"]) {
    const result = await bloodCommand([action, "--trusted-project", app])
    assert.equal(result.project, app)
    assert.equal(result.status, 0, result.stderr || result.stdout)
    assert.equal(result.ok, true)
  }
})

test("render confines inputs to static local projects and produces a silent MP4", async (t) => {
  const root = await workspace(t)
  const project = {
    version: 1, rate: "12", size: [64, 48], media: { field: { type: "solid", color: "#3377AA" } },
    clips: [{ id: "color", src: "field", track: 0, at: 0, in: 0, duration: 2 }],
  }
  const input = path.join(root, "tiny.json")
  const out = path.join(root, "render")
  await writeFile(input, JSON.stringify({ ...project, media: { field: "reference.mp4" } }))
  await assert.rejects(bloodCommand(["render", input, "--out", out]), /only generators/)
  await writeFile(input, JSON.stringify({ ...project, media: { field: { type: "text", font: "/tmp/font.ttf" } } }))
  await assert.rejects(bloodCommand(["render", input, "--out", out]), /built-in fonts/)
  await writeFile(input, JSON.stringify(project))
  await assert.rejects(bloodCommand(["render", "https://example.test/tiny.json", "--out", out]), /local filesystem path/)
  const status = await bloodCommand(["status"])
  if (!status.bloodshot.available) return t.skip("Bloodshot executable unavailable")
  const result = await bloodCommand(["render", input, "--out", out])
  const report = JSON.parse(await readFile(result.report, "utf8"))
  if (!result.ok && /cannot run|not.*implemented|renderer.*(?:missing|unavailable)/i.test(report.stdout + report.stderr))
    return t.skip("Installed Bloodshot has no native project renderer")
  assert.equal(result.ok, true, report.stderr || report.stdout)
  assert.equal(result.video, path.join(out, "render.mp4"))
  assert.equal((await readFile(result.video)).toString("ascii", 4, 8), "ftyp")
  await mkdir(path.join(root, "existing"))
  await assert.rejects(bloodCommand(["render", input, "--out", path.join(root, "existing")]), { code: "EEXIST" })
})
