# Creative mode

Open **Styles** to choose a visual language. The first style leads. Give every additional style a specific job, such as fabric texture or timing. Left-click **Creative mode** below Styles to enable the production settings. **Video Creator** appears directly underneath. Right-click **Creative mode** or enter `/creative` to open its settings. Right-click **Video Creator** or enter `/video-creator` for Video Creator settings. **REA** is independent.

Ordinary sessions start with a blank workflow and Creative mode off. Video direction uses six Studio methods for assets, direction, look, animation, detail and comparison. Turning on Creative mode keeps your ordinary workflow choices. Choose **VideoCreator** in `/prebuild` or `/setups` to enable it with video settings. Use **Live** to return to the saved working mix.

In Creative mode, open **Picture generation** (`/image-sources`) or **Video generation** (`/video-sources`). Pictures start with Local, GitHub Copilot and GPT checked. Video starts with Local and GPT. **Advanced** lists only checked sources. Right-click a checked source to edit its model and options for that medium. See [Generation sources and setup](generation.md) for connection requirements.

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

<a name="follow-brief-and-visual-prompt-review"></a>

## Follow my request and visual prompt review

**Follow my request** starts off. Open `/brief` to enable it or choose a level. The first enable uses **Key details**.

| Level | How the assistant handles your request |
| --- | --- |
| Explicit details | Keeps the explicit subject, details, exclusions, scope and output. |
| Key details | Preserves defining reference details such as age, identity, markings and composition. |
| Match reference | Also checks the final result against each requested detail. |
| Ask first | Checks material ambiguities before choosing an interpretation. Routine details still proceed. |

Every level treats a request for an explanation as a question. If the requested work is blocked, the assistant should explain the limit, complete independent parts and wait for permission before replacing the subject or deliverable. When questions are disabled, it should leave the blocked choice open. Existing permission and safety limits still apply.

Live uses the current configuration. In a saved setup, a change belongs to that working copy. A setup without its own choice inherits the current setting. Loading a preset or restarting an older box needs no profile migration.

### Creative mode

Right-click **Creative mode** or open `/creative` to find **Picture generation**, **Video generation**, **Negative prompts**, **Image match**, **Video match** and **3D & animation**. The related **Video Creator** settings also offer these six controls.

**Reuse local media** is an on/off control in Creative mode settings. It defaults to on while Creative mode is active. Reuse applies only to authorized, eligible local files, preserves their origin and never uploads them automatically.

Toggle **Continue after upload** beside **Reuse local media** in `/creative` or Video Creator. It defaults to on while Creative mode and reuse are on. It gives the agent a standing instruction to resume an explicitly requested creation or revision in the same chat once genuine user uploads are available. The agent prepares the inputs, applies enabled negative prompts and reviews, makes authorized corrections, renders, verifies and exports to the chosen destination without repeating resolved questions.

