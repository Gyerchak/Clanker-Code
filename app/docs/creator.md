# Creative mode

Open **Styles** to choose a visual language. The first style leads. Give every additional style a specific job, such as fabric texture or timing. Left-click **Creative mode** below Styles to enable the production settings. **Video Creator** appears directly underneath. Right-click either row to configure it. The same menus are at `/creative` and `/video-creator`. **REA** is independent.

Ordinary sessions start with a blank workflow. Video direction uses six Studio methods for assets, direction, look, animation, detail and comparison. Turning on Creative mode does not rewrite the ordinary workflow choices. The **VideoCreator** preset is also available in `/setups`. Use **Live** to return to the saved working mix.

| Choose | What changes |
| --- | --- |
| Style fidelity, production method and finish | How to test the medium before committing to a render |
| Construction, motion, space and camera | How to stage movement, contacts, acting and changes of depth |
| Cutting and audio | Why the shot changes and which audio is permitted |
| Master size, frame rate and rehearsal seconds | Target format, exposure sheet and review checks |
| Reference samples, alternatives and review | How many frames to inspect, how many trials to compare and which evidence to provide |
| Agent model and variant | The current tab's model picker. The app keeps your selection until you explicitly switch. |

The default is reference-led, with three rehearsals, 12 overview samples, a six-second study, 1080p at 24 fps and strict review. The requested duration and format take priority. Silence is the default. Select approved stems or preserve source only when sound belongs in the brief. The separate composition tools remain available for intentional audio work.

