# Local voice and singing workflows

Run the examples from the repository root. Start in a working directory of your choice and keep the original score, project, recordings and bank manifest alongside the finished WAVs.

```sh
voice() { node tools/voice/voice.mjs "$@"; }
work=$(mktemp -d)
voice banks
```

## Compose and render singing

```sh
voice project tools/voice/example.json "$work/song.ustx"
voice render "$work/song.ustx" "$work/song.wav"
```

The example is an original three-note exercise for the locally installed Kasane Teto Japanese integration bank. USTX stores editable notes, tracks, lyrics, pitch curves and vibrato. Open the project in OpenUtau, double-click the vocal part and edit the notes in the piano roll. Choose another installed singer from the track's singer selector and choose a compatible phonemizer. For Japanese Teto, use kana lyrics with the Japanese Presamp phonemizer. Use the Voice Color expression in OpenUtau for whisper, vocal fry, shout and the other colors the bank exposes. The built-in export can render the GUI mix or extract individual tracks for further editing.

For score-driven work, copy `example.json` and set `title`, `bpm`, and `tracks`. Each track has a `name`, the installed `singer` ID from `voice banks`, an optional `phonemizer` and `renderer`, and a `notes` array. Use 480 ticks per quarter note. Each note has a zero-based `tick`, a positive tick `length`, a MIDI pitch `midi` (60 is middle C), and a `lyric`. Leave gaps for breaths or rests and place simultaneous melodies on separate tracks. The generator creates 4/4 projects with a fixed starting tempo. For tempo changes, add them in the USTX editor. After editing in OpenUtau, render the saved USTX directly to retain those edits.

Headless rendering uses the installed OpenUtau Core and WORLDLINE-R for classic UTAU samples. It supports the built-in phonemizers and an isolated cache. Third-party plugins, third-party resamplers, and neural singer renderers are outside the tested workflow. OpenUtau runs headless through the bridge in this directory.

## Narration and speech

```sh
printf '%s\n' 'To jest krótka próba polskiego głosu.' > "$work/pl.txt"
voice speech espeak pl "$work/pl.txt" "$work/polish.wav"

printf '%s\n' 'The first light reached the quiet river.' > "$work/en.txt"
voice speech kokoro af_heart "$work/en.txt" "$work/narration.wav"
```

eSpeak NG accepts installed language and voice IDs listed by `espeak-ng --voices`. Kokoro uses the existing repository worker and loads cached weights in offline mode. Try the cached `af_heart` or `am_michael` for English. The installed Polish Piper model raises a phoneme-map error in the installed Piper runtime. Use the Polish eSpeak route on this machine.

## Create a local singer

```sh
voice bank 'Local Vowels'
voice banks
```

The starter bank generates five eSpeak-derived synthetic vowels with aliases `a e i o u`. Copy the example score, set the singer to `Local Vowels`, set the phonemizer to `OpenUtau.Core.DefaultPhonemizer`, and use the exact aliases as lyrics. Render as above. The starter is deliberately robotic and has no consonant inventory.

For a sampled original singer, record sustained vowels and syllables in a quiet room from yourself or a performer who has authorized the intended use. Record consistent volume and pitch, with enough sustain to cover longer notes. Keep the unprocessed files. Make a sample manifest, one unique alias per entry:

```json
[
  {"alias":"a","file":"recordings/a.wav","offset":40,"consonant":80,"cutoff":-650,"preutter":40,"overlap":15},
  {"alias":"ma","file":"recordings/ma.wav","offset":30,"consonant":130,"cutoff":-700,"preutter":85,"overlap":25}
]
```

```sh
voice bank 'My Singer' samples.json
```

Paths are relative to the manifest. Set the five timing fields in milliseconds. Use a negative cutoff for a usable length after the offset. The command converts recordings to mono PCM and writes the classic bank metadata and `oto.ini`. Open the bank in OpenUtau's singer tools, adjust the offset, consonant, cutoff, preutterance and overlap while previewing each sample, then retest with short joined notes and long sustains. Add enough exact aliases for your intended lyrics. If you expand to contextual vowels or transitions, choose and test the matching phonemizer. Review the license and permitted use for any third-party bank before sharing or publishing renders.

## Clean and edit WAVs

```sh
voice clean "$work/narration.wav" "$work/clean.wav"
voice edit "$work/clean.wav" "$work/clip.wav" 0.1 1.2 -1 2
```

Clean applies a 75 Hz high-pass filter, light FFT denoising and loudness normalization targeting −16 LUFS and −1.5 dBTP. Edit takes start and duration in seconds, gain in dB and a pitch shift in semitones. It preserves formants and limits peaks. Both export 48 kHz, 24-bit PCM. Listen to the result before delivery to check consonant clarity, pacing and any denoising or pitch-shift artifacts. Output paths must be new.

## Local dependencies and configuration

- Node.js runs the CLI. FFmpeg provides WAV conversion, denoising and editing. The pitch editor requires its Rubber Band filter.
- The headless bridge builds offline with the .NET 11 SDK. It expects OpenUtau's Linux libraries in `/opt/openutau` by default. Set `ACODE_OPENUTAU` to an alternate installation directory.
- `ACODE_SINGERS` overrides the bank directory. The default is `${XDG_DATA_HOME:-$HOME/.local/share}/OpenUtau/Singers`. For the GUI to see an alternate bank directory, configure it as an additional singer directory in OpenUtau.
- eSpeak NG supplies baseline speech and the synthetic starter bank. For Kokoro, set `ACODE_KOKORO_PYTHON` if its Python environment is outside `~/ai-tools/kokoro`. The usual Hugging Face cache variables apply.

## Score to singer

From the tools directory use `node studio.mjs vocal SONG/score.json --singer SINGER_ID --phonemizer PHONEMIZER --lyrics "a" --out Lead.ustx`. This converts the editable score's lead to a single vocal line, keeping its tempo, pitch, start ticks and lengths. Use one repeated alias to test a range or exactly one space-separated syllable per note. The companion Lead.ustx.json keeps the source available for revisions. Use `--transpose=-12` to lower a line an octave. Next use `node studio.mjs voice render Lead.ustx Lead.wav`. Keep the original accompaniment aligned at the same origin. Check actual consonant timing and balance by ear.

In a box the default new bank destination is tools/inputs/Singers. The headless bridge includes these banks alongside installed singers. For an explicit isolated set, set ACODE_SINGERS to that directory for all commands.
