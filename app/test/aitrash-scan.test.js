import assert from "node:assert/strict"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { discoverDrives, prepareRecheck, recheckCandidate, scanCandidates, trashCategories } from "../src/context/aitrash-scan.js"

const day = 86_400_000

async function fixture(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), "aitrash-scan-"))
  t.after(() => fs.rm(base, { recursive: true, force: true }))
  const root = { id: "box1", kind: "box", path: path.join(base, "box1") }
  const now = Math.floor(Date.now() / 1000) * 1000
  const file = async (name, age = 10) => {
    const target = path.join(root.path, name)
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, "example")
    const date = new Date(now - day * age)
    await fs.utimes(target, date, date)
    return target
  }
  // Provide synthetic mounts and process metadata, including a simulated open fd.
  const proc = path.join(base, "proc")
  await fs.mkdir(path.join(proc, "123", "fd"), { recursive: true })
  const redirect = name => typeof name === "string" && (name === "/proc" || name.startsWith("/proc/"))
    ? path.join(proc, name.slice(5)) : name
  for (const method of ["opendir", "readFile", "lstat", "readlink"]) {
    const original = fs[method]
    t.mock.method(fs, method, (name, ...args) => original(redirect(name), ...args))
  }
  await fs.mkdir(path.join(proc, "self"))
  await fs.writeFile(path.join(proc, "self/mountinfo"), [
    "1 0 0:1 / / rw - ext4 /dev/a rw",
    "2 1 0:2 / /mnt/Test\\040disk rw - ext4 /dev/b rw",
    "3 1 0:3 / /mnt/Remote rw - nfs remote:/ rw",
    "4 1 0:1 / " + path.join(root.path, "mount") + " rw - ext4 /dev/a rw",
  ].join("\n"))
  const scan = (options = {}) => scanCandidates({ roots: [root], categories: trashCategories.map(c => c.id), now, ...options })
  return { root, file, scan, proc }
}

test("AiTrash scopes system drive to home and lists writable local mounts", async t => {
  await fixture(t)
  const drives = await discoverDrives({ home: "/home/test", platform: "linux" })
  assert.deepEqual(drives.map(d => d.path), ["/home/test", "/mnt/Test disk"])
})

test("AiTrash includes both age boundaries and recent review files", async t => {
  const { file, scan, root } = await fixture(t)
  await file("work/temp/older.tmp", 11)
  const lower = await file("work/tmp/a.tmp", 7)
  const upper = await file("work/cache/b.cache", 10.99)
  await file("work/logs/output.log", 9)
  const recent = await file("work/tmp/new.tmp", 0)
  const options = { categories: ["temporary", "cache"], minDays: 7, maxDays: 10 }
  const { items } = await scan(options)
  assert.deepEqual(items.map(i => i.path).sort(), [lower, upper].sort())
  assert.ok(items.every(i => i.confidence === (process.platform === "linux" ? "high" : "review") && i.size === 7))
  const today = await scan({ maxDays: 0 })
  assert.deepEqual(today.items.map(i => i.path), [recent])
  assert.equal(today.items[0].confidence, "review")
  assert.equal((await scan({ roots: [root, root] })).items.length, 5)
  await assert.rejects(scan({ minDays: 10, maxDays: 7 }), RangeError)
  await assert.rejects(scan({ minDays: -1 }), RangeError)
})

test("AiTrash skips state, software, dependencies, repositories, links, mounts and live files", async t => {
  const { root, file, scan, proc } = await fixture(t)
  for (const name of [
    "memory/mine.txt", "Projekt/result.jpg", "node_modules/output.log", "venv/cache.tmp",
    "Program Files (x86)/App/help.txt", "usr/share/tool/logs/old.log.1", "Steam/steamapps/output.log",
    "bin/tool.tmp", "settings.json.bak", "credentials.txt", "pkg.deb", "setup.zip",
    "app.pkg.tar.zst", "image.exe.tmp", "video.mp4.part", "locked.log", "locked.log.lock",
    "repo/.git", "repo/out.log", "kept/.keep", "kept/out.log", "code/package.json", "code/test.tmp",
    "state/sessions/chat.txt", "user/private.txt", "excluded/file.tmp", "src/output.log",
  ]) await file(name)
  const hard = await file("hard.log")
  await fs.link(hard, path.join(root.path, "second.log"))
  const allowed = await file("result.jpg")
  if (process.platform !== "win32") {
    await fs.chmod(await file("program.tmp"), 0o755)
    await fs.symlink(allowed, path.join(root.path, "linked.jpg"))
    await fs.symlink(path.join(root.path, "excluded"), path.join(root.path, "alias"))
  }
  if (process.platform === "linux") {
    await file("mount/other.tmp")
    await fs.symlink(await file("open.log"), path.join(proc, "123/fd/1"))
  }
  const { items } = await scan({ exclude: [path.join(root.path, "excluded")] })
  assert.deepEqual(items.map(i => i.path), [allowed])
  assert.equal(items[0].confidence, "review")
})

