<div align="center">
  <img src="app/web/icon.svg" width="72" alt="">
  <h1>Agent Code</h1>
  <p>One workspace for built-in Acode, eight external coding agents, creative tools and optional Discord bots.</p>
  <p><a href="#install">Install</a> · <a href="#first-session">First session</a> · <a href="#first-prompt">First prompt</a> · <a href="#troubleshooting">Troubleshooting</a> · <a href="GUIDE.md">Guide</a> · <a href="CHANGELOG.md">Changelog</a></p>
</div>

Run different coding agents in separate tabs. Follow their work in the terminal, open a browser window or pair your phone to a running session. See which tools are running, review changes and compare usage by provider.

<p align="center">
  <img src="workflow.png" width="58%" alt="Browser workflow map showing parallel agents and a shell command">
  <img src="phone.png" width="33%" alt="The same work on a paired phone">
  <br><em>Workflow map in the browser and on a phone, using a demo session.</em>
</p>

## Session controls

- [Creative mode](app/docs/creator.md) · select styles, stage an action, compare takes and review the export. Right-click Video Creator for quality settings.
- [REA](app/docs/rea.md) · optional local file inspection from `/rea`.
- **Session Token Costs .md** under Harness opens `/context-cost`. The report separates usage so far from pending text estimates.

