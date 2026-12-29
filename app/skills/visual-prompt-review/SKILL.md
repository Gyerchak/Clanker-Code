---
name: visual-prompt-review
description: Prepare targeted negative prompts and check actual results against the brief for generated photos, images and videos, including image-to-video, edits and revisions. Use for generation or visual review within the requested scope.
---

# Visual prompt review

Honor one-off instructions within the active permissions. Paused preferences or a disabled skill add no automatic instructions. Read each runtime control independently. An individual `off` adds no automatic instruction for that control and leaves the others unchanged. Never restore a disabled control through a default. A prompt-only or review-only request grants no permission to render.

## Use the actual generation path

Use only the checked sources for this medium. Prefer `creative_generate` with a signed-in account, MCP or API. Never open a browser to work around a missing connection. If no allowed route works, explain the gap. A selected service alone does not grant spending permission.

For a pending take, inspect the saved file. Pass the requested check IDs to `creative_review` with a pass flag and an observed detail for each. Cite a frame or time for motion and continuity. Include a revised prompt only for a failed take that warrants another authorized attempt. Recheck the new output. Report any gaps when inspection or another attempt is unavailable.

With `negativePrompts` set to `always` (default), prepare and use a targeted negative prompt for every generated photo, image and video, including each revision and each image-to-video stage that generates new output. With `off`, skip automatic negative prompting. Keep the user's explicit exclusions in the brief either way.

1. State the intended scene positively. Derive a short negative prompt from forbidden elements, likely failures specific to this composition or motion, and defects seen in earlier takes. Remove terms that would suppress required details.
2. Verify support for the selected model and mode. For an API, check the supported negative field and the submitted request. For a graph, trace encoded negative conditioning to the active sampler. Check effective settings for disconnected, zeroed or ignored inputs. Where standard classifier-free guidance at `CFG=1` cancels the negative contribution, treat it as inactive. Check model-specific guidance separately.
3. Use the supported path within authorized settings. Record the exclusions and whether conditioning was active, unsupported, ignored or unverified. Positive wording and a review checklist can preserve intent on incompatible tools but do not count as negative conditioning. Disclose the limitation. Keep the requested subject, model and fixed settings. If the requested route is unavailable, ask before using a fallback.

For Studio, pass the active direction to `plan` and declare `--prompted image`, `--prompted video` or `--prompted both`. Record each attempt in `evidence.json` under `promptTests.image` or `promptTests.video` and run Studio review. Match the check names in `project.json`. A revised take supersedes the earlier check only for that medium and shot.

For compatible ComfyUI API graphs use `node tools/studio.mjs prompt-graph INPUT.json --media both --image-negative TEXT --video-negative TEXT --direction FILE --out NEW.json`. Choose `image` or `video` for one generated stage. Work on a fresh output and verify the graph before rendering. If CFG is inactive, respect explicit sampler choices. Use a compatible active setting only when authorized to choose it.

## Compare the output

Use `imageMatch` for generated stills and `videoMatch` for motion, including image-to-video. Apply the checks below only to outputs with review enabled. For example, with `imageMatch` set to `off` and `videoMatch` set to `strict`, skip automatic review of the starting image but inspect the decoded clip against it.

| Level | Evidence to check |
| --- | --- |
| `essential` | Verify explicit details, exclusions and delivery format. Check the visible subject, count, situation, framing and requested action. |
| `close` | Also compare defining reference features, proportions, pose, perspective, light and physical contact. For motion, check action order, pace, direction and camera path. |
| `strict` (default) | Also inspect fine edges, hands or grips, reflections and shadows at delivery size. Track identity, occlusion, weight transfer, sliding, flicker and recovery through difficult transitions. |

Inspect the actual picture. For video, play the decoded export and examine the start, end, key actions and frames on both sides of cuts or suspect moments. Compare with the brief and relevant references. Cite a visible detail or timestamp. If inspection is unavailable, state what remains unverified. Never infer success from the prompt or invent a similarity score.

Bound retries within the authorized time, attempts and cost. For each authorized revision, fix the most important observed mismatch, preserve successful details and recheck at the selected level. Stop when it passes, progress stalls or a limit is reached. Report remaining differences and ask before extra spending, new access or a fallback.

For example, animate one chipped blue cup sliding to a stop without turning in a fixed side view. Target “duplicate cup, repaired rim, hovering, camera pan” as negatives. Check that the chip stays on the same side, the base touches the table and the cup stays still after stopping.
