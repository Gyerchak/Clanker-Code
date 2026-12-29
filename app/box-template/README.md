# {{BOX_NAME}} (clanker-box)

A self-contained **Clanker-Code** workspace with shared instructions, memory and local session history.
Use any installed harness. Codex, DeepSeek Harness and OpenCode work independently of Claude Code.

## Open it

- **Double-click `{{BOX_NAME}}.desktop`** — opens a terminal running the box.
- Run `box/scripts/clanker-box.sh` in a terminal. Add `run continue` to take over a running instance.
- Check the setup with `box/scripts/clanker-box.sh doctor`.

## Follow my request

**Follow my request** starts off and first enables at **Key details** in `/brief`. Shared settings can override these defaults. Right-click **Creative mode** or use `/creative` for settings. Choose picture and video sources separately with `/image-sources` and `/video-sources`. Both visual reviews start at Strict.

## What's inside

- `AGENTS.md` — the box's instructions · `memory/` — durable shared memory
- `knowladge/` — sources (`box/scripts/tools/index-knowledge.sh` rebuilds `INDEX.md`)
- `Projekt/` — lasting projects · `work/` — one-off tasks
- **Settings** — by default the box uses Clanker-Code's settings. Select **Box: own settings** to start a local
  copy in `cfg/clanker-code/`. It inherits Clanker-Code's model unless `box/settings.json` specifies one.
  Turn the switch off to share settings again. In `/prebuild`, **Reset options** clears a working profile or restores starter defaults.
  **Factory reset Clanker-Code Box** resets all settings for this box only. Both back up first and switch a shared box to private settings on restart.
  Clanker-Code shares keys and MCP servers through `~/.local/share/clanker-code/auth.json`.
- `sessions/state/` — Clanker-Code state · `sessions/harnesses/` — histories for Codex, DeepSeek Harness and OpenCode

The box instructions limit writes to this folder and its scratch space. Enforcement depends on the selected
harness and permissions. On first Claude Code use, Clanker-Code creates a `CLAUDE.md` import of `AGENTS.md`,
Claude settings with an edit hook and a `sessions/claude` link to Claude's own project history.
Claude Code manages workspace trust. Its edit hook requires trusted settings and does not cover shell commands.

After moving or renaming the folder, run `clanker-box --desktop` inside the box to refresh the launcher.
