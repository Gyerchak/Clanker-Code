import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { random, ppq } from './score.js'

const rate = 48000
const tau = 2*Math.PI
const { sin, exp, min, sqrt, tanh } = Math
export const effects = ['impact', 'sweep', 'riser', 'coin', 'laser', 'water', 'wind']

function peak(audio) {
  let value = 0
  for (const sample of audio) value = Math.max(value, Math.abs(sample))
  return value
}

function save(file, audio, gain) {
  const size = audio.length*3
  const wav = Buffer.alloc(44+size)
  wav.write('RIFF')
  wav.writeUInt32LE(size+36, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(2, 22)
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate*6, 28)
  wav.writeUInt16LE(6, 32)
  wav.writeUInt16LE(24, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(size, 40)
  for (let i=0; i<audio.length; i++) wav.writeIntLE(Math.round(audio[i]*gain*8388607), 44+3*i, 3)
  writeFileSync(file, wav, { flag: 'wx' })
}

function echo(audio, seconds, feedback) {
  const delay = 2*Math.round(seconds*rate)
  for (let i=delay; i<audio.length; i++) audio[i] += audio[(i-delay)^1]*feedback
}

function fade(audio) {
  for (let i=0; i<rate*.04; i++) audio[audio.length-i-1] *= i/(rate*.04)
}

function render(score, name, size, rand) {
  const audio = new Float32Array(size)
  const beat = rate*60/score.bpm
  const {style} = score
  for (const [at,n,d,v] of score.tracks[name]) {
    const start = Math.round(at*beat/ppq)
    const duration = d*beat/ppq
    const frequency = 440*2**((n-69)/12)
    const pan = name === 'chords' ? (n%7-3)*.17 : name === 'lead' ? -.13 : name === 'hats' ? .26 : 0
    const left = sqrt(1-pan)*v/127
    const right = sqrt(1+pan)*v/127
    let low = 0
    const release = rate*({ kick:.38, snare:.18, hats:.04, bass:.035, chords:.28, lead:.18 })[name]
    const end = min(Math.round(duration+release), size/2-start)
    for (let i=0; i<end; i++) {
      const t = i/rate
      const phase = tau*t*frequency
      const env = min(1,i/75,(end-i)/release)
      let sample
      if (name === 'kick') {
        sample = .86*sin(tau*(49*t + 3.4*(1-exp(-46*t))))*exp(-9*t)
      } else if (name === 'snare' || name === 'hats') {
        const noise = rand()*2-1
        low += .47*(noise-low)
        sample = name === 'hats' ? .25*(noise-low)*exp(-45*t)
          : (.42*(noise-low) + .25*sin(tau*(176*t + .9*(1-exp(-75*t)))))*exp(-16*t)
      } else if (name === 'bass') {
        sample = .38*tanh(1.6*sin(phase) + .4*sin(2*phase))*exp(-1.6*t)
      } else if (style === 'chip') {
        sample = (name === 'lead' ? .15 : .095)*tanh(5*sin(phase))*exp(-2*t)
      } else if (style === 'tavern' && name === 'chords' || name === 'lead' && style === 'pulse') {
        sample = .25*sin(phase + 1.65*sin(2.003*phase)*exp(-13*t))*exp(-4.3*t)
      } else if (name === 'chords') {
        sample = .053*(sin(phase)+sin(phase*1.003)+.38*sin(2*phase))*min(1,t*6)
      } else {
        sample = .19*sin(phase + .16*sin(32*t) + .31*sin(phase))*min(1,t*28)*exp(-1.5*t)
      }
      audio[2*(start+i)] += left*sample*env
      audio[2*(start+i)+1] += right*sample*env
    }
  }
  if (name === 'lead') echo(audio, beat*.75/rate, .27)
  if (name === 'chords') echo(audio, .038, .19)
  fade(audio)
  return audio
}

export function song(dir, score) {
  const rand = random(score.seed)
  const master = new Float32Array(2*Math.round(rate*240*score.bars/score.bpm))
  const parts = {}
  let max = 0
  for (const name of Object.keys(score.tracks)) {
    const audio = render(score, name, master.length, rand)
    max = Math.max(max, peak(audio))
    for (let i=0; i<audio.length; i++) master[i] += audio[i]
    parts[name] = audio
  }
  max = Math.max(max, peak(master))
  if (!max) throw Error('Score is silent')
  const gain = .75/max
  for (const [name, audio] of Object.entries(parts)) save(join(dir, 'stems', name+'.wav'), audio, gain)
  save(join(dir, 'mix.wav'), master, gain)
  return { frames: master.length/2, rate, peak: peak(master)*gain }
}

export function sound(dir, name, seconds, seed) {
  const rand = random(seed)
  const frames = Math.round(seconds*rate)
  const audio = new Float32Array(frames*2)
  let phase=0, low=0, slow=0
  for (let i=0; i<frames; i++) {
    const x = i/frames
    const t = i/rate
    const noise = rand()*2-1
    low += (.03 + .3*sin(Math.PI*x)**6)*(noise-low)
    slow += .016*(low-slow)
    let sample, pan = 0
    switch (name) {
      case 'coin':
        phase += tau*(x < .18 ? 988 : 1318.51)/rate
        sample = (sin(phase)+.35*sin(phase*2.01))*exp(-6*(x < .18 ? x : x-.18))
        break
      case 'impact':
        sample = sin(tau*(39*t+3*(1-exp(-45*t))))*exp(-7*x) + low*3*exp(-10*x) + noise*.5*exp(-140*x)
        break
      case 'laser':
        phase += tau*(70+1900*exp(-8*x))/rate
        sample = sin(phase+.85*sin(phase*2.1))*exp(-5*x)
        pan = x-.5
        break
      case 'sweep':
        pan = 1.7*x-.85
        sample = (low-slow)*sin(Math.PI*x)**3
        break
      case 'riser':
        phase += tau*110*2**(3*x)/rate
        sample = (sin(phase)+sin(phase*1.01)+noise*1.5)*x*x
        break
      case 'wind':
        sample = (slow+.09*low)*(.56+.2*sin(t*4)+.15*sin(t*7))
        pan = sin(3*t)*.35
        break
      case 'water':
        sample = (low+.28*noise)*(.65+.2*sin(t*8)+.12*sin(t*19))
        pan = rand()-.5
        break
    }
    sample *= min(1,i/100,(frames-i)/500)
    audio[2*i] = sample*sqrt(1-pan)
    audio[2*i+1] = sample*sqrt(1+pan)
  }
  if (name === 'coin' || name === 'laser') echo(audio, .103, .23)
  fade(audio)
  save(join(dir,name+'.wav'),audio,.72/peak(audio))
}
