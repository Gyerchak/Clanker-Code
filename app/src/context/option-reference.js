// The build adds literal metadata from the built-in command and settings registries here.
const bundledRows = /* clanker-option-reference */ []

const sections = [
  ["Preferences", [
    ["preferences", "Technical preferences", "Use /preferences to select cards and /preference-settings to adjust when each part applies. Exclude individual parts or check Apply everywhere to use one strength."],
    ["knowledge", "In-context knowledge", "In /preference-settings choose None, Preference keywords, All keywords, Full preferences or Full preferences and options. You can independently choose None, Keywords or Full text for unselected preferences, built-in settings and library choices."],
    ["setups", "Setups and presets", "Use /setups for a saved profile or /prebuild for Coding, VideoCreator, GameDev, Minimal or Investigation. Reset options restores a profile. Factory reset restores settings for the current app or box. Choose This conversation or New conversations. /restore returns hidden built-ins and /restoreall also resets edited built-ins after backing them up."],
    ["mix", "Profile layers", "Open /mix to choose, order, and preview profile layers and select a system prompt or shared instructions file as the destination."],
    ["modes", "Working modes", "Use /agents for Build, Plan, Chat, Review, Teach, Diagnose, Design, or a custom mode. Include modes in the rotation and use Tab to cycle. FULLAUTO can choose a mode locally when enabled."],
    ["servers", "Keep servers running", "In /preferences right-click Keep servers running for Background (default), Persistent terminal or Off. Use /servers or right-click a managed preview in Subagents to stop it. Restart is a user action."],
    ["workers", "Worker profiles", "/worker-profiles supports inherited, task-matched, or role-specific profiles and a planned worker tree. Model, effort, concurrent limit and parent preferences depend on the adapter."],
    ["testing", "Testing preferences", "Click Testing to pause or resume saved checks. Right-click or use /testing to edit them even while off. Run tests permissions are separate."],
    ["context", "Session token costs", "Open /context-cost or /token-costs to estimate the local tools, instructions, draft, pending queue, and attachments. Usage so far and recorded models are shown separately."],
  ]],
  ["Harness", [
    ["access", "Access per harness", "Use /access for permission prompts, installing software, downloading files, web access, tests, questions, and preference for installed tools. Values can differ by harness."],
    ["native", "Native harness options", "Use /harness-settings for supported live options, model, reasoning, execution mode, context limit, skills, commands, and a reconnect. Live options depend on what the current adapter advertises."],
    ["context-limit", "Context limit", "Use /context-limit for a model default or session override. The change applies according to the active harness."],
    ["devupdate", "Developer updates", "Type /devupdate to check versions manually, after successful prompts or in Auto mode. Automatic adjustment requires separate consent and uses the selected chat’s model."],
    ["answer-presets", "Chat answers", "Use /answers to select and order language and emoji presets. Click the sidebar switch to keep or pause the selection."],
    ["provider-login", "Connect a provider", "Open Connections above MCP servers or use /login to sign into an agent or /connect to save a provider API key. The Home prompt suggests /login when no connection is available."],
    ["gemini", "Google Gemini", "Use /gemini to select thinking summaries, Google Search grounding, media resolution, max output tokens, temperature and safety filters."],
    ["codex-delivery", "Codex follow-ups", "Pause an individual prompt above the composer until Resume. Use /queue to choose Queue in order, Steer mid-turn, or Hold for later. Together and Organized control whether compatible queued prompts are combined."],
    ["mcp", "MCP server routing", "Saved MCP servers connect by default. Open /mcp-settings to choose a default per harness, set exceptions, import servers or add services. GitHub, Google and YouTube also support Allow on request. Expand MCP servers below Context to see status."],
    ["models", "Models and effort", "Use /models to choose a supported model and /effort or /variants to choose supported reasoning. The model picker supports favorites, groups and search. /fast changes speed where supported."],
    ["fable", "Fable fallback and return", "Configure the fallback model and reasoning increase at the Fable limit, and the return to Fable and reasoning adjustment after the limit resets."],
  ]],
  ["Session", [
    ["delivery", "Prompt delivery and schedules", "Use /prompts for waiting messages, /send-at for scheduled delivery, /schedules to review timed changes, and /breaknow or /resume to manage a break."],
    ["transcript", "Transcript and thinking display", "Transcript detail levels are Low, Medium, and High. Thinking summaries can be shown, hidden, collapsed, or expanded. Usage details, attachment previews, scroll on send, and the scrollbar also affect display."],
    ["sidebars", "Sidebar arrangement", "Choose left session, right workspace, both, combined, or hidden. Panels may open as overlays in a narrow terminal."],
    ["appearance", "Theme and shortcuts", "Use /themes to choose a color theme, /shortcuts to find keys, and /hints to toggle on-screen shortcut hints."],
    ["saved-settings", "Saved settings", "Use /settings to save, restore, or reset settings. Changes can apply immediately, to a new engine, or after a restart."],
    ["memoryclean", "AiTrash", "Use /memoryclean with optional criteria to open the local cleanup window. Confirm the scan and the final selection separately. Local rules use no model. Learning from confirmed choices is optional."],
    ["usage", "Usage and spend", "Cache is the share of reported input read from cache. /spend shows the conversation and /usage shows history. Hold a coloured segment for details. T selects sessions. D groups by session, provider, harness or model. I sets the interval and number of visible bars. Scroll the graph to browse dates. Z switches between the visible peak and a common global scale."],
  ]],
  ["Tools and integrations", [
    ["toolkit", "Machine and tools", "Use /toolkit to inspect the local tools and /setup-tools to review missing installations and configuration."],
    ["rea", "REA MCP tools", "Turn on the upstream REA MCP server in /rea. Its own tools, prompts, Evidence, sessions and providers are offered directly to the active harness. /rea also has project checks, Patch history, Download fallback and the installed tool catalog. Use /rea-media for timing, frame sheets, speech and OCR. Use /references to gather authorized inputs for a task."],
    ["patch-history", "Patch history", "Open Patch history inside /rea or use /patch-history to compare earlier fixes and check for regressions. Works independently of file inspection."],
    ["memory", "Memory and auto-learn", "Right-click Memory or use /memories for relevance, recency, summaries, budgets, conflicts, archive and Box project selection. Auto-forget closes inactive notes in this chat. Auto-learn controls lesson saving separately."],
    ["quality", "Anti-slop", "Use /anti-slop to select quality checks, guidance, and review settings."],
    ["voice", "Voice and communication", "Right-click Record for your microphone, capture tool and local transcription. Audio file mode may share your recording and costs tokens. /voice covers dictation, reading replies, and retention. /talk-settings configures a speaking companion. Use /dictionary, /expressions, and /answers for communication preferences."],
    ["game", "Session Studio and Factory", "On Linux, open /game for a session or /factory for a project’s recorded workers. H switches views. Click the lead or project PC to browse local media and linked messages. G opens the Factory gallery. Enter zooms and Space stops or replays. Use /game-compact for the browser or terminal map."],
    ["studio", "Studio workflows and creative styles", "Use /studio for workflows, /styles for creative styles, /video-creator and /animation for specialized production, and /render-check to check renderers."],
    ["brief", "Follow my request", "Use /brief to keep your subject and scope, and answer questions without edits. Choose Explicit details, Key details, Match reference or Ask first."],
    ["media-controls", "Generation and review", "/creative groups Picture generation, Video generation, 3D & animation, negative prompts and separate image and video checks at Strict, Close, Essential or Off. /image-sources and /video-sources select Local, GPT, Gemini, Qwen, Other via MCP, and Copilot for pictures. Right-click a checked source for its model, connection and parameters."],
    ["git", "Git Auto and release", "/git-settings chooses a trigger, action and commit writer for the selected destination. GitHub Copilot CLI is the default writer when enabled. /push-all and /release-all review actions before running."],
    ["plugins", "Plugins, mods and skills", "Use /plugins for Clanker-Code extensions, /mods for Claude Code mods, and /skills for Codex skills. Available plugin or adapter commands appear in their own pickers."],
    ["remote", "Remote server and sync", "Use /remote for the server, pairing, sign-in mode, port, HTTPS, device management and autostart. /sync configures history sync with a paired machine."],
    ["box", "Workspace isolation", "Use /box to create or open a box and /worktree to manage separate Git worktrees. A box can use shared settings or its own copy."],
  ]],
]

const overview = sections.flatMap(([category, entries]) => entries.map(([id, title, description]) => ({
  id: "feature:" + id,
  title,
  description,
  category,
  keywords: [],
})))

let catalogue

export function optionReference() {
  catalogue ??= Object.freeze([...overview, ...bundledRows].map(row => Object.freeze({
    ...row,
    keywords: Object.freeze(row.keywords),
  })))
  return catalogue
}
