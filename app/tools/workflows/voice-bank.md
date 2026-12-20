---
title: Create a local voice bank
summary: Turn labeled samples into an editable classic singer
category: Voice and performance
medium: voice
tools: node ffmpeg
optional: espeak-ng dotnet OpenUtau
example: node studio.mjs voice bank StudySinger recordings.json
technical: reproducible-work local-models-first
keywords: voice creation samples training singer bank oto alias phoneme recording synthetic
---

Use self-recorded or authorized samples. Define the language and coverage required for a short phrase. Keep mic distance, room tone and recording level consistent. Capture a steady pitch and a transition for each needed alias. Start with a five-vowel test. Without a manifest the bank tool creates a synthetic eSpeak vowel exercise. This is a sample bank and does not train a voice model.

In a box, new banks stay in tools/inputs/Singers. For a private experiment elsewhere set ACODE_SINGERS to an absolute project Singers folder. Keep it set for banks, project and render. Create the JSON list using voice/README.md. Each item names one file and unique alias. Check consonant, preutterance, overlap and cut points in the OpenUtau singer editor. Preserve enough attack for intelligibility. A long crossfade can blur adjacent vowels.

Render an exposed single vowel followed by a fast sequence. Listen for hiss, pitch jumps, repeated silence and unnatural joins. Edit timing on a copy. Document permissions, missing combinations and useful pitch range before reusing the bank. Install into a shared singer directory only when explicitly intended.
