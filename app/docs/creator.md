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
