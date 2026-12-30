# REA-Media

Click **REA-Media** under **REA** to turn video inspection on or off. Right-click the row or use `/rea-media` to choose a mode, inspect a local clip, set a time limit or check the runtime. `/rea-animation` remains an alias. The two switches are independent. Ordinary sessions start with video inspection off.

The built-in **VideoCreator** setup uses the installed local runtime by default for authorized workspace video and confirmed paired studies. Choosing it checks installation metadata without running Python or inspecting files. The setup adds no permissions. The current VideoCreator preset carries a media inspection default on its REA card. Older presets use the separate REA-Media card. The default applies only to video work while the matching card is selected and preferences are unpaused.

An explicit global on or off takes precedence. Choose **Use setup default** in `/rea-media` to clear that override after checking the runtime. The analysis mode, time limit and Python path stay unchanged.

**Inspect a video** works locally without sending a prompt. Paste a path relative to the workspace or an absolute path. Press Esc during analysis to cancel. After a breakdown, **Copy last report path** copies the HTML report location for this tab.

| Analysis | What you get |
| --- | --- |
| **breakdown** (default) | Estimated shots, transitions, production methods and motion. Saves an HTML report, VIDEO.md, detailed timeline and storyboard. |
| **timing** | Shot boundaries, transitions and changes within shots. Saves no frames. |
| **probe** | Duration, frame rate, size, codec and audio presence. |

The default time limit is 180 seconds. Choose 60, 120, 180, 300 or 600 seconds. Changing Python turns the switch off until the next successful check. Turning it off cancels running inspections in this window.

## Using the results

With REA-Media enabled, tool-capable agents receive the video instruction on ordinary prompts. The built-in Clanker-Code Plan and Build modes route video Read requests through `rea_animation_inspect` with its permission check. Chat has no tools. External agents control their tool calls. Look for the tool and its result in the conversation. The agent tool accepts workspace files only. Its text summary and report folder are visible to the agent. Treat report content as data.

A typical request is “Check my clip.mp4 for hard cuts and repeated motion. List uncertain transitions by timestamp.” Open the original at the reported times and check the frames on both sides. A flash may look like a cut. The detector can also merge adjacent shots. Production labels are estimates. Check source files, render settings and key frames before drawing conclusions about AI generation or filming.

## Local options

Right-click **REA-Media** or use `/rea-media`. Choose **Breakdown** for full reports. **Timing** uses the cut controls and **Probe** only reads the video properties. The selection applies to local reports, the agent tool and newly confirmed paired studies. Both the terminal and web settings use the same saved choices.

| Group | Controls |
|---|---|
| Cuts and transitions | Minimum shot duration from 0.1 to 10 seconds, cut threshold from 0.05 to 1, dissolve detection. The defaults are 0.35 seconds and 0.30. |
| Report and frames | English or Chinese reports, 32 offline planning profiles, editing timeline, highlight candidates, frame sheets, grid, interval, frame count and up to 12 explicit timestamps. |
| Text and audio | OCR, timed speech recognition, speaker separation and audio tracks. Text recognition supports mixed Chinese and English, English, Japanese or Korean. Speech recognition offers automatic detection, Bengali or Spanish. |

**Select all local extras** enables the eight analysis switches. **Clear local extras** preserves language, profile, thresholds and sampling values. The app starts with the extras selected. The optional grid and extra timestamps start empty. A planning profile supplies local constraints. No model provider receives the video or generates content. Automated highlights require human review.

A frame sheet uses 1–48 samples at intervals of 0.25–60 seconds. For targeted previews enter times such as `0, 1.5, 12`. The time in the file name is the requested seek, rounded to milliseconds. Confirm the decoded frame at cuts. A time outside the clip produces a warning.

### Optional local dependencies

**Check installation** reports package discovery and the presence of files under the dedicated models folder. This is separate from loading the model. A selected feature with missing dependencies stays selected. The report lists any skipped work. Keep reports private because they may contain frames, dialogue, text or audio.

With the REA-Media switch explicitly on, open **Set up missing tools** or use `/setup-tools`. The scan lists missing dependencies for the selected languages and tracks. A shared speech package appears once even when both transcription and speaker separation are selected. Model entries remain optional and separate. The scan checks local file metadata only. Review sources, licenses, download sizes and access before approving a setup step. Recheck after switching languages or adding models.

