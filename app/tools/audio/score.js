export const styles = ['pulse', 'silk', 'tavern', 'chip']
export const keys = 'C C# D D# E F F# G G# A A# B'.split(' ')
const voices = ['kick', 'snare', 'hats', 'bass', 'chords', 'lead']
const channels = [9, 9, 9, 1, 2, 3]
export const ppq = 480

export function random(seed) {
  let state = seed
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
}

export function arrange({ style, bars, key, seed, bpm }) {
  const rand = random(seed)
  const tonic = 36 + keys.indexOf(key)
  const tracks = Object.fromEntries(voices.map(name => [name, []]))
  const folk = style === 'tavern'
  const silk = style === 'silk'
  const chip = style === 'chip'
  const roots = folk ? [0, 5, 7, 0, 9, 5, 7, 0] : silk ? [0, 0, 5, 7, 3, 5, 7, 0] : [0, 8, 3, 10, 0, 8, 5, 7]
  const scale = folk ? [0, 2, 4, 7, 9, 12, 14] : [0, 3, 5, 7, 10, 12, 15]
  const motif = [0, 2, 3, 5, 3, 1].map((n, i) => i && rand() < .4 ? n + 1 : n)
  for (let b = 0; b < bars; b++) {
    function add(track, beat, note, length, velocity) {
      tracks[track].push([Math.round((4*b + beat)*ppq), note, Math.round(length*ppq), velocity])
    }
    const root = roots[b%8]
    const major = folk ? root !== 9 : [3, 8, 10].includes(root)
    const chord = [0, major ? 4 : 3, 7, 12].map(n => tonic + root + 12 + n)
    const sparse = bars >= 6 && (b === 0 || b%8 === 6)
    for (const beat of silk ? [0, 2.5] : folk ? [0, 2] : [0, 1.75, 2.5, ...(b%2 ? [3.5] : [])]) {
      if (!sparse || !beat) add('kick', beat, 36, .35, beat ? 94 : 114)
    }
    if (!sparse) {
      for (const beat of silk ? [3] : [1, 3]) add('snare', beat, 38, .32, silk ? 45 : 94)
      for (let i=0; i<8; i++) {
        if (silk && !(i%2)) continue
        add('hats', i*.5 + (folk && i%2 ? .14 : 0), 42, .15, (i%2 ? 67 : 40) + Math.floor(12*rand()))
      }
      if (b%4 === 3) add('snare', 3.75, 38, .18, 60)
    }
    add('bass', 0, tonic + root, 1.4, 98)
    add('bass', 2, tonic + root + (folk || b%2 ? 7 : 0), 1.3, 87)
    if (chip || folk) {
      for (let i=0; i<16; i++) {
        if (folk && i%2) continue
        add('chords', i*.25, chord[(i/(folk ? 2 : 1))%4], chip ? .2 : .47, 74)
      }
    } else {
      chord.forEach((note,i) => add('chords', i*.03, note, 3.8, 69))
    }
    const rhythm = silk ? [0, .75, 1.5, 3] : folk ? [0, .64, 1, 2, 2.64, 3] : [0, .75, 1.5, 2, 2.5, 3.5]
    rhythm.forEach((beat, i) => {
      const ending = b === bars-1 || b%4 === 3
      if (ending && beat > 2) return
      const degree = ending && beat === 2 ? 0 : motif[(i + b%2 * 3)%6]
      const length = (rhythm[i+1] ?? 4) - beat
      add('lead', beat, tonic + 24 + scale[degree], ending && beat === 2 ? 1.7 : length*.89, 84 + Math.floor(20*rand()))
    })
  }
  return { style, bars, key, seed, bpm, ppq, tracks }
}

export function validate(score) {
  if (score.ppq !== ppq || !styles.includes(score.style) || !keys.includes(score.key) ||
      !Number.isInteger(score.bars) || score.bars < 1 || score.bars > 32 ||
      !Number.isInteger(score.bpm) || score.bpm < 60 || score.bpm > 200 ||
      !Number.isInteger(score.seed) || score.seed < 0 || score.seed > 4294967295 ||
      Object.keys(score.tracks).length !== voices.length) throw Error('Invalid score metadata')
  for (const name of voices) {
    const notes = score.tracks[name]
    if (!Array.isArray(notes) || notes.length > score.bars*64) throw Error('Invalid track ' + name)
    for (const row of notes) {
      const [start, pitch, duration, velocity] = row
      if (!Array.isArray(row) || row.length !== 4 || !row.every(Number.isInteger) ||
          start < 0 || duration < 1 || start + duration > score.bars*4*ppq ||
          duration > 4*ppq || pitch < 0 || pitch > 127 || velocity < 1 || velocity > 127)
        throw Error('Invalid note in ' + name)
    }
  }
}

function vlq(value) {
  const bytes = [value & 127]
  while ((value >>= 7)) bytes.unshift((value & 127) | 128)
  return bytes
}

// Standard MIDI file type 1, with a separate conductor track.
export function midi(score) {
  const end = score.bars*4*ppq
  const priority = event => (event[1] >> 4) === 12 ? -1 : event[1]
  function chunk(name, events) {
    const bytes = [0, 255, 3, name.length, ...Buffer.from(name)]
    let tick = 0
    for (const [at, ...event] of events.sort((a,b) => a[0]-b[0] || priority(a)-priority(b))) {
      bytes.push(...vlq(at-tick), ...event)
      tick = at
    }
    bytes.push(...vlq(end-tick), 255, 47, 0)
    const header = Buffer.from('MTrk0000')
    header.writeUInt32BE(bytes.length, 4)
    return Buffer.concat([header, Buffer.from(bytes)])
  }
  const tempo = Math.round(60000000/score.bpm)
  const programs = { pulse: [38, 89, 10], silk: [43, 48, 77], tavern: [32, 24, 73], chip: [38, 81, 80] }
  const parts = voices.map((name,i) => {
    const c = channels[i]
    const events = score.tracks[name].flatMap(([at,n,d,v]) =>
      [[at, 144+c, n, v], [at+d, 128+c, n, 0]])
    // Program changes must precede tick-zero notes.
    if (c !== 9) events.unshift([0, 192+c, programs[score.style][i-3]])
    return chunk(name, events)
  })
  return Buffer.concat([
    Buffer.from('4d546864000000060001000701e0','hex'),
    chunk('Tempo', [[0, 255, 81, 3, tempo>>16, tempo>>8 & 255, tempo & 255], [0, 255, 88, 4, 4, 2, 24, 8]]),
    ...parts
  ])
}
