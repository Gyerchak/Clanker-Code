import test from "node:test"
import assert from "node:assert/strict"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { acquireProfile } from "../web/profile-lock.mjs"

const marker = ".clanker-web.pid"
const previous = ".acode-web.pid"

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "clanker-web-test-"))
  t.after(() => rmSync(root, {recursive:true, force:true}))
  return root
}

test("web profiles create only a Clanker marker and keep the named directory on exit", t => {
  const root = fixture(t)
  const name = "user-" + process.pid
  const first = acquireProfile(root, name)
  assert.equal(first.dir, join(root, name))
  assert.deepEqual(readdirSync(first.dir), [marker])
  assert.equal(readFileSync(join(first.dir, marker), "utf8"), String(process.pid))
  const second = acquireProfile(root, name)
  assert.notEqual(second.dir, first.dir)
  assert.deepEqual(readdirSync(second.dir), [marker])
  second.release()
  assert.equal(existsSync(second.dir), false)
  first.release()
  first.release()
  assert.deepEqual(readdirSync(first.dir), [])
})

test("an older window retains its lock while a new window opens separately", t => {
  const root = fixture(t)
  const main = join(root, "main")
  mkdirSync(main)
  writeFileSync(join(main, previous), String(process.pid))
  const extra = acquireProfile(root, "main")
  assert.notEqual(extra.dir, main)
  assert.deepEqual(readdirSync(extra.dir), [marker])
  extra.release()
  assert.equal(readFileSync(join(main, previous), "utf8"), String(process.pid))
  assert.deepEqual(readdirSync(main), [previous])
})

test("a stale PID does not orphan a profile and cleanup respects another owner", t => {
  const root = fixture(t)
  const main = join(root, "main")
  mkdirSync(main)
  for (const file of [marker, previous]) writeFileSync(join(main, file), "2147483647")
  const lease = acquireProfile(root, "main")
  assert.equal(lease.dir, main)
  writeFileSync(join(main, marker), "1")
  lease.release()
  assert.equal(readFileSync(join(main, marker), "utf8"), "1")
})
