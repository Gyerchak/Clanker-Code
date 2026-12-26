// These CLIs have their own provider setup commands. Login and conversation
// must use the same profile, including when a box has a separate data root.
// Keep this registry dependency-free so --doctor can read it before setup.
export const acpClients = [
  {
    id: "vibe", name: "Mistral Vibe", bin: "vibe-acp", args: [], setup: ["--setup"],
    install: "uv tool install mistral-vibe", homeVariable: "VIBE_HOME",
  },
  {
    id: "omp", name: "Oh My Pi", bin: "omp", args: ["acp"], setup: ["login"],
    install: "https://github.com/can1357/oh-my-pi#install", homeVariable: "PI_CODING_AGENT_DIR",
  },
  {
    id: "hermes", name: "Nous Hermes Agent", bin: "hermes", args: ["acp"], setup: ["acp", "--setup"],
    install: "https://hermes-agent.nousresearch.com/docs/getting-started/installation", homeVariable: "HERMES_HOME",
  },
  {
    id: "antigravity", name: "Google Antigravity", bin: "agy", args: ["acp"], setup: ["acp", "--login"],
    install: "https://antigravity.google/docs/cli/",
  },
]

export const acpClient = id => acpClients.find(client => client.id === id)

export function clientProfile(id, dir) {
  const client = acpClient(id)
  if (!client) return
  if (id === "antigravity") return { env: {}, args: ["--gemini-dir", dir, "--disable-telemetry"] }
  return { env: { [client.homeVariable]: dir }, args: [] }
}
