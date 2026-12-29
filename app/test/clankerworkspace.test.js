import test from "node:test"
import assert from "node:assert/strict"
import { chmod, link, mkdir, mkdtemp, readFile, realpath, rename, rm, stat, symlink, writeFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import { workspaceTools } from "../src/context/clankerworkspace.js"

async function fixture(t) {
  const parent = await mkdtemp(path.join(os.tmpdir(), "clanker-workspace-"))
  t.after(() => rm(parent, { recursive: true, force: true }))
  const root = path.join(parent, "workspace")
  await mkdir(root)
  const tools = Object.fromEntries(workspaceTools(root).map(tool => [tool.name, tool.run]))
  return { root, ...tools }
}

test("workspace tools declare strict API schemas and ACP kinds", () => {
  const tools = workspaceTools(".")
  assert.deepEqual(Object.fromEntries(tools.map(tool => [tool.name, tool.kind])), {
    List: "search", Grep: "search", Read: "read", Edit: "edit", Write: "edit", Bash: "execute",
  })
  for (const { input_schema } of tools) {
    assert.equal(input_schema.type, "object")
    assert.equal(input_schema.additionalProperties, false)
  }
})

test("write creates missing parents exclusively, read pages lines and edit replaces one literal", async t => {
  const { root, Read, Write, Edit, Grep, List } = await fixture(t)
  const file_path = "src/index.js"
  const content = "one\r\ntwo\r\none\r\na.*"
  await Write({ file_path, content })
  await assert.rejects(Write({ file_path, content: "replacement" }), { code: "EEXIST" })
  assert.match(await List({}), /src\//)
  assert.match(await List({ path: "src" }), /index.js/)
  assert.equal(await Read({ file_path, offset: 2, limit: 1 }), "2\ttwo\r\n[more lines available]")
  assert.equal(await Grep({ pattern: ".*" }), path.normalize(file_path) + ":4:a.*\n")
  await assert.rejects(Edit({ file_path, old_string: "one", new_string: "" }), /Multiple/)
  await assert.rejects(Edit({ file_path, old_string: "none", new_string: "" }), /not found/)
  const file = path.join(root, file_path)
  await chmod(file, 0o755)
  await Edit({ file_path, old_string: "two", new_string: "$&" })
  assert.equal(await readFile(file, "utf8"), "one\r\n$&\r\none\r\na.*")
  if (process.platform !== "win32") assert.equal((await stat(file)).mode & 0o777, 0o755)
})

test("protected files, directories and traversal are excluded from direct and recursive access", async t => {
  const { root, Read, Write, Edit, Grep, List } = await fixture(t)
  for (const file_path of [".env", ".ENV.local", ".git/config", "auth.json", "private-config/seed.json", "private-seed.json", ".ssh/id_rsa", "token.pem", "../outside", path.join(root, "..", "outside")]) {
    const file = path.resolve(root, file_path)
    await mkdir(path.dirname(file), { recursive: true })
    await writeFile(file, "hidden")
    await assert.rejects(Read({ file_path }), /protected/)
    await assert.rejects(Edit({ file_path, old_string: "hidden", new_string: "" }), /protected/)
    await assert.rejects(Write({ file_path, content: "" }), /protected/)
  }
  assert.equal(await Grep({ pattern: "hidden" }), "No matches.")
  assert.equal(await List({}), "private-config/\n")
  await assert.rejects(List({ path: ".." }), /protected/)
  await assert.rejects(Grep({ pattern: "hidden", path: ".git" }), /protected/)
})

test("links cannot redirect workspace tools", async t => {
  const { root, Read, Write, Edit, Grep, List } = await fixture(t)
  const outside = path.join(root, "..", "outside")
  await writeFile(outside, "hidden")
  await symlink(path.dirname(outside), path.join(root, "dir"), "junction")
  await link(outside, path.join(root, "alias"))
  if (process.platform !== "win32") {
    await symlink(outside, path.join(root, "file"))
    await assert.rejects(Read({ file_path: "file" }), /links/)
  }
  await assert.rejects(Read({ file_path: "alias" }), /links/)
  await assert.rejects(List({ path: "dir" }), /links/)
  await assert.rejects(Write({ file_path: "dir/nested/new", content: "hello" }), /links/)
  await assert.rejects(Edit({ file_path: "dir/outside", old_string: "hidden", new_string: "bad" }), /links/)
  assert.doesNotMatch(await Grep({ pattern: "hidden" }), /hidden/)
  assert.equal(await readFile(outside, "utf8"), "hidden")
  await assert.rejects(stat(path.join(root, "..", "nested")), { code: "ENOENT" })
})

test("file tools reject binary and oversized inputs and bound results", async t => {
  const { root, Read, Grep, Write } = await fixture(t)
  await writeFile(path.join(root, "binary"), Buffer.from([255]))
  await writeFile(path.join(root, "big"), Buffer.alloc(2 ** 21 + 1))
  await assert.rejects(Read({ file_path: "binary" }), /UTF-8/)
  await assert.rejects(Read({ file_path: "big" }), /2 MiB/)
  await Write({ file_path: "long", content: "x".repeat(90_000) })
  for (const output of [await Read({ file_path: "long" }), await Grep({ pattern: "x" })]) {
    assert.match(output, /truncated/)
    assert.ok(output.length < 25_000)
  }
  await assert.rejects(Read({ file_path: "long", limit: -1 }))
  await assert.rejects(Write({ file_path: "new", content: "" }, { signal: AbortSignal.abort() }), { name: "AbortError" })
  await assert.rejects(stat(path.join(root, "new")), { code: "ENOENT" })
})

const command = script => '"' + process.execPath + '" -e "' + script + '"'

test("approved local commands use the selected cwd and return bounded output and exit status", async t => {
  const { root, Bash } = await fixture(t)
  assert.equal((await Bash({ command: command("console.log(process.cwd())") })).trim(), "Exit 0\n" + await realpath(root))
  await assert.rejects(Bash({ command: command("console.error('failure');process.exitCode=3") }), /Exit 3\nfailure/)
  const output = await Bash({ command: command("console.log('x'.repeat(80000))") })
  assert.match(output, /truncated/)
  assert.ok(output.length < 25_000)
})

test("commands support cancellation and deadlines", { timeout: 5000 }, async t => {
  const { Bash } = await fixture(t)
  const input = { command: command("setTimeout(()=>{},10000)") }
  await assert.rejects(Bash({ ...input, timeout: 50 }), /timed out/)
  const abort = new AbortController()
  const run = Bash(input, { signal: abort.signal })
  setTimeout(() => abort.abort(), 50)
  await assert.rejects(run, { name: "AbortError" })
})

test("replacing the selected directory with a link does not retarget later calls", async t => {
  const { root, List, Write } = await fixture(t)
  await List({})
  await rename(root, root + "-moved")
  await symlink(path.dirname(root), root, "junction")
  await assert.rejects(Write({ file_path: "outside", content: "bad" }), /Workspace path changed/)
})
