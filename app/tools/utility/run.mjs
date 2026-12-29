#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { constants, copyFileSync, lstatSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const usage = {
  documents: ['pdf INPUT.pdf', 'pdf-page INPUT.pdf PAGE OUT.png', 'ocr INPUT.png eng|pol|eng+pol', 'docx INPUT.docx'],
  research: ['find LITERAL FILE [FILE ...]'],
  'web-review': ['html PAGE.html SITE_ROOT'],
  'build-test': ['node FILE.mjs', 'diff BEFORE AFTER', 'ctest-list BUILD_DIR'],
  performance: ['compare BASELINE.json CANDIDATE.json', 'elf FILE'],
  data: ['csv FILE.csv [KEY_COLUMN]', 'json FILE.json'],
  models: ['files DIRECTORY [DEPTH]', 'ollama MANIFEST_DIRECTORY'],
}

const cleanEnvironment = { ...process.env }
delete cleanEnvironment.NODE_OPTIONS
delete cleanEnvironment.NODE_PATH
delete cleanEnvironment.GIT_EXTERNAL_DIFF
delete cleanEnvironment.CTEST_INTERACTIVE_DEBUG_MODE

function fail(message) {
  throw new Error(message)
}

function requireRegular(path, maxSize = Infinity) {
  path = realpathSync(path)
  const info = statSync(path)
  if (!info.isFile() || info.size > maxSize) fail(`Expected a regular file of at most ${maxSize} bytes: ${path}`)
  return path
}

function requireDirectory(path) {
  path = realpathSync(path)
  if (!statSync(path).isDirectory()) fail(`Expected a directory: ${path}`)
  return path
}

function command(program, args, { codes = [0], capture = false } = {}) {
  const result = spawnSync(program, args, {
    env: cleanEnvironment, timeout: 60000, maxBuffer: 8 * 1024 * 1024,
    encoding: 'utf8', stdio: ['ignore', capture ? 'pipe' : 'inherit', 'inherit'],
  })
  if (result.error) {
    if (result.error.code === 'ENOENT') fail(`Required command not found: ${program}`)
    throw result.error
  }
  if (!codes.includes(result.status)) fail(`${program} failed (${result.status ?? result.signal}).`)
  return result
}

function report(value) {
  console.log(JSON.stringify(value, null, 2))
}

function readJson(path, limit = 16 * 1024 * 1024) {
  return JSON.parse(readFileSync(requireRegular(path, limit), 'utf8'))
}

function nativePython(operation, ...args) {
  return command('python3', ['-I', join(here, 'inspect.py'), operation, ...args], { codes: [0, 1] }).status
}

function documents(operation, args) {
  const input = requireRegular(args[0], 256 * 1024 * 1024)
  if (operation === 'pdf') {
    command('pdftotext', ['-layout', '-enc', 'UTF-8', input, '-'])
  } else if (operation === 'pdf-page') {
    const [, page, output] = args
    if (!/^[1-9]\d{0,6}$/.test(page) || extname(output).toLowerCase() !== '.png')
      fail('Use a positive page number and a new PNG output path.')
    const scratch = mkdtempSync(join(tmpdir(), 'clanker-pdf-'))
    try {
      const prefix = join(scratch, 'page')
      command('pdftoppm', ['-f', page, '-l', page, '-r', '144', '-singlefile', '-png', input, prefix])
      copyFileSync(`${prefix}.png`, output, constants.COPYFILE_EXCL)
    } finally {
      rmSync(scratch, { recursive: true, force: true })
    }
  } else if (operation === 'ocr') {
    const languages = args[1].split('+')
    if (!languages.every(language => /^[a-z][a-z0-9_]{1,14}$/.test(language))) fail('Invalid OCR language code.')
    const available = command('tesseract', ['--list-langs'], { capture: true }).stdout.trim().split(/\r?\n/).slice(1)
    const missing = languages.filter(language => !available.includes(language))
    if (missing.length) fail(`Missing Tesseract language data: ${missing.join(', ')}. Point TESSDATA_PREFIX at a directory containing those traineddata files.`)
    command('tesseract', [input, 'stdout', '-l', args[1]])
  } else return nativePython('docx', input)
}

function research(args) {
  const [query, ...inputs] = args
  if (!query || query.includes('\n')) fail('Supply a nonempty, single-line literal.')
  const files = inputs.map(file => requireRegular(file, 8 * 1024 * 1024))
  return command('rg', ['--no-config', '--color', 'never', '--fixed-strings', '--line-number',
    '--with-filename', '--max-count', '40', '--', query, ...files], { codes: [0, 1] }).status
}

function buildCheck(operation, args) {
  if (operation === 'node') {
    const file = requireRegular(args[0], 16 * 1024 * 1024)
    if (!/\.(?:[cm]?js)$/i.test(file)) fail('Supply a JavaScript file with a .js, .mjs or .cjs extension.')
    command(process.execPath, ['--check', file])
  } else if (operation === 'diff') {
    const files = args.map(file => requireRegular(file, 16 * 1024 * 1024))
    return command('diff', ['-u', '--', ...files], { codes: [0, 1] }).status
  } else {
    // CTest's discovery configuration can execute arbitrary CMake. Restrict this route
    // to printing the generated declarations in an explicitly selected build folder.
    const build = requireDirectory(args[0])
    const file = requireRegular(join(build, 'CTestTestfile.cmake'), 1024 * 1024)
    if (!inside(build, file)) fail('CTest declarations must be inside the explicitly selected build directory.')
    const text = readFileSync(file, 'utf8')
    for (const [index, line] of text.split(/\r?\n/).entries())
      if (/^\s*(add_test|subdirs|include)\s*\(/i.test(line)) console.log(`${index + 1}: ${line.trim()}`)
  }
}

function inside(root, target) {
  const path = relative(root, target)
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path)
}

