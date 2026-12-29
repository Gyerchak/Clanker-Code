# FL Studio and native audio on Linux

You can start with one Studio project and take it through either host. The arrangement, tempo and bar-one stems stay editable even if the second host has different instruments. [Image-Line discusses Linux and Wine](https://support.image-line.com/action/knowledgebase?ans=1018). A Wine installation can have different audio and plug-in compatibility from Windows.

## Hand a cue to FL Studio

1. From the tools directory run `node studio.mjs audio inventory`. Check the expected Wine prefix, FL application, FL Cloud manager and Windows VST3 names. FL_ROOT and FL_PREFIX can override the default paths. File presence and a successful scan still leave activation to check.
2. Run `node studio.mjs compose --style Terraria --bars 8 --seed 19 --out Bell`. Keep **arrangement.mid**, **score.json**, six aligned stems and **mix.wav** together. The tempo and track names are in the MIDI file. The WAVs start on the same downbeat. Panorama and echo can already be present in rendered stems.
3. In a new FL project import the MIDI with all channels and tempo, or match the tempo in score.json and drop each WAV onto a separate Playlist track at bar one. Verify the last downbeat lines up with the grid. Avoid playing the original mix at the same time as the stems. Keep it as a muted reference.
4. Open **Options → Manage plugins → Find installed plugins**. For FL under Wine use the Windows x64 builds in the active prefix's Common Files/VST3 folder. The Linux native bundles below belong in a Linux host. Try one generator and one effect in a new project. Render a short tail, save a test project and reopen it before relying on that chain. See the [installation manual](https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/basics_externalplugins.htm).
5. In a Piano roll use **Scripts → Clanker-Code - Motif**. The [five themes and selection humanizer](piano/README.md) work on editable notes. For a vocal, export an OpenUtau WAV against the same tempo. Allow the singer's pickups and tails to extend outside strict bar boundaries. Listen against the reference before moving a phrase.

## Practical routing

| Part | First pass | Revisit |
| --- | --- | --- |
| Kick and bass | Choose one to own the lowest octave. Cut overlapping releases. | Check timing and weight in mono. |
| Chords | Keep the middle open for a singer. Pan counter-lines judiciously. | Try removing half the chord attacks before compressing. |
| Lead | Start with a simple native oscillator or JS80P. Change one envelope per take. | Compare muted and exposed at the same perceived loudness. |
| Voice | Save a dry stem and route a copy to a short space. | Check plosives, vowel tuning and phrase endings under percussion. |
| Space | Try Dragonfly Room for proximity, Hall for depth or Plate for a bright tail. Use a wet return when sending from dry channels. | Automate sends during gaps. Avoid summing two dry signals. |
| FX | Match initial impact to frame time. Delay debris individually. | Play the transition through the next edit and check clicks. |

Use the same launcher and prefix that already run the DAW. If sound fails, check `wpctl status`, choose the appropriate driver in FL and test a modest buffer in an empty session. Keep changes reversible. If a cloud plug-in is missing, verify entitlement in [FL Cloud Plugins](https://www.image-line.com/fl-cloud/plugins). The [vendor FAQ](https://www.image-line.com/fl-cloud/faq) explains plan differences and third-party managers. Complete account prompts personally. Print dry and wet stems before changing a subscription. Never put registration details in project metadata.

## Native Linux render path

Use a dedicated Python environment at `~/.local/share/clanker-code/tools/audio/venv` or set CLANKER_AUDIO_HOME to the parent of venv and vst3. The tested Python environment has Pedalboard, Mido and NumPy. Keep approved Linux VST3 bundles in the adjacent vst3 directory. The renderer only addresses the names in render.py.

- [JS80P](https://github.com/attilammagyar/js80p/releases) uses JS80P.vst3/Contents/x86_64-linux/JS80P.so on this Linux host. The Windows build is a separate download.
- [Dragonfly Reverb](https://github.com/michaelwillis/dragonfly-reverb/releases) provides room, hall, plate and early reflections.
- [Surge XT](https://surge-synthesizer.github.io/downloads/) provides a synth and an effects plug-in. Keep SurgeXTData next to the bundles or set SURGE_DATA_HOME. Use the vendor’s standard Windows installation for FL.

```sh
node studio.mjs vst --check
node studio.mjs vst Bell/arrangement.mid --list
node studio.mjs vst Bell/arrangement.mid --track 6 --synth surge --fx room --tail 2 --out Lead.wav
node studio.mjs vst Bell/stems/chords.wav --fx plate --out Space.wav
```

Check uses generated notes and impulses. The native renderer uses default programs and does not restore an FL mixer or synth preset. It reports any gain reduction used to protect peak headroom. It produces stereo, 48 kHz, 24-bit WAV. Keep source files unchanged and give each export a new name. Recheck the exported codec, peak, loudness, tail and alignment. The renderer is intended for local material up to ten minutes per pass.
