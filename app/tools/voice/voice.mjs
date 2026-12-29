#!/usr/bin/env node
import { clankerEnv } from "../env.mjs"
import { spawnSync } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { exactPhraseAliases, phraseLanguage, phraseText, phraseUnits } from '../../voice/phrase.js'
import { espeakSettings } from '../../voice/espeak.js'

const here = dirname(fileURLToPath(import.meta.url))
const home = homedir()
const data = join(process.env.XDG_DATA_HOME || join(home, '.local', 'share'), 'OpenUtau')
const singersOverride = clankerEnv("SINGERS")
const boxDir = clankerEnv("BOX_DIR")
const singers = resolve(singersOverride || join(data, 'Singers'))
const boxSingers = boxDir && !singersOverride ? join(boxDir, 'tools/inputs/Singers') : undefined
function banks() {
  const sources = new Map()
  for (const dir of [singers,boxSingers]) {
    if (!dir || !existsSync(dir)) continue
    for (const name of readdirSync(dir)) {
      if (!name.startsWith('.') && (existsSync(join(dir,name,'character.txt')) || existsSync(join(dir,name,'character.yaml'))))
        sources.set(name,join(dir,name))
    }
  }
  return sources
}
const scratch = join(process.env.XDG_CACHE_HOME || join(home, '.cache'), 'clanker-code', 'voice')
const openUtau = resolve(clankerEnv("OPENUTAU") || '/opt/openutau')
const commands = [
  'banks',
  'project SCORE.json OUT.ustx',
  'render PROJECT.ustx OUT.wav',
  'prepare LANG TEXT.txt NEW_DIR [--singer BANK_ID] [--units UNITS.json] [--aliases ALIASES.json]',
  'preview PROJECT_DIR [OUT.wav]',
  'speech espeak|kokoro VOICE TEXT.txt OUT.wav',
  'bank SINGER_ID [SAMPLES.json]',
  'clean IN.wav OUT.wav',
  'edit IN.wav OUT.wav START DURATION GAIN_DB PITCH_SEMITONES',
]

function run(binary, args, options = {}) {
  const result = spawnSync(binary, args, { stdio: 'inherit', ...options })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`${binary} failed (${result.status ?? result.signal}).`)
  return result.stdout
}

function temporary(prefix, work) {
  mkdirSync(scratch, { recursive: true })
  const directory = mkdtempSync(join(scratch, prefix))
  try {
    return work(directory)
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
}

function newOutput(path, extension) {
  const output = resolve(path)
  if (extname(output).toLowerCase() !== extension) throw new Error(`Expected a ${extension} output.`)
  if (existsSync(output)) throw new Error(`Output already exists: ${output}`)
  return output
}

function integer(value, label, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`Invalid ${label}: ${value}`)
  return value
}

function string(value, label) {
  if (typeof value !== 'string' || !value.trim() || /[\u0000-\u001f]/u.test(value)) throw new Error(`Invalid ${label}.`)
  return value
}

