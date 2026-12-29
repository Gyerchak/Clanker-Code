# Music, stems and sound effects

Run from the repository root with the project's Node.js. Composition and effects run on CPU with no sample packs, network or audio server. Mixing and AI output checks use FFmpeg and ffprobe. Each render takes a fresh destination below an existing directory. On failure it may leave partial output there. Use a new directory for the next run.

```sh
node tools/audio/audio.js inventory
node tools/audio/audio.js compose --style silk --key D --bpm 96 --bars 8 --seed 23 --out courtyard
node tools/audio/audio.js sfx --type all --seconds 2 --seed 23 --out cues
node tools/audio/audio.js mix --db=0,-9 --out preview courtyard/mix.wav cues/wind.wav
node tools/audio/audio.js compose --score courtyard/score.json --out revision
node tools/audio/audio.test.js
```

## Edit the arrangement

Choose `pulse` for electronic chords, `silk` for a pentatonic melody over sustained tones, `tavern` for lilting plucked arpeggios or `chip` for a fast retro pattern. These are four original 4/4 templates. The seed varies the motif, velocity and noise. Set 1–32 bars, 60–200 integer BPM, an uppercase tonic from C to B with sharps allowed, and a seed from 0 to 4294967295. Quote sharp keys in the shell.

Audition `mix.wav`. The six stereo WAV files under `stems/` start together at bar 1, use one gain factor and end on the same frame at 48 kHz, 24-bit. Repeating the section resets the echo. Edit `score.json` before running the revision command. Each row gives the start tick, MIDI note, duration in ticks and velocity. One quarter note is 480 ticks. Keep the six track names, allow up to 64 notes per bar on average per track and keep each note within the song and at most one bar long. An empty array mutes a track. The drum synth uses the track name to choose the sound. Its note number controls the MIDI export. To regenerate from another tonic or seed, use the composition flags again.

Effects include `sweep`, `impact`, `riser`, `laser`, `coin`, `wind` and `water`. Choose 0.1–30 seconds. Mix accepts 1–32 WAV files, aligns their starts, runs to the longest file and applies a limiter at 0.85 amplitude. Gains follow input order and range from −80 to +12 dB. For timeline offsets use the Playlist.

## Bring the project into FL Studio

1. Set the project tempo to the printed BPM. In the [Playlist](https://www.image-line.com/fl-studio-learning-content/fl-studio-online-manual/html/playlist_audioclip.htm), drag each stem from the Browser to bar 1 of a separate track. Route each to its own Mixer insert. Mute the preview and bypass master processing for a sum check. Under Wine, a prefix with the standard Z drive mapping exposes the Linux filesystem there.
2. For editable notes, import `arrangement.mid` into an empty project using [File → Import → MIDI file](https://www.image-line.com/fl-studio-learning-content/fl-studio-online-manual/html/automation_midiimport.htm). Choose one channel per track where available. The file uses six note tracks and one tempo track. Drums share MIDI channel 10. Try FLEX with the General MIDI library or map the drums to FPC, bass to 3x Osc, chords to FLEX and lead to Sytrus. The instruments determine the new sound. Mute matching audio stems before layering.
3. For third-party effects, use [FL Studio Plugin Manager](https://www.image-line.com/fl-studio-learning-content/fl-studio-online-manual/html/basics_externalplugins.htm) with Verify plugins and Find installed plugins. Scan Windows builds inside the same Wine prefix. Keep native Linux builds in a Linux host such as Carla. Try one Dragonfly Hall return with a small send from the lead and chords, leaving bass and kick dry.
4. Use the official [FL Cloud Plugins app](https://support.image-line.com/action/knowledgebase?ans=723) to check which products your account includes. Sign in personally and follow vendor authorization prompts. A database preset may remain after a plugin has been removed. The inventory reads filenames and checks PipeWire connectivity. It cannot confirm licenses, plugin loading, or Wine compatibility.

Inventory defaults to `~/Wine/FlStudio`, its `prefix`, standard Windows plugin folders there and under `~/.wine`, and the Installed plugin database in Documents. Override with `FL_ROOT`, `FL_PREFIX` or `FL_DATABASE`. Linux discovery checks common system and home paths, `~/.local/share/clanker-code/tools/audio/vst3` and `$CLANKER_AUDIO_HOME/vst3` when configured. Helper DLLs and shared libraries can appear as candidates.

## Optional offline text prompts

```sh
node tools/audio/audio.js ai --model audioldm2 --prompt 'A small brass bell in a stone hallway' --seconds 4 --out bell
node tools/audio/audio.js ai --model stable-audio --prompt 'Slow instrumental, felt piano, soft tape hiss' --seconds 12 --out study
```

These adapters require existing Diffusers environments in `~/ai-tools/audioldm2/.venv` and `~/ai-tools/audiogen` respectively. Stable Audio can use an existing torchsde under `~/ai-tools/gpu-bench/pylib`. They read the main snapshot for `cvssp/audioldm2` or `stabilityai/stable-audio-open-1.0` in the Hugging Face hub cache. Check the model licenses for your intended use. No download or login is attempted. Use 1–10 seconds for AudioLDM2 or 1–47 for Stable Audio, and 1–250 steps. The output is `ai.wav`. Save your prompt separately if you want to repeat it.

The guard requires one visible NVIDIA GPU, no active compute tasks, utilization at most 15% and at least 7000 or 10000 MiB free respectively. This is a point-in-time check. An unavailable or busy GPU stops the command. The CPU tools above remain available.
