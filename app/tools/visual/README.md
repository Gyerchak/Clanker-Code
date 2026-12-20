# Visual rehearsals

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