- [Usage history](GUIDE.md#working-across-harnesses) · click a usage bar or open `/usage` to compare Acode and Acode-box activity by time and session.
- [Discord Bot and Companion](app/docs/bots.md) · local practice, four independent model roles, optional speech and two-way app sync. Both services start off.
- [Modes and saved setups](app/docs/workspace.md) · Tab and Shift+Tab, custom profiles, local context estimates and scheduled prompts.
- [Additional agents](app/docs/harnesses.md) · Mistral Vibe, Oh My Pi, Hermes and Antigravity. Install an agent separately and use `/login` to configure it.
- [Testing and human review](app/docs/testing.md) · choose checks by category and collect answers in a local window.
- [Communication](app/docs/communication.md) and [voice presets](app/docs/voice.md) · dictionaries, answer languages, dictation and playback.
- [Studio tools](app/tools/README.md) · private media, Blender motion transfer, terrain maps and a playable arena interface.

## Install

[**Download a ready-to-run build**](https://github.com/Gyerchak/agent-code/releases/latest) · [Container images](#containers) · [Build from source](#source-install)

Native builds include Node.js and the OpenTUI renderer. Choose a model in the built-in Acode harness or [connect an external agent](#first-session). The Linux container includes OpenCode. Choose **x64** for Intel or AMD and **arm64** for Apple silicon or ARM64. Each release includes SHA-256 checksums. The packages are unsigned.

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
  url=https://github.com/Gyerchak/agent-code/releases/latest/download
  file=agent-code-linux-$arch.pkg.tar.zst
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
  url=https://github.com/Gyerchak/agent-code/releases/latest/download
  file=agent-code-linux-$arch.deb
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
  url=https://github.com/Gyerchak/agent-code/releases/latest/download
  file=agent-code-linux-$arch.rpm
  dir=$(mktemp -d)
  trap 'rm -rf -- "$dir"' EXIT
  cd "$dir"
  curl -fLO "$url/$file"
  curl -fsSL "$url/SHA256SUMS" | awk -v file="$file" '$2 == file' | sha256sum -c -
  sudo dnf install "./$file"
)
```

The commands install to `/opt/agent-code` and link the programs into `/usr/bin`. Use `acode` for the terminal or `acode-web` for a browser window. The optional `acode-app` desktop window needs GTK 3 and VTE 2.91. [Package removal and updates](GUIDE.md#binary-releases).

### Portable Linux and macOS

This installs into a new folder under your home directory. Keep the entire folder together. On Linux, install your distribution's `libatomic` and C++ runtime if missing. The macOS build has no Apple notarization.

```sh
acode_portable() (
  set -eu
  case "$(uname -s)" in Darwin) os=macos ;; Linux) os=linux ;; *) exit 1 ;; esac
  case "$(uname -m)" in x86_64) arch=x64 ;; arm64|aarch64) arch=arm64 ;; *) exit 1 ;; esac
  base=https://github.com/Gyerchak/agent-code/releases/latest/download
  file=agent-code-$os-$arch.tar.gz
  dir=$(mktemp -d)
  trap 'rm -rf -- "$dir"' EXIT
  cd "$dir"
  curl -fL --retry 3 "$base/$file" -o "$file"
  curl -fsSL "$base/SHA256SUMS" -o SHA256SUMS
  expected=$(awk -v file="$file" '$2 == file { print $1 }' SHA256SUMS)
  if [ "$os" = macos ]; then sum=$(shasum -a 256 "$file"); else sum=$(sha256sum "$file"); fi
  test "${sum%% *}" = "$expected"
  mkdir -p "$HOME/.local/opt"
  dest="$HOME/.local/opt/agent-code-$(printf %.12s "$expected")"
  mkdir "$dest"
  tar -xzf "$file" --strip-components=1 -C "$dest"
  ln -sfn "$dest" "$HOME/.local/opt/agent-code-current"
)
acode_portable && export PATH="$HOME/.local/opt/agent-code-current/bin:$PATH"
```

Save the `export PATH` line in your shell profile for future terminals.

### Windows

Use PowerShell. This extracts the matching ZIP into your user account and adds its bin directory to your user PATH.

```powershell
$ErrorActionPreference = 'Stop'
$cpu = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString().ToLowerInvariant()
if ($cpu -notin 'x64','arm64') { throw 'Unsupported CPU' }
$base = 'https://github.com/Gyerchak/agent-code/releases/latest/download'
$file = "agent-code-windows-$cpu.zip"
$zip = Join-Path $env:TEMP $file
Invoke-WebRequest "$base/$file" -OutFile $zip
$sums = (Invoke-RestMethod "$base/SHA256SUMS").ToString() -split "`n"
$expected = (($sums | Where-Object { $_.Trim().EndsWith("  $file") }) -split ' ')[0]
if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $expected) { throw 'Checksum mismatch' }
$root = Join-Path $env:LOCALAPPDATA ("acode-" + $expected.Substring(0,12))
Expand-Archive -LiteralPath $zip -DestinationPath $root
$bin = Join-Path $root 'agent-code\bin'
$old = [Environment]::GetEnvironmentVariable('Path','User')
[Environment]::SetEnvironmentVariable('Path', "$bin;$old", 'User')
$env:Path = "$bin;$env:Path"
acode --version
```

### Containers

Download [the x64 image](https://github.com/Gyerchak/agent-code/releases/latest/download/agent-code-container-x64.tar.gz) or [the ARM64 image](https://github.com/Gyerchak/agent-code/releases/latest/download/agent-code-container-arm64.tar.gz). Docker Desktop must be in Linux container mode. Load the matching archive in your downloads folder, changing `x64` to `arm64` when needed.

```sh
docker load -i agent-code-container-x64.tar.gz
docker run --rm --pull=never agent-code:latest --doctor
```

Run the following command **from your project directory**. The container can edit that directory. Use separate private settings storage for unrelated projects.

**Arch, Ubuntu, Debian and Fedora**

```sh
state="$HOME/.local/share/agent-code-container"
mkdir -p -m 700 "$state"
docker run --rm -it --init --pull=never --user "$(id -u):$(id -g)" -v "$state:/home/agent" -v "$PWD:/workspace" agent-code:latest
```

**macOS**

```sh
docker run --rm -it --init --pull=never -v agent-code-home:/home/agent -v "$PWD:/workspace" agent-code:latest
```

**Windows PowerShell**

```powershell
docker run --rm -it --init --pull=never -v agent-code-home:/home/agent -v "${PWD}:/workspace" agent-code:latest
```

[Container details, Podman and SELinux](app/docs/container.md)

### Source install

For a source checkout, install [Node.js 26.4 or newer](https://nodejs.org/en/download) with npm. [Download the repository ZIP](https://github.com/Gyerchak/agent-code/archive/refs/heads/main.zip), extract it and run `sh install.sh` on Linux/macOS or double-click `install.cmd` on Windows. The source installers also support `ACODE_HARNESS` for Codex, Claude Code, OpenCode or DeepSeek. [Installer options](GUIDE.md#installation-options).

## First session

1. Open a terminal in your project folder. Run `acode --doctor` to check the installation and available agents. One usable agent is enough.
2. Run `acode`. Open **`/acode`** for local Ollama or choose **Connect** for API keys and compatible servers. To use a separate agent, open `/models` → **Other harnesses** and sign in with `/login` if needed.
3. Press **Tab** to choose a mode. Try **Plan** and ask “Where does this project start, and which tests cover it?” Choose **Build** when you want changes.
4. [Pick a first prompt](#first-prompt) to set up tools or refresh the local inventory without downloads.

Use **Refresh** in `/models` or press **Ctrl+R** to check model lists without using inference tokens. Favorites follow matching updates on the same provider. Active chats keep their selected model. [Acode setup and modes](GUIDE.md#working-across-harnesses)

<details>
<summary>Install or sign in to a specific agent manually</summary>

| Agent | Install missing commands | Sign in |
| --- | --- | --- |
| Codex | `npm install -g @openai/codex @agentclientprotocol/codex-acp` | `codex login` |
| Claude Code | [Install the CLI and optional SDK](GUIDE.md#optional-claude-sdk) | `claude auth login` |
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
| `acode` is missing on Linux or macOS | Run `"$HOME/.local/bin/acode" --doctor`. Add the printed command directory to your shell’s PATH. |
| Windows cannot find `acode` | Reopen PowerShell and run `& "$env:LOCALAPPDATA\acode\bin\acode.cmd" --doctor`. |
| Node is too old | Install Node.js 26.4+ with npm. Reopen the terminal and check `node -v`. |
| A model is missing | Check `acode --doctor`, then use `/login` or `/connect`. The check does not validate account access. |
| You want to update | Rerun the same installer. Your settings and conversations are stored separately. |

[Installation options and recovery](GUIDE.md#installation-options) · [Build from source](GUIDE.md#build-from-source) · [Report an issue](https://github.com/Gyerchak/agent-code/issues)

Agent Code is an independent MIT-licensed project. Its terminal design is adapted from [OpenCode](https://github.com/anomalyco/opencode). See [license](LICENSE) and [credits](GUIDE.md#licence-and-credits).