function samples(path) {
  const input = readJson(path, 1024 * 1024)
  if (!Array.isArray(input) || input.length < 3 || input.some(value => !Number.isFinite(value) || value <= 0))
    fail('Each timing file must be a JSON array containing at least three positive millisecond measurements.')
  const sorted = [...input].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 ? sorted[mid] : sorted[mid - 1] + (sorted[mid] - sorted[mid - 1]) / 2
  return { runs: sorted.length, medianMs: median, p90Ms: sorted[Math.ceil(sorted.length * 0.9) - 1], minMs: sorted[0] }
}

function performance(operation, args) {
  if (operation === 'elf') {
    const input = requireRegular(args[0])
    command('readelf', ['--file-header', input])
    command('size', [input])
  } else {
    const baseline = samples(args[0])
    const candidate = samples(args[1])
    const change = (candidate.medianMs / baseline.medianMs - 1) * 100
    report({ baseline, candidate, medianChangePercent: Number.isFinite(change) ? Number(change.toFixed(2)) : null })
  }
}

function data(operation, args) {
  if (operation === 'csv') return nativePython('csv', requireRegular(args[0], 32 * 1024 * 1024), ...args.slice(1))
  const value = readJson(args[0])
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value
  const types = Object.create(null)
  const keys = new Map()
  if (Array.isArray(value)) {
    for (const row of value) {
      const rowType = row === null ? 'null' : Array.isArray(row) ? 'array' : typeof row
      types[rowType] = (types[rowType] ?? 0) + 1
      if (rowType === 'object') for (const key of Object.keys(row)) keys.set(key, (keys.get(key) ?? 0) + 1)
    }
  }
  report({ type, ...(type === 'array' ? { count: value.length, memberTypes: types, fieldCoverage: Object.fromEntries(keys) } :
    type === 'object' ? { keys: Object.keys(value) } : {}) })
}

function models(operation, args) {
  const root = requireDirectory(args[0])
  if (root === sep) fail('Choose an explicit model cache or artifact subdirectory.')
  const maxDepth = operation === 'ollama' ? 8 : Number(args[1] ?? 2)
  if (!Number.isInteger(maxDepth) || maxDepth < 0 || maxDepth > 8) fail('Depth must be an integer from 0 to 8.')
  const matches = []
  let visited = 0
  function walk(directory, depth) {
    for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (++visited > 5000) fail('Inspection capped at 5,000 entries. Choose a narrower directory.')
      const path = join(directory, entry.name)
      if (entry.isDirectory()) {
        if (depth < maxDepth) walk(path, depth + 1)
        continue
      }
      if (operation === 'ollama') {
        if (!entry.isFile() || depth < 2) continue
        const file = lstatSync(path)
        if (file.size > 1024 * 1024) continue
        let manifest
        try { manifest = JSON.parse(readFileSync(path, 'utf8')) } catch { continue }
        if (manifest.schemaVersion !== 2 || !Array.isArray(manifest.layers)) continue
        const layers = manifest.layers.filter(layer => Number.isSafeInteger(layer?.size) && layer.size >= 0)
        matches.push({ manifest: relative(root, path), layers: manifest.layers.length, declaredLayerBytes: layers.reduce((sum, layer) => sum + layer.size, 0) })
        continue
      }
      if (!/\.(safetensors|gguf|onnx|pt|pth|ckpt|bin|tflite)$/i.test(entry.name)) continue
      if (!(entry.isFile() || entry.isSymbolicLink())) continue
      let info
      try {
        const target = realpathSync(path)
        if (!inside(root, target)) continue
        info = statSync(target)
      } catch (error) {
        if (error.code === 'ENOENT' || error.code === 'ELOOP') continue
        throw error
      }
      if (info.isFile()) matches.push({ file: relative(root, path), bytes: info.size, symlink: entry.isSymbolicLink() })
    }
  }
  walk(root, 0)
  report({ inspectedEntries: visited, matches })
}

const arity = {
  documents: { pdf: [1, 1], 'pdf-page': [3, 3], ocr: [2, 2], docx: [1, 1] },
  research: { find: [2, 21] },
  'web-review': { html: [2, 2] },
  'build-test': { node: [1, 1], diff: [2, 2], 'ctest-list': [1, 1] },
  performance: { compare: [2, 2], elf: [1, 1] },
  data: { csv: [1, 2], json: [1, 1] },
  models: { files: [1, 2], ollama: [1, 1] },
}

try {
  const [route, operation, ...args] = process.argv.slice(2)
  if (!route || route === '--help' || operation === '--help') {
    const entries = usage[route] && route !== '--help' ? [[route, usage[route]]] : Object.entries(usage)
    for (const [category, forms] of entries)
      for (const form of forms) console.log(`  utility ${category} ${form}`)
  } else {
    const limits = Object.hasOwn(arity, route) && Object.hasOwn(arity[route], operation) && arity[route][operation]
    if (!limits || args.length < limits[0] || args.length > limits[1]) fail('Invalid utility command. Use utility --help.')
    let status
    switch (route) {
      case 'documents': status = documents(operation, args); break
      case 'research': status = research(args); break
      case 'web-review': status = nativePython('html', requireRegular(args[0], 8 * 1024 * 1024), requireDirectory(args[1])); break
      case 'build-test': status = buildCheck(operation, args); break
      case 'performance': status = performance(operation, args); break
      case 'data': status = data(operation, args); break
      case 'models': status = models(operation, args); break
    }
    process.exitCode = status ?? 0
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 2
}