function json(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function project(source, output) {
  output = newOutput(output, '.ustx')
  const score = json(source)
  const bpm = score.bpm ?? 120
  if (!Number.isFinite(bpm) || bpm < 20 || bpm > 400) throw new Error('BPM must be between 20 and 400.')
  if (!Array.isArray(score.tracks) || score.tracks.length === 0) throw new Error('Provide at least one track.')
  const voiceParts = []
  const tracks = score.tracks.map((track, index) => {
    const name = string(track.name ?? `Vocal ${index + 1}`, 'track name')
    const singer = string(track.singer, 'singer ID')
    const phonemizer = string(track.phonemizer ?? 'OpenUtau.Core.DefaultPhonemizer', 'phonemizer')
    if (!Array.isArray(track.notes) || track.notes.length === 0) throw new Error(`${name} needs notes.`)
    let end = 0
    const notes = [...track.notes].sort((a, b) => a.tick - b.tick).map(note => {
      const position = integer(note.tick, 'note tick', end, 10000000)
      const duration = integer(note.length, 'note length', 1, 1000000)
      end = position + duration
      return {
        position, duration, tone: integer(note.midi, 'MIDI note', 0, 127),
        lyric: string(note.lyric, 'lyric'),
        pitch: { data: [{ x: -40, y: 0, shape: 'io' }, { x: 40, y: 0, shape: 'io' }], snap_first: true },
        vibrato: { length: 0, period: 175, depth: 25, in: 10, out: 10 },
        phoneme_expressions: [], phoneme_overrides: [],
      }
    })
    voiceParts.push({ name, duration: Math.ceil(end / 1920) * 1920, track_no: index, position: 0, notes })
    return { singer, phonemizer, track_name: name, renderer_settings: { renderer: string(track.renderer ?? 'WORLDLINE-R', 'renderer') } }
  })
  // JSON flow syntax is valid YAML. The top-level block keys keep the USTX easy to inspect.
  let ustx = ''
  for (const [key, value] of Object.entries({
    name: string(score.title ?? 'Vocal project', 'title'), ustx_version: '0.9',
    time_signatures: [{ bar_position: 0, beat_per_bar: 4, beat_unit: 4 }],
    tempos: [{ position: 0, bpm }], tracks, voice_parts: voiceParts,
  })) ustx += `${key}: ${JSON.stringify(value)}\n`
  writeFileSync(output, ustx, { flag: 'wx' })
}

function render(project, output, privateSingers) {
  output = newOutput(output, '.wav')
  project = resolve(project)
  temporary('render-', directory => {
    const dataHome = join(directory, 'data')
    const userData = join(dataHome, 'OpenUtau')
    const host = join(directory, 'host')
    mkdirSync(userData, { recursive: true })
    const view=join(userData,'Singers')
    if (privateSingers) symlinkSync(privateSingers, view)
    else if (boxSingers) {
      mkdirSync(view)
      for (const [id,folder] of banks()) symlinkSync(folder,join(view,id))
    } else symlinkSync(singers,view)
    for (const name of ['Dictionaries', 'Dependencies']) {
      const source = join(data, name)
      if (existsSync(source)) symlinkSync(source, join(userData, name))
    }
    const environment = {
      ...process.env, XDG_DATA_HOME: dataHome, XDG_CACHE_HOME: join(directory, 'cache'),
      LD_LIBRARY_PATH: [openUtau, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':'),
      DOTNET_CLI_TELEMETRY_OPTOUT: '1', DOTNET_SKIP_FIRST_TIME_EXPERIENCE: '1', DOTNET_NOLOGO: '1',
    }
    for (const file of ['Program.cs', 'Render.csproj']) {
      writeFileSync(join(directory, file), readFileSync(join(here, file)))
    }
    run('dotnet', ['build', 'Render.csproj', '--source', directory, '-o', host, '--nologo', '-v:q'], { cwd: directory, env: environment })
    const plugin = 'OpenUtau.Plugin.Builtin.dll'
    symlinkSync(join(openUtau, plugin), join(host, plugin))
    const result = join(directory, 'render.wav')
    run('dotnet', [join(host, 'Render.dll'), openUtau, project, result], { cwd: directory, env: environment, timeout: 600000 })
    writeFileSync(output, readFileSync(result), { flag: 'wx' })
  })
}

function speakFile(voice, file, wav) {
  if (voice === 'pl') {
    const profile = espeakSettings({ language: 'pl' })
    return run('espeak-ng', [...profile.args, '-w', wav, '--stdin'], {
      input: profile.text(readFileSync(file, 'utf8')), stdio: ['pipe', 'inherit', 'inherit'],
    })
  }
  run('espeak-ng', ['-b', '1', '-v', voice, '-w', wav, '-f', resolve(file)])
}

function speech(engine, voice, file, output) {
  output = newOutput(output, '.wav')
  const text = readFileSync(file, 'utf8').trim()
  if (!text) throw new Error('The text file is empty.')
  temporary('speech-', directory => {
    const wav = join(directory, 'speech.wav')
    if (engine === 'espeak') {
      speakFile(voice, file, wav)
    } else if (engine === 'kokoro') {
      const python = clankerEnv("KOKORO_PYTHON") || join(home, 'ai-tools', 'kokoro', 'bin', 'python')
      const request = join(directory, 'request.jsonl')
      const response = join(directory, 'response.jsonl')
      writeFileSync(request, JSON.stringify({ id: 1, text, voice, out: wav }) + '\n')
      const options = { env: { ...process.env, HF_HUB_OFFLINE: '1', OMP_NUM_THREADS: process.env.OMP_NUM_THREADS || '4' },
        timeout: 180000 }
      if (!process.env.HF_HUB_CACHE && !process.env.HF_HOME && existsSync('/models/huggingface/hub'))
        options.env.HF_HUB_CACHE = '/models/huggingface/hub'
      const inputFd = openSync(request, 'r')
      const outputFd = openSync(response, 'w')
      try {
        run(python, [join(here, '..', '..', 'voice', 'clanker_voice.py'), 'kokoro'], {
          ...options, stdio: [inputFd, outputFd, 'inherit'],
        })
      } finally {
        closeSync(inputFd)
        closeSync(outputFd)
      }
      const reply = readFileSync(response, 'utf8').trim().split('\n').filter(line => line.startsWith('{'))
        .map(line => JSON.parse(line)).find(item => item.id === 1)
      if (!reply?.ok) throw new Error(reply?.error || 'Kokoro returned no result.')
    } else throw new Error(`Unknown speech engine: ${engine}`)
    writeFileSync(output, readFileSync(wav), { flag: 'wx' })
  })
}

function bankMetadata(directory, id, oto) {
  writeFileSync(join(directory, 'oto.ini'), oto.join('\n') + '\n')
  writeFileSync(join(directory, 'character.txt'), `name=${id}\n`)
  writeFileSync(join(directory, 'character.yaml'), `name: ${JSON.stringify(id)}\nsinger_type: utau\ntext_file_encoding: utf-8\ndefault_phonemizer: OpenUtau.Core.DefaultPhonemizer\n`)
}

function bank(id, manifest) {
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,80}$/u.test(id)) throw new Error('Use a simple bank name.')
  const parent = boxSingers || singers
  const destination = join(parent, id)
  if (banks().has(id) || existsSync(destination)) throw new Error(`Bank already exists: ${destination}`)
  const timingKeys = ['offset', 'consonant', 'cutoff', 'preutter', 'overlap']
  const entries = manifest ? json(manifest) : ['a', 'e', 'i', 'o', 'u'].map((alias, index) => ({
    alias, phonemes: ['A:', 'eI', 'i:', 'oU', 'u:'][index],
  }))
  if (!Array.isArray(entries) || !entries.length) throw new Error('Provide a nonempty sample list.')
  mkdirSync(parent, { recursive: true })
  // Stage in the singer directory so the final rename is on the same filesystem.
  const stage = mkdtempSync(join(parent, '.clanker-bank-'))
  try {
    const used = new Set()
    const oto = entries.map((entry, index) => {
      const alias = string(entry.alias, 'alias')
      if (/[=,]/u.test(alias) || used.has(alias)) throw new Error(`Invalid or duplicate alias: ${alias}`)
      used.add(alias)
      const sample = `sample-${index + 1}.wav`
      const wav = join(stage, sample)
      if (manifest) {
        const input = resolve(dirname(resolve(manifest)), string(entry.file, 'sample filename'))
        run('ffmpeg', ['-nostdin', '-v', 'error', '-i', input, '-ar', '44100', '-ac', '1', '-c:a', 'pcm_s16le', wav])
      } else {
        run('espeak-ng', ['-v', 'en-us', '-s', '75', '-w', wav, `[[${entry.phonemes}]]`])
      }
      const timing = timingKeys.map(key => {
        const value = entry[key] ?? 0
        if (!Number.isFinite(value)) throw new Error(`Invalid timing ${key} for ${alias}.`)
        return value
      })
      return `${sample}=${alias},${timing.join(',')}`
    })
    bankMetadata(stage, id, oto)
    renameSync(stage, destination)
  } finally {
    if (existsSync(stage)) rmSync(stage, { recursive: true, force: true })
  }
  console.log(destination)
}

