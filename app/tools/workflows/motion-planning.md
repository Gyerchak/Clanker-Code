---
title: VideoCreator · shot rehearsal
summary: Rehearse performance and check continuity across edits
category: Moving image
medium: animation
tools: node ffmpeg ffprobe
optional: blender glslc spirv-val MotionGuide FilmSkill
example: node studio.mjs take-review guide.mp4 final.mp4 --shots shots.json --out Review01
technical: delivery-quality reproducible-work
keywords: previs storyboard cinematography performance REA reference matching timing contact rehearsal continuity
---
1. Identify the story change the viewer must read. From permitted references, record timestamped observations for a typical shot and a difficult beat. Use REA-Media and the upstream rea-video CLI when enabled for local video, then check its proposed cuts in playback. Use REA for supported source structures when enabled. Otherwise use Studio reference with a short --start and --seconds interval. Label inference separately from observation. Never infer the production tool from a visual effect alone.
2. Keep the requested subject and action. Give motion guides authority over camera, cuts, screen direction and timing. Use separate appearance references for anatomy, surface, line, color and light. Preserve a clear silhouette, identifying features and prop relationships across angles and locations. For each new setting plan the key light direction, shadow at contact and separation between the subject and background. Use the brief when no style is selected. Test a new angle or second action to check that the design holds up.
3. Build shots.json in whole frames. For each change record what becomes clear, a fixed spatial anchor, the outgoing and incoming poses, and the supporting foot or prop contact. Stage separate foreground, subject and background planes and check how they move and occlude one another. Rehearse the full timeline silently. Compare a different camera at fixed action, then a different performance with that camera locked. Keep the version with the clearest readable action and record the reason.
4. Compare the encoded guide and master with Studio take-review when their clocks match. Run `node tools/studio.mjs continuity final.mp4 --out Continuity01` from the application directory. Set `--at SECONDS` to check known edits and same-shot changes. Open continuity.md and compare the frames before, through and after each change. Verify discrepancies at speed. Repair a bad pose or early reveal in the staging. For a local surface, color or text error, protect the surrounding picture and time, fix just that region and recheck adjacent frames. Keep the approved shots and editable sources. Sound work follows the requested audio policy.
