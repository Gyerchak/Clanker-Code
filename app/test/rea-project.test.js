import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, parse } from 'node:path'
import test from 'node:test'
import { stageProject } from '../tools/rea/project.js'

async function fixture(t) {
  const temp = await mkdtemp(join(await realpath(tmpdir()), 'rea-project-'))
  t.after(() => rm(temp, { recursive: true, force: true }))
  const root = join(temp, 'project')
  await mkdir(root)
  const put = async (name, value = 'throw Error()') => {
    const path = join(root, name)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, value)
  }
  const snapshot = async (file, analysis, scope, signal) => {
    assert.equal(analysis, 'javascript')
    assert.equal(scope, root)
    return { source: await realpath(file), bytes: await readFile(file, { signal }) }
  }
  const stage = async (read = snapshot, signal) => {
    const dir = await mkdtemp(join(temp, 'private-'))
    const report = await stageProject(root, dir, signal, read)
    return { report, source: join(dir, 'source') }
  }
  return { temp, root, put, stage, snapshot }
}

test('project snapshots preserve relative source names, exclude private and generated files, and hash paths and contents', async t => {
  const { put, stage, root, snapshot } = await fixture(t)
  const names = ['a.js', 'b.jsx', 'c.cjs', 'd.mjs', 'src/a.ts', 'src/b.tsx', 'src/c.cts', 'src/d.mts']
  for (const name of names.toReversed()) await put(name, name)
  const ignored = ['.git/hook.js', 'dist/app.js', 'build/a.js', 'vendor/v.js', 'node_modules/x/a.ts',
    'app.config.ts', 'secrets.js', 'src/.hidden.ts', 'package.json', 'src/readme.txt', 'credentials/key.ts']
  for (const name of ignored) await put(name)
  await put('blank.d.ts', '')
  ignored.push('blank.d.ts')
  const seen = []
  const { report, source } = await stage((file, ...args) => {
    seen.push(file)
    return snapshot(file, ...args)
  })
  assert.deepEqual(seen, names.map(name => join(root, name)))
  assert.equal(report.files, names.length)
  assert.equal(report.bytes, names.join('').length)
  assert.equal(report.skipped, ignored.length)
  assert.equal(report.truncated, false)
  assert.match(report.digest, /^[a-f0-9]{64}$/)
  for (const name of names) assert.equal(await readFile(join(source, name), 'utf8'), name)
  assert.deepEqual((await stage()).report, report)
  await put('a.js', 'b.js')
  const changed = (await stage()).report
  assert.notEqual(changed.digest, report.digest)
  await rename(join(root, 'a.js'), join(root, 'z.js'))
  assert.notEqual((await stage()).report.digest, changed.digest)
})

test('project staging refuses broad roots and missing sources', async t => {
  const { temp, root, stage, put, snapshot } = await fixture(t)
  for (const folder of [parse(temp).root, homedir(), '.']) {
    await assert.rejects(stageProject(folder, temp, undefined, snapshot), /folder/)
  }
  await put('index.html')
  await assert.rejects(stageProject(root, root, undefined, snapshot), /could not stage/)
  await assert.rejects(stage(), /No eligible/)
})

test('project staging ignores symlinks and refuses a linked root', { skip: process.platform === 'win32' }, async t => {
  const { root, temp, stage, snapshot, put } = await fixture(t)
  await put('src/index.js')
  await symlink(join(root, 'src'), join(root, 'alias'))
  await symlink(join(temp, 'outside.js'), join(root, 'link.js'))
  const { report } = await stage()
  assert.equal(report.files, 1)
  assert.equal(report.skipped, 2)
  await assert.rejects(stageProject(join(root, 'alias'), temp, undefined, snapshot), /could not stage/)
})

test('project staging rejects escaped and changed snapshots and respects cancellation', async t => {
  const { stage, put, snapshot, temp } = await fixture(t)
  await put('sensitive-name.js', 'abc')
  await assert.rejects(stage(async () => ({ source: join(temp, 'outside.js'), bytes: Buffer.from('abc') })), /could not stage/)
  await assert.rejects(stage(async (...args) => {
    const result = await snapshot(...args)
    await put('sensitive-name.js', 'changed')
    return result
  }), error => !String(error).includes('sensitive-name') && /could not stage/.test(error))
  const controller = new AbortController()
  await assert.rejects(stage(async (...args) => {
    const result = await snapshot(...args)
    controller.abort()
    return result
  }, controller.signal), { name: 'AbortError' })
  await assert.rejects(stage(snapshot, controller.signal), { name: 'AbortError' })
})

test('project staging enforces aggregate byte, depth and file limits before reading', async t => {
  const { put, stage, snapshot } = await fixture(t)
  await put('a.js', Buffer.alloc(4 * 1024 * 1024))
  await put('b.js')
  await put('nested/'.repeat(17) + 'deep.ts')
  let reads = 0
  const { report } = await stage((...args) => {
    reads++
    return snapshot(...args)
  })
  assert.equal(reads, 1)
  assert.equal(report.bytes, 4 * 1024 * 1024)
  assert.equal(report.skipped, 2)
  assert.equal(report.truncated, true)
  await put('a.js')
  for (let i = 0; i < 127; i++) await put(i + '.ts')
  const limited = (await stage()).report
  assert.equal(limited.files, 128)
  assert.equal(limited.truncated, true)
})