function aliasesFor(directory) {
  const profile = join(directory, 'character.yaml')
  const encoding = existsSync(profile)
    ? /^text_file_encoding:\s*["']?([\w-]+)/mi.exec(readFileSync(profile, 'utf8'))?.[1] : undefined
  const found = new Set()
  function scan(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const file = join(dir, entry.name)
      if (entry.isDirectory()) scan(file)
      else if (entry.isFile() && entry.name.toLowerCase() === 'oto.ini') {
        const bytes = readFileSync(file)
        let text
        try { text = new TextDecoder(encoding ?? 'utf-8', { fatal: true }).decode(bytes) }
        catch { text = new TextDecoder('shift_jis').decode(bytes) }
        for (const line of text.split(/\r?\n/)) {
          const fields = line.match(/^([^=]+)=([^,]*),/)
          if (fields) found.add((fields[2] || fields[1].replace(/\.wav$/i, '')).trim().normalize('NFC'))
        }
      }
    }
  }
  scan(directory)
  return found
}

function wavSeconds(file) {
  const wav = readFileSync(file)
  if (wav.toString('ascii', 0, 4) !== 'RIFF' || wav.toString('ascii', 8, 12) !== 'WAVE')
    throw new Error('eSpeak returned an invalid WAV.')
  let bytesPerSecond
  for (let at = 12; at + 8 <= wav.length;) {
    const tag = wav.toString('ascii', at, at + 4)
    const size = wav.readUInt32LE(at + 4)
    if (at + 8 + size > wav.length) break
    if (tag === 'fmt ' && size >= 16) bytesPerSecond = wav.readUInt32LE(at + 16)
    if (tag === 'data' && size && bytesPerSecond) return size / bytesPerSecond
    at += 8 + size + size % 2
  }
  throw new Error('eSpeak returned no PCM samples for a lyric unit.')
}

