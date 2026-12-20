---
title: Replace a person in a photo or video
summary: Select files, track placement and protect foreground detail
category: Image and design
medium: composite
tools: node python3 ffmpeg ffprobe
example: node studio.mjs replace --job job.json --out Preview01 --preview
technical: delivery-quality reproducible-work
keywords: person cutout identity replacement composite masks moving performer rotoscope occlusion face
---

For an authorized composite use the supplied original and a cutout or aligned performance with compatible pose and camera. Open replacement/picker.html locally. Choose the files, draw the area of the original figure, save the job beside the inputs and inspect a preview in a new folder. CLI users can supply --source, --target and --box directly. See replacement/README.md for mask conventions, keyframes and clip handling.

Match the support foot first, then head scale, perspective, light direction and grain. Remove the old silhouette with an aligned clean plate where possible. Protect foreground objects separately. Keep the framing and sound of the target. For a turn, use moving source footage that actually turns. A rigid cutout cannot supply missing poses. Correct drift or split the edit at cuts.

Check the preview strip and removal mask, then repeat without --preview into a new output folder. Inspect hair and hands, contact shadows, fast motion and both sides of each occlusion. Verify duration and audio streams. Retain the untouched source and identify the result as a composite.