test("AiTrash rechecks identity and authorization after review", async t => {
  const { file, scan, root } = await fixture(t)
  const target = await file("work/tmp/intermediate.tmp")
  const [item] = (await scan()).items
  assert.ok(await recheckCandidate(item, root))
  const check = await prepareRecheck([root])
  assert.ok(await check(item, root))
  assert.equal(await check(item, { ...root, id: "other" }), false)
  assert.equal(await recheckCandidate(item, { ...root, exclude: [target] }), false)
  assert.equal(await recheckCandidate(item, { ...root, path: path.join(root.path, "elsewhere") }), false)
  await file("work/.keep")
  assert.equal(await recheckCandidate(item, root), false)
  await fs.unlink(path.join(root.path, "work/.keep"))
  await fs.appendFile(target, "changed")
  assert.equal(await check(item, root), false)
  assert.equal(await recheckCandidate(item, root), false)
  if (process.platform !== "win32") {
    const [fresh] = (await scan()).items
    const dir = path.dirname(target)
    await fs.rename(dir, dir + "-old")
    await fs.symlink(dir + "-old", dir)
    assert.equal(await recheckCandidate(fresh, root), false)
    assert.equal((await scan({ roots: [{ ...root, path: dir }] })).items.length, 0)
  }
})

test("AiTrash bounds traversal and supports cancellation", async t => {
  const { file, scan } = await fixture(t)
  for (let i = 0; i < 5; i++) await file(i + ".log")
  const partial = await scan({ maxEntries: 2 })
  assert.equal(partial.visited, 2)
  assert.equal(partial.truncated, true)
  assert.equal((await scan({ maxItems: 1 })).items.length, 1)
  await assert.rejects(scan({ signal: AbortSignal.abort() }), { name: "AbortError" })
})

test("AiTrash accepts the empty box sentinel but protects real repositories", async t => {
  const { root, file, scan } = await fixture(t)
  const target = await file("work/job/render.tmp")
  await fs.mkdir(path.join(root.path, ".git"))
  const [item] = (await scan()).items
  assert.equal(item.path, target)
  await file(".git/HEAD")
  assert.equal((await scan()).items.length, 0)
  assert.equal(await recheckCandidate(item, root), false)
})

test("AiTrash limits high confidence on drives to disposable patterns", async t => {
  const { root, file, scan } = await fixture(t)
  const disposable = await file("logs/render.log.1")
  for (const name of ["photos/pic.jpg", "tmp/report.pdf", "cache/data.zip", "Downloads/spare.tmp", "logs/plain.log"]) {
    await file(name, 1000)
  }
  await file("another/box/id")
  await file("another/tmp/other.tmp")
  const { items } = await scan({ roots: [{ ...root, kind: "drive" }] })
  assert.equal(items.length, 6)
  assert.deepEqual(items.filter(i => i.confidence === "high").map(i => i.path), process.platform === "linux" ? [disposable] : [])
})

test("AiTrash reserves scan capacity for each selected location",async t=>{
  const {root,scan,file}=await fixture(t)
  for(const name of ["first/a.log","first/b.log","first/c.log","other/d.log","other/e.log"]) await file(name)
  const roots=["first","other"].map(id=>({id,kind:"drive",path:path.join(root.path,id)}))
  for (const limit of [{maxItems:2},{maxEntries:2}]) {
    const report=await scan({roots,...limit})
    assert.equal(report.truncated,true)
    assert.deepEqual(report.items.map(item=>item.rootId),["first","other"])
  }
})
