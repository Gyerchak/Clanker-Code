<div align="center">
  <img src="app/web/icon.svg" width="72" alt="">
  <h1>Clanker-Code</h1>
  <p>One workspace for local models, eight external coding agents, creative tools and optional Discord bots.</p>
  <p><a href="#install">Install</a> · <a href="#first-session">First session</a> · <a href="#first-prompt">First prompt</a> · <a href="#troubleshooting">Troubleshooting</a> · <a href="GUIDE.md">Guide</a> · <a href="CHANGELOG.md">Changelog</a></p>
</div>

Run different coding agents in separate tabs. Follow their work in the terminal, open a browser window or pair your phone to a running session. See which tools are running, review changes and compare usage by provider.

[Adrian (@Bl0tniaQus)](https://github.com/Bl0tniaQus) contributed [native Google Gemini support](https://github.com/Gyerchak/Clanker-Code/commit/1cf12a36d9aa4ccb788f27eb9b343072eeb44dc1), including `/gemini` settings and on-request MCP connections for Google and YouTube.

<p align="center">
  <img src="workflow.png" width="58%" alt="Browser workflow map showing parallel agents and a shell command">
  <img src="phone.png" width="33%" alt="The same work on a paired phone">
  <br><em>Workflow map in the browser and on a phone, using a demo session.</em>
</p>

## Session controls

- [Game visualisation](app/docs/workspace.md#session-studio) · on Linux, open the native Vulkan game with `/game` for current or recent session workers, or `/factory` for a project’s recorded crew. Click the lead or project PC to walk over and browse local media alongside linked messages. **F** searches, **H** switches views and **G** opens the Factory gallery. Use `clanker --game` or `clanker --factory` to browse without launching an agent.
- [Usage history](app/docs/workspace.md#daily-usage-and-shared-quotas) · choose **Year** for a daily calendar. Quota history estimates the contribution from each named box and the main app.
- [Speaking companion](app/docs/voice.md#speaking-companion) · toggle **Talk** with `/talk`. Right-click the avatar to choose a character, voice and personality or connect the current agent. Use `/cleanvoice` to review local recordings and `/voice` to change retention.
- [MCP servers](app/docs/mcp.md) · expand the list under **Context** or use `/mcp-settings` to set up services and control startup connections.
- **Memory** · Right-click Memory or use `/memories` to tune shared recall, Box project notes, budgets and archiving. [Guide](GUIDE.md)
- [AiTrash](app/docs/workspace.md#aitrash) · `/memoryclean` reviews cleanup candidates across Clanker-Code, boxes and selected drives. Use the bin beside **Usage history** to open it.
- [Work cleanup](app/docs/workspace.md#review-temporary-files) · `/cleanprojekt` reviews one work folder. `/cleanprojekts` checks the current installation or box.

- [Starter profiles](app/docs/workspace.md#choose-a-starting-profile) · use `/prebuild` on Home to choose Coding, VideoCreator, GameDev, Minimal or Investigation. Fresh profiles start with optional guidance off. Upgrades keep your choices.
- [Find a model](app/docs/workspace.md#find-a-model) · type a name and provider in `/models`, press **Ctrl+G** for groups or use **Find** in the browser.
- [Offline voice studio](app/docs/voice.md#offline-openutau-studio) · open `/openutau` to preview a phrase and create an editable project in five languages.

- [Developer updates](app/docs/local-tools.md#developer-updates) · `/devupdate` checks installed integrations and official release feeds. The command starts in Manual.
- [Set up local tools](app/docs/local-tools.md) · `/setup-tools` shows missing installations and configuration side by side. Review or copy a prompt before sending.
- [Anti-slop](app/docs/quality.md) · right-click the switch near Creative mode for filters, draft checks, revisions and build-log summaries.

- [Web Research and TopQuality](app/docs/research.md) · verify sources, check project settings and prepare local inputs with `/references`.
- [Blood and Bloodshot](app/docs/blood.md) · start an app, render an editable film, check motion and verify a portable handoff.
- [VideoCreator rehearsal](app/docs/creator.md#videocreator-rehearsal) · choose your style, compare C++ camera and timing choices, and inspect guide and final frames together.
- [Follow my request and prompt review](app/docs/creator.md#follow-brief-and-visual-prompt-review) · preserve the requested subject with `/brief`. Open `/creative` to configure negative prompts and separate image and video checks.
- [Creative mode](app/docs/creator.md) · right-click Creative mode or open `/creative` for settings. Open `/animation` for Blender models, stills, turntables and video or C++23 animation with Vulkan. Test your renderer with `/render-check`.
- [Local preview servers](app/docs/preview-servers.md) · keep a game or app running between replies and stop it in Subagents.
- [REA](app/docs/rea.md) · the upstream REA MCP server's own tools, prompts, Evidence and sessions, plus Patch history and [Download fallback](app/docs/rea.md#download-fallback) in `/rea`.
- [REA-Media](app/docs/rea-animation.md) · the upstream `rea-video` CLI and bundled skill for video production analysis, reviews and remake plans in `/rea-media` (alias `/rea-animation`).
- [Commands and shortcuts](GUIDE.md#find-commands-and-shortcuts) · browse `/features`, open `/shortcuts` or switch key labels with `/hints`.
- [Worker teams](GUIDE.md#configure-a-worker-team) · plan roles and defaults with `/worker-profiles`.
- [Prompt queue](GUIDE.md#manage-waiting-prompts) · select, merge and retry waiting prompts with `/prompts`.
- [Named boxes](GUIDE.md#boxes-that-move-with-their-folders) · create or register a folder with `/box`.
- [LAN sync](GUIDE.md#sync-usage-on-a-local-network) · use `/sync` to compare usage across trusted computers, then `/usage` to change graph views.
- Open `/map` → **Timeline** to scrub main-agent and subagent history by time.
- **Session Token Costs .md** under Harness opens `/context-cost`. The inventory and instructions come first. **Usage so far** and **Recorded models** close the report.
- [Voice messages](app/docs/voice.md#voice-messages) · right-click **Record** to choose a microphone and transcription settings, or attach a WAV as your prompt. Listen before sending. Audio prompts use tokens.
- **Ctrl+X H** searches submitted text in the active terminal chat and adds the selection to your draft.

- [Usage history](GUIDE.md#working-across-harnesses) · click a usage bar or open `/usage` to compare Clanker-Code and Clanker-Box activity by time and session.
- [Discord Bot and Companion](app/docs/bots.md) · local practice, four independent model roles, optional speech and two-way app sync. Both services start off.
- [Modes and saved setups](app/docs/workspace.md) · Tab and Shift+Tab, custom profiles, local context estimates and scheduled prompts.
- [Additional agents](app/docs/harnesses.md) · Mistral Vibe, Oh My Pi, Hermes and Antigravity. Install an agent separately and use `/login` to configure it.
- [Testing and human review](app/docs/testing.md) · choose checks by category and collect answers in a local window.
- [Communication](app/docs/communication.md) and [voice presets](app/docs/voice.md) · dictionaries, answer languages, dictation and playback.
- [Studio tools](app/tools/README.md) · private media, Blender motion transfer and terrain maps.

## Install

[**Download a ready-to-run build**](https://github.com/Gyerchak/Clanker-Code/releases/latest) · [Container images](#containers) · [Build from source](#source-install)

Native builds include Node.js and the OpenTUI renderer. Choose a model in the built-in Clanker-Code harness or [connect an external agent](#first-session). The Linux container includes OpenCode. Choose **x64** for Intel or AMD and **arm64** for Apple silicon or ARM64. Each release includes SHA-256 checksums. The packages are unsigned.

| Platform | Native installation | Container |
| --- | --- | --- |
| Arch, CachyOS, EndeavourOS, Manjaro | [pacman](#arch-linux) | [Docker or Podman](#containers) |
| Ubuntu, Mint, Pop!_OS | [apt](#ubuntu-and-debian) | [Docker or Podman](#containers) |
| Debian and derivatives | [apt](#ubuntu-and-debian) | [Docker or Podman](#containers) |
| Fedora and derivatives | [dnf](#fedora) | [Docker or Podman](#containers) |
| Other glibc Linux | [Portable archive](#portable-linux-and-macos) | [Docker or Podman](#containers) |
| macOS | [Portable archive](#portable-linux-and-macos) | [Docker Desktop](#containers) |
| Windows | [PowerShell](#windows) | [Docker Desktop](#containers) |

### Linux packages

Choose your distribution and paste its block. Each block detects the CPU and checks the package before installation. Linux packages require glibc 2.35 or newer, including Ubuntu 22.04+ and Debian 12+.

#### Arch Linux

```sh
(
  set -eu
  case "$(uname -m)" in x86_64) arch=x64 ;; arm64|aarch64) arch=arm64 ;; *) exit 1 ;; esac
  url=https://github.com/Gyerchak/Clanker-Code/releases/latest/download
  file=clanker-code-linux-$arch.pkg.tar.zst
  dir=$(mktemp -d)
  trap 'rm -rf -- "$dir"' EXIT
  cd "$dir"
  curl -fLO "$url/$file"
  curl -fsSL "$url/SHA256SUMS" | awk -v file="$file" '$2 == file' | sha256sum -c -
  sudo pacman -U "./$file"
)
```

#### Ubuntu and Debian

```sh
(
  set -eu
  case "$(uname -m)" in x86_64) arch=x64 ;; arm64|aarch64) arch=arm64 ;; *) exit 1 ;; esac
  url=https://github.com/Gyerchak/Clanker-Code/releases/latest/download
  file=clanker-code-linux-$arch.deb
  dir=$(mktemp -d)
  trap 'rm -rf -- "$dir"' EXIT
  cd "$dir"
  curl -fLO "$url/$file"
  curl -fsSL "$url/SHA256SUMS" | awk -v file="$file" '$2 == file' | sha256sum -c -
  sudo apt install "./$file"
)
```

#### Fedora

```sh
(
  set -eu
  case "$(uname -m)" in x86_64) arch=x64 ;; arm64|aarch64) arch=arm64 ;; *) exit 1 ;; esac
  url=https://github.com/Gyerchak/Clanker-Code/releases/latest/download
  file=clanker-code-linux-$arch.rpm
  dir=$(mktemp -d)
  trap 'rm -rf -- "$dir"' EXIT
  cd "$dir"
  curl -fLO "$url/$file"
  curl -fsSL "$url/SHA256SUMS" | awk -v file="$file" '$2 == file' | sha256sum -c -
  sudo dnf install "./$file"
)
```

The commands install to `/opt/clanker-code` and link the programs into `/usr/bin`. Use `clanker` for the terminal or `clanker-web` for a browser window. The optional `clanker-app` desktop window needs GTK 3 and VTE 2.91. [Package removal and updates](GUIDE.md#binary-releases).

### Portable Linux and macOS

This installs into a new folder under your home directory. Keep the entire folder together. On Linux, install your distribution's `libatomic` and C++ runtime if missing. The macOS build has no Apple notarization.

```sh
clanker_portable() (
  set -eu
  case "$(uname -s)" in Darwin) os=macos ;; Linux) os=linux ;; *) exit 1 ;; esac
  case "$(uname -m)" in x86_64) arch=x64 ;; arm64|aarch64) arch=arm64 ;; *) exit 1 ;; esac
  base=https://github.com/Gyerchak/Clanker-Code/releases/latest/download
  file=clanker-code-$os-$arch.tar.gz
  dir=$(mktemp -d)
  trap 'rm -rf -- "$dir"' EXIT
  cd "$dir"
  curl -fL --retry 3 "$base/$file" -o "$file"
  curl -fsSL "$base/SHA256SUMS" -o SHA256SUMS
  expected=$(awk -v file="$file" '$2 == file { print $1 }' SHA256SUMS)
  if [ "$os" = macos ]; then sum=$(shasum -a 256 "$file"); else sum=$(sha256sum "$file"); fi
  test "${sum%% *}" = "$expected"
  mkdir -p "$HOME/.local/opt"
  dest="$HOME/.local/opt/clanker-code-$(printf %.12s "$expected")"
  mkdir "$dest"
  tar -xzf "$file" --strip-components=1 -C "$dest"
  ln -sfn "$dest" "$HOME/.local/opt/clanker-code-current"
)
clanker_portable && export PATH="$HOME/.local/opt/clanker-code-current/bin:$PATH"
```

Save the `export PATH` line in your shell profile for future terminals.

### Windows

Use PowerShell. This extracts the matching ZIP into your user account and adds its bin directory to your user PATH.

```powershell
$ErrorActionPreference = 'Stop'
$cpu = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
if ($cpu -notin 'x64','arm64') { throw 'Unsupported CPU' }
$base = 'https://github.com/Gyerchak/Clanker-Code/releases/latest/download'
$file = "clanker-code-windows-$cpu.zip"
$zip = Join-Path $env:TEMP $file
Invoke-WebRequest "$base/$file" -OutFile $zip
$sums = (Invoke-RestMethod "$base/SHA256SUMS").ToString() -split "`n"
$expected = (($sums | Where-Object { $_.Trim().EndsWith("  $file") }) -split ' ')[0]
if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $expected) { throw 'Checksum mismatch' }
$root = Join-Path $env:LOCALAPPDATA ("clanker-" + $expected.Substring(0,12))
Expand-Archive -LiteralPath $zip -DestinationPath $root
$bin = Join-Path $root 'clanker-code\bin'
$old = [Environment]::GetEnvironmentVariable('Path','User')
[Environment]::SetEnvironmentVariable('Path', "$bin;$old", 'User')
$env:Path = "$bin;$env:Path"
clanker --version
```

### Containers

Download [the x64 image](https://github.com/Gyerchak/Clanker-Code/releases/latest/download/clanker-code-container-x64.tar.gz) or [the ARM64 image](https://github.com/Gyerchak/Clanker-Code/releases/latest/download/clanker-code-container-arm64.tar.gz). Docker Desktop must be in Linux container mode. Load the matching archive in your downloads folder, changing `x64` to `arm64` when needed.

```sh
docker load -i clanker-code-container-x64.tar.gz
docker run --rm --pull=never clanker-code:latest --doctor
```

Run the following command **from your project directory**. The container can edit that directory. Use separate private settings storage for unrelated projects.

**Arch, Ubuntu, Debian and Fedora**

```sh
state="$HOME/.local/share/clanker-code-container"
mkdir -p -m 700 "$state"
docker run --rm -it --init --pull=never --user "$(id -u):$(id -g)" -v "$state:/home/agent" -v "$PWD:/workspace" clanker-code:latest
```

**macOS**

```sh
docker run --rm -it --init --pull=never -v clanker-code-home:/home/agent -v "$PWD:/workspace" clanker-code:latest
```

**Windows PowerShell**

```powershell
docker run --rm -it --init --pull=never -v clanker-code-home:/home/agent -v "${PWD}:/workspace" clanker-code:latest
```

[Container details, Podman and SELinux](app/docs/container.md)

### Source install

For a source checkout, install [Node.js 26.4 or newer](https://nodejs.org/en/download) with npm. [Download the repository ZIP](https://github.com/Gyerchak/Clanker-Code/archive/refs/heads/main.zip), extract it and run `sh install.sh` on Linux/macOS or double-click `install.cmd` on Windows. The source installers also support `CLANKER_HARNESS` for Codex, Claude Code, OpenCode or DeepSeek. [Installer options](GUIDE.md#installation-options).

## First session

If Clanker-Code finds no signed-in provider or usable local model, click **Type /login to connect to a provider** below the prompt. It opens sign-in and keeps your draft. You can also use `/connect` for a Google Gemini API key and `/gemini` for model settings.

1. Open a terminal in your project folder. Run `clanker --doctor` to check the installation and available agents. One usable agent is enough.
2. Run `clanker`. Open **`/clanker`** for local Ollama or choose **Connect** for API keys and compatible servers. To use a separate agent, open `/models` → **Other harnesses** and sign in with `/login` if needed.
3. Press **Tab** to choose a mode. Try **Plan** and ask “Where does this project start, and which tests cover it?” Choose **Build** when you want changes.
4. [Pick a first prompt](#first-prompt) to set up tools or refresh the local inventory without downloads.

Use **Refresh** in `/models` or press **Ctrl+R** to check model lists without using inference tokens. Favorites follow matching updates on the same provider. Active chats keep their selected model. [Clanker-Code setup and modes](GUIDE.md#working-across-harnesses)

<details>
<summary>Install or sign in to a specific agent manually</summary>

| Agent | Install missing commands | Sign in |
| --- | --- | --- |
| Codex | `npm install -g @openai/codex @agentclientprotocol/codex-acp` | `codex login` |
| Claude Code | [Install the CLI and optional SDK](GUIDE.md#optional-claude-sdk) | `claude auth login` |
| OpenCode | `npm install -g opencode-ai` | `opencode auth login` |
| DeepSeek Harness | `npm install -g @deepseek-ai/dsh` | `/connect` in Clanker-Code |

Codex needs both `codex` and `codex-acp`. The ACP adapter connects the CLI to Clanker-Code. Codex, OpenCode and DeepSeek work independently of Claude Code. Each provider sets its own account requirements, rates and usage limits.

</details>

## First prompt

Type **/setup-tools** to choose missing local components. You can scan, select and copy the prompt before setting up any provider. A paired session checks the host computer.

### 1. Set up my tools

Choose **Recommended** or select individual items under **Install** and **Set up**. Required dependencies follow the selection. Review the instructions and checks, then **Copy** or **Run prompt**. The second action sends one normal model request. Use a tool-capable Build session and review **/access**. Running the wizard never changes permission settings or signs in to accounts.

See [the setup guide](app/docs/local-tools.md) for local voice, video, GPU checks, optional integrations and command-line examples. To refresh an existing inventory without installing anything, use the separate prompt below.

### 2. Refresh my inventory

Use this on an existing setup. You can leave **Install software**, **Download files** and **Web access** off. A cloud model still needs its usual connection for the chat.

```text
Refresh only Clanker-Code's machine inventory. Do not browse, download, install,
upgrade or remove anything. Skip network checks, package refreshes, npx,
uvx, model pulls and commands that might fetch missing components. Leave
settings, profiles, voices, styles, accounts and project files untouched.

Run clanker --doctor. From the installed app directory, run node tools/studio.mjs
doctor if present. Use local metadata to check the OS, architecture, CPU,
RAM, GPU and VRAM, free space, runtimes, build tools, graphics, video, audio,
speech, document tools, plug-ins and cached models. Distinguish files found,
working tools, missing requirements and anything you could not verify.

Write only summary.md and index.md in <config>/clanker-code/agents/tools-inventory/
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
| Open a project or resume a chat | `clanker ./my-project` or `/sessions` |
| Use the browser or a Linux desktop window | `clanker-web` or [`clanker-app`](GUIDE.md#linux-desktop-and-native-processing) |
| Follow the **same running session** on your phone | [`/remote` → enable server → pair](GUIDE.md#on-your-phone) |
| Watch agents and tools, then inspect output | `/map` for live work and history, `/tasks` for the list |
| Queue messages or steer a running Codex turn | `/queue` or **Follow-ups** |
| Edit, reorder, remove and time prompts | `/prompts` or `/send-at` |
| Show or rearrange the terminal sidebars | Left-click **Sidebars** for Session, right-click for Workspace. Use `/sidebar-layout` for all layouts. |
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
| `clanker` is missing on Linux or macOS | Run `"$HOME/.local/bin/clanker" --doctor`. Add the printed command directory to your shell’s PATH. |
| Windows cannot find `clanker` | Reopen PowerShell and run `& "$env:LOCALAPPDATA\clanker\bin\clanker.cmd" --doctor`. |
| Node is too old | Install Node.js 26.4+ with npm. Reopen the terminal and check `node -v`. |
| A model is missing | Check `clanker --doctor`, then use `/login` or `/connect`. The check does not validate account access. |
| You want to update | Rerun the same installer. Your settings and conversations are stored separately. |

[Installation options and recovery](GUIDE.md#installation-options) · [Build from source](GUIDE.md#build-from-source) · [Report an issue](https://github.com/Gyerchak/Clanker-Code/issues)

Clanker-Code is an independent MIT-licensed project. Its terminal design is adapted from [OpenCode](https://github.com/anomalyco/opencode). See [license](LICENSE) and [credits](GUIDE.md#licence-and-credits).