function phraseOptions(args) {
  const [language, input, destination, ...flags] = args
  if (!destination || flags.length % 2) throw new Error('Usage: voice ' + commands[3])
  const extras = new Map()
  for (let i = 0; i < flags.length; i += 2) {
    const flag = flags[i]
    if (!['--singer', '--units', '--aliases'].includes(flag) || extras.has(flag) || !flags[i + 1])
      throw new Error('Invalid phrase option: ' + flag)
    extras.set(flag, flags[i + 1])
  }
  return { language, input, destination, extras }
}

function prepare(args) {
  const { language, input, destination, extras } = phraseOptions(args)
  const locale = phraseLanguage(language)
  if (statSync(input).size > 16384) throw new Error('Use a short UTF-8 phrase file.')
  const text = phraseText(readFileSync(input, 'utf8'))
  const units = phraseUnits(text, language, extras.has('--units') ? json(extras.get('--units')) : undefined)
  const installed = extras.get('--singer')
  if (!installed && extras.has('--aliases')) throw new Error('--aliases requires --singer.')
  const singer = installed ?? 'Local Phrase'
  let aliases
  if (installed) {
    const directory = banks().get(installed)
    if (!directory) throw new Error('Select an installed singer ID from voice banks.')
    aliases = exactPhraseAliases(units, language, extras.has('--aliases') ? json(extras.get('--aliases')) : undefined)
    const available = aliasesFor(directory)
    const missing = [...new Set(aliases.filter(alias => !available.has(alias)))]
    if (missing.length) throw new Error('Unavailable exact aliases for this singer: ' + missing.join(', '))
  } else aliases = units.map((_, i) => 'unit-' + (i + 1))

  const out = resolve(destination)
  mkdirSync(out, { mode: 0o700 }) // exclusive, with an existing parent
  try {
    const source = join(out, 'source.txt')
    writeFileSync(source, text + '\n')
    speakFile(locale.voice, source, join(out, 'speech.wav'))
    let seconds = units.map(unit => Math.max(0.20, Math.min(0.92, 0.16 + 0.085 * [...unit].length)))
    if (!installed) {
      const directory = join(out, 'Singers', singer)
      mkdirSync(directory, { recursive: true, mode: 0o700 })
      const unitText = join(directory, '.unit.txt')
      const oto = []
      seconds = units.map((unit, i) => {
        const sample = aliases[i] + '.wav'
        const wav = join(directory, sample)
        writeFileSync(unitText, unit + '\n')
        speakFile(locale.voice, unitText, wav)
        const duration = wavSeconds(wav)
        oto.push(`${sample}=${aliases[i]},0,0,0,0,0`)
        return duration
      })
      rmSync(unitText)
      bankMetadata(directory, singer, oto)
    }
    let tick = 0
    const notes = aliases.map((lyric, i) => {
      const length = Math.max(144, Math.round(seconds[i] * 960))
      const note = { tick, length, midi: 60, lyric }
      tick += length + 48
      return note
    })
    const score = join(out, 'score.json')
    writeFileSync(score, JSON.stringify({
      title: locale.name + ' phrase', bpm: 120, tracks: [{ name: locale.name, singer, notes }],
    }, null, 2) + '\n')
    project(score, join(out, 'voice.ustx'))
    writeFileSync(join(out, 'phrase.json'), JSON.stringify({
      version: 1, language, singer, localBank: !installed, units: units.map((text, i) => ({ text, alias: aliases[i] })),
    }, null, 2) + '\n')
  } catch (error) {
    rmSync(out, { recursive: true, force: true })
    throw error
  }
  console.log(out)
}

