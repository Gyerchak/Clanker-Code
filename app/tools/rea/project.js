import { createHash } from 'node:crypto'
import { lstat, mkdir, opendir, realpath, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'

const maxFiles = 128
const maxBytes = 4 * 1024 * 1024
const maxEntries = 4096
const maxDepth = 16
const sourceExtension = /\.(?:[cm]?[jt]s|[jt]sx)$/i
const excluded = /^(?:node_modules|bower_components|vendor|dist|out|build|target|coverage|generated)$/i
const privateName = /(?:^|[._-])(?:config|env|secrets?|credentials?|private|tokens?|passwords?|keys?)(?:[._-]|$)/i

function unsafeName(name) {
  return name.startsWith('.') || /[\\:\x00-\x1f\ufffd]/.test(name) || excluded.test(name) || privateName.test(name)
}

async function verify(path, before) {
  const after = await lstat(path, { bigint: true })
  if (after.dev !== before.dev || after.ino !== before.ino ||
      after.ctimeNs !== before.ctimeNs || after.mtimeNs !== before.mtimeNs ||
      await realpath(path) !== path) throw new Error('REA project changed during staging.')
}

// The caller owns a private temporary directory and removes it on success or failure.
export async function stageProject(folder, dir, signal, snapshot) {
  if (!isAbsolute(folder)) throw new Error('Select an absolute REA project folder.')
  signal?.throwIfAborted()
  const root = resolve(folder)
  const hash = createHash('sha256')
  let files = 0, bytes = 0, skipped = 0, entries = 0
  let truncated = false

  async function visit(path, depth) {
    signal?.throwIfAborted()
    const before = await lstat(path, { bigint: true })
    if (!before.isDirectory() || await realpath(path) !== path) throw new Error('Invalid project directory.')
    // Never choose an arbitrary filesystem-order subset of an oversized directory.
    const names = []
    for await (const entry of await opendir(path)) {
      signal?.throwIfAborted()
      if (++entries > maxEntries) {
        skipped += names.length + 1
        truncated = true
        return
      }
      names.push(entry.name)
    }
    for (const name of names.sort()) {
      signal?.throwIfAborted()
      if (unsafeName(name)) {
        skipped++
        continue
      }
      if (files >= maxFiles || entries > maxEntries) {
        skipped++
        truncated = true
        continue
      }
      const file = join(path, name)
      const stat = await lstat(file, { bigint: true })
      if (stat.isDirectory()) {
        if (depth < maxDepth) await visit(file, depth + 1)
        else {
          skipped++
          truncated = true
        }
        continue
      }
      if (!stat.isFile() || stat.size === 0n || !sourceExtension.test(name)) {
        skipped++
        continue
      }
      if (stat.size > BigInt(maxBytes - bytes)) {
        skipped++
        truncated = true
        continue
      }
      const input = await snapshot(file, 'javascript', root, signal)
      signal?.throwIfAborted()
      if (input.source !== file || BigInt(input.bytes.length) !== stat.size) throw new Error('Invalid project snapshot.')
      await verify(file, stat)
      const key = relative(root, file)
      const target = join(dir, 'source', key)
      await mkdir(dirname(target), { recursive: true, mode: 0o700 })
      await writeFile(target, input.bytes, { flag: 'wx', mode: 0o600, signal })
      hash.update(JSON.stringify([key, input.bytes.length])).update(input.bytes)
      bytes += input.bytes.length
      files++
    }
    await verify(path, before)
  }

  try {
    const staging = await realpath(dir)
    if (root === dirname(root) || root === await realpath(homedir()) || unsafeName(basename(root)) ||
        staging === root || staging.startsWith(root + sep)) {
      throw new Error('Invalid project root.')
    }
    await mkdir(join(dir, 'source'), { mode: 0o700 })
    await visit(root, 0)
  } catch {
    signal?.throwIfAborted()
    throw new Error('REA could not stage this project. Select a stable, readable source folder. Links, the home directory and filesystem roots are excluded.')
  }
  signal?.throwIfAborted()
  if (!files) throw new Error(truncated
    ? 'No JavaScript or TypeScript source fit within the REA project limits.'
    : 'No eligible JavaScript or TypeScript sources in this folder.')
  return { files, bytes, skipped, truncated, digest: hash.digest('hex') }
}
