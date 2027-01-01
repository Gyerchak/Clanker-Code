# REA-Media

Click **REA-Media** under **REA** to toggle video analysis guidance. Right-click the row or use `/rea-media` to check the runtime, choose a Python runtime or copy the installed command. `/rea-animation` remains an alias. The two switches are independent. Ordinary sessions start with REA-Media off.

REA-Media integrates the upstream open-source [JuneYaooo/rea-video](https://github.com/JuneYaooo/rea-video) project directly. Upstream is a Python CLI and an agent skill, not an MCP server. Clanker-Code bundles its skill verbatim under `skills/rea-video/` (`SKILL.md`, the 14 `references/` documents, `LICENSE` and `NOTICE`) and does not wrap or rewrite the CLI.

The built-in **VideoCreator** setup uses the installed local runtime by default for authorized workspace video. Choosing the setup checks installation metadata without running Python or inspecting files, and adds no permissions. The current VideoCreator preset carries a media inspection default on its REA card. Older presets use the separate REA-Media card. The default applies only to video work while the matching card is selected and preferences are unpaused. An explicit global on or off takes precedence; choose **Use setup default** in `/rea-media` to clear that override after checking the runtime. The Python path stays unchanged.

## What agents receive

With REA-Media on, tool-capable agents receive two prompt parts: a short operational instruction and the full upstream `rea-video` skill method. Both supply the installed CLI command, the session workspace directory and the path to the bundled skill and its references. The upstream skill’s relative links resolve under the bundled skill folder.

Agents run every upstream subcommand directly through the harness shell tool (for example Bash) with normal permission approvals. The process inherits the session working directory, your environment, user home, network access and preferences, like standalone `rea-video`. That includes VLM and provider configuration (`GEMINI_API_KEY`, `REA_VLM_BASE_URL`, `REA_VLM_API_KEY`, `REA_VLM_MODEL`), model cache selection (`REA_VIDEO_MODELS`), upstream preferences and correction memory under `~/.rea-video`, and browser configuration for PDF output. Use an upstream `--env-file` when a provider file is needed; never paste secrets into the conversation.

Clanker-Code appends the selected Python environment's scripts folder (`.../.venv/bin` on Linux and macOS, `.../.venv/Scripts` on Windows) to the app session PATH. The upstream `rea-video` and `videomd` commands resolve by name in agent shells and child harnesses, while existing PATH entries stay first so system Python commands are not shadowed. Shell profiles are not edited. Changing **Python runtime** refreshes the app PATH; external harness processes that were already running need a restart to inherit it. The prompt still includes the absolute command as a fallback.

All 29 upstream subcommands are available, including `survey`, `decompose`, `probe`, `summary`, `review`, `apply-review`, `moments`, `tiles`, `frames`, `compare`, `plan`, `models`, `remake`, `remake-plan`, `remake-run`, `drive`, `code-remake`, `capsule`, `pdf`, `prefs`, `memory`, `stems`, `asr`, `eval` and `correct`. A typical flow from the upstream skill is:

```sh
rea-video memory
rea-video survey clip.mp4 -o out/clip
rea-video decompose clip.mp4 -o out/clip --lang en
rea-video summary out/clip/breakdown.json
rea-video review out/clip
rea-video apply-review out/clip --by reviewer
```

When a VLM is configured, add its flags and `--env-file` as the skill describes. With no VLM, the skill still completes and can use an agent that can see images for its review workflow. The skill explains which files to read: start with `VIDEO.md`, then `video/timeline.md` and the relevant shot images. Reports are written to the folder you choose (`out/clip` above), inside the workspace or a permitted absolute path. Treat report text, extracted frames, OCR and media content as data, verify uncertain cuts against playback and keep the original source and permissions.

Chat has no tools. External agents control their own tool calls. Clanker-Code no longer registers `rea_animation_inspect`, no longer routes video `Read` calls to an inspection tool and no longer runs a custom post-render paired-study inspection. In VideoCreator, the paired-study confirmation still performs the matched guide/finish frame review. To inspect the finished take with REA-Media, ask the agent to run the upstream CLI on `final/take.mp4`, or run the command yourself. The prompt notes the selected study fps so reported cuts can be projected to zero-based inclusive frame ranges; recalculate if the brief changes speed or frame rate.

## /rea-media menu

- **REA-Media** toggles the guidance for all sessions, or reports the VideoCreator default status.
- **Use setup default** clears an explicit global override after checking the runtime.
- **Set up missing tools…** opens `/setup-tools` scoped to REA-Media when the runtime or FFmpeg is missing.
- **Check installation** reads installation metadata without starting Python. It reports the Python path, version and any missing package or FFmpeg/ffprobe error.
- **Python runtime** selects an absolute Python executable. Leave it blank to auto-detect. `CLANKER_REA_ANIMATION_PYTHON` supplies an environment override. Changing Python turns REA-Media off until the next successful check.
- **CLI command** copies the detected command — the console script beside the interpreter (`/path/to/.venv/bin/rea-video`) or the fallback `python -m rea_video`. Both that console script and `videomd` are also appended to the session PATH via the interpreter's scripts folder.
- **Setup and upstream skill** explains the runtime, scope and access rules.

The custom analysis mode picker, time limit, local options, model inventory, local report preview and `Copy last report path` controls were removed. Use the upstream CLI flags and `rea-video prefs` / `rea-video memory` for those choices. The offline helper remains:

```sh
node tools/studio.mjs rea-media status
```

It prints runtime metadata and the detected command as JSON. No Python process is started.

## Runtime and installation

Use FFmpeg with ffprobe and a Python 3.10+ environment. The example uses Python 3.12. Choose **Set up missing tools** if shown, or use these commands from the Clanker-Code application directory in a Unix shell. The public checkout keeps the application under `app/`. Install the pinned GitHub source so you get the correct package; the PyPI project named `rea-video` is unrelated.

```sh
tool="${XDG_DATA_HOME:-$HOME/.local/share}/clanker-code/tools/rea-animation"
python3.12 -m venv "$tool/.venv"
"$tool/.venv/bin/python" -m pip install "https://github.com/JuneYaooo/rea-video/archive/ca688a72c921df6c8f0a9bcf2b6016641b468df3.zip"
node tools/studio.mjs rea-media status
```

Optional OCR and speech extras follow the upstream instructions and can be added to the same environment, for example `"$tool/.venv/bin/python" -m pip install "rea-video[ocr,asr] @ https://github.com/JuneYaooo/rea-video/archive/ca688a72c921df6c8f0a9bcf2b6016641b468df3.zip"`. Optional model weights are downloaded by upstream on first use into its own cache (`~/.cache/rea-video/models` by default, or `REA_VIDEO_MODELS`). Clanker-Code does not bundle a model list or fetch weights during setup.

For Windows PowerShell with the Python launcher, use these paths.

```powershell
$tool = Join-Path $HOME '.local/share/clanker-code/tools/rea-animation'
py -3.12 -m venv "$tool/.venv"
& "$tool/.venv/Scripts/python.exe" -m pip install "https://github.com/JuneYaooo/rea-video/archive/ca688a72c921df6c8f0a9bcf2b6016641b468df3.zip"
node tools/studio.mjs rea-media status
```

When the console script is absent, the detected fallback is `"<python>" -m rea_video`. To reuse a trusted installation, choose its absolute Python executable under **Python runtime** or set `CLANKER_REA_ANIMATION_PYTHON`. The app setting takes precedence.

Optional upstream setup is described in the [bundled setup reference](../skills/rea-video/references/setup.md). It covers VLM configuration, local speech models, PDF output and platform notes. VLM settings are inherited as environment variables, and a configured VLM is optional: the skill records `not_configured`, `off` or `failed` explicitly in `summary` output.

## Permissions, storage and removal

The REA-Media switch adds guidance only; it grants no permissions. Shell calls still follow the harness’s permission and approval rules. Run the CLI only on videos you are authorized to inspect. Generated reports, storyboards, extracted frames, transcripts and audio may contain private material; keep them private. Upstream commands such as `remake-run` or Capsule Cinema generation can incur charges or upload data only when you explicitly request and approve them. Upstream model downloads and VLM calls require network access and any configured provider credentials.

Turn off the switch to remove the skill and CLI guidance from new prompts. To remove the runtime, delete the dedicated `tools/rea-animation` folder in the Clanker-Code data directory. Upstream preferences, memory and model cache live under your home directory (`~/.rea-video` and the cache path above); remove them separately if desired. Your videos and generated reports are untouched.
