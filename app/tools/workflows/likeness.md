---
title: Reference likeness and blind review
summary: Compare image, video or sound against references and a decoy
category: Image and design
medium: review
tools: node python3 ffmpeg ffprobe
example: node studio.mjs compare --reference source.png --candidate draft.png --foil alternate.png --out Study01
technical: delivery-quality reproducible-work interaction
keywords: compare visual style recognizability color camera audio mix reference quality measurement
---

Collect representative authorized material showing the same type of staging at two different moments. Reserve an unseen example. Separate source characteristics from familiar characters, branding, dialogue and interface overlays. Define a contrast case from a neighboring style. Record the three most diagnostic differences before working. A correct palette on the wrong camera is a problem.

Use compare with Python 3.11+, NumPy and OpenCV. Repeat --reference or --candidate for additional takes. Use --ref-crop left,top,width,height as fractions to exclude consistent borders or UI. For videos use a common interval with --start and --seconds. Try --samples 33 on fast motion. Measurements use a normalized small frame, while review thumbnails preserve aspect. Inspect the originals for detail and motion. For sound use --audio on a short matching passage. The review embeds excerpts locally, so keep it private.

Use review.html to write guesses and decisive cues before revealing file names. Ask a fresh viewer to identify the intended source among alternatives when available. Change only the most important mismatch. Recheck with the reserved example and a new subject. Record recognition, ambiguity and remaining issues separately. Report less certainty when only proxy evidence exists. No numerical distance certifies a likeness.

For moving pictures use compare --motion on matched clips. Watch at normal speed first. Mark the instant where the resemblance breaks. Scrub together across the two frames on either side. Read the change curve after committing to a diagnosis. If the reference has a long hold but the result is constantly moving, isolate the moving layer and fix the exposure sheet. If the whole frame travels, check the camera before reanimating a limb. If recognition requires a list of choices, record the competing guess and test the difference on a fresh shot.

Play the exported candidate without a title. Predict its reference family and name a plausible alternative before revealing the labels. Compare a moving wide shot, a medium action and a quiet reaction at the same scale. Flag repeated base poses, cropped joint failures, drifting feet, texture swimming, depth that comes only from blur, flashes that hide contact and filler audio. Write one specific correction, keep the original take, then inspect the corrected passage at its encoded frame rate. Record unresolved mismatches even when the statistics improved.
