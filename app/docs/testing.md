# Testing preferences

Open **/testing**. Use **Tab** or **Shift+Tab** to move between Debug, Text, Photo, Video, Sound and Other. Select a row with the arrow keys and press **Enter** to save. You can also click a category and then a row. The bracketed column is active. Each column has one filled circle. Changes are saved under `testingPreferences` in the active configuration. Open a fresh session to pick up newly enabled tools.

| Choice | How it affects the work |
| --- | --- |
| Automatic | Leave the testing approach to the agent. |
| Focused check | Inspect the changed part and its most likely failure. |
| Full local pass | Cover the result, related regressions and edge cases locally. |
| Manual human reviewer | Ask for short verdicts in a local browser window. |
| Never run tests | Skip this category and mark it untested. |

For a video with a revised soundtrack, for example, you can choose Focused check for Video and Manual human reviewer for Sound. The selections guide the agent through its instructions. They do not sandbox general shell commands. Turning **Run tests** off in the active model's access settings suppresses these instructions and disables the reviewer tool.

## Review a result

The agent calls `human_review` with one to eight parts. A part has a lowercase category in `kind`, a `question` up to 200 characters and an optional project-relative `file`. For example, a part could be `{"kind":"video","question":"Does the cut land when the door closes?","file":"draft/exit.mp4"}`. Only categories set to Manual human reviewer can use this tool. Each session can have one pending review.

The reviewer requests a new window for recognized Linux desktop browsers. On other desktops the default browser may choose a new tab. Use **Native size** to inspect full-size images and videos with scrollbars. **Fit window** restores the overview. **Replay** starts sound or video from the beginning. **Re-run check** repeats a local browser check on the attached file, showing image dimensions, playback metadata or text counts. It cannot run project commands or rebuild files. Submit a new review after replacing an attachment.

Choose **Pass**, **Needs work** or **Skip** for every part. A note can contain up to 160 characters. **Send answers** returns the part numbers, verdicts and notes to the agent. Avoid secrets in answers. **Cancel review** returns no verdicts. The local window expires after five minutes. A harness may time out earlier.

## File and privacy limits

The reviewer listens only on loopback with a random URL for that review. It serves only selected attachments. It accepts regular, visible files within the project, excludes symlinks, and renders text as plain text. Text attachments can be up to 256 KiB and use TXT, Markdown, log, JSON, CSV or diff. Browser support controls playback of PNG, JPEG, WebP, GIF, AVIF, MP4, MOV, M4V, WebM, WAV, MP3, M4A, Ogg, Opus and FLAC. Use a short supported excerpt if decoding fails.

The review page has no external resources. It sends answers to the local tool. Your active agent receives only the short feedback from this tool. The browser may remember the local URL, which stops working when the review ends. On a headless host, use a desktop session for manual review.