Use [Prepare references](research.md#prepare-references-before-production) in either menu or open `/references` to collect supplied files, identify gaps and make a reusable input set before production.

## 3D models and animation

Open **3D & animation** under Creative mode, or enter `/animation` (alias `/3d`). The same panel is in Video Creator. A quick choice enables that method in the working mix. The **Delivery** row changes the output. Starting with Blender in Video Creator selects motion. Choosing a model or a still turns off video direction for that asset. You can also start from a Blender model, Blender animation or C++ animation preset in `/setups`.

| Blender · Meridian | C++23 and Vulkan · Exchange |
| --- | --- |
| ![A brass orrery with enamel planets, rendered in Blender](meridian.jpg) | ![A pendulum transferring motion across five spheres, rendered with Vulkan](exchange.jpg) |
| Editable forms, surfaces, rigs and authored keyframes | Procedural shapes, repeatable motion and contact timing |

These frames come from the two included exercises. To work on your own subject, choose **Source file…** in Blender or edit a copy of the C++ scene. The panel names the input and destination before it starts. **Render preview** uses up to one second of motion at a smaller resolution. **Create model** or **Render take** writes a new folder inside the tab’s working directory after confirmation. Reopen `/animation` to stop the job, see errors or open the finished folder. Local rendering and checks require no model request.

### Check the machine

Run `/render-check` or `node tools/studio.mjs render-check --json` from the application directory. The report separates Blender CPU rendering, video encoding and Vulkan. It creates temporary exercises, tells you which stage failed and leaves driver settings alone. Use `/setup-tools` to review missing tools.

- Blender 4.2 or newer runs Cycles on the CPU. You can create a model without Vulkan or FFmpeg. For video, check that FFmpeg includes libx264 and ffprobe is available.
- The bundled C++ runner targets Linux. It needs a C++23 compiler, Vulkan headers, loader and compute driver, glslc, spirv-val, FFmpeg and ffprobe. Use an executable temporary directory. If only a software device appears, check the installed GPU driver and container device access before a large render.
- A successful device listing alone does not verify rendering. The check compiles the bundled exercise and verifies a two-frame clip. A failed Vulkan check leaves Blender available when its own check passes.

### Blender

Run these commands from the application directory. Each output folder must be new.

```sh
node tools/studio.mjs blender --demo --mode model --glb --out Meridian
node tools/studio.mjs blender Meridian/model.glb --mode still --size 640x360 --out Reopened
node tools/studio.mjs blender Meridian/scene.blend --mode turntable --fps 24 --start 1 --end 72 --size 640x360 --out Spin
node tools/studio.mjs blender Meridian/scene.blend --mode animation --preview --size 480x270 --out OrbitPreview
```

Replace the example with a trusted local `.blend`, `.glb`, `.gltf`, `.obj`, `.stl` or `.ply`. Keep any linked assets alongside it. Automatic scripts are disabled, but Blender can access linked files. Use trusted inputs only.

- **Model** saves `scene.blend`. The panel also exports `model.glb`. Reopen it to check scale, materials and animation tracks. GLB does not preserve every Blender feature.
- **Still** and **turntable** build a lit presentation around one evaluated pose. A turntable orbits the subject even when the object has no keyframes.
- **Animation** needs an active camera. It uses the project’s lights and timeline. Omit `--preview` for the whole animation. The local renderer produces a silent H.264 `video.mp4` and keeps PNG frames. Check the original scene separately for compositor, sequencer and script-dependent effects.

### C++23 and Vulkan

```sh
node tools/studio.mjs vulkan check
node tools/studio.mjs vulkan render --out Exchange --size 1280x720 --fps 30 --frames 120 --samples 12
cd Exchange
node run.mjs render --out Contact --size 640x360 --fps 30 --first 12 --frames 8
```

A take contains `take.mp4`, `settings.json` and [editable source files](../tools/studio/vulkan/README.md). Edit geometry, lighting, camera and motion in your copy of `scene.comp`. The C++ host schedules frames and transfers pixels for encoding. Keep the same fps and use `--first` to study a contact at its original time. Compile only sources you trust. This route runs independently of the optional film skill.

### From a Studio plan to a preview

```sh
node tools/studio.mjs plan blender --output turntable --brief "Inspect the orrery gear clearance" --out Study
node tools/studio.mjs render --project Study --input Meridian/scene.blend --draft --out Study/drafts/spin
node tools/studio.mjs plan cpp-animation --brief "Study the moment of impact" --out Impact
node tools/studio.mjs render --project Impact --demo --draft --out Impact/drafts/contact
```

The renderer accepts a plan folder or a session direction file. Choose the input explicitly for every run. Model review asks for the editable scene, a reimport check, scale, surface and material observations. Geometry checks support embedded, uncompressed GLB triangles. Still review uses a PNG with pose evidence. Use the motion review below for video.

## Work through a shot

Run these commands from the application directory with real local input paths and fresh output folders. `/direction` previews the active choices. To carry settings into a plan, use `--direction FILE` with the session direction file in place of `--style SLUG`.

```sh
node tools/studio.mjs reference reference.mp4 --samples 24 --out Reference01
node tools/studio.mjs plan direct animation look detail likeness --style early-renaissance-fresco-courtyard --brief "A courier hesitates at a threshold" --pose "A hand stops one inch short of a latch" --out Take01
node tools/studio.mjs figure --out Rig01 --size 480 --samples 3 --render
node tools/studio.mjs diagnose --style avatar-korra --candidate first.mp4 --candidate revision.mp4 --out Comparison01
node tools/studio.mjs review Take01 --candidate delivery.mp4 --reference reference.mp4 --out Review01
```

1. **Study the pictures.** FFmpeg and ffprobe make an overview sheet and timecoded measurements. The scan samples at most 1,800 frames and adds pairs around strong transitions. It can miss short cuts or mistake flashes for cuts. Check them against the original. The edge centre tracks detail, which can be a background texture. No audio is copied.
2. **Rehearse.** The plan contains a direction, an optional exposure sheet and `evidence.json`. Preserve the subject and action from the brief. Compare an ordinary moment, the hardest contact and the reaction. The [Blender courier](../tools/studio/figure.md) demonstrates pose changes and measured contact on a stylized articulated body. It is an independent rig exercise.
3. **Compare takes.** The optional `diagnose` command uses Python, Pillow, NumPy and FFmpeg. Specify the exact style slug and up to eight local candidates. Open `diagnosis.md` and compare the flagged times at playback speed. Limited or missing reference data is labelled. Inspect anatomy and timing even when image statistics improve.
4. **Review the export.** Fill the evidence file with file paths relative to the plan, observations, known failure cases and independent checks. Log each shot start in seconds, beginning at zero. Set `human` to true or false. Record the real model or drawing method, contact test, acting change and any correction. Check the original and the encoded output. Strict review compares the format and requires a second look. Exit status 2 means missing evidence or a failed check. A complete record still needs a viewer's judgment.

For a nonvisual workflow run `node tools/studio.mjs plan build-test --brief "Verify the importer" --out Build01`. Complete the steps, delivery path and independent check, then run `node tools/studio.mjs review Build01`. There are no shot fields or media dependencies for this case.

## How to read the style evidence

The [catalog](creative-styles.md) has 467 entries. The [reference notebook](style-references.md) distinguishes observations from original exercises. For the 77 new entries, `node tools/studio.mjs atelier Drawings01` builds an offline gallery of three original drawings per style using C++23, Cairo and pkg-config. These drawings test staging and silhouette.

The optional calibration procedure in [calibrate.py](../tools/studio/calibrate.py) uses a local gallery. The app ships numerical diagnostics, without the source images. A trial changes brightness, contrast, saturation and detail. The reader suggests an adjustment only for a sufficiently improved trial without a source warning. These are local, reproducible measurements. They cannot train the provider's model or certify likeness.

| Evidence | Entries | Result |
| --- | ---: | --- |
| A reserved reference and a reserved study | 237 | Mean weighted distance fell from 0.947 to 0.896. Of those, 167 improved. |
| One reference with a reserved study | 142 | Mean fell from 0.889 to 0.822. The same reference informs both fit and comparison. |
| New drawing guides compared with video frames | 7 | Mean rose from 0.596 to 0.608. These remain diagnostic only. |
| Existing studies without a usable reference | 11 | Review manually. |
| New drawing studies without a source pair | 70 | Review manually. |

A reserved reference frame may come from the same work as a fitting frame. Image statistics depend on the subject and lighting. The trial results support 234 optional text suggestions. A new performance still needs a shot-specific comparison.
