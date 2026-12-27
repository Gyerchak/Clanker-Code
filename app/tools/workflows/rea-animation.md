---
title: REA-Animation · reference timing
summary: Verify timing, movement and identity across edits
category: Moving image
medium: animation
tools: node ffmpeg ffprobe
example: node studio.mjs rea-animation status
technical: delivery-quality reproducible-work
keywords: REA video reference timing shot cuts beats likeness revision feedback
---

Start with the latest request. Record the subject and count, identifying features, action, required reveals, exclusions, duration and framing. For each reference name its job, such as timing, camera or appearance. With no style selected derive the look from the brief and authorized references. Keep the requested subject when borrowing staging.

For relevant permitted workspace clips use rea_animation_inspect when enabled. Reuse unchanged reports. Respect the selected mode and permissions. If off or unavailable, state any missing evidence and continue from the brief and permitted observations. Never run the CLI to bypass a disabled inspection.

Verify a typical beat and the hardest change against playback. Check the estimated frames at the requested fps and speed. Put confirmed shot starts and contact frames in shots.json as start and check. Record the subject’s screen position and height as fractions of the frame, a fixed background landmark and a distinctive silhouette or lighting cue. Test a new angle for identity drift.

Run `node tools/studio.mjs continuity final.mp4 --at 1.5,3.8 --out Continuity01` from the application directory, using the final’s actual marks and a fresh output folder. Add `--reference LOCAL_VIDEO --reference-at SECONDS` for a permitted picture reference with independent marks. Read the six-frame strips and confirm in playback whether each mark is a hard cut, an overlap or a camera move within a shot. Check starting and ending poses, hands and supporting foot, the subject’s identity, lighting at the contact and movement across foreground and background. For an overlap, check the clear frame on either side as well as the blended frames.

Compare the encoded result at those marks. Record timing error in frames and framing error in percentage points where a match was requested. Check appearance and the requested action visually. For specific feedback identify the first failing frame, change only its cause in a new take, protect approved regions and verify both neighboring frames. Report remaining discrepancies.
