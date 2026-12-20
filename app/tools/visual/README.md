# Visual rehearsals

## Find the detail that changes the reading

Start with the [reference notebook](../../docs/style-references.md). Match shot size, viewpoint and action phase. Use an ordinary moment, an extreme pose and an occlusion. Keep one example in reserve. In one sentence, predict the mistake that would make this scene resemble its nearest neighbor. For a walking sprite that could be the scale of the street, how often the map scrolls or whether the feet disappear behind a tree.

1. Run `node studio.mjs study --style Margonem --out Study01` from the tools directory. Make an original scene with the same spatial relationships. Test it without a familiar prop, title or costume.
2. Block one gesture. Hold the background still for a pass and compare the weight shift. Then hide the performer to see how much of the apparent speed belongs to the camera. Keep the first attempt.
3. Use local files to compare at the same clock. A foil is a plausible competing treatment. If the clips start on different actions, trim copies first.

```sh
node studio.mjs compare --motion --reference excerpt.mp4 --candidate take1.mp4 \
  --candidate take2.mp4 --foil alternative.mp4 --seconds 6 --out Motion01
```

Open **review.html**. Play the samples together, drag the shared clock across a contact, and try half speed. Each clip has a private, silent H.264 preview. The shared clock stops at the shortest excerpt. Record a guess, the earliest mismatch and a concrete repair before revealing the key. Compare once more on the reserved shot. Keep the whole review folder together and private. Use a separate audio review to hear the passage.

For video, **report.json** measures consecutive frames independently of the thumbnails. The change curve shows how much of each frame moved or changed value. Near-still pairs can include small animated details. A flash, wipe or camera whip can look like a cut. Global motion estimates the center displacement from tracked features. Local motion estimates movement left after compensating for that transform. Both are fractions of frame width per pair. Sparse point coverage can miss a moving hand. Missing estimates are unknown. Use original timestamps on variable-rate clips. The normalized edge, contrast and detail measurements guide crop inspection. They cannot decide whether a scene feels right.

The visual tool uses Python 3.11+, NumPy, OpenCV, FFmpeg and ffprobe. The optional synchronized player also needs FFmpeg with libx264. Without `--motion` a review keeps just the sampled previews, diagnostics and the answer key.

## Example scenes

The presets provide directions for original work. The three sample scenes test framing, depth, texture and motion cues in a still. Run these commands from the tools directory into an empty working folder. The first needs Pillow and NumPy. The two Blender scripts use CPU Cycles and share pass_scene.py.

```sh
mkdir Preview01
python3 visual/proofs/pixels.py Preview01
blender -b --factory-startup --disable-autoexec -t 8 -P visual/proofs/rider.py -- Preview01
blender -b --factory-startup --disable-autoexec -t 8 -P visual/proofs/winter.py -- Preview01
node studio.mjs compare --reference pass.jpg --candidate Preview01/metin2.png --candidate Preview01/metin2-winter.png --foil Preview01/margonem.png --out Review01
```

Select appropriate authorized reference files. For a side-view study compare terraria.png with a side-section cave, for a village compare margonem.png with a comparable overhead map. Use the optional --ref-crop to remove a fixed interface border from the reference. For motion, use clips of similar duration and shot scale. For sound, use --audio on passages with matching purpose. Consult [the review workflow](../workflows/likeness.md).

Review thumbnails, local audio excerpts and results remain in the output folder. Do not publish a review containing third-party references without permission. The comparison uses explicit image features and frame changes or audio band energy and dynamics. The per-feature signed differences matter more than the mean. Camera angle, geometry, artistic intent, likeness, rhythmic feeling and continuity require separate judgment. Compare against a plausible alternative under the same conditions and ask someone who has not seen the labels.

For the second town study, run `python3 visual/proofs/town.py Preview01`. For the elevated encounter, run `blender -b --factory-startup --disable-autoexec -t 8 -P visual/proofs/winter.py -- pass Preview01`. These create margonem-town.png and metin2-pass.png. Retain the originals for a blind comparison.