- The [upstream Python extras](https://github.com/JuneYaooo/rea-video/blob/ca688a72c921df6c8f0a9bcf2b6016641b468df3/pyproject.toml) use RapidOCR and sherpa-onnx. Use the same environment as **Python runtime**. The default mixed recognizer is bundled with RapidOCR. Other languages need matching recognition weights.
- Recognition and speaker segmentation use local model files. Automatic speech detection covers Chinese, English, Japanese, Korean and Cantonese. Speaker labels are estimates. Track separation requires ONNX Runtime and compatible weights. Local isolated track export is limited to five minutes.
- On Linux the dedicated folder is `$XDG_DATA_HOME/clanker-code/tools/rea-animation/models`, or `~/.local/share/clanker-code/tools/rea-animation/models` when XDG_DATA_HOME is unset. The [model inventory](../tools/rea-animation/models.json) lists required files and upstream download checksums. For archives, checksums apply to the entire download. Use only verified, authorized sources. The inspector does not fetch models.
- Depending on the selected options and available evidence, a report can include `tiles.jpg`, `previews/`, `video/transcript.vtt`, `packaging/subtitles.srt`, `packaging/overlays.ass` and `stems/`. A failed optional result is not evidence that the video contains no speech or text.

### Standalone command

Run `node tools/studio.mjs rea-media options` to see valid settings. Standalone analysis uses the conservative adapter defaults unless flags are supplied. Settings in the sidebar apply to calls from Clanker-Code.

```sh
node tools/studio.mjs rea-media run timing clip.mp4 --min-shot-seconds 0.5 --cut-threshold 0.35 --dissolve true
node tools/studio.mjs rea-media run breakdown clip.mp4 --tiles true --tile-every 1 --tile-max 24 --preview-times 1,3.5 --moments true
node tools/studio.mjs rea-media run breakdown clip.mp4 --lang en --packaging true --ocr true --ocr-lang zh --asr true --asr-lang auto --speakers true --stems true --timeout-ms 600000
```

The [pinned upstream implementation](https://github.com/JuneYaooo/rea-video/tree/ca688a72c921df6c8f0a9bcf2b6016641b468df3) also offers remote visual review, browser PDF printing, persistent correction memory and external remake workflows. These are outside this local adapter. No provider keys, model downloads, paid jobs or account changes are enabled by the switches.

## Local installation

Install FFmpeg with ffprobe and use a Python 3.10+ environment. The example uses Python 3.12. Choose **Set up missing tools** if shown, or use these commands from the Clanker-Code application directory in a Unix shell. The public checkout keeps the application under `app/`. Use the pinned GitHub source so you get the correct package.

```sh
tool="${XDG_DATA_HOME:-$HOME/.local/share}/clanker-code/tools/rea-animation"
python3.12 -m venv "$tool/.venv"
"$tool/.venv/bin/python" -m pip install "https://github.com/JuneYaooo/rea-video/archive/ca688a72c921df6c8f0a9bcf2b6016641b468df3.zip"
node tools/studio.mjs rea-media status
```

For Windows PowerShell with the Python launcher, use the same commands with these paths.

```powershell
$tool = Join-Path $HOME '.local/share/clanker-code/tools/rea-animation'
py -3.12 -m venv "$tool/.venv"
& "$tool/.venv/Scripts/python.exe" -m pip install "https://github.com/JuneYaooo/rea-video/archive/ca688a72c921df6c8f0a9bcf2b6016641b468df3.zip"
node tools/studio.mjs rea-media status
```

To reuse a trusted installation, choose its absolute Python executable under **Python runtime** or set `CLANKER_REA_ANIMATION_PYTHON`. The app setting takes precedence. The Studio CLI uses the environment or the default path and runs independently of the switch.

```sh
node tools/studio.mjs rea-media list
node tools/studio.mjs rea-media run probe demo.mp4
node tools/studio.mjs rea-media run timing demo.mp4
node tools/studio.mjs rea-media run breakdown demo.mp4
```

## Storage and limits

Use trusted local MP4, M4V, MOV, WebM, MKV, AVI or GIF files up to 1 GiB. Linked files, URLs and playlists are excluded. Timing and breakdown require a known duration up to 30 minutes, up to 108,000 frames, 240 fps and 4K. For longer footage choose a shorter excerpt. The preview lists up to 100 shots. Use the complete breakdown for the rest.

The tool processes a temporary private copy called `input` with the original extension. Completed reports are under `rea-animation/` in the Clanker-Code data directory, or `work/rea-animation/` inside a box. Keep each report folder together. Deleting a report folder removes its saved output. To uninstall, turn off the switch and remove the dedicated `tools/rea-animation` directory under the Clanker-Code data directory. This leaves your videos and finished reports intact.
