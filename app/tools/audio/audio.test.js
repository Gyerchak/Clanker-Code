import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { openSync,closeSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { effects } from './synth.js'
import { styles, arrange, validate } from './score.js'

function run(...args) {
  const dir=mkdtempSync(join(tmpdir(),'studio-cli-'))
  const files=['stdout','stderr'].map(name=>join(dir,name))
  const fds=files.map(file=>openSync(file,'wx'))
  try {
    const result=spawnSync(process.execPath,[join(import.meta.dirname,'audio.js'),...args],{stdio:['ignore',...fds]})
    if(result.error)throw result.error
    const [stdout,stderr]=files.map(file=>readFileSync(file,'utf8'))
    return {status:result.status,stdout,stderr}
  } finally {
    fds.forEach(fd=>closeSync(fd))
    rmSync(dir,{recursive:true,force:true})
  }
}

function render(...args) {
  const result = run(...args)
  assert.equal(result.status, 0, result.stderr)
  return JSON.parse(result.stdout)
}

test('every arrangement stays within the requested grid', () => {
  for (const style of styles) {
    for (const bars of [1, 4, 8, 32]) validate(arrange({ style, bars, key:'F#', bpm:113, seed:59 }))
  }
})

test('stems reconstruct the master, MIDI has seven tracks, effects and remix decode', t => {
  const base = tmpdir()
  const root = mkdtempSync(join(base,'audio-'))
  t.after(() => rmSync(root,{ recursive:true, force:true }))
  const out = join(root,'song')
  const info = render('compose','--out',out,'--bars','2','--bpm','120')
  assert.equal(run('compose','--out',out).status,1)
  const midi = readFileSync(join(out,'arrangement.mid'))
  assert.equal(midi.readUInt16BE(10),7)
  let cursor = 14
  for (let i=0; i<7; i++) {
    assert.equal(midi.toString('ascii',cursor,cursor+4),'MTrk')
    cursor += midi.readUInt32BE(cursor+4)+8
    assert.equal(midi.readUInt16BE(cursor-2),0x2f00)
  }
  assert.equal(cursor,midi.length)
  const master = readFileSync(join(out,'mix.wav'))
  assert.equal(master.length,44+48000*4*6)
  const paths = info.stems.map(name => join(out,'stems',name+'.wav'))
  const stems = paths.map(p => readFileSync(p))
  for (let i=44; i<master.length; i+=3) {
    const sum = stems.reduce((n,buf) => n+buf.readIntLE(i,3),0)
    assert.ok(Math.abs(master.readIntLE(i,3)-sum) <= 5)
  }
  const redo = join(root,'redo')
  render('compose','--out',redo,'--score',join(out,'score.json'))
  assert.deepEqual(master,readFileSync(join(redo,'mix.wav')))
  const fx = join(root,'fx')
  render('sfx','--out',fx,'--seconds','0.5')
  const result = render('mix','--out',join(root,'mix'),...paths,...effects.map(n => join(fx,n+'.wav')))
  assert.equal(result.stream.codec_name,'pcm_s24le')
  assert.equal(Number(result.stream.duration),4)
})
