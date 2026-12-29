# Web Research and TopQuality

Open **Agents → Skills** with `/mix` and choose either method or both. **Ctrl+O** previews the method before you select it. You can also find them in `/studio`. The Skills picker adds the selected instructions to the working profile. The Studio workflow points the agent to the full method when it needs it. Neither selection starts a search on its own.

| Choose | What you get |
| --- | --- |
| [Web Research](../skills/web-research/SKILL.md) | Source verification for facts, behavior, data and fictional continuity. It checks which version a source describes and whether two accounts share the same origin. |
| [TopQuality](../skills/topquality/SKILL.md) | A check of how project guidance affects this particular deliverable. It traces settings to the active implementation and compares the output with a baseline. |

For a ready-made combination, use **Research and sources** in `/setups`. It includes Web Research alongside the existing local document workflows. Choose **Live** to restore your prior mix.

In a Codex tab, use `/skills` if the skill folders are installed in your Codex skills directory. A native mention applies the method to an individual request. To install on a separate machine, copy the complete `skills/web-research` and `skills/topquality` folders from the application into your Codex skills folder, preserving the subdirectories. Keep any existing custom versions. Clanker-Code's built-in picker works without this copy.

## Prompts to try

> Use $web-research to reconcile the two publication dates for this dataset. Check the original release, revisions and methodology. Give the table ID, what period each figure covers, and which one we should use.

> Use $web-research to check this detail in the original book and the screen adaptation. Trace wiki and fandom citations to the chapter or episode. Flag any claim supported only by a fan page.

> Use $web-research to check which control changes first in my screen recording. Give the timestamps, separate the visible changes from the narration, and verify the feature against the manual for this version.

> Use $topquality to audit every setting in AGENTS.md that affects our preview. Check the installed version, official documentation and actual render path. Show which settings to keep or change and why. Leave the file as it is.

> Use $topquality and $web-research to improve this deliverable. Start with the workspace instructions, check the most important assumptions against primary sources, improve the result within the brief and verify it through the real delivery path.

If the harness lacks web access, the agent can inspect material you provide and indicate which claims still require live verification. Searching the web or asking a model to do the research uses that harness’s normal tools and budget. Opening a picker, listing local guidance and preparing references run locally.

## Inspect project scope

Run from the application directory, using paths relative to the project root for the targets.

```sh
node tools/studio.mjs instructions --root /path/to/project src/main.cpp docs/guide.md
```

This reports candidate `AGENTS.md` and `AGENTS.override.md` files on those paths, their targets and heading lines. It skips linked paths and instruction files over 512 KiB. It neither edits instructions nor determines which rules win. Read the actual files and follow the active harness’s rules. A quality pass leaves saved settings unchanged unless you request edits.

## Prepare references before production

Open **Prepare references** in Creative mode or Video Creator, or type `/references`. Select supplied chat attachments, add a local file or a named `own-NAME` group, and list items still needed. To use unsent draft attachments, open the panel through Creative mode while the draft is visible. Confirm to make a local copy. No files are sent to a provider. You can copy the missing list in one action.

With **Continue after upload** on, `/references` may skip a duplicate local preparation confirmation only after verifying that the cached set matches the same unchanged, previously approved material in the same chat. New or changed data and manually selected local paths still require the usual confirmation.

To check a previously prepared set without writing a new one, add `--reuse-only` to `assets prepare --reuse OLD/manifest.json --out NEW` with the original input arguments. Studio returns `reused: true` and the verified manifest on a hit, or `reused: false` on a miss. This check creates no output folder and grants no permission to use a file.

The set lives in the Clanker-Code data directory under `references/`, or in the box under `work/references/`. **Last reference set** shows its location. The files remain after the tab closes. Keep the whole directory together, including the checksum. Remove a set by deleting its folder once nothing needs it. A manifest contains local source paths, so keep it private.

Use local inputs you trust. Preparing an input separately preserves the original permissions and intended use. Keep the source, license and allowed use in an accompanying note when relevant. The local tool accepts files and named groups. It does not retrieve URLs. For permitted public data or documentation, the research skill can obtain the requested material from its official source before preparation. If production requires user-supplied artwork, add the files you have supplied and collect missing items together.

```sh
node tools/studio.mjs assets prepare --out Refs --subject Clock docs/meridian.jpg --needs "Side view"
node tools/studio.mjs plan blender --brief "Inspect the dial and gear clearances" --from Refs/manifest.json --out Study
```

Use a new folder for each set or plan. The first command makes a private snapshot, creates a picture sheet when FFmpeg is available and records the missing view. The second verifies the snapshot and warns about the missing view. A set containing only missing items can serve as a checklist. A plan needs at least one usable file when using `--from`. If an original changes, prepare a new set to include the new version.

For video, match each numbered sheet to its `study-N.md` timing table. After locating the event, use the original clip to inspect a shorter interval in a fresh folder.

```sh
node tools/studio.mjs reference recording.mp4 --start 12.5 --seconds 2 --samples 36 --out Detail
```

Open `Detail/reference.md` and compare the tiles with playback. The range ends at 14.5 seconds or the end of the video, whichever comes first. The times refer to the original clip. Measurements are approximate and the scan excludes audio.

The limit is 128 inputs including expanded groups and requests, with up to 1 GiB of source data in total. Files must be regular local files without links. For models with external dependencies keep the authored project intact. The snapshots support reference review and do not collect linked textures or other dependencies automatically.
