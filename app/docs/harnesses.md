# Using additional coding agents

Run `clanker --doctor` to check executable discovery. It does not launch agents or check accounts. Install the CLI you want, restart Clanker-Code, then use **/login** in the terminal to configure its provider. Choose a model in **/models**. An installed agent with no available models has a setup row there.

| Engine and upstream instructions | ACP command | Command used by /login | Start with the configured model |
| --- | --- | --- | --- |
| [Mistral Vibe](https://docs.mistral.ai/vibe/code/use-vibe-in-other-ides) | `vibe-acp` | `vibe-acp --setup` | `clanker -m vibe/@current` |
| [Oh My Pi](https://github.com/can1357/oh-my-pi/blob/main/docs/cli-reference.md) | `omp acp` | `omp login` | `clanker -m omp/@current` |
| [Nous Hermes Agent](https://hermes-agent.nousresearch.com/docs/getting-started/installation) | `hermes acp` | `hermes acp --setup` | `clanker -m hermes/@current` |
| [Google Antigravity](https://antigravity.google/docs/ide/extensions/acp/) | `agy acp` | `agy acp --login` | `clanker -m antigravity/@current` |

Vibe ships its adapter with `uv tool install mistral-vibe`. For Oh My Pi install the [official omp release](https://github.com/can1357/oh-my-pi/releases). The standalone Pi CLI is a different executable. Use a Hermes installation that passes `hermes acp --check`. For Antigravity install the CLI with `agy acp --help` support. A desktop app alone may lack the CLI.

## Profiles and accounts

Clanker-Code supplies a separate profile directory to the commands above. On Linux the default is `~/.local/share/clanker-code/harnesses/<engine>` or the corresponding XDG data directory. A box uses its own `sessions/harnesses/<engine>` folder. Vibe uses `VIBE_HOME`, Oh My Pi uses `PI_CODING_AGENT_DIR`, Hermes uses `HERMES_HOME`, and Antigravity receives `--gemini-dir`. Antigravity also receives `--disable-telemetry`.

Use **/login** so setup and chat share the same directory. Running the bare command in another shell can configure a different profile. The CLI may still use the OS keyring, inherited environment variables or project settings. These profiles separate local stores and do not sandbox tool execution. Review each CLI's permissions and provider billing before submitting work. Setup can release prompts that were waiting for a login.

## Discovery and sessions

Opening the model picker can start the installed adapters. Clanker-Code requests their ACP options in a discovery directory and caches successful results for a day. It sends no chat prompt during discovery. Adapters can contact their own providers to retrieve metadata, start background services such as the Hermes gateway or retain an empty discovery session. Setup refreshes the model list.

Model IDs retain their engine prefix and the rest of the adapter's ID, including any nested provider name. `@current` asks the adapter for its selected model. If the adapter reports no models, check its provider configuration with **/login**. Variant, permission, plan, attachment and session support depend on the adapter's advertised capabilities.

Clanker-Code lists saved chats for the current folder using its local transcript index and uses ACP to reopen them. Deleting a chat for these four engines removes Clanker-Code's copy and index. Use the native agent to remove any history it retains.

## Codex and Sol-Instant

The checked Codex catalogue and adapter did not advertise Sol-Instant. Clanker-Code only offers an Instant variant for an actual Codex Sol-Instant model with an advertised Instant effort or one native choice. It preserves the native model ID and effort. A regular Sol model, a ChatGPT web subscription or browser access does not establish availability or free usage. The integration uses Codex's own catalogue and ACP connection.
