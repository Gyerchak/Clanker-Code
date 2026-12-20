# Agent Code Studio

From the sidebar open **Studio workflows**, or type **/studio**. Search for a tool, an output or a technique. Press **Ctrl+O** to see a guide and local tool paths. **Enter** toggles a method, **Ctrl+S** makes it the only workflow, **Ctrl+L** clears workflows and **Ctrl+E** opens styles. Existing work and creative selections survive clearing workflows.

In **/preferences** highlight a technical preference and press **Ctrl+T** to find related tools. From **/styles**, use **Ctrl+O** to see picture, music, voice and review notes for a preset, or **Ctrl+T** to pick workflows. **/direction** shows the current mix. **/workflow** still opens the live process map.

Selections follow the same session scope, ordering, pause and strength rules as preferences. **Be aware** is background only. Choose **When best** or **Whenever possible** when you want active guidance. The picker checks names and local paths. It never submits a job, starts a model or installs a dependency. Short selected instructions reach the agent with paths to the detailed recipes. The agent can run those tools within the actual request and permissions.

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
