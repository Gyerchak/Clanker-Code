# Clanker-Code Studio

From the sidebar open **Studio workflows**, or type **/studio**. Search for a tool, an output or a technique. Press **Ctrl+O** to see a guide and local tool paths. **Enter** toggles a method, **Ctrl+S** makes it the only workflow, **Ctrl+L** clears workflows and **Ctrl+E** opens styles. Existing work and creative selections survive clearing workflows.

In **/preferences** highlight a technical preference and press **Ctrl+T** to find related tools. From **/styles**, use **Ctrl+O** to see visual direction and review notes for a preset, or **Ctrl+T** to pick workflows. **/direction** shows the current mix. **/workflow** still opens the live process map.

Selections follow the same session scope, ordering, pause and strength rules as preferences. **Be aware** is background only. Choose **ALWAYS** to follow each relevant preference and explain any necessary fallback. **Always no matter what** asks before skipping or replacing a preference. Both apply without `--apply` when reading an active session direction. The picker checks names and local paths. It never submits a job, starts a model or installs a dependency. Short selected instructions reach the agent with paths to the detailed recipes. The agent can run those tools within the actual request and permissions.


See [Follow my request and visual prompt review](../docs/creator.md#follow-brief-and-visual-prompt-review) for the controls, negative conditioning, per-medium review and `prompt-graph`.

## Find a creator’s public upload

Use `node tools/studio.mjs creator-post --creator HANDLE --title "Full title" --seconds 33` from the project root. Add `--out NEW.mp4` only for an authorized save. See [Download fallback](../docs/rea.md#download-fallback) for prerequisites, checks and limits.

## Research and quality

[Web Research and TopQuality](../docs/research.md) cover primary sources, project guidance and delivery checks. From the application directory, use `node tools/studio.mjs instructions --help` for the project guidance command or `node tools/studio.mjs assets prepare --help` for the reference collection command.

## Blood and Bloodshot

Use [the integrated command guide](../docs/blood.md) for the local development and filmmaking menus, starter projects, frame inspection and portable project checks. Open `/continuity` to compare each side of a transition in a video or against a permitted reference clip.

## 3D and animation

[VideoCreator rehearsal](../docs/creator.md#videocreator-rehearsal) includes paired renders, single-variable alternatives and shot checks. Run `node tools/studio.mjs rehearse --help` or `node tools/studio.mjs take-review --help` from the application directory. For the optional motion-guide kit, use `node tools/studio.mjs film guide --help`.

Use `/animation` or open the [Blender and C++ production guide](../docs/creator.md#3d-models-and-animation). Run `node tools/studio.mjs render-check` to test CPU Cycles, H.264 encoding and Linux Vulkan on the actual device. Try `blender --help`, `vulkan --help` or `render --help` after `node tools/studio.mjs`.

## Set up and review work locally

Use [the setup picker](../docs/local-tools.md) or `node studio.mjs setup-tools --list` for local requirements. Use [Anti-slop](../docs/quality.md) or `node studio.mjs anti-slop check --code-blocks FILE` for suggestions. `node studio.mjs compact-log FILE` summarizes a build log.

## Creative mode and evidence

[Creative mode](../docs/creator.md) covers the video defaults, reference sheets, picture diagnosis and delivery review. Studio plans include an `evidence.json` for both creative and technical workflows. Record real inputs, the output and an independent check for each step. Run `node studio.mjs review TAKE --out Review01` to identify missing evidence. For an optional file inventory open [REA](../docs/rea.md). For video use the upstream `rea-video` CLI and bundled skill through [REA-Media](../docs/rea-animation.md); `node studio.mjs rea-media status` reports its detected command.

For an action study try `node studio.mjs figure --out Rig01 --render`. For source analysis try `node studio.mjs reference INPUT.mp4 --out Reference01`. Visual plans default to silence. Only choose the separate audio workflows for a specific audio request.

## Test one shot

The [reference notebook](../docs/style-references.md) records which detail was visible in a frame, a sequence or a related study. Read the relevant row and choose a neighboring treatment a viewer might confuse it with. Choose a subject unfamiliar to both.

Run these examples from this folder. In a box, use `node tools/studio.mjs` from its root. Choose a fresh output directory for each experiment.

```sh
node studio.mjs study --style Margonem --out Exercise
node studio.mjs study --style Margonem --out LockGate --frames 144 --fps 24 \
  --pose "A gatekeeper leans on a bar above a canal that has climbed its walls" \
  --adapt "Turn the timber faces square to the viewer. Keep the figure upright between two crooked runs of masonry." \
  --camera "High view. The whole lock and a slice of each street fit in frame."
```

The first command produces a practice scene. The second uses your subject. Read **direction.md** for the suggested construction, exposure sheet and stress test. **study.json** separates the single image prompt from the motion, source cue, palette and correction. The five color roles are ink, shadow, local color, light and accent. The frame marks start at zero and end on the last frame. Adjust them to your performance. A still study alone cannot validate movement.

Use the same shot options on a visual `plan` with a lead style. A plan with no `--pose` leaves the still prompt empty. With a custom pose, use `--adapt` to apply the layout and material rules to your own scene. This keeps practice props out of new work. Use `--direction FILE` for the session selection. A study needs one active lead. For a blend use `plan` and name the job of each supporting style.

With the optional local film skill and an already verified local ComfyUI server, append `--render --port PORT` to **study** for one PNG. A PNG `--guide` sets composition and `--look` sets surface treatment. Defaults are 960×544, four steps and seed 719. No server starts during planning. For controlled retakes, keep the geometry, crop, seed and clock fixed, change one visual decision, then test the result in a new shot. See [visual rehearsals](visual/README.md) for private playback and comparison.

## Start a project

Run these commands from this folder. In a box use `node tools/studio.mjs` from its root and put lasting work in a new folder under Projekt. All output paths refer to the current working directory.

```sh
node studio.mjs list
node studio.mjs doctor
node studio.mjs show singing
node studio.mjs styles Margonem
node studio.mjs plan direct score singing --style Margonem --brief "A lamp calls a ferry" --out Crossing
node studio.mjs compose --style Margonem --out Crossing/drafts/music
```

The project contains direction.md, project.json, inputs, drafts, review and delivery. A plan records directions and file references. It does not generate final art. Repeat --reference with local files. For blends give a --job for each support after the lead. A session may pass --direction FILE instead of explicit styles. Use --apply only for a matching conditional preference. A deliberate one-off --style changes this take alone. Composition uses the lead to choose a starting mode, articulation, drum weight, register, tempo and seeded variation. Review the sketch and edit score.json before finishing.

| Need | Start here |
| --- | --- |
| Film, camera and abstract concepts | [Direct](workflows/direct.md) · [Animation](workflows/animation.md) · [Look development](workflows/look.md) |
| Measure a change in stills, footage or sound | [Blind comparison](workflows/likeness.md) · [Visual examples](visual/README.md) |
| Select replacement footage and placement | [Local file picker](replacement/picker.html) · [Mask and tracking guide](replacement/README.md) |
| Write and arrange a new song | [Music, effects and mixing](audio/README.md) · [FL Studio](fl/README.md) |
| Create a singer, edit speech or render singing | [Voice, local banks and USTX](voice/README.md) |
| Work with existing files and tools | [Documents](workflows/documents.md) · [Data](workflows/data.md) · [Research](workflows/research.md) |
| Test and improve projects | [Build](workflows/build-test.md) · [Web](workflows/web-review.md) · [Performance](workflows/performance.md) · [Models](workflows/models.md) |

## Add a workflow

Use a new lowercase filename such as `radio-drama.md` under `~/.config/clanker-code/tools/workflows/` for a personal card, or `tools/workflows/` inside a box for that workspace. Use the [example](../box-template/tools/example.md) as a template. A custom card needs a unique ID, title, summary, category and body. A box can also read the main personal library. The first definition wins. Keep each file under 32 KiB. Reopen Studio to pick up changes.

List required and optional programs as space-separated names. Use technical to link the card to preference slugs. Set medium for creative work that uses style choices. Keep commands in example as guidance. Only the named Studio subcommands dispatch programs. Review any third-party script yourself before adding instructions that reference it. Store inputs outside source control. Personal workflows, private media and login details never belong in the repository.

## Runtime

The main client provides Node. The CLI has optional routes for FFmpeg, ImageMagick, Python 3.11+ with NumPy and OpenCV, Blender, OpenUtau with .NET 11, eSpeak NG, the C++ content skills, and locally installed models. Inspect the specific card before installing anything. Files found on disk can still require a matching runtime, license, model, font, language pack or working audio device. The native and Wine audio routes target Linux. Other hosts can use the portable score and file formats independently.

For local verification use `npm test` from the application root, then `node --test tools/audio/audio.test.js`, `python3 -B tools/fl/piano/test_motif.py` and `python3 -B tools/replacement/test_replace.py` where dependencies are installed. Run real device and model tests separately.

## Phone and browser

In the paired phone client open **Settings → Studio workflows** or **Creative styles**. The full web app opens for the same tab, preserving any unsent phone draft. Use the guide button to inspect the method before selecting it. Commands run on the host. A file chosen in the standalone replacement picker must be accessible on the machine that runs the job. The picker never transfers the media.

## Reuse a private reference

Run these commands from the tools directory. For the box library, run the box's own `tools/studio.mjs` wrapper or set `CLANKER_BOX_DIR` to its root. The box uses `$CLANKER_BOX_DIR/assets` exclusively. Outside a box the default is `$XDG_DATA_HOME/clanker-code/assets`, normally `~/.local/share/clanker-code/assets`. The workspace's `assets` shortcut points there. Studio accepts the corresponding legacy `ACODE_*` settings when the `CLANKER_*` variable is unset.

```sh
node studio.mjs assets init
node studio.mjs assets add own-characters Reed front.png profile.png proportions.txt
node studio.mjs assets add own-places Harbor quay.jpg
node studio.mjs assets add own-videos Vault jump.mp4
node studio.mjs assets add own-sound Rain rain.wav
node studio.mjs assets list
node studio.mjs assets find own-Reed
node studio.mjs plan assets animation --brief "own-Reed crosses own-Harbor" --reference own-Vault --out Take01
```

The other families are `own-photos`, `own-pictures` and `own-music`. Use a unique name with letters, digits, hyphens or underscores. Add copies of regular files with distinct filenames. Studio leaves existing files in place. You can also put a named file or one folder of files directly in a family. A group such as `own-characters/own-Reed/` can hold several angles, a rig and a note on proportions and usage. Keep dependent files beside a linked Blender scene or use a packed file. Adding a file copies only that file.

Use explicit `own-Name` mentions in a plan's brief, pose or adaptation, or pass them via `--reference`. Matching ignores case. Studio attaches the local file paths to the plan and records named groups in project.json. Study also records mentions from the pose or adaptation in study.json. To condition a local rendered study explicitly select an image using `--guide own-Harbor` or `--look own-Harbor`. A tool that needs one file stops when multiple eligible sources match. Pass a path from `assets find` to select one. Use `./own-Name` for a literal path.

Keep sources, plans, derived media and pose data in private folders outside version control. To retire an entry move its folder outside the library. Existing plans retain their paths. Use authorized material and trusted local media and Blender files. The following commands need a fresh output directory and record inputs and settings in job.json.

## Cut and combine a take

```sh
node studio.mjs edit own-Vault --start 1 --seconds 2 --crop 960:720:0:0 \
  --layer own-Harbor --width 180 --audio own-Rain --gain 0.25 --out Cut01
```

Installations with FFmpeg, FFprobe, libx264 and AAC can trim, crop, overlay and mix locally. Crop uses width, height, left and top in pixels. Repeated layers run from left to right with a 16-pixel gap at the bottom. Layer clips start at their beginning and hold the final frame. Only the main clip contributes audio by default. Repeat `--audio` to mix more tracks starting at the cut. The linear gain applies to added tracks. Use `--mute` to drop main audio. Check edit.mp4 for overlap, levels and sync.

## Move a character from video

Use one uncut performance with hands and feet visible. The capture helper uses [MediaPipe Pose Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker/python) and NumPy through `~/ai-tools/mediapipe/bin/python` with `models/pose_landmarker_full.task` under the same environment. Set `CLANKER_MEDIAPIPE_HOME` to change that root or set `CLANKER_MEDIAPIPE_PYTHON` and `CLANKER_POSE_MODEL` separately. No models are downloaded. The animation step uses Blender in background mode with script auto-execution disabled.

```sh
node studio.mjs retarget own-Vault --start 1 --seconds 2 --fps 24 --render --out Motion01
node studio.mjs retarget own-Vault --start 1 --seconds 2 --rig actor.blend --map bones.json --out Motion02
```

The first command bakes an articulated robot into performance.blend. Omit `--render` to skip the PNG sequence and silent preview.mp4. The second command keys an existing forward-kinematics rig in a new copy. Supply exact names in bones.json, for example `{"armature":"Rig","bones":{"spine":"Torso","upper_arm.L":"Arm.L","forearm.L":"Elbow.L"}}`. Roles include `spine`, `head` and `upper_arm`, `forearm`, `thigh`, `shin`, `foot` with `.L` or `.R`. Use unconstrained bones pointing along local +Y. The copy replaces armature animation data, including drivers and NLA tracks. Keep the original rig for finishing. Render the mapped scene with its own camera settings.

The robot estimates ground support and lateral travel. A mapped rig receives rotations in place. Compare timing, depth, twist and ground contacts by hand. Camera motion, obscured limbs and jumps may need corrections. In capture.json each one-based frame links to source seconds and hip-relative landmarks with visibility. The report flags major joints below 0.55 and lists missing frames. Gaps up to half a second interpolate or hold at endpoints. Longer gaps stop the bake.

## Refine one shape

```sh
node studio.mjs detail prop.blend --object Shell --bevel 0.002 --turntable --out Edge01
node studio.mjs detail prop.blend --object Collar --object Cuff --bevel 0 --subdivide 1 --out Cloth01
```

Use exact local mesh names in the active scene. The default bevel width is 0.002 in object units. Subdivision accepts levels 0 through 3. Check editable modifiers in detail.blend and base versus evaluated faces in geometry.json. For one mesh, `--turntable` renders a 48-frame orbit of its current evaluated shape in local coordinates under fixed lights. The inspection pass strips textures so highlights reveal uneven edges. Open turntable.mp4 to compare front and grazing angles. Check the original scene separately for deformation and shading.

## Draw a terrain sheet

```sh
node studio.mjs map heights.tif --center 12.5 46.5 --km 40 --detail 12.52 46.55 \
  --interval 50 --title "Foothills" --credit "Source and required attribution" --out Atlas01
```

Use a trusted local GeoTIFF or VRT with one georeferenced band of surface or terrain heights in metres. Verify the source's coverage, scale, vertical datum and attribution. A VRT can reference other resources, so inspect its sources before use. The tool uses GDAL Python bindings, NumPy, SciPy, Pillow and DejaVu fonts. Set `CLANKER_PYTHON` for a dedicated environment.

Coordinates are WGS84 longitude then latitude. Width is the full side of a projected square in kilometres. Choose 0.5–400 km within one suitable UTM region. The detail panel covers one quarter of that width. Its default center matches the sheet. No-data in either crop stops the render. The contour interval defaults to 50 metres. The three relief scales use the projected grid spacing. Display colors adapt to each region.

Open `sheet.png` for the print sheet. Load `height.tif`, `relief.tif` and `contours.gpkg` together in QGIS. The elevation raster uses bilinear resampling on a 2400 × 2400 grid. The contour layer uses an additional two-pixel Gaussian smoothing pass. Read `profile.csv` for west-to-east distances and elevations. `map.json` retains projection, source path, grid spacing, profile northing, color stops and credit. Keep it private when source paths are sensitive.

## Local workspace

Run `npm run workspace` in the source directory to link **Projekt**, **assets**, **work**, **sessions**, **memory** and **knowledge** to private storage under the Clanker-Code data directory. The older **knowladge** spelling continues to work. Existing files and directories are left alone. Boxes use their own folders. Treat the links as entrances to real data, including when removing files through them. Keep project plans private if they contain local paths or production notes.
