---
title: OpenUtau singing and harmony
summary: Author lyrics and pitch, render an editable USTX and vocal stem
category: Voice and performance
medium: singing
tools: node dotnet OpenUtau
optional: ffmpeg ffprobe
example: node studio.mjs voice banks
technical: local-models-first reproducible-work delivery-quality
keywords: OpenUtau UTAU USTX voice bank voice color pitch phonemizer WORLDLINE-R
---

Read voice/README.md. Match the actual singer ID, language, supported phonemizer and range. Copy voice/example.json to the take and replace the example singer and syllables with compatible local choices. Fit lyrics to the rhythm of spoken stresses. Place sustained vowels on the strongest notes, leave space for consonants before the beat and put breaths where the idea turns. Work in 480 ticks per quarter note. Test the fastest transition, the highest sustained vowel and a soft ending first.

Run voice project score.json lead.ustx and voice render lead.ustx lead.wav. The local headless route targets classic banks. Use the OpenUtau editor for pitch curves, tension, breath and singer-specific colors. Put doubles on different tracks. Delay a harmony onset slightly and let it resolve before the lead. Save changes to the USTX before rendering. Keep the source JSON intact.

Check for missing aliases, joins, clipped syllables and drifting vowels. Listen to the unprocessed singer before tuning or adding room. Align the dry stem with the original tempo in FL Studio. Compare two phrasing choices at equal level. Make the voice fit the chosen direction through phrasing and texture, using only authorized singers and recordings.
