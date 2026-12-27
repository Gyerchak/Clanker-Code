---
name: replacement
description: Composite a supplied person or stand-in into a local photo or video. Use for whole-person replacement with cutouts, masks, motion tracking, clean plates and original target audio.
---

Run `python3 replace.py` from this skill's directory with absolute input and output paths. If only these instructions are installed, locate `tools/replacement/replace.py` in the clanker-code checkout. See [README.md](README.md) for examples and mask conventions.

- For visual placement, [open the offline picker](picker.html), draw on the first target frame and save the exported JSON beside the media. Use an existing manifest with `python3 replace.py --job FILE.json --out NEW_DIR --preview`. Inspect the result, then omit `--preview` and choose another new directory. Job paths resolve relative to the JSON. Do not mix other scene flags into a job invocation.
- Identify the supplied replacement as `--source` and the original scene as `--target`. Inspect the first frame and set `--box x,y,width,height` around the person being removed. Ask which subject only if the choice remains ambiguous.
- Prefer an alpha cutout or a supplied white-on-black source mask. Use `--source-box` to select one person in a busy still. Choose an aligned `--plate` for detailed backgrounds and `--protect` for occlusions.
- Render `--preview` into a fresh directory, inspect `review.jpg` and adjust placement or masks. Use a second new directory for the final render. For a fixed camera and stationary subject use `--static`. Correct tracking drift with `--keyframes`.
- Check sampled frames, edges, timing and original audio. Report any visible artifacts and identify the result as a composite. Keep supplied files local and unchanged. This workflow does not synthesize identities or transfer poses. Avoid deceptive impersonation.
