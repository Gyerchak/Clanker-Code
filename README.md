<div align="center">
  <img src="app/web/icon.svg" width="72" alt="">
  <h1>Agent Code</h1>
  <p>One workspace for eight coding agents, creative tools and optional Discord bots.</p>
  <p><a href="#install">Install</a> · <a href="#first-session">First session</a> · <a href="#first-prompt">First prompt</a> · <a href="#troubleshooting">Troubleshooting</a> · <a href="GUIDE.md">Guide</a> · <a href="CHANGELOG.md">Changelog</a></p>
</div>

Run different coding agents in separate tabs. Follow their work in the terminal, open a browser window or pair your phone to a running session. See which tools are running, review changes and compare usage by provider.

<p align="center">
  <img src="workflow.png" width="58%" alt="Browser workflow map showing parallel agents and a shell command">
  <img src="phone.png" width="33%" alt="The same work on a paired phone">
  <br><em>Workflow map in the browser and on a phone, using a demo session.</em>
</p>

## Session controls

- [Discord Bot and Companion](app/docs/bots.md) · local practice, four independent model roles, optional speech and two-way app sync. Both services start off.
- [Modes and saved setups](app/docs/workspace.md) · Tab and Shift+Tab, custom profiles, local context estimates and scheduled prompts.
- [Additional agents](app/docs/harnesses.md) · Mistral Vibe, Oh My Pi, Hermes and Antigravity. Install an agent separately and use `/login` to configure it.
- [Testing and human review](app/docs/testing.md) · choose checks by category and collect answers in a local window.
- [Communication](app/docs/communication.md) and [voice presets](app/docs/voice.md) · dictionaries, answer languages, dictation and playback.
- [Studio tools](app/tools/README.md) · private media, Blender motion transfer, terrain maps and a playable arena interface.

## Install

