---
title: Narration and dialogue
summary: Rehearse timing, synthesize speech and clean up individual lines
category: Voice and performance
medium: speech
tools: node ffmpeg
optional: espeak-ng Kokoro ffprobe
example: node studio.mjs voice speech espeak en lines.txt dry.wav
technical: local-models-first delivery-quality
keywords: TTS spoken voice eSpeak Kokoro speech cleanup acting pitch trim narration character
---

Choose an available voice or an authorized recorded performance. Write a subtext for each speaker and an idea that changes halfway through the sentence. Read numbers, initials and unfamiliar names aloud. Make two short takes differing only in emphasis or the pause before a reveal. Keep room tone and distance consistent.

For offline speech, check espeak-ng --voices and choose a language that matches the text. If Kokoro is available, test a cached voice on the same line. Render separate lines when pacing or names are difficult. Run voice clean dry.wav clean.wav on a copy. For a precise edit use voice edit clean.wav take.wav 0.1 1.2 -2 0 for start seconds, duration, gain dB and pitch semitones. Avoid retuning consonants just to change a character's apparent age.

Compare dry and cleaned versions for sibilance and lost syllables. Align breaths with the performance. Place the speaker in the same acoustic space as the visible action, then check intelligibility on a small speaker with music playing. Keep dry lines, dialogue timing and the original script.
