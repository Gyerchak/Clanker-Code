---
title: Edit local video and combine source layers
summary: Trim footage, crop, overlay images or clips and mix sound
category: Moving image
medium: composite
tools: node ffmpeg ffprobe
example: node studio.mjs edit own-Run --start 2 --seconds 3 --layer own-Map --audio own-Rain --out Cut01
technical: reproducible-work delivery-quality
keywords: edit original source movie video remix layer sound own-music own-sound own-videos
---

Choose a source interval in seconds and protect the original. For a crop use --crop W:H:X:Y in pixels from the top left. Repeated --layer inputs appear along the lower edge from left to right with --width in pixels. A shorter layer holds its final frame. Check for collisions with feet and titles. Repeated --audio inputs start at the cut. Use --gain for their linear level or --mute to remove the source track. Layers contribute picture only.

Review edit.mp4 with headphones and inspect the first frame, last frame and each contact. Keep job.json private with the edit. For tracking, occlusion or moving foregrounds use a tracked mask and a compositor before the final mix.
