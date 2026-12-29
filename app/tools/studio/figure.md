# Alpine courier

Use the original courier to check whether a human gesture reads at the intended screen size. The source rig uses Blender metres, Z up and negative Y forward. Its coat and limbs have shaped cross sections. The face, gloved fingers and costume are editable meshes. The 17-bone armature moves them as rigid costume pieces. Extreme bends can expose seams, so check the elbows, shoulders and hip overlap after changing the movement.

Run Studio from the shot directory with a fresh take name. Blender with Cycles CPU and FFmpeg must be on PATH.

```sh
node ~/clanker-code/tools/studio.mjs figure --out signal-01 --size 800 --samples 8
node ~/clanker-code/tools/studio.mjs figure --out signal-02 --size 480 --samples 3 --render
```

Open `poses.png` first. The four images show the watch, brace, signal and recovery at frames 1, 17, 29 and 48. Read the hand silhouette against the sky and the changing height of the belt against the feet. The `--render` option also produces all frames and a silent two-second `figure.mp4` at 24 fps.

In `figure.blend`, edit the **Courier** armature in Pose Mode or append the **Alpine courier • v1** collection into a shot. The role map in `bones.json` works with Studio retarget.

```sh
node ~/clanker-code/tools/studio.mjs retarget performance.mp4 --rig signal-01/figure.blend --map signal-01/bones.json --out acting-01
```

The demonstration uses fixed ankle targets, a two-link knee solve and a damped scarf swing driven by the knot's acceleration. The keyframes are baked. The generated `review.json` records measured sole heights, ankle drift and the hand and pelvis positions on each frame. The build stops for boot slip above 0.1 mm. Recheck foot contact and scarf motion after retargeting or editing the action. Captured bone directions alone do not preserve those contacts.

For a small Blender smoke test, run `CLANKER_FIGURE_RENDER_TEST=1 node --test test/studio-figure.test.js` from the repository.
