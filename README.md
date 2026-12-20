<div align="center">
  <img src="app/web/icon.svg" width="72" alt="">
  <h1>Agent Code</h1>
  <p>One workspace for Codex, Claude Code, OpenCode and DeepSeek Harness.</p>
  <p><a href="#install">Install</a> · <a href="#first-session">First session</a> · <a href="#troubleshooting">Troubleshooting</a> · <a href="GUIDE.md">Guide</a> · <a href="CHANGELOG.md">Changelog</a></p>
</div>

Run different coding agents in separate tabs. Follow their work in the terminal, open a browser window or pair your phone to a running session. See which tools are running, review changes and compare usage by provider.

<p align="center">
  <img src="workflow.png" width="58%" alt="Browser workflow map showing parallel agents and a shell command">
  <img src="phone.png" width="33%" alt="The same work on a paired phone">
  <br><em>Workflow map in the browser and on a phone, using a demo session.</em>
</p>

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

## Where to go next

| Goal | Command or control |
| --- | --- |
| Open a project or resume a chat | `acode ./my-project` or `/sessions` |
| Use the browser or a Linux desktop window | `acode-web` or [`acode-app`](GUIDE.md#linux-desktop-and-native-processing) |
| Follow the **same running session** on your phone | [`/remote` → enable server → pair](GUIDE.md#on-your-phone) |
| Watch agents and tools, then inspect output | `/map` for live work and history, `/tasks` for the list |
| Queue messages or steer a running Codex turn | `/queue` or **Follow-ups** |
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
