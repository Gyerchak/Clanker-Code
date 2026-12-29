# Blood and Bloodshot in Clanker-Code

Use `/blood` for a development project, `/bloodshot` for film and media tools, or `/continuity` to check a take against its own timing or a reference. These menus run local jobs with a confirmation before processing inputs. Each new job uses a fresh folder under the active workspace. A result row shows the report and opens the file or folder. The same menus are available under Creative mode. Choosing a setup changes guidance, without installing a compiler or sending a prompt.

| Goal | Start here | Check |
| --- | --- | --- |
| Plan frame ranges | Blood → New Blood project | Enter a frame rate and shot lengths in the Shotplan app. Adjacent ranges meet at one boundary. |
| Produce a short | Bloodshot → New Bloodshot film | Validate Signal Bloom, render the JSON version, then check contact at frame 56 and the bloom at frame 85. |
| Investigate movement | Find timing landmarks, then Continuity review | Compare frames on both sides of each change. A quick camera move can look like a cut. |
| Diagnose an image | Compare two images | Inspect the grid and heatmap with the same crop and exposure. |
| Review picture or sound | Run quality checks | Use a frame folder at the actual fps, or an approved WAV. Keep the report even when a check fails. |
| Hand off an edit | Package project, then Verify handoff | Keep the manifest, project and media together. Recheck after moving them. |

## Development

[Blood](https://github.com/anomalyco/blood) includes a compiler, package tooling and a test runner. Use the existing project's compiler version. Project code and tests can execute native code, so review the package before confirming. Run the following from the application directory, or from the box root with its Studio wrapper.

```sh
node tools/studio.mjs blood status
node tools/studio.mjs blood new app --out Shotplan
node tools/studio.mjs blood test --trusted-project Shotplan
node tools/studio.mjs blood check --trusted-project Shotplan
node tools/studio.mjs blood lint --trusted-project Shotplan
```

For the included Shotplan example, run `blood run -- 24 48 36` from its new directory. This makes two intervals of 48 and 36 frames at 24 fps. Use `blood guide` and `blood guide list` for the installed compiler's syntax, ownership and testing documentation.

## Film and media

[Bloodshot](https://github.com/anomalyco/bloodshot) has a standalone tool for media operations and a source-based film system. The two Signal Bloom files show related, independent treatments of a five-second scene. The native source uses a continuously sampled clock. The JSON timeline uses editable generators, layers and markers. Read the included README before rebuilding the native version.

```sh
node tools/studio.mjs blood new film --out Bloom
node tools/studio.mjs blood validate Bloom/signal-bloom.json --out Validation
node tools/studio.mjs blood render Bloom/signal-bloom.json --out Finish
node tools/studio.mjs blood probe Finish/render.mp4 --out Probe
node tools/studio.mjs blood landmarks Finish/render.mp4 --fps 24 --out Timing
node tools/studio.mjs continuity Finish/render.mp4 --at 2.333,3.542 --out Continuity
node tools/studio.mjs blood package Bloom/signal-bloom.json --out Handoff
node tools/studio.mjs blood verify-package Handoff/package --out Verification
```

The render action accepts local generator-only projects with built-in fonts. It exports a silent MP4. The project validation and handoff tools support a restricted set of local assets. Use `node tools/studio.mjs blood --help` for supported inputs. A package verification result covers its files and references. Review the picture separately.

For a matched pair of local images use `node tools/studio.mjs blood compare reference.png candidate.png --out Comparison`. A frame sequence can be checked with `node tools/studio.mjs blood qa Frames --fps 24 --out Quality`. These checks identify candidates for inspection. Review the real output at speed and in the delivery format.

## Availability

Use `/setup-tools` to check missing dependencies. Install from [Blood releases](https://github.com/anomalyco/blood/releases) and [Bloodshot releases](https://github.com/anomalyco/bloodshot/releases). Clanker-Code uses PATH or the user's local bin directory. Absolute paths can be set with `CLANKER_BLOOD` and `CLANKER_BLOODSHOT`. The external executables are separate from Clanker-Code releases.

The tested Linux configuration uses Blood 0.0.25 for ordinary applications and Bloodshot 0.1.1. The Linux Bloodshot CLI requires compatible FFmpeg libraries. JSON rendering additionally needs the matching project renderer host. Use a configured launcher for it. Building a native film from source requires the matching toolchain and native dependencies from the [upstream setup guide](https://github.com/anomalyco/bloodshot/blob/v0.1.1/docs/setup.md). A successful CLI version check alone cannot verify the graphics driver or renderer.
