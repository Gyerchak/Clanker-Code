---
title: Mix, master and compare sound
summary: Gain-stage dry tracks and test spatial effects and dynamics
category: Music and sound
medium: sound
tools: node ffmpeg ffprobe
optional: Pedalboard FL-Studio
example: node studio.mjs audio mix --db 0,-6 --out Mix01 lead.wav room.wav
technical: delivery-quality reproducible-work performance
keywords: audio mixer stems mastering LUFS loudness true peak EQ reverb MIDI Surge Dragonfly JS80P VST3
---

Align stems at one origin, keep an untouched dry copy and set the monitoring level before changing the mix. Start with the foreground. Give supporting parts a different register, articulation or entrance before equalizing. Automate masking sections individually. Leave breath and purposeful dynamic contrast. Check polarity and the center in mono.

Run vst --check on the supported local bundles. Use vst arrangement.mid --list and render a named track number with --track 6 --synth surge --fx hall --out Lead.wav. For a recorded source use vst voice.wav --fx room --tail 2 --out Room.wav. Compare one effect at a time and listen through the decay. These are native Linux renders. Save notes on parameters in the DAW when further adjustments are needed.

For a quick aligned sum use audio mix with explicit gains. Inspect the WAV with ffprobe and FFmpeg ebur128=peak=true. Compare the distribution target with the brief. Avoid double limiting and remeasure the exported codec. Run compare --audio with a licensed reference to identify broad differences, then judge by ear at matched loudness. Preserve the editable session, stems and versioned masters.
