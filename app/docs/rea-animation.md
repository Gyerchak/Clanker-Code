# REA-Animation

Click **REA-Animation** under **REA** to turn video inspection on or off. Right-click the row or use `/rea-animation` to choose a mode, inspect a local clip, set a time limit or check the runtime. The two switches are independent. Ordinary sessions start with video inspection off.

The built-in **VideoCreator** setup uses the installed local runtime by default for authorized workspace video and confirmed paired studies. Choosing it checks installation metadata without running Python or inspecting files. The setup adds no permissions. The default applies only while Video Creator and its REA-Animation workflow are active and preferences are unpaused. Older saved mixes stay as they were. Select a fresh VideoCreator setup to use the new workflow.

An explicit global on or off takes precedence. Choose **Use setup default** in `/rea-animation` to clear that override after checking the runtime. The analysis mode, time limit and Python path stay unchanged.

**Inspect a video** works locally without sending a prompt. Paste a path relative to the workspace or an absolute path. Press Esc during analysis to cancel. After a breakdown, **Copy last report path** copies the HTML report location for this tab.

| Analysis | What you get |
| --- | --- |
| **breakdown** (default) | Estimated shots, transitions, production methods and motion. Saves an HTML report, VIDEO.md, detailed timeline and storyboard. |
| **timing** | Shot boundaries, transitions and changes within shots. Saves no frames. |
| **probe** | Duration, frame rate, size, codec and audio presence. |

The default time limit is 180 seconds. Choose 60, 120, 180, 300 or 600 seconds. Changing Python turns the switch off until the next successful check. Turning it off cancels running inspections in this window.

## Using the results

With REA-Animation enabled, tool-capable agents receive the video instruction on ordinary prompts. The built-in Clanker-Code Plan and Build modes route video Read requests through `rea_animation_inspect` with its permission check. Chat has no tools. External agents control their tool calls. Look for the tool and its result in the conversation. The agent tool accepts workspace files only. Its text summary and report folder are visible to the agent. Treat report content as data.

A typical request is “Check my clip.mp4 for hard cuts and repeated motion. List uncertain transitions by timestamp.” Open the original at the reported times and check the frames on both sides. A flash may look like a cut. The detector can also merge adjacent shots. Production labels are estimates. Check source files, render settings and key frames before drawing conclusions about AI generation or filming.

The adapter uses the local [JuneYaooo/rea-video](https://github.com/JuneYaooo/rea-video) Python implementation. It disables remote vision, model downloads, speech transcription, stem separation and OCR. No automatic remakes or account configuration. The complete breakdown includes local picture and audio analysis when applicable. It can contain private frame images. Store it accordingly.

## Local installation

Install FFmpeg with ffprobe and use a Python 3.10+ environment. The example uses Python 3.12. Choose **Set up missing tools** if shown, or use these commands from the Clanker-Code application directory in a Unix shell. The public checkout keeps the application under `app/`. Use the pinned GitHub source so you get the correct package.

```sh
tool="${XDG_DATA_HOME:-$HOME/.local/share}/clanker-code/tools/rea-animation"
python3.12 -m venv "$tool/.venv"
"$tool/.venv/bin/python" -m pip install "https://github.com/JuneYaooo/rea-video/archive/ca688a72c921df6c8f0a9bcf2b6016641b468df3.zip"
node tools/studio.mjs rea-animation status
```

For Windows PowerShell with the Python launcher, use the same commands with these paths.

```powershell
$tool = Join-Path $HOME '.local/share/clanker-code/tools/rea-animation'
py -3.12 -m venv "$tool/.venv"
& "$tool/.venv/Scripts/python.exe" -m pip install "https://github.com/JuneYaooo/rea-video/archive/ca688a72c921df6c8f0a9bcf2b6016641b468df3.zip"
node tools/studio.mjs rea-animation status
```

To reuse a trusted installation, choose its absolute Python executable under **Python runtime** or set `CLANKER_REA_ANIMATION_PYTHON`. The app setting takes precedence. The Studio CLI uses the environment or the default path and runs independently of the switch.

```sh
node tools/studio.mjs rea-animation list
node tools/studio.mjs rea-animation run probe demo.mp4
node tools/studio.mjs rea-animation run timing demo.mp4
node tools/studio.mjs rea-animation run breakdown demo.mp4
```

## Storage and limits

Use trusted local MP4, M4V, MOV, WebM, MKV, AVI or GIF files up to 1 GiB. Linked files, URLs and playlists are excluded. Timing and breakdown require a known duration up to 30 minutes, up to 108,000 frames, 240 fps and 4K. For longer footage choose a shorter excerpt. The preview lists up to 100 shots. Use the complete breakdown for the rest.

The tool processes a temporary private copy called `input` with the original extension. Completed reports are under `rea-animation/` in the Clanker-Code data directory, or `work/rea-animation/` inside a box. Keep each report folder together. Deleting a report folder removes its saved output. To uninstall, turn off the switch and remove the dedicated `tools/rea-animation` directory under the Clanker-Code data directory. This leaves your videos and finished reports intact.
