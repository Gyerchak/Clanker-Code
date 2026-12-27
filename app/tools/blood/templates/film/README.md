# Signal Bloom

A silent five-second underwater scene. An amber spore crosses a dim reef and lights a dormant colony. The camera pushes in as the fronds unfold.

## Edit the project

`signal-bloom.json` is a 960 × 540 Bloodshot project at 24 fps. Its generators, particles and paths use no media files. The `colony-camera` and `distant-water` groups carry different amounts of the camera move. The `contact` marker sits at frame 56 and the `bloom` marker at frame 85.

```sh
bloodshot project validate signal-bloom.json
bloodshot project inspect signal-bloom.json --at f56
```

Bloodshot 0.1.1 on Linux needs a compiled project renderer for the following commands. In a prepared Bloodshot v0.1.1 source checkout, build the matching renderer with `./scripts/bloodshot _project-render --build-only`. Export `BLOODSHOT_PROJECT_RENDER` with the absolute path to that checkout's `target/project_render` binary, then run these commands from the directory containing the project.

```sh
bloodshot project still signal-bloom.json --at f85 -o bloom.png
bloodshot project render signal-bloom.json --no-audio -o signal-bloom.mp4
bloodshot view --open signal-bloom.mp4
```

## Edit the procedural scene

`signal_bloom.blood` is a native Bloodshot scene at 60 fps. It evaluates the camera, drifting particles and colony from the shutter sample time. `CONTACT_MS` controls the moment of contact and `BLOOM_MS` controls how long the fronds take to open.

From a prepared [Bloodshot v0.1.1 source checkout](https://github.com/anomalyco/bloodshot/tree/v0.1.1), copy `signal_bloom.blood` into `src/examples/flagship/` and run the commands below. The checkout uses the Blood compiler and packages pinned by the release.

```sh
./scripts/bloodshot verify signal_bloom
./scripts/bloodshot render signal_bloom target/signal-bloom.mp4 --size 960x540 --scale 1 --no-audio
bloodshot view --open target/signal-bloom.mp4
```