function preview(directory, output = join(directory, 'vocal-preview.wav')) {
  const manifest = json(join(directory, 'phrase.json'))
  if (manifest.version !== 1 || typeof manifest.localBank !== 'boolean') throw new Error('Expected a prepared voice project.')
  render(join(directory, 'voice.ustx'), output, manifest.localBank ? resolve(directory, 'Singers') : undefined)
  console.log(resolve(output))
}

function audio(input, output, filters, options = []) {
  output = newOutput(output, '.wav')
  input = resolve(input)
  temporary('audio-', directory => {
    const result = join(directory, 'audio.wav')
    run('ffmpeg', ['-nostdin', '-v', 'error', '-i', input, ...options, '-af', filters, '-ar', '48000', '-c:a', 'pcm_s24le', result])
    writeFileSync(output, readFileSync(result), { flag: 'wx' })
  })
}

try {
  const [command, ...args] = process.argv.slice(2)
  const usage = commands.find(line => line.split(' ')[0] === command)
  if (!command || command === '--help') console.log(commands.map(line => `  voice ${line}`).join('\n'))
  else if (!usage) throw new Error(`Unknown command: ${command}`)
  else {
    const count = usage.split(' ').length - 1
    if (command !== 'prepare' && args.length !== count &&
        !(['bank', 'preview'].includes(command) && args.length === 1)) throw new Error(`Usage: voice ${usage}`)
    switch (command) {
      case 'banks':
        for (const name of banks().keys()) console.log(name)
        break
      case 'project': project(...args); break
      case 'render': render(...args); break
      case 'prepare': prepare(args); break
      case 'preview': preview(...args); break
      case 'speech': speech(...args); break
      case 'bank': bank(...args); break
      case 'clean': audio(...args, 'highpass=f=75,afftdn=nr=9:nf=-35,loudnorm=I=-16:TP=-1.5:LRA=11'); break
      case 'edit': {
        const [input, output, ...parameters] = args
        const [start, duration, gain, semitones] = parameters.map(Number)
        if (!parameters.every(value => value.trim() && Number.isFinite(Number(value))) || start < 0 || duration <= 0 ||
            Math.abs(gain) > 60 || Math.abs(semitones) > 24) throw new Error('Invalid edit values.')
        const pitch = 2 ** (semitones / 12)
        audio(input, output, `rubberband=pitch=${pitch}:formant=preserved,volume=${gain}dB,alimiter`,
          ['-ss', String(start), '-t', String(duration)])
        break
      }
    }
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
