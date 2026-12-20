// These are Claude Agent SDK options, including when it hosts another provider.
// Per-provider overrides never flow into an ACP adapter.
export const sdkDefaults = [
  { key: "promptSuggestions", title: "Prompt suggestions", description: "Suggest follow-ups after a turn" },
  { key: "agentProgressSummaries", title: "Subagent summaries", description: "Request progress summaries from Claude Code" },
  { key: "thinkingSummary", title: "Thinking summaries", description: "Show summarized thinking when supported" },
]

export function sdkLaunchOptions(settings = {}) {
  return {
    promptSuggestions: settings?.promptSuggestions !== false,
    agentProgressSummaries: settings?.agentProgressSummaries !== false,
    thinking: { type: "adaptive", display: settings?.thinkingSummary === false ? "omitted" : "summarized" },
  }
}
