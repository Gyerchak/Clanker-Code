---
title: Design effects and ambience
summary: Time impacts, sweeps, weather and impossible sounds
category: Music and sound
medium: sound
tools: node
optional: ffmpeg ffprobe nvidia-smi
example: node studio.mjs audio sfx --type all --seconds 2 --seed 42 --out Effects01
technical: local-models-first rapid-prototype delivery-quality
keywords: AudioLDM2 Stable Audio sound effects foley field recording atmospheric game UI impact laser water
---

Split a cue into anticipation, contact, material resonance and the air around it. Align contact to round(frame × sample rate / fps). Move the other layers independently. Use a hard, short onset for a close object. Let a distant object arrive through its reflection first. In a fantastical scene combine a recognizable attack with a surprising scale of decay. Keep a second version without the tail to check clarity.

Start with the dry impact, sweep, riser, coin, laser, water and wind files. Vary one seed or duration at a time. Cut or pitch with voice edit and route a copy through vst with --fx room or --fx plate. Leave the transient on the dry track. Match the environment across a cut with a quiet continuous bed. For texture use audio ai with an already installed model after checking GPU contention and licenses. The guard stops before unavailable or busy devices. See audio/README.md.

Listen with the score muted, then with dialogue. Test frequent triggers for repetition, tails for clicks and final mono balance. Preserve sample rate, cue times and the original source of each layer. For loops listen across at least three repetitions on small speakers.
