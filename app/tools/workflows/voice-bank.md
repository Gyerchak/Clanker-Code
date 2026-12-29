---
title: Create a local voice bank
summary: Turn labeled samples into an editable classic singer
category: Voice and performance
medium: voice
tools: node ffmpeg
optional: espeak-ng dotnet OpenUtau
example: node studio.mjs voice prepare pl phrase.txt PolishPhrase
technical: reproducible-work local-models-first
keywords: voice creation samples training singer bank oto alias phoneme recording synthetic
---

Use `/openutau` for spoken previews and editable phrasing in English, Polish, Turkish, Japanese and Mandarin. `voice prepare` saves a spoken WAV, an editable score and an OpenUtau project together. `voice preview` renders the project with OpenUtau. The generated synthetic samples stay in the project folder. Use an installed singer with matching aliases when you have one and check the mapping before rendering.

Use self-recorded or authorized samples. Define the language and coverage required for a short phrase. Keep mic distance, room tone and recording level consistent. Capture a steady pitch and a transition for each needed alias. Start with a five-vowel test. Without a manifest the bank tool creates a synthetic eSpeak vowel exercise. This is a sample bank and does not train a voice model.

In a box, banks created with `voice bank` stay in `tools/inputs/Singers`. For a private sample bank elsewhere, set `CLANKER_SINGERS` to an absolute project Singers folder. Create the JSON list using `tools/voice/README.md`. Each item names one file and unique alias. Check consonant, preutterance, overlap and cut points in the OpenUtau singer editor. Preserve enough attack for intelligibility.

Render an exposed single vowel followed by a fast sequence. Listen for hiss, pitch jumps, repeated silence and unnatural joins. Edit timing on a copy. Document permissions, missing combinations and useful pitch range before reusing the bank. Install into a shared singer directory only when explicitly intended.
