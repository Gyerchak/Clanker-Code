# Clanker-Code - Motif

In FL Studio open a channel's Piano roll and choose **Scripts → Clanker-Code - Motif**. Preview the changes, then accept or cancel in the dialog. Try these original phrases with the indicated sounds.

| Theme | Character | Starting sound |
| --- | --- | --- |
| Silk courtyard | Sparse minor pentatonic melody | Sakura pluck |
| Lantern tavern | Lilting Mixolydian dance | FLEX folk strings |
| Crystal arcade | Fast minor arpeggio | 3x Osc pulse |
| Ashen keep | Low Phrygian ostinato | Sytrus bass |
| Sky crossing | Rising Lydian line | JS80P soft lead |

**Add phrase** appends at the first bar boundary after existing notes. A highlighted timeline range places the phrase inside that range and clips its end. Overlapping existing notes at the same pitch block new notes there. Notes and markers are never cleared. Use an empty channel for a clean lead. The pattern uses the current project meter throughout and ignores mid-phrase meter changes.

Try four bars to hear a call, answer, higher variation and resolution. Transpose moves the D5 tonic by semitones. Density retains two anchors per bar even at zero. Swing delays the second half of each beat. Dynamics shapes accents and velocity variation. Seed repeats the same choices.

**Humanize selected** changes only selected, unmuted, non-slide notes. It delays offbeat eighths with Swing, adds up to 8% of a quarter note with Jitter and varies velocity with Dynamics. The timing adjustment is capped at one third of the shortest chord note and preserves original end times. No selection leaves the score unchanged. Jitter only applies in this mode.

The [Image-Line scripting API](https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/pianoroll_scripting_api.htm) uses the user data folder under `Settings/Piano roll scripts`. To install elsewhere, copy just the `.pyscript` there. To remove it, delete only that file. Run `python3 -B tools/fl/piano/test_motif.py -v` from the repository root to test the logic with a stub. This test does not exercise FL Studio itself.
