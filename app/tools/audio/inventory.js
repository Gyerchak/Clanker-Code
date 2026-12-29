import { clankerEnv } from "../env.mjs"
import { existsSync, readdirSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, basename } from 'node:path'
import { spawnSync } from 'node:child_process'

function entries(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true })
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

// Only inspect names in known plugin locations. Never load a third-party binary.
function collect(dirs, pattern) {
  const paths = new Set()
  function visit(dir, depth) {
    for (const item of entries(dir)) {
      const file = join(dir, item.name)
      if (pattern.test(item.name) && existsSync(file)) paths.add(realpathSync(file))
      else if (item.isDirectory() && depth < 6) visit(file, depth + 1)
    }
  }
  for (const dir of dirs) visit(dir, 0)
  return [...paths].map(file => basename(file)).sort()
}

export function inventory() {
  const home = homedir()
  const fl = process.env.FL_ROOT || join(home, 'Wine/FlStudio')
  const prefix = process.env.FL_PREFIX || join(fl, 'prefix')
  const database = process.env.FL_DATABASE || join(home, 'Documents/Image-Line/FL Studio/Presets/Plugin database/Installed')
  const windows = [prefix, join(home, '.wine')].flatMap(root =>
    ['Program Files', 'Program Files (x86)'].map(dir => join(root, 'drive_c', dir)))
  const native = {}
  for (const group of ['Generators', 'Effects']) {
    const dir = join(fl, 'Plugins/Fruity', group)
    native[group] = entries(dir).filter(item => item.isDirectory() &&
      entries(join(dir, item.name)).some(f => /\.dll$/i.test(f.name))).map(item => item.name).sort()
  }
  const linux = ['/usr/lib', '/usr/local/lib'].flatMap(dir =>
    ['vst', 'vst3', 'clap', 'ladspa', 'lv2'].map(kind => join(dir, kind)))
  linux.push(join(home, '.local/share/clanker-code/tools/audio/vst3'))
  const audioHome = clankerEnv("AUDIO_HOME")
  if (audioHome) linux.push(join(audioHome, 'vst3'))
  linux.push(...['.vst', '.vst3', '.clap', '.ladspa', '.lv2'].map(dir => join(home, dir)))
  const tools = {}
  for (const command of ['wine', 'ffmpeg', 'ffprobe', 'fluidsynth', 'jackd', 'wpctl', 'carla']) {
    tools[command] = process.env.PATH.split(':').some(dir => existsSync(join(dir, command)))
  }
  return {
    note: 'File inventory only. License, activation and host compatibility require separate checks.',
    tools, pipewireReachable: spawnSync('wpctl', ['status'], { stdio: 'ignore', timeout: 3000 }).status === 0,
    studio: existsSync(join(fl, 'FL64.exe')),
    cloudManager: existsSync(join(fl, 'FL Cloud Plugins/FL Cloud Plugins.exe')),
    winePrefix: existsSync(join(prefix, 'drive_c')),
    native,
    windowsVst3: collect([join(fl, 'Plugins/VST3'), ...windows.map(dir => join(dir, 'Common Files/VST3'))], /\.vst3$/i),
    windowsVst2Candidates: collect(windows.flatMap(dir =>
      ['VstPlugins', 'Steinberg/VstPlugins', 'Common Files/VST2'].map(p => join(dir, p))), /\.dll$/i),
    databasePresets: [...new Set(collect([database], /\.fst$/i))],
    linuxCandidates: collect(linux, /\.(so|vst3?|clap)$/i),
    soundfonts: collect([join(fl, 'Data/Patches/Soundfonts'), '/usr/share/soundfonts'], /\.sf[23]$/i)
  }
}
