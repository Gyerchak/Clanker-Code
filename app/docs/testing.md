# Testing preferences

Click **Testing** in the sidebar to turn it on or off. Turning it off pauses category instructions and cancels pending human reviews. Your choices stay saved. Right-click **Testing**, use its **…** button on the web or enter **/testing** to change them while it is off. Click **Testing** again to use the saved choices.

The **All** tab sets one approach for all six categories. Use **Tab** or **Shift+Tab** to move between All, Debug, Text, Photo, Video, Sound and Other. Each category shows examples for that kind of work. Choose a row with **↑/↓** and press **Enter** to save, or click a tab and then a row. **Esc** closes the dialog.

A filled circle marks the saved choice. When categories differ, **All** shows **Mixed** and lists the categories beside their choices. Saving a row on All replaces every category choice. To keep exceptions, choose the common approach first and then set individual categories.

| Choice | How it affects the work |
| --- | --- |
| Always | Check each relevant change, repeat after fixes and check the whole result before delivery. |
| Full local pass | Cover the final result locally, including edge cases and related regressions. |
| Reproducibility | Repeat from the same starting state with recorded inputs and settings. Flag differences between runs. |
| Compare versions | Compare against an available baseline under matching conditions and flag unexpected differences. Report a missing baseline. |
| Boundaries & state | Exercise limits and transitions, such as retrying after failure or seeking across a cut. |
| Risk & regression | Start with the costliest failure, then check a past defect or related behavior that should stay unchanged. |
| Focused check | Check the edit and one likely failure. |
| Default | Let the agent choose. This adds no testing instructions and keeps the existing `auto` setting. |
| Manual human reviewer | Ask for feedback in a local browser window and wait for the reviewer. Report any missing feedback. |
| Never run tests | Skip this category and mark it untested. |

For a video with a revised soundtrack, choose **Compare versions** on Video to check matching frames and audio cues. Choose **Manual human reviewer** on Sound to ask someone to listen to the mix.

The switch is saved under `testingEnabled` and choices under `testingPreferences` in the active configuration or setup. Open a fresh session to pick up newly enabled tools. The selections guide the agent through its instructions. They do not grant permissions, sandbox shell commands or prove a check ran. Turning **Run tests** off in the active model's access settings suppresses these instructions and disables the reviewer tool while preserving saved choices.

## Review a result

The agent calls `human_review` with one to eight parts. A part has a lowercase category in `kind`, a `question` up to 200 characters and an optional project-relative `file`. For example, a part could be `{"kind":"video","question":"Does the cut land when the door closes?","file":"draft/exit.mp4"}`. Only categories set to Manual human reviewer can use this tool. Each session can have one pending review.

The reviewer requests a new window for recognized Linux desktop browsers. On other desktops the default browser may choose a new tab. Use **Native size** to inspect full-size images and videos with scrollbars. **Fit window** restores the overview. **Replay** starts sound or video from the beginning. **Re-run check** repeats a local browser check on the attached file, showing image dimensions, playback metadata or text counts. It cannot run project commands or rebuild files. Submit a new review after replacing an attachment.

Choose **Pass**, **Needs work** or **Skip** for every part. A note can contain up to 160 characters. **Send answers** returns the part numbers, verdicts and notes to the agent. Avoid secrets in answers. **Cancel review** returns no verdicts. The local window expires after five minutes. A harness may time out earlier.

## File and privacy limits

The reviewer listens only on loopback with a random URL for that review. It serves only selected attachments. It accepts regular, visible files within the project, excludes symlinks, and renders text as plain text. Text attachments can be up to 256 KiB and use TXT, Markdown, log, JSON, CSV or diff. Browser support controls playback of PNG, JPEG, WebP, GIF, AVIF, MP4, MOV, M4V, WebM, WAV, MP3, M4A, Ogg, Opus and FLAC. Use a short supported excerpt if decoding fails.

The review page has no external resources. It sends answers to the local tool. Your active agent receives only the short feedback from this tool. The browser may remember the local URL, which stops working when the review ends. On a headless host, use a desktop session for manual review.