The preference applies during the active chat and runs no background jobs. An attachment alone never starts generation. Local paths and downloads do not count as user uploads. The preference grants no permissions and sends no files or messages automatically. See [Prepare references](research.md#prepare-references-before-production) for when local preparation needs confirmation.

In `/references`, selecting the same files with the same labels in the same chat checks the original files and the saved copies before reusing a complete set. Changes to a file, its role or its path cause a fresh preparation. For a CLI job, add `--reuse OLD_FOLDER/manifest.json` to `assets prepare --out NEW_FOLDER` and supply the same inputs. Use the manifest returned by Studio. Existing inputs remain unchanged. A reused file retains its original source and permissions.

| Control | Default | What to check |
| --- | --- | --- |
| Negative prompts | Always | A separate exclusion prompt reaches each active image and motion sampler. Verify effective guidance. |
| Image match | Strict | Inspect the actual opening image, including a generated first frame for video. |
| Video match | Strict | Play the decoded result. Compare actions, fast motion, both sides of cuts and the return to rest. |

**Essential** requires the explicit brief. **Close** also checks defining reference details, pose, perspective, light and, for video, movement order, direction, timing and camera. **Strict** adds fine detail, anatomy, contact and continuity, including flicker and changing identities. **Off** disables that extra check. These are observable requirements, not percentages. The model reviews the actual output, corrects the largest mismatch and repeats within the authorized budget. If a tool is unavailable, progress stalls or a limit is reached, it should report remaining gaps. No setting grants additional tool access, approves charges or starts a render by itself.

### Local Studio workflow

Run these commands from the box root. The portable skills are also available through `node tools/studio.mjs show follow-brief` and `node tools/studio.mjs show visual-prompt-review`.

```sh
node tools/studio.mjs plan look animation --direction SESSION.json --prompted both --brief "One blue cup slides to a stop on the desk" --out Take01
node tools/studio.mjs prompt-graph original.json --media both --image-negative "second cup, missing handle" --video-negative "identity drift, sliding after stop, camera shake" --cfg 1.5 --direction SESSION.json --out prepared.json
node tools/studio.mjs review Take01 --out Review01
```

Choose `image`, `video` or `both` for the stages being generated. Replace the example paths and exclusions. Use `--negative TEXT` for a single custom list. The graph command writes a fresh ComfyUI API graph without submitting it. It supports conventional text-conditioned KSampler layouts, AnimateDiff Gen1 and the local LTX-Video chains, including the two-stage FLUX to LTX layout. Inspect the result. Unrecognized or ambiguous layouts are rejected. The supplied `--cfg` explicitly overrides each targeted sampler. Omit it to preserve existing active values. A fixed CFG of 1 in these standard graphs can ignore the negative branch. Keep any user-mandated settings and disclose the limitation.

The updated optional local film helper accepts `--negative`, `--no-negative`, `--cfg` and `--direction`. Its default when a negative is active is CFG 1.5. Treat that as a starting point for a trial. Check the installed model and use a supported, authorized setting. Negative text alone does not guarantee a better result. Existing takes stay unchanged.

### Record a test

Studio writes separate image and video checks in `project.json`. Append each attempt to `promptTests.image` or `promptTests.video` in `evidence.json`. For example, a single Essential image check could record

```json
{
  "shot": "01",
  "prompt": "One chipped blue cup with a loop handle on an oak desk",
  "negative": "duplicate cup, missing handle, repaired rim",
  "conditioning": "active",
  "settings": "seed 27, Euler, CFG 1.5",
  "artifact": "drafts/cup.png",
  "checks": {
    "brief": {"pass": true, "observed": "One cup, chip at upper left, complete handle on the right."}
  }
}
```

Use actual observations. For video include time or frame evidence. The latest attempt for each shot and medium must meet every chosen criterion. Keep older attempts. Mark unavailable conditioning as `unsupported`, `ignored` or `unverified` and explain the `limitation`. Studio flags the gap instead of claiming a match. Its evidence check cannot substitute for looking at the result.


## VideoCreator rehearsal

Choose **VideoCreator** in `/setups` to load the built-in profile. It starts without an art style. If you have customized this setup, save a named copy first when you want to keep those edits. Choosing the built-in setup again loads its defaults. The default profile for ordinary chats stays separate.

The preset uses C++23 with Vulkan, 1920 × 1080 at 24 fps, a six-second study, 16 samples for the finish, 24 reference samples, three rehearsals, strict review and silent output. Adapt the duration and medium to the brief. The three rehearsals are the baseline, a camera change with the action held constant and a timing change with the chosen camera locked. Keep the delivery that best communicates the intended change. The preset adds motion planning, a focused Anti-slop check and visual tests. It keeps research and production methods available on demand. It leaves service switches, access settings, credentials and model selection alone.

From **Video Creator** open **3D & animation**, or type `/animation`. Choose **Vulkan camera** and **Action speed**. **Render diagnostic pass** offers a motion guide, depth or object IDs. **Compare guide and finish** uses the bundled Exchange exercise, compiles once and renders two small movies for the full selected duration. Click **Finished** to see the review location. **Render take** uses the master settings. Camera and tempo controls affect the included C++ scene. A custom shader must implement the same controls to respond to them.

![Matching guide and final at frames 0 and 10 of the Exchange exercise](motion-passes.jpg)

**REA** inspects supported file structures. **REA-Media** examines local video. Both can be configured from Video Creator. The built-in setup uses [REA-Media](rea-animation.md) when installed unless you explicitly switched it off. This leaves other setups and the separate REA switch alone. With REA-Media enabled, the paired-study confirmation names the selected inspection. After both renders, the app inspects the finished study locally. Changing its configuration during rendering skips that inspection. When inspection fails, both movies and the comparison remain available. Use `/rea-media` to inspect another authorized clip. The `/rea-animation` alias opens the same settings. In VideoCreator, timing and breakdown summaries include estimated shot ranges and change frames at the selected study fps. Ranges count from zero and include both endpoints. For example, a cut at 1.5 seconds at 24 fps puts frame 35 before the cut and 36 after it. Check estimated cuts in playback. If the brief changes speed or frame rate, recalculate marks from the times in seconds. A production estimate cannot establish which software an artist used.

### From reference to motion

1. Inspect a representative moment and the hardest reveal, grip or change of direction. Mark source times and record what the picture actually establishes. Check captions separately. Keep the approved character and location views separate from the movement guide.
2. Write the action in whole frames. For each change, note what the audience learns, the incoming and outgoing pose, the supporting foot or prop, and the direction of movement. Mark a silhouette or costume detail that carries across locations. Plan the key light, contact shadow and separate depth planes in each setting.
3. Render a silent guide. Hold the performance fixed for the camera comparison. Then hold the view fixed and vary the action speed. Preserve the approved pose and camera between passes. A second view checks whether the design has real depth.
4. Inspect the exported movie at speed and use [Continuity review](#continuity-review) on the hardest changes. Fix a late reaction in the motion plan. For an isolated surface error, protect the surrounding picture and verify neighboring frames after the repair.

This workflow draws on the [C++ tutorial](https://www.youtube.com/watch?v=ezoixH2YtUQ&t=271s) and its [published shot and guide process](https://github.com/cth9191/cpp-motion-guide/blob/main/WORKFLOW.md), the [staging sequence](https://www.youtube.com/watch?v=6DOYYY76xL4&t=240s) and [asset views](https://www.youtube.com/watch?v=6DOYYY76xL4&t=507s) from Jad M.H, and the [localized correction discussion](https://www.youtube.com/watch?v=UYVDOcW9WvE&t=738s) from RoboNuggets. Durations and angles belong to each production.

### Review a new C++ take

Run these commands from the application directory. Choose fresh output folders.

```sh
node tools/studio.mjs plan cpp-animation --brief "Track the impact through a pendulum" --fps 24 --frames 144 --out Plan
node tools/studio.mjs render --project Plan --demo --paired --draft --out Small
node tools/studio.mjs rehearse --demo --camera high --tempo 0.75 --size 1280x720 --fps 24 --frames 144 --samples 16 --at 15,45 --out Overhead
node tools/studio.mjs take-review Overhead/guide/take.mp4 Overhead/final/take.mp4 --shots Plan/shots.json --out CutReview
```

A C++ plan includes an editable `shots.json` with a single opening shot. Fill in the actual cuts and marks. Set `start` inclusive and the following shot's start exclusive. Use absolute, zero-based frame numbers for `hero`, `check` and each `beats[].frame`. A shot list describes your intent. Rendering `--demo` always shows the exercise. For your own subject, author or edit the C++ and shader sources in a new copy. To compare that trusted edit, use `rehearse --trusted-scene DIR` instead of `--demo`. This compiles and runs the selected native code. Inspect the sources first.

Each paired folder contains `guide/take.mp4`, `final/take.mp4` and `review/pairs.png` with Markdown and JSON reports. For other movies use `take-review` directly. Both inputs need matching constant fps, start time, timestamps and frame count, up to 7,200 frames. The sheet includes neighbors around up to twelve explicit marks or a sample of the plan. The JSON keeps every shot's checks. For an excerpt, give `--at` relative to the excerpt's first frame. A change in the edge distribution or a repeated thumbnail is a reason to check the original picture. It cannot prove a particular contact or pose is correct.

### Continuity review

Run from the application directory with authorized local videos and a fresh output folder. Use your own marks in seconds.

```sh
node tools/studio.mjs continuity final.mp4 --at 1.5,3.8 --out Continuity01
node tools/studio.mjs continuity final.mp4 --at 1.5,3.8 --reference reference.mp4 --reference-at 2.4,6.1 --out Continuity02
```

Omit either mark list to use that video’s sampled picture-change candidates. The two inputs have independent clocks. Open `continuity.md` for six-frame strips and `continuity.json` for decoded timestamps. Check the adjacent pair and the context frames in playback. Label each transition as a hard cut, overlap, same-shot camera change or uncertain. Check hands and feet, where the viewer’s eye lands, changes in pose and direction, and how the light and depth carry across the change. The tool extracts picture evidence for review.

### Optional C++ motion-guide kit

The [tutorial kit](https://github.com/cth9191/cpp-motion-guide) uses a separate C++ film interface. The local adapter needs the kit's CPU renderer in `engine/cpu.cpp`, its headers, Clang with C++23, FFmpeg and ffprobe. Use the existing installation at `~/ai-tools/cpp-motion-guide` or set `GUIDE_HOME` to a trusted absolute folder containing that renderer. Only run code you trust. A checkout with only platform-specific renderers needs the CPU adapter or its own build instructions.

```sh
node tools/studio.mjs film guide --demo --first 46 --frames 4 --out StarterCut
node tools/studio.mjs film guide --trusted-source ./film.cpp --pass guide --out Blocking
```

The starter cuts at frame 48. Other passes are `wire`, `depth`, `ids` and `clean`. The output is a silent 1080p `guide.mp4` and `settings.json` with the shot starts and selected range. A generated finish, rigged scene or original hand-drawn pass can use that same timing. No hosted service or automatic upload is required.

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
