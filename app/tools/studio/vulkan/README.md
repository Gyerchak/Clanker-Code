# Exchange

This standalone C++23 and Vulkan example renders an ideal Newton’s cradle.
It needs Node.js, g++ or clang++, Vulkan headers and loader, a working compute
driver, glslc, spirv-val, FFmpeg with libx264 and ffprobe. Use a Linux machine
with an executable temporary directory. A software Vulkan device may be slow.

Run these commands beside your trusted copy of the sources.

```sh
node run.mjs check
node run.mjs render --out rehearsal --size 480x270 --frames 72 --fps 24 --samples 2
node run.mjs render --out contact --size 960x540 --first 9 --frames 5 --fps 24 --samples 8
```

Open take.mp4 and inspect the first transfer around frame 11 at 24 fps.
The camera should move across the row as the left bob meets its neighbor,
the middle three stay still and the right bob rises. The swing uses an
approximate pendulum period with perfectly elastic impacts. Each ball has
two wires and a soft floor shadow. The light boxes are procedural.

Edit photograph in scene.comp for motion and camera, trace for geometry
and lighting. Use the same fps and absolute first frame across passes. Each
pixel averages samples across half a shutter interval in linear light.
The C++ host sends width, height, absolute frame, mode (reserved), fps and
samples. A compute workgroup covers 8 × 8 pixels. The output is packed RGBA8.

Each render creates a fresh directory, copies these sources and saves settings.json.
Use those values with the render flags to repeat a take. Run only trusted source
copies because the adjacent host and shader are compiled and executed locally.
Build and encoding use temporary space for the executable and a copy of the movie.
No sound is added.
