import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { mkdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { exportSong } from './export.mjs'
import { arrange, keys, styles } from './score.js'
import { sound, effects } from './synth.js'
import { inventory } from './inventory.js'

const help = `node tools/audio/audio.js COMMAND [options]
inventory
compose --out DIR [--style ${styles.join('|')} --key D --bpm 112 --bars 8 --seed 42 | --score score.json]
sfx --out DIR [--type all|${effects.join('|')} --seconds 2 --seed 42]
mix --out DIR [--db 0,-3,...] INPUT.wav...
ai --out DIR --model audioldm2|stable-audio --prompt TEXT [--seconds 5 --steps 100 --seed 42]
Output directory must be new. See tools/audio/README.md for ranges and FL Studio import.`

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { encoding:'utf8', stdio:['ignore','pipe','pipe'], ...options })
  if (result.error) throw result.error
  if (result.status !== 0) throw Error(result.stderr?.slice(-1500) || command+' failed')
  return result.stdout
}

function mix(inputs, db, output) {
  const args = ['-v','error','-nostdin','-n']
  const volumes = db === undefined ? inputs.map(() => 0) : db.split(',').map(Number)
  if (volumes.length !== inputs.length || volumes.some(v => !Number.isFinite(v) || v < -80 || v > 12))
    throw Error('Supply one gain in dB per track, -80 to 12')
  const filters = inputs.map((input,i) => {
    if (!statSync(input).isFile()) throw Error('Expected regular input files')
    args.push('-protocol_whitelist','file','-f','wav','-i',resolve(input))
    return '['+i+':a:0]aresample=48000,aformat=channel_layouts=stereo,volume='+volumes[i]+'dB[a'+i+']'
  })
  const bus = inputs.map((_,i) => '[a'+i+']').join('')
  filters.push(bus+'amix=inputs='+inputs.length+':normalize=0:duration=longest,alimiter=limit=0.85:level=0:latency=1')
  run('ffmpeg', [...args,'-filter_complex',filters.join(';'),'-c:a','pcm_s24le',output])
  return { inputs:inputs.length, volumes }
}

function main([command, ...args]) {
  if (!command || command === '--help' || args.includes('--help')) return console.log(help)
  const flags = {
    inventory: [], compose:['out','style','bars','bpm','key','seed','score'],
    sfx:['out','type','seconds','seed'], mix:['out','db'], ai:['out','model','prompt','seconds','steps','seed']
  }
  if (!Object.hasOwn(flags,command)) throw Error(help)
  const { values, positionals } = parseArgs({ args, allowPositionals:command === 'mix',
    options:Object.fromEntries(flags[command].map(k => [k,{type:'string'}])) })
  if (command === 'inventory') return inventory()
  function number(key, fallback, min, max, integer=true) {
    const n = Number(values[key] ?? fallback)
    if (!Number.isFinite(n) || integer && !Number.isInteger(n) || n < min || n > max)
      throw Error('Expected --'+key+' between '+min+' and '+max)
    return n
  }
  const seed = number('seed',42,0,4294967295)
  const dir = values.out
  if (!dir?.trim()) throw Error('Provide --out NEW_DIRECTORY')
  const create = () => mkdirSync(dir)
  if (command === 'compose') {
    if (values.score !== undefined && Object.keys(values).length !== 2)
      throw Error('--score takes only --out')
    if (values.key !== undefined && !keys.includes(values.key)) throw Error('Use a key from '+keys.join(', '))
    const score = values.score !== undefined ? JSON.parse(readFileSync(values.score,'utf8')) :
      arrange({ style:values.style ?? 'pulse', key:values.key ?? 'D', seed,
        bars:number('bars',8,1,32), bpm:number('bpm',112,60,200) })
    return exportSong(dir,score)
  }
  if (command === 'sfx') {
    const seconds = number('seconds',2,.1,30,false)
    const type = values.type ?? 'all'
    if (type !== 'all' && !effects.includes(type)) throw Error('Unknown effect')
    const names = type === 'all' ? effects : [type]
    create()
    for (const name of names) sound(dir,name,seconds,seed)
    return { names, seconds, seed }
  }
  const output = join(dir,command+'.wav')
  let info
  if (command === 'mix') {
    if (!positionals.length || positionals.length > 32) throw Error('Provide 1 to 32 WAV files')
    create()
    info = mix(positionals,values.db,output)
  } else {
    const {model,prompt} = values
    if (!['audioldm2','stable-audio'].includes(model) || !prompt?.trim())
      throw Error('Provide --model audioldm2|stable-audio and --prompt TEXT')
    const stable = model === 'stable-audio'
    const seconds = number('seconds',5,1,stable ? 47 : 10,false)
    const steps = number('steps',100,1,250)
    const python = join(homedir(),'ai-tools',stable ? 'audiogen' : 'audioldm2/.venv','bin/python')
    create()
    run(python,['-IB',fileURLToPath(new URL('./offline.py',import.meta.url)),model,output,seconds,steps,seed].map(String),
      { env:{...process.env,AUDIO_PROMPT:prompt,HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',HF_HUB_DISABLE_TELEMETRY:'1'} })
    info = { model, seconds, steps, seed }
  }
  const stream = JSON.parse(run('ffprobe',['-v','error','-show_entries','stream=duration,channels,sample_rate,codec_name',
    '-of','json',resolve(output)])).streams[0]
  return { ...info, stream }
}

try {
  const result = main(process.argv.slice(2))
  if (result) console.log(JSON.stringify(result,null,2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