You need **[Node.js 26.4 or newer](https://nodejs.org/en/download)** with npm. Check with `node -v` and `npm -v`. You only need one coding agent. Agent Code uses that agent’s login or provider key.

### Linux or macOS

If you already use a supported agent, paste this in your terminal.

```sh
curl -fsSL https://raw.githubusercontent.com/Gyerchak/agent-code/main/install.sh | sh
```

**Starting with Codex?** Use this command instead to add any missing Codex CLI and ACP adapter packages with global npm.

```sh
curl -fsSL https://raw.githubusercontent.com/Gyerchak/agent-code/main/install.sh | ACODE_HARNESS=codex sh
```

### Windows

[Download the ZIP](https://github.com/Gyerchak/agent-code/archive/refs/heads/main.zip), extract it and double-click **install.cmd**. Or paste this into PowerShell.

```powershell
Invoke-RestMethod https://raw.githubusercontent.com/Gyerchak/agent-code/main/install.ps1 | Invoke-Expression
```

To include Codex, set `$env:ACODE_HARNESS = "codex"` before running the PowerShell installer. Open a new terminal after installation.

Both installers accept `codex`, `claude`, `opencode` or `dsh` for `ACODE_HARNESS`. By default they leave your agent installations alone. You can [inspect the shell installer](install.sh) or [read the PowerShell installer](install.ps1) first. On Linux and macOS the extracted ZIP also works with `sh install.sh`.

## First session

1. Open a terminal in your project folder. Run `acode --doctor` to check the installation and available agents. One usable agent is enough.
2. Run `acode`. Use `/login` to sign in or `/connect` for provider keys. Open `/models` to select an agent and model.
3. Press **Tab** to choose a mode. Try **Plan** and ask “Where does this project start, and which tests cover it?” Choose **Build** when you want changes.
4. [Pick a first prompt](#first-prompt) to set up tools or refresh the local inventory without downloads.

<details>
<summary>Install or sign in to a specific agent manually</summary>

| Agent | Install missing commands | Sign in |
| --- | --- | --- |
| Codex | `npm install -g @openai/codex @agentclientprotocol/codex-acp` | `codex login` |
| Claude Code | `npm install -g @anthropic-ai/claude-code` | `claude auth login` |
| OpenCode | `npm install -g opencode-ai` | `opencode auth login` |
| DeepSeek Harness | `npm install -g @deepseek-ai/dsh` | `/connect` in Agent Code |

Codex needs both `codex` and `codex-acp`. The ACP adapter connects the CLI to Agent Code. Codex, OpenCode and DeepSeek work independently of Claude Code. Each provider sets its own account requirements, rates and usage limits.

</details>

## First prompt

After signing in, press **Tab** to select **Build** in a regular Agent Code session outside a box. Copy **one** block into the chat. Run it again when you change computers or add tools. In a paired session, the setup applies to the host computer.

| Choose | What changes |
| --- | --- |
| [1. Set up my tools](#1-set-up-my-tools) | Installs useful missing tools for your work and updates the local inventory. |
| [2. Refresh my inventory](#2-refresh-my-inventory) | Updates the inventory using local checks only. Ends with optional upgrade suggestions. |

### 1. Set up my tools

In **Settings → Access** for your active harness or provider, enable **Install software**, **Download files** and **Web access** for the work you want to allow. You can turn them off again afterwards.

```text
Set up Agent Code for this computer. First check my selected Studio workflows
and the project's requirements. If my priorities are unclear, ask once which
kinds of work I want to do. Keep my existing preferences and working tools.

Check the OS, CPU architecture, RAM, GPU and VRAM, free space, package managers,
runtimes and installed tools. Run acode --doctor. From the installed app
directory, run node tools/studio.mjs doctor if available. Check relevant
local models and plug-ins without reading account files or private projects.

Choose the best compatible tools for my work, balancing quality, speed,
maintenance, disk use and cost. Consider these only where relevant.
- Development with Git, ripgrep, jq, CMake, C++23, Vulkan, Python, uv, Playwright
- Visuals and local AI with FFmpeg, ImageMagick, Blender, OpenCV, ComfyUI, Ollama
- Speech and singing with Kokoro, faster-whisper, eSpeak NG and OpenUtau
- Music with MIDI, Surge XT, JS80P and Dragonfly if my DAW supports them
  Check FL Studio integration only if I already use it.
- Documents with Poppler, LibreOffice and Tesseract for my languages

Install useful missing tools and compatible dependencies from official
sources. Prefer isolated user-level installs. Respect my access settings.
Ask before admin or system changes, replacements, large downloads, charges,
sign-ins or license acceptance. Keep my creative choices and accounts intact.

Verify each addition with a small local test. Refresh summary.md and index.md
in <config>/agent-code/agents/tools-inventory/ outside the repository.
Use XDG_CONFIG_HOME for <config> when set, otherwise use ~/.config.
Create the directory if needed. Start summary.md with a dated paragraph
under 420 characters. Use ## headings in index.md for capabilities, versions,
portable paths, test results and gaps. Preserve manual notes. Exclude secrets,
usernames and device IDs. Report what works, what needs my input, where
each new tool was installed and how to remove it.
```

### 2. Refresh my inventory

Use this on an existing setup. You can leave **Install software**, **Download files** and **Web access** off. A cloud model still needs its usual connection for the chat.

```text
Refresh only Agent Code's machine inventory. Do not browse, download, install,
upgrade or remove anything. Skip network checks, package refreshes, npx,
uvx, model pulls and commands that might fetch missing components. Leave
settings, profiles, voices, styles, accounts and project files untouched.

Run acode --doctor. From the installed app directory, run node tools/studio.mjs
doctor if present. Use local metadata to check the OS, architecture, CPU,
RAM, GPU and VRAM, free space, runtimes, build tools, graphics, video, audio,
speech, document tools, plug-ins and cached models. Distinguish files found,
working tools, missing requirements and anything you could not verify.

Write only summary.md and index.md in <config>/agent-code/agents/tools-inventory/
outside the repository. Use XDG_CONFIG_HOME for <config> when set, otherwise
use ~/.config. Create the directory if needed. Preserve manual entries and
notes.md. Start summary.md with a dated paragraph under 420 characters.
Use ## headings in index.md for versions, portable paths, compatibility
and evidence. Remove stale machine claims.
Do not include secrets, usernames, device IDs or private project data.

Summarize what changed. Based on local evidence, suggest up to three useful
replacements or missing tools for my workflows. Give the benefit and trade-off
of each. Flag unverified options. If nothing would help, say so.
End by asking me this question and wait for my answer.

Would you like me to upgrade any tools, download the missing ones, or keep your current setup?
```

Open **/toolkit** to check the updated report. **/studio** shows workflow requirements. With **Prefer installed tools** enabled, the first paragraph of the summary can appear in the model's instructions. Keep it general.

## Where to go next

| Goal | Command or control |
| --- | --- |
| Open a project or resume a chat | `acode ./my-project` or `/sessions` |
| Use the browser or a Linux desktop window | `acode-web` or [`acode-app`](GUIDE.md#linux-desktop-and-native-processing) |
| Follow the **same running session** on your phone | [`/remote` → enable server → pair](GUIDE.md#on-your-phone) |
| Watch agents and tools, then inspect output | `/map` for live work and history, `/tasks` for the list |
| Queue messages or steer a running Codex turn | `/queue` or **Follow-ups** |
| Edit, reorder, remove and time prompts | `/prompts` or `/send-at` |
| Show or rearrange the terminal sidebars | `/sidebars` or `/sidebar-layout` |
| Cycle modes and profiles | `/agents`, `/setups`, `/context-cost` |
| Change harness settings and manage Codex skills | Right-click **Access**, or use `/harness-settings` and `/skills` |
| [Studio workflows](app/tools/README.md) for film, sound, voice and local files | `/studio`, `/direction` |
| Set preferences and check local tools | `/preferences`, `/styles`, `/toolkit` |
| Compare main and subagent usage | `/spend` |
| Find any other command | **Ctrl+P** |

The map uses activity already reported by the harness. Opening it makes no additional model requests.

## Troubleshooting

| Symptom | What to try |
| --- | --- |
| `acode` is missing on Linux or macOS | Run `"$HOME/.local/bin/acode" --doctor`. Add the printed command directory to your shell’s PATH. |
| Windows cannot find `acode` | Reopen PowerShell and run `& "$env:LOCALAPPDATA\acode\bin\acode.cmd" --doctor`. |
| Node is too old | Install Node.js 26.4+ with npm. Reopen the terminal and check `node -v`. |
| A model is missing | Check `acode --doctor`, then use `/login` or `/connect`. The check does not validate account access. |
| You want to update | Rerun the same installer. Your settings and conversations are stored separately. |

[Installation options and recovery](GUIDE.md#installation-options) · [Build from source](GUIDE.md#build-from-source) · [Report an issue](https://github.com/Gyerchak/agent-code/issues)

Agent Code is an independent MIT-licensed project. Its terminal design is adapted from [OpenCode](https://github.com/anomalyco/opencode). See [license](LICENSE) and [credits](GUIDE.md#licence-and-credits).
