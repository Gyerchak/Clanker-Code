export const help = `Clanker-Code — built-in agent, Claude Code, opencode, DeepSeek Harness, Codex, Mistral Vibe, Oh My Pi, Nous Hermes Agent and Google Antigravity

Usage: clanker [dir] [prompt] [options]

Options:
  -c, --continue        Continue the most recent session in this directory
  -r, --resume [id]     Resume a session (opens the session list without an id)
  -m, --model <model>   Pick a model (clanker/ollama/qwen3:4b, codex/@current, dsh/@current, opencode/@current, sonnet, …)
                        Also vibe/@current, omp/@current, hermes/@current, antigravity/@current
  -p, --prompt <text>   Send a prompt on start
      --game            Browse saved sessions in a native Vulkan game on Linux without starting an agent
      --factory         Open the project Factory directly from the saved index
      --background      Run without a window (headless) with the Remote server on; stop it with SIGTERM
      --pair            Show the pairing code (and QR) of this user's running Remote servers
      --doctor          Check the local installation and harnesses without starting a session
  -h, --help            Show this help
  -v, --version         Show the installed version`
