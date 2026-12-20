export const help = `Agent Code — one terminal for every coding agent (Claude Code, opencode, DeepSeek Harness, Codex)

Usage: acode [dir] [prompt] [options]

Options:
  -c, --continue        Continue the most recent session in this directory
  -r, --resume [id]     Resume a session (opens the session list without an id)
  -m, --model <model>   Pick a model (codex/@current, dsh/@current, opencode/@current, sonnet, …)
  -p, --prompt <text>   Send a prompt on start
      --background      Run without a window (headless) with the Remote server on; stop it with SIGTERM
      --pair            Show the pairing code (and QR) of this user's running Remote servers
      --doctor          Check the local installation and harnesses without starting a session
  -h, --help            Show this help
  -v, --version         Show the installed version`
