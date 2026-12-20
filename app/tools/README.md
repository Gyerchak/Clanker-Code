# Agent Code Studio

From the sidebar open **Studio workflows**, or type **/studio**. Search for a tool, an output or a technique. Press **Ctrl+O** to see a guide and local tool paths. **Enter** toggles a method, **Ctrl+S** makes it the only workflow, **Ctrl+L** clears workflows and **Ctrl+E** opens styles. Existing work and creative selections survive clearing workflows.

In **/preferences** highlight a technical preference and press **Ctrl+T** to find related tools. From **/styles**, use **Ctrl+O** to see picture, music, voice and review notes for a preset, or **Ctrl+T** to pick workflows. **/direction** shows the current mix. **/workflow** still opens the live process map.

Selections follow the same session scope, ordering, pause and strength rules as preferences. **Be aware** is background only. Choose **ALWAYS** to follow each relevant preference and explain any necessary fallback. **Always no matter what** asks before skipping or replacing a preference. Both apply without `--apply` when reading an active session direction. The picker checks names and local paths. It never submits a job, starts a model or installs a dependency. Short selected instructions reach the agent with paths to the detailed recipes. The agent can run those tools within the actual request and permissions.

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

Use a new lowercase filename such as `radio-drama.md` under `~/.config/agent-code/tools/workflows/` for a personal card, or `tools/workflows/` inside a box for that workspace. Use the [example](../box-template/tools/example.md) as a template. A custom card needs a unique ID, title, summary, category and body. A box can also read the main personal library. The first definition wins. Keep each file under 32 KiB. Reopen Studio to pick up changes.

List required and optional programs as space-separated names. Use technical to link the card to preference slugs. Set medium for creative work that uses style choices. Keep commands in example as guidance. Only the named Studio subcommands dispatch programs. Review any third-party script yourself before adding instructions that reference it. Store inputs outside source control. Personal workflows, private media and login details never belong in the repository.

## Runtime

The main client provides Node. The CLI has optional routes for FFmpeg, ImageMagick, Python 3.11+ with NumPy and OpenCV, Blender, OpenUtau with .NET 11, eSpeak NG, the C++ content skills, and locally installed models. Inspect the specific card before installing anything. Files found on disk can still require a matching runtime, license, model, font, language pack or working audio device. The native and Wine audio routes target Linux. Other hosts can use the portable score and file formats independently.

For local verification use `npm test` from the application root, then `node --test tools/audio/audio.test.js`, `python3 -B tools/fl/piano/test_motif.py` and `python3 -B tools/replacement/test_replace.py` where dependencies are installed. Run real device and model tests separately.

## Phone and browser

In the paired phone client open **Settings → Studio workflows** or **Creative styles**. The full web app opens for the same tab, preserving any unsent phone draft. Use the guide button to inspect the method before selecting it. Commands run on the host. A file chosen in the standalone replacement picker must be accessible on the machine that runs the job. The picker never transfers the media.
