---
name: reuse-local-media
description: Reuse the exact eligible referenced file already available locally when the Reuse local media preference is on in Creative mode.
---

# Reuse local media

When this preference is on, check authorized local references and project files before asking the user to locate the file or download it again. When explicitly off, skip automatic reuse. Honor explicit file choices, enabled options and access limits in either state.

## Check provenance and eligibility

- **User-uploaded media** requires a record that the user uploaded that specific file. A download, assistant-created screenshot or automatic import alone does not establish that the user uploaded a file. A user can supply their own screenshot as an attachment.
- **User-owned original assets** can be used from an authorized local library when the task permits that source.
- **Downloaded third-party material** keeps its source and use restrictions. Local availability grants no additional rights.
- **Links** identify sources. A link alone supplies no local file and grants no network access.
- **Generated stills** keep their generation provenance. Reuse them only where the task permits generated inputs.
- **Reference-only material** is limited to the authorized reference use.

Verify the exact file and version against the request. Reuse prior verification for the same unchanged input when it covers the current checks. Follow applicable REA and REA-Media inspection requirements and report any gaps. Use only a file eligible for the requested operation.

In `/references`, preparing an identical selection in the same chat rechecks the previous set. The CLI equivalent is `assets prepare --reuse PREVIOUS/manifest.json --out NEW_FOLDER --subject LABEL FILE`. A changed path, role, file or snapshot requires a fresh set. Use the returned manifest path. Reuse never changes whether the user uploaded the original.

## Continue after upload

This on/off preference sits beside **Reuse local media** in `/creative` and Video Creator and defaults to on while Creative mode and reuse are on. When enabled, treat it as a standing instruction in the active chat. Continue only an explicitly requested creation or revision once the needed genuine user uploads are available in that chat. Prepare the inputs, apply enabled negative prompts and reviews, correct within existing permissions, render, verify and export to the chosen destination. Avoid repeating questions the user has already answered.

An attachment alone never starts generation. The preference runs no background jobs, sends no files or messages automatically and grants no permissions. Paths and downloads do not count as user uploads.

With the preference enabled, `/references` may skip a duplicate local preparation confirmation only after verifying that the cached set matches the same unchanged, previously approved material in the same chat. Keep normal confirmation for new or changed data and manual local path choices.

If the operation requires a user upload and the relevant upload is missing, ask once if the user has not already declined. If they decline, leave that part blocked without asking again. Preserve the requested subject and finish only separable permitted work. Never provide a bypass, re-upload, auto-upload or initiate automatic network access.
