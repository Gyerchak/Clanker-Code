const levels = "▁▂▃▄▅▆▇█"
const clamp = (value, max) => Math.min(max, Math.max(0, Number.isFinite(value) ? value : 0))

export function voiceWaveform(peaks, width) {
  if (!width) return ""
  if (!peaks?.length) return "─".repeat(width)
  let wave = ""
  for (let column = 0; column < width; column++) {
    const start = Math.floor(column * peaks.length / width)
    const end = Math.max(start + 1, Math.floor((column + 1) * peaks.length / width))
    let amplitude = 0
    for (let i = start; i < end; i++) amplitude = Math.max(amplitude, clamp(peaks[i], 1))
    wave += levels[Math.round(amplitude * (levels.length - 1))]
  }
  return wave
}

export function voiceTime(seconds) {
  const whole = Math.floor(Math.max(0, seconds))
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0")
}

let pauseActive

/** Drive the player independently of the terminal renderer. A playback run owns its callback. */
export function voiceNotePlayback(play, update, now = () => performance.now()) {
  let file, run
  let duration = 0
  let elapsed = 0
  let failed = false
  const position = () => run ? clamp(elapsed + (now() - run.started) / 1000, duration) : elapsed
  const tick = () => update({elapsed: position(), playing: !!run, failed})

  function release() {
    if (!run) return
    const previous = run
    elapsed = position()
    run = undefined
    if (pauseActive === pause) pauseActive = undefined
    previous.stop?.()
  }

  function pause() {
    release()
    tick()
  }

  function start() {
    if (!file || !duration) return
    pauseActive?.()
    if (elapsed >= duration) elapsed = 0
    failed = false
    const current = {started: now()}
    run = current
    pauseActive = pause
    function finish(error) {
      if (run !== current) return
      elapsed = error ? position() : duration
      run = undefined
      pauseActive = undefined
      failed = !!error
      tick()
    }
    try {
      const stop = play(file, elapsed, finish)
      if (run === current) current.stop = stop
      else stop?.()
    } catch (error) {
      finish(error)
    }
    tick()
  }

  return {
    load(nextFile, nextDuration) {
      release()
      file = nextFile
      duration = Number.isFinite(nextDuration) && nextDuration > 0 ? nextDuration : 0
      elapsed = 0
      failed = false
      tick()
    },
    toggle() {
      if (run) pause()
      else start()
    },
    seek(seconds) {
      const playing = !!run
      release()
      elapsed = clamp(seconds, duration)
      failed = false
      if (playing) start()
      else tick()
    },
    tick,
    dispose: release,
  }
}
