---
title: Compose music and export stems
summary: Original motifs, editable MIDI, six stems and a 48 kHz preview
category: Music and sound
medium: music
tools: node
optional: ffmpeg ffprobe Pedalboard FL-Studio
example: node studio.mjs compose --style Metin2 --bars 8 --seed 91 --out Score01
technical: rapid-prototype reproducible-work delivery-quality
keywords: composition theme soundtrack orchestra song beat synth RPG FL Studio DAW arrangement
---

Translate the selected direction into musical behavior. Choose an attack that matches how shapes appear, a register that expresses scale and a room that matches camera distance. Write a new two-bar question and an answer that changes only the final interval. Withhold the strongest bass arrival until the picture earns it. Make an alternative with the lead absent. A motif can migrate into wind, percussion or a character's breath.

Use compose with a style slug or a session direction. The four sketch engines are starting colors. Use audio compose --style pulse, chip, silk or tavern for manual control. Keep the seed fixed while trying another key, tempo and density. Edit score.json directly, then run audio compose --score revised.json --out Score02. Track events use start tick, MIDI note, length in ticks and velocity at 480 ticks per quarter. Write a distinct bridge, a silence and a transformed return. Preserve challenging voice-leading and avoid parallel parts that obscure the lead.

For singing, run vocal score.json --lyrics "あ" --singer SINGER_ID --phonemizer PHONEMIZER --out lead.ustx. A single vowel repeats to test articulation. Supply one space-separated syllable per lead note for a real phrase. Use --transpose=-12 for a lower register. Match the singer and phonemizer with voice/README.md.

Import arrangement.mid with tempo information or align stems at bar one in FL Studio. Audition each part solo, then in context under speech. Keep transient headroom and the reverb tail. Compare the rendered arrangement at equal perceived level against a different orchestration. Retain the musical decisions, original note source, dry stems, printed effects, preview and full-resolution master.
