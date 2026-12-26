# Exchange

This standalone C++23 and Vulkan example renders an ideal Newton’s cradle.
It needs Node.js, g++ or clang++, Vulkan headers and loader, a working compute
driver, glslc, spirv-val, FFmpeg with libx264 and ffprobe. Use a Linux machine
with an executable temporary directory. A software Vulkan device may be slow.

Run these commands beside your trusted copy of the sources.

```sh
node run.mjs check
node run.mjs render --out rehearsal --size 480x270 --frames 72 --fps 24 --samples 2 --pass guide
node run.mjs render --out alternate --size 480x270 --frames 72 --fps 24 --samples 2 --pass guide --camera front
node run.mjs render --out slower --size 480x270 --frames 72 --fps 24 --samples 2 --pass guide --camera front --tempo 0.75
node run.mjs render --out final --size 1920x1080 --frames 72 --fps 24 --samples 16 --pass beauty --camera front --tempo 0.75
```

Open each take.mp4 and inspect the first transfer around frame 11 at 24 fps
(frame 15 at 0.75 speed). The left bob meets its neighbor, the middle three
stay still and the right bob rises. The swing uses an
approximate pendulum period with perfectly elastic impacts. Each ball has
two wires and a soft floor shadow. The light boxes are procedural.

| Option | Choices |
| --- | --- |
| `--pass` | `beauty` (default) for lighting and reflections, `guide` for shaded color blocks, `depth` for near-white to far-black distance, `ids` for a flat color per bob and its wires |
| `--camera` | `orbit` (default) tracks across the row, `front` locks the view, `high` looks down on the two rails |
| `--tempo` | 0.25–4, default 1. Changes swing speed while keeping camera timing, fps and duration fixed |
| `--samples` | 1–64, default 4. One samples the frame center. Higher settings average positions across a 180° shutter |

Use the same aspect, fps, absolute `--first`, camera and tempo for matched
passes. Keep sample counts equal for identical exposure times at each subframe.
Use one sample for crisp ID boundaries. The H.264 movie compresses colors, so
ID and depth movies are visual references. Depth uses distance along the ray
from 6 to 15 scene units, with one unit equal to 25 cm.

Edit photograph in scene.comp for staging, trace for intersections and
lighting. The C++ host evaluates orbit and swing phases from the absolute
frame in double precision. The shader adds sample offsets to these phases.
Keep the Frame layout in sync across both files. Mode values 0–3 follow
the pass order above. Each 8 × 8 workgroup outputs packed RGBA8 pixels.

Each render creates a fresh directory, copies these sources and saves settings.json.
Use those values with the render flags to repeat a take. Run only trusted source
copies because the adjacent host and shader are compiled and executed locally.
Build and encoding use temporary space for the executable and a copy of the movie.
No sound is added.
