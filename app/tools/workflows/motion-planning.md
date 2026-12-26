---
title: VideoCreator · shot rehearsal
summary: Separate performance, appearance and evidence of a match
category: Moving image
medium: animation
tools: node ffmpeg ffprobe
optional: blender glslc spirv-val MotionGuide FilmSkill
example: node studio.mjs take-review guide.mp4 final.mp4 --shots shots.json --out Review01
technical: delivery-quality reproducible-work
keywords: previs storyboard cinematography performance REA reference matching timing contact rehearsal continuity
---
1. Identify the story change the viewer must read. From permitted references, record timestamped observations for a typical shot and a difficult beat. Use REA-Animation when enabled for local video, then check its proposed cuts in playback. Use REA for supported source structures when enabled. Otherwise use Studio reference with a short --start and --seconds interval. Label inference separately from observation. Never infer the production tool from a visual effect alone.
2. Keep the requested subject and action. Give motion guides authority over camera, cuts, screen direction and timing. Use separate appearance references for anatomy, surface, line, color and light. Mark identity and scale cues to preserve across angles. Use the brief when no style is selected. Test a new angle or second action to check that the design holds up.
3. Build shots.json in whole frames. For each cut record what becomes clear, a fixed spatial anchor, the strongest pose and checks for contact, visibility and follow-through. Rehearse the full timeline silently. Compare a different camera at fixed action, then a different performance with that camera locked. Keep the version with the clearest readable action and record the reason.
4. Check the first and last frame on either side of each change. Compare the encoded guide and master with Studio take-review. Verify discrepancies at speed. Repair a bad pose or early reveal in the staging. For a local surface, color or text error, protect the surrounding picture and time, fix just that region and recheck adjacent frames. Keep the approved shots and editable sources. Sound work follows the requested audio policy.
