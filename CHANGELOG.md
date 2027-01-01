# Changelog

## v8.2.1 — 2027-01-01

- The built-in MCP server now advertises `clanker` to Claude Code and ACP harnesses. Memory tools use names such as `mcp__clanker__memory_search`. Activity, permissions and replayed tool calls show Clanker-Code or Memory. Restart existing harnesses to pick up the new registration. External rules that name a specific built-in tool should use the new prefix.
- New model routes, launcher variables, recovery processes, browser settings and usage records use the Clanker name. The app still recognizes earlier sessions, permissions, favorites and device pairings. Usage history keeps old totals and supports sync with earlier versions.

## v8.2.0 — 2027-01-01

- In **/rea → Guided workflows**, fill in the fields, preview the original REA template and press **Ctrl+S** to append it to your draft. Preview sends nothing to a model. Select a tool in the catalog to see its description.
- The built-in client uses REA’s live instructions, keeps the catalog in sync during startup, gives long inspections more time and preserves warnings about untrusted content. Agents can open the installed upstream skill and its references when needed.
- Changing REA settings reconnects only affected sessions. Changes made while a chat is loading apply before queued prompts are released.
- REA checks Node compatibility again when a runtime changes. Separate launcher directories keep windows from overwriting one another. REA-Media refreshes the selected Python command and falls back to the module if the console script cannot run. Existing PATH entries keep their priority.

## v8.1.0 — 2027-01-01

- Added the installed REA and REA-Media tool folders to the Clanker-Code session PATH. `rea-video` (with `videomd`) now resolves by name from the selected Python environment's scripts folder; `rea` and `rea-agents` resolve through managed launchers that pin the validated Node runtime. Existing PATH entries stay first, so system Python and other commands are not shadowed, and shell profiles are not edited.
- The app refreshes this PATH at startup and when runtime paths are saved or reloaded. Agent shell commands and child harnesses started afterward inherit it; already-running external harness processes need a restart. `/rea-media` now states that `rea-video` is on PATH while keeping the absolute command fallback, and the REA/REA-Media help and docs describe the session PATH additions.

## v8.0.0 — 2027-01-01

- Reworked REA-Media to use the upstream open-source `rea-video` CLI and agent skill directly. Clanker-Code bundles the upstream skill verbatim with its 14 reference files, license and notice under `skills/rea-video/`. With `/rea-media` on, tool-capable agents receive the full upstream method, the detected `rea-video` command (or `python -m rea_video` fallback), the skill/reference folder and the workspace directory. Agents run all 29 upstream subcommands through the harness shell with normal permission approvals, inheriting the workspace, environment, VLM/provider configuration, user home, preferences, correction memory, model cache and network access as standalone. Custom text summaries, isolated Python execution and option projection are gone.
- `/rea-media` now shows the switch and setup default, scoped setup tools, static **Check installation**, **Python runtime**, a copyable **CLI command** and brief help instead of the custom analysis/mode/timeout/options/model screens and local report preview. Runtime checks no longer start Python, so status also works with a read-only temporary directory. Changing the Python path turns the switch off until the next check. VideoCreator's installed-runtime default is unchanged, and its prompt includes the selected study fps for frame projections; paired studies no longer run a hidden post-render inspection.
- Removed the custom `rea_animation_inspect` agent tool, automatic video `Read` routing, paired-study inspection hook, custom adapter, option registry and bundled model inventory/setup entries. The offline `node tools/studio.mjs rea-media status` helper now prints static runtime metadata. This is a breaking change for saved analysis/mode/option preferences, agents that called `rea_animation_inspect` and setups expecting automatic post-render inspection.

## v7.0.0 — 2027-01-01

- Reworked the REA integration to use the upstream open-source REA MCP server directly. With `/rea` on, Clanker-Code starts the installed `rea-agents@7.2.0` server (`node scripts/rea.mjs mcp`) in the session workspace with the user's environment, and the active harness receives REA's own tools, schemas, results, Evidence, sessions and prompts without a Clanker-Code wrapper or summary projection. Provider settings such as `GHIDRA_INSTALL_DIR` and external tool paths now reach REA as they do standalone.
- Tool calls expose the upstream names (`mcp__rea__open_binary`, `mcp__rea__inspect_artifact`, etc.). The built-in Clanker-Code harness asks REA for its own hot/cold progressive catalog and refreshes tools after `notifications/tools/list_changed`; other harnesses keep upstream defaults. Enabling or disabling REA reconnects the affected harness and resumes the conversation. `rea` also appears in `/mcps` and is controlled from `/rea`.
- `/rea` now shows the upstream tool catalog and guided workflow prompts instead of the custom Analysis and Report options. Removed the `rea_inspect` agent tool, automatic post-Read inspections and the custom report/analysis UI; the offline `tools/rea` CLI helper remains for `tools/studio.mjs rea` and its tests. This is a breaking change for saved Analysis/Report preferences and agents that called `rea_inspect`.

## v6.35.0 — 2026-12-31

- `/rea` complete reports now surface bounded structural facts from upstream REA instead of counts alone: artifact member paths and sizes, SQLite tables and columns, API operations and GraphQL types, ELF libraries/imports/version needs, PE DLLs and imported functions, DWARF units, Go build metadata and Rust packages, Python wheel metadata and contents, release check results, firmware architecture candidates, protobuf descriptors, Flutter build facts, native toolchain candidates, ESP NVS entry metadata, up to 64 sanitized file-string samples, and upstream limitations.
- Complete facts strip control characters, clip long values, cap each list at 128 items and mark the report truncated when a list is cut. Raw source code, SQL rows, descriptor/base64 payloads and extra string payloads remain omitted.

## v6.34.0 — 2026-12-31

- `/rea` JavaScript now defaults to 5,000 semantic nodes per file, with additional 2,500 and 10,000 choices. Folder reports cap the total at 16× the selected budget up to 20,000 nodes, and truncated reports list the upstream limit names.
- Added the Release exposure reader for local executables and Electron ASAR files. It reports fixed check status and severity counts, exposed check IDs and coverage totals; sample values stay hidden.
- Removed the Android package manifest reader from the isolated adapter because upstream requires a caller-supplied JADX provider. The catalog marks it upstream only, and provider-dependent failures now say that the check needs an additional provider.
- Kernel module metadata is listed as uncompressed `.ko` only. Compressed containers require external decompression, matching upstream REA.

## v6.33.0 — 2026-12-31

- `/rea` JavaScript and TypeScript reports keep an unknown semantic coverage note without marking them truncated or blocking reuse. Repeated unchanged inspections reuse the cached report, and large graphs send fewer unused fields back to the adapter.
- Source-folder inspections keep the chosen node budget per file with a bounded 16× total cap (4,000 / 8,000 / 16,000 nodes) instead of applying the per-file limit to the whole folder.
- Added local readers for file string counts, native toolchains, Flutter builds, protobuf descriptors, ESP NVS, UEFI NVRAM and firmware architecture candidates. Results keep fixed counts and enum facts; raw string values, descriptor contents and candidate details are omitted.
- Routing now recognizes kernel image headers, UEFI firmware-volume signatures, U-Boot uImage, Flutter APK payloads and OpenAPI JSON headers after Read. The installed tool catalog shows the integrated count and filters all, integrated or upstream-only tools. REA falls back to a writable temporary folder when `TMPDIR` is unusable.

## v6.32.1 — 2026-12-30

- Reopened conversations keep prompt and reply times and measured thinking durations, including after a Box move, compaction, or another message. When a replay omits timing, Clanker-Code checks the same conversation’s saved records and available local harness history.
- The terminal, web app and phone show the recorded times, including folded activity and worker summaries. Missing measurements stay marked unavailable. Reopening an old conversation no longer starts a new timer for it.

## v6.32.0 — 2026-12-30

- Right-click **Record** to choose a microphone and recording tool. Local transcription stays the default. Choose a faster-whisper model, language and compute device, or inherit your Voice settings. In the local web app, use the arrow beside Record to choose a browser microphone.
- Choose **Audio file** to skip transcription and review a WAV before sending. Audio-capable connections receive the recording. File-based harnesses get a labelled local WAV link when file tools are available. Sending can share the recording with the provider and uses tokens. A changed destination blocks the send.
- Left-click **Testing** to pause or resume the saved checks. Right-click it or use `/testing` to edit the choices even while off. Choices survive a restart and remain independent of each model’s Run tests permission.

## v6.31.1 — 2026-12-30

- Connections now shows the active count out of all listed connections, even when collapsed. Click the count or right-click the heading to manage sign-ins.

## v6.31.0 — 2026-12-30

- Type `/devupdate` to check Clanker-Code, integrated harnesses, REA, REA-Media, dependencies and local tools. Manual is the default. Choose checks after successful prompts or Auto every six hours. Auto-adjust is a separate opt-in for the current tab and model. Sending an update prompt uses model tokens.
- Usage History now colours the bars themselves. Hover over a segment or hold it on touch screens to see its name, amount and share. F and Shift+F cycle terminal contributions. Token and cost graphs start by session. The context footer shows the current provider’s cache-read percentage using existing usage data.
- The collapsed Connections list above MCP servers opens with a click. Confirmed connections have green indicators. Right-click for `/login`. Home keeps `/box`, `/setup-tools` and `/prebuild` above Tips. A missing-tools hint opens the recommended prompt for review.
- Use `/answers` to select and order several language and emoji presets. Click Chat answers to pause or resume them. The Creative source picker now shows available sources and enabled-source settings together. VideoCreator has updated defaults and GameDev joins the starter setups.
- Low transcript detail groups commands and available thought summaries behind an expandable count. Open a group for timings and recent shell output. Large Factory rosters and off-screen game stations require less work. Portable builds use Node.js 26.15.1.
- Shift+Enter inserts a line break in the composer, including in the Linux desktop window. Type `/newline` and press Enter for the same action. Plain Enter still sends.

## v6.30.0 — 2026-12-30

- In Studio and Factory, click a computer with either mouse button to walk there and open the project PC on arrival. Clear aisles use direct routes. E switches to the orchestrator or worker record.
- Galleries now follow the selected project, newest first, with no fixed media count. Browse files with Left and Right, messages with Up and Down, and zoom with either mouse button. Exact references take priority over a nearby message within two minutes. Unlinked files are marked.
- Play local video with sound, GIFs and audio. Scroll through PDF pages or rotate self-contained 3D meshes with the wheel. The workspace guide lists supported formats and optional local tools.
- Factory includes recorded workers across a project’s sessions, including earlier Claude branches and archived Codex families. Past workers gather at separate tables. Active workers animate in both rooms unless reduced motion is on. Studio keeps its active or recent team.

## v6.29.0 — 2026-12-30

- Right-click Memory to configure automatic relevance, recent entries, extractive summaries, a 4,096-token default with a per-chat override and possible conflicts. These start on when memory is enabled. Index in context remains optional.
- All providers and harnesses in Clanker-Code use the same project library. A Box can combine shared notes with the selected project, and linked conversations keep their choices when switching models. Long notes are searchable beyond the old preview cutoff.
- Archivise starts on after nine unused compactions. Check archive starts on for historical or missing matches. Restore notes in the picker. Auto-forget below Auto-learn starts off and closes notes only in this chat after six unused compactions. Both thresholds are editable. No files are deleted.

## v6.28.0 — 2026-12-29

- Left-click **Styles**, **Studio workflows**, **Dictionaries** or **Expressions** in the right sidebar to pause or resume that group without losing your choices. Empty groups open their picker. Right-click to edit selections and Ctrl+click **Dictionaries** to cycle the display language.

## v6.27.0 — 2026-12-29

- **Keep servers running** starts on with Preferences. Local previews launched through `server_start` stay in this Clanker-Code window after the agent finishes or you switch tabs. Right-click the preference to choose Background, Persistent terminal or Off.
- Open `/servers` or right-click a preview in Subagents to see its output, hide its terminal or terminate the process without a model call. The local web app offers the same controls. Stopped previews wait for a user restart.
- The preview-server skill checks existing servers and asks the agent to verify the URL before sharing it. New launches show the command and working folder for approval.

## v6.26.1 — 2026-12-29

- Test runs now use `~/.cache/clanker-tests` and Clanker names for temporary log and voice-note folders.
- The web launcher uses `.clanker-web.pid` for new browser profiles and respects existing locks from earlier versions. Closing a secondary window removes only its own temporary profile.

## v6.26.0 — 2026-12-29

- Open **/rea → Analysis** to choose several file checks. Search by name, use Select all, Clear or Reset, then press Ctrl+S to apply. Esc cancels the draft.
- Run compatible readers on one private snapshot. Combine metadata for packages, databases, models, binaries and API contracts. A combined report keeps successful results and identifies failed checks.
- Review a local JavaScript or TypeScript source folder with explicit confirmation. The agent tool stays limited to individual workspace files.
- Browse the installed REA 7.2.0 catalog and see which tools Clanker-Code integrates. The catalog is for reference and grants no extra permissions.

## v6.25.0 — 2026-12-29

- Switching tabs now reuses completed Markdown, recent tasks, plans, queue counts and reading positions in memory. The web client checks for changes before restoring a transcript. Drafts, permissions and live messages stay tied to their own tab.
- The sidebar, prompt, spending views and web client share session statistics. Token counts, costs and worker totals refresh on new data. Usage history reuses date and calendar results while the database and filters are unchanged.
- Includes the Clanker-Box REA-Media setup update for optional local packages and model files. The references workflow keeps manual selection and confirmation from v6.24.2.

## v6.24.2 — 2026-12-29

- Reverted **Continue after upload** and **Reuse local media**, including the automatic reference check, its skill and the `--reuse` and `--reuse-only` flags.
- Use `/references` to select and confirm files manually. Existing reference sets still work with `plan --from`. Media, projects and other creative preferences are unchanged.

## v6.24.1 — 2026-12-29

- Fixed REA-Media setup discovery for selected text, speech, speaker and track options. With REA-Media switched on, **Set up missing tools** now lists missing packages and model files separately. The scan does not run the interpreter or start downloads.
- Documented the eight project check preferences and their access limits in the shared guide and box starter notes.

## v6.24.0 — 2026-12-29

- Added **Continue after upload** to Creative mode and Video Creator. It starts on with local media reuse. Once you supply the needed material for an existing request, the agent can continue without repeating settled questions. Required approvals remain in place.
- References rechecks an unchanged, previously approved chat selection before skipping a duplicate local copy prompt. Changed files, drafts and manual paths still use the normal confirmation.

## v6.23.0 — 2026-12-29

- Added project check preferences, report detail, JavaScript analysis mode and resource controls to `/rea`. The current access settings still apply. Invalid UTF-8 now remains visible in large reports and does not trigger a retry.
- Added cut and transition settings, report language, planning profiles, frame sheets, timed previews and optional local text and audio analysis in `/rea-media`. Some options need separate local models.
- Includes the MCP startup defaults, service directory and expandable server list below Context from v6.22.0. Use `/mcp-settings` to choose which services to share.

## v6.22.0 — 2026-12-29

- Saved, enabled MCP servers now connect when the harness starts. Existing Off and Allow on request choices stay in effect. Use `/mcp-settings` to change the default per harness or override an individual server.
- Expand MCP servers below Context in the left sidebar for the full list and connection status. Shared means an adapter accepted the list. Connected means the harness reported a connection.
- Search settings for Gmail, Google Drive, Calendar, Docs, fal, Replicate, Canva, Figma, X, Facebook integrations and more. Each service needs its own setup. Clanker-Code now supports SSE as well as local commands and HTTP, and reports authentication problems separately.

## v6.21.1 — 2026-12-29

- Fixed the narrow-window layout in AiTrash. Category names and totals stay together while each file’s size and age wrap below its path.
- Open `/memoryclean` or the bin beside Usage history. Choose locations, file types and an age range, then use model suggestions or offline rules. Confirm the scan, review each saved path and confirm the exact selection before the local tool moves it to system Trash.

## v6.21.0 — 2026-12-29

- Open AiTrash with `/memoryclean [criteria]`, `/aitrash` or the bin next to Usage history. Choose local Clanker-Code data, boxes and drives, select file types and set an inclusive age range or Any time.
- Confirm the scan and review a private report of full paths. Use model suggestions or offline rules with optional learning from past choices. Search, check or uncheck files and review the exact selection before confirming Move to Trash.
- AiTrash rechecks each selected file, skips changed or protected entries and records move results. The local tool never asks a model to move files and has no permanent deletion fallback.

## v6.20.0 — 2026-12-29

- Grouped picture and video generation, negative prompts, match controls and 3D & animation inside Creative mode. Patch history now lives in REA.
- Renamed REA-Animation to REA-Media. Open it with `/rea-media`. The previous command, settings and reports still work.
- Renamed Follow brief to Follow my request. The level descriptions explain what stays unchanged and when to ask.
- Added Reuse local media under Creative mode. A repeated selection in References can reuse the previous set after checking its roles, original files, stored copies and study sheets.

## v6.19.0 — 2026-12-29

- Added the optional Patch history switch below REA and the `/patch-history` command. It asks agents and workers to check earlier fixes, distinguish independent reports and verify which changes reached a release. It starts off.

## v6.18.0 — 2026-12-29

- Usage History now separates selected sessions on the graph. Use T to search sessions, check individual rows or choose Session, Provider, Harness or Model. Sessions with matching titles have short IDs and distinct colors.
- Choose 90d, 365d, All or custom dates and keep the interval you picked. Auto uses local days over 30 days. I sets the interval and visible bar limit. Scroll up over the graph for newer bars, down for older bars, or drag the timeline slider on mobile.
- Local scale starts checked and runs from zero to the highest visible stack. Uncheck it or press Z to keep the same scale across dates and filters. Cumulative values include activity before the visible bars.

## v6.17.0 — 2026-12-29

- Added **Download fallback** to `/rea`. It starts on and guides the agent to check the creator’s other official sources before giving one result. Web and download permissions still apply.
- Added Studio’s `creator-post` command to find a public TikTok upload by creator, title and duration. Supply a new MP4 destination to save the matching upload and verify its streams.

## v6.16.2 — 2026-12-29

- Added links to Adrian’s GitHub profile and original Gemini commit in the project guides and v6.16.0 release notes.

## v6.16.1 — 2026-12-29

- Rename the built-in client, workspace and MCP modules to clankerclient.js, clankerworkspace.js and clankermcp.js. New code uses ClankerClient and ClankerMcp. Update the matching tests, plugin names, status messages and resume instructions.
- Use CLANKER_* for launcher, box, web and Studio options. Older launchers, voice installations, saved preferences, usage history, MCP permissions and model IDs remain readable.

## v6.16.0 — 2026-12-29

- New chats show a clickable /login hint below the prompt when no signed-in provider or usable local model is detected. Opening it keeps the draft.
- Pause one queued prompt and keep it pinned above the composer until Resume, including while idle or after reopening. Other messages keep moving. Use Alt+P in the queue list or the controls in the terminal, browser and phone.
- Keep Codex startup events with their own thread. Two windows sharing Clanker-Code state can no longer resume the same Codex thread at once. Each conversation keeps its own compaction history.
- [Adrian (@Bl0tniaQus)](https://github.com/Bl0tniaQus) contributed the [native Gemini provider, `/gemini` settings and Google and YouTube MCP routing](https://github.com/Gyerchak/Clanker-Code/commit/1cf12a36d9aa4ccb788f27eb9b343072eeb44dc1). Media connectors stay separate, tool calls stay with their session and search grounding respects Web access.

## v6.15.0 — 2026-12-29

- Open /prebuild above Tips for recommended Coding and VideoCreator profiles, or use /preset. Reset a conversation, restore starter defaults or factory-reset settings for the current app or box with a backup. Resetting a shared box first gives it its own settings.
- Follow brief starts off with Balanced selected. VideoCreator includes the Follow brief and Visual prompt review skills. Creative mode defaults to Always for negative prompts and separate Strict checks for pictures and videos. Coding keeps Creative mode off until enabled.
- Choose allowed services in /image-sources and /video-sources. Right-click a checked service for models, connections and options. Pictures start with Local, GitHub Copilot and GPT. Videos start with Local and GPT. GPT video requires a compatible connector. Generated takes and review observations stay in the workspace.
- New Git Auto writers use GitHub Copilot CLI by default. Existing choices stay in place. If no draft is available, Clanker uses a local summary.

## v6.14.1 — 2026-12-29

- Preserve the Follow brief and Visual prompt review skills, independent image and video checks, and negative prompt controls from the VideoCreator workspace.

## v6.14.0 — 2026-12-29

- Right-click Preferences or open `/preference-settings` to choose when guidance applies. Set a strength or exclude a single part without losing the selection. Check Apply everywhere to restore the shared strength.
- In-context knowledge starts with the names of unselected preferences. Choose None, Keywords or Full text independently for preference cards, built-in harness options and library choices. The picker estimates the extra context before you select a preset.
- The sidebar shows the current strength and individual technical preference rules. Optional guidance follows the current session or profile. Required permission and inspection rules stay in force.

## v6.13.0 — 2026-12-29

- Press Ctrl+Left or Ctrl+Right to switch one tab at a time in the terminal and web app. Moving past either end wraps to the opposite end. With one tab open, the arrows stay available for editing.

## v6.12.0 — 2026-12-28

- REA recognizes JSX and TypeScript in both the main app and boxes. When REA reports an unsupported format, Clanker-Code can check PNG, JPEG, PPM, uncompressed WAVE and SPIR-V structure locally.
- Unchanged files can reuse a sanitized report after permission, workspace, content and runtime checks. Large JavaScript jobs can return clearly labeled syntax counts if full analysis exhausts its budget.
- Repeated reads keep a denied inspection visible. Changing a runtime path pauses REA across profiles until verified. The permission prompt identifies the requested file and analysis.

## v6.11.0 — 2026-12-28

- The terminal tab bar shows a separate count on each side. Click either count to move to the nearest hidden tab there.
- Open `/mcps` for MCP status or right-click MCP servers for `/mcp-settings`. Active servers appear first. Share one server with a harness or import more. Start a prompt with `@github` to use GitHub for that request, even outside a Git checkout.
- Git Auto and the GitHub MCP server work independently. Turning Auto off leaves manual actions available. Opening an ordinary folder no longer triggers automatic Git commands. Auto stops when no reviewed repositories remain.

## v6.10.0 — 2026-12-28

- Open Usage history and choose Split by (D) to group by workspace, session, provider, harness, model, machine, agent role or token type. Choose Total for a single series. Filters and multi-selection still narrow the records.
- Choose Interval (I) to show hours, local days, weeks or months. Auto fits the selected period. Narrow terminals can page through long charts with the arrows.
- Compare main-agent and subagent use, see cache reads and writes separately, and inspect daily groups in Year. Shared quota graphs keep the original account readings and label estimated shares and unallocated usage.

## v6.9.1 — 2026-12-28

- Validate Codex transcript paths before reading usage, including worker records. An invalid path now leaves a partial count without blocking valid records.
- Show the saved draft as soon as the session opens. Keep new edits and clears through slow or failed reconnects. Unopened Codex tabs defer their spend scans.
- Load speech engines on demand and check optional Python and GPU support asynchronously. Restoring a chat no longer warms up both speech engines.
- Native Linux and macOS terminal launchers restart once after a segmentation fault, bus error or abort. They restore the terminal and working directory without resending the original prompt.

## v6.9.0 — 2026-12-28

- Click Auto during an active turn to see the review immediately. Wait for idle now defaults to off. You can still turn it on in /git-settings.
- Commit locally shares the open session’s settings across the box. One window watches the approved repositories, and local Auto resumes when the box reopens. Push and Release remain limited to the window where you approve them.
- Local Auto needs no remote or build. On the change schedule, it commits files edited after review and leaves untouched pending files alone. A staged change, lock or active edit in one repository no longer blocks another repository. If the files change while the writer drafts a message, Auto checks them again.

## v6.8.0 — 2026-12-28

- Open Factory directly from the sidebar, the workflow map, /factory or clanker --factory. One hall brings together each project’s workers and work runs. Press F to choose a project or use [ and ] to switch.
- Factory automatically previews the latest local capture. Press G to browse up to 128 images. The scanner recognizes checks, verify and proof folders and can find an existing Clanker-Box when the main work directory is empty. Unmatched box images stay in Work captures.
- Click the destination above Push and Release to choose a named remote. Right-click Auto to choose local commits, pushes or releases on stable edits, new versions or a timer. Auto starts off and requires a review for this window.
- Git Auto can use a separate commit writer, initially GPT-6.2 Sol with low effort. Choose the model and effort independently or use a local summary without any model calls.

## v6.7.1 — 2026-12-28

- Selecting a session in Studio now walks you to the standing orchestrator at the center. Look for the gold LEAD badge. The E prompt names the robot or computer you can inspect.
- A subagent’s workstation shows that worker’s assignment and progress. Walking to a worker follows the same person through roster changes. The compact terminal and web views also label the two roles.
- Saved Codex workers stay under the session that launched them. Studio and Factory recover Claude’s worker assignments from local records when the saved chat contains only text.

## v6.7.0 — 2026-12-28

- **Game · Studio / Factory** opens the same local game engine. Studio shows the standing orchestrator, seated workers who are active or were active most recently, and the enabled Talk companion. Changing the view never starts a model turn.
- Select a session and choose **Factory** or press **H**. Every recorded subagent gets a desk. The newest sit nearest the entrance, with the orchestrator and main computer at the front center. Click a worker or computer to see that worker’s assignment, status and recorded details.
- Native workstations check the matching work folders every five seconds for up to eight recent test and showcase screenshots. They refresh changed images in place without capturing the desktop, prompting an agent or reading chat attachments.
- Added bounded retries for temporary launcher folder cleanup on Windows.

## v6.6.0 — 2026-12-28

- Ctrl+click **Remove** to discard a waiting prompt immediately. An ordinary click still asks for confirmation.
- **Push** and **Release** sit beside **Break**. Review repository targets and build steps before running local Git actions. The release option adds a version tag. Neither action asks a language model to do the work.
- Built-in tools and server labels now display Clanker-Code, including older activity. The Grok shortcut stays at the end of expanded Tips.
- Load the tool server on first use to reduce the time before the terminal accepts input.

## v6.5.1 — 2026-12-27

- Restored the large, two-tone **ClankerCode** wordmark above the prompt. Terminal and browser use the same shaded block lettering. The logo fits around sidebars and keeps Tips at the bottom.

## v6.5.0 — 2026-12-27

- **Usage history** now has a rolling **3d** range. **Back to graph** or **Y** returns from the yearly calendar to your previous graph.
- Choose **Stacked** to see activity over time or **Compare** to rank period totals. Split by workspace or session, then select the boxes and conversations to include. Colors and labels identify Clanker-Code and each named box. Quota stays an account reading, with estimated workspace shares.
- **Edit** and **Remove** on waiting prompts go straight to the editor and confirmation. **⚙ Options** lists the other actions, including moving, scheduling and merging. The numbered queue mode is now called **Organized**.

## v6.4.0 — 2026-12-27

- Open **Talk** with `/talk` for a small 3D companion on Linux. Click to replay a spoken reply and right-click for voice and agent settings. The avatar follows playback, pauses and seeks. The current agent and Haiku options are opt-in and explain their token use. Use `/speak` to dictate.
- Explore project rooms with `/game`. Right-click to walk. Left-click a named robot for recorded updates or a workstation for screenshots and messages. The same companion walks with you. Browsing stays local and sends no model requests.
- The studio requests space to the left of the terminal and Talk uses the upper right when the desktop allows placement. Keyboard navigation, reduced motion and compact views remain available.
- Home shows the ClankerCode wordmark and a clickable Tips row at the bottom. Expand it for `/setup-tools` and `/preset` (also `/present`). Supported controls display help after nine seconds of stationary hover. Voice cues, shown as Tone on narrow screens, replaces the FX label.

## v6.3.0 — 2026-12-27

- `/game` opens Session studio in a separate Linux window. The C++23 game uses Vulkan 1.1, with a walkable office, animated workers, a companion and collectible energy cells. New rounds start with R. Use WASD to move, E to inspect, F to find a session and P for pause and motion settings.
- Explore live or saved tasks, recent messages and related work without submitting prompts. The game receives bounded summaries over private pipes. Closing it leaves the chat running.
- `clanker --game` opens saved sessions without starting an agent. `clanker-game` opens a standalone practice floor. The native game is included in Linux x64 and arm64 releases and needs SDL2, Vulkan, FreeType, Fontconfig and a display.
- `/game-compact` keeps the inline game or terminal grid. Browser studios use clearer status text and larger touch controls. On narrow screens the location label sits below the map.

## v6.2.0 — 2026-12-27

- Explore sessions in the experimental Game view above Workflow map. Open `/game` in the browser to walk between studios, find sessions and inspect worker desks, messages and related work. The terminal has a compact room grid. Browsing uses no model tokens.
- Open Usage history below the map for a daily calendar with a year picker. The quota view estimates contributions from the main app and named boxes, with a separate unallocated balance.
- Drag files into chat on the Linux desktop, browser and phone. Files keep their original draft during conversion. The composer waits for pending attachments before sending.
- Speak handles dictation. Read saves spoken answers for replay. Right-click Speaker or enter `/speaker` for characters, personality, voice and playback settings. The companion occupies one configured agent slot. Local excerpts work offline and AI summaries are opt-in.
- `/cleanvoice` reviews local recordings and spoken answers. Monthly cleanup runs on or after the 6th by default and keeps the current month. Change the day or disable it under Voice retention.
- Polish OpenUtau speech now handles consonant clusters, stress and final devoicing. The local Polish eSpeak option improves pronunciation and pacing.
- Review temporary work in one folder with `/cleanprojekt` or across the current workspace with `/cleanprojekts`. Optional AI review proposes rows. A local confirmation and a fresh file check precede a move to Trash.

## v6.1.0 — 2026-12-27

- Run `clanker` for the terminal, `clanker-app` for the desktop, `clanker-web` for the browser, `clanker-connect` to pair and `clanker-box` for a workspace. The built-in picker opens with `/clanker`. Notifications, launchers, installers and guides use the new names.
- Search `/models` with provider names, model IDs or aliases in any word order. Ctrl+G opens groups, Alt+Left and Alt+Right jump between them, and Ctrl+E sets effort where supported. The picker keeps your selection through refreshes. The web composer adds Find.
- Fresh profiles start with optional prompts and automatic follow-ups off. Expand Tips or open `/preset` to apply Minimal, Coding or Investigation to one conversation or future ones. Existing settings stay in place until you change them.
- Edit or hide built-in setups and preferences. `/restore` brings hidden entries back with edits intact. `/restoreall` backs up local changes and restores the originals. Neither action contacts a model.
- Use `/openutau` to preview a phrase and create an editable project offline in English, Polish, Turkish, Japanese or Mandarin Chinese. Choose local samples or a compatible installed voicebank. Optional AI polish opens an editable draft with a token-cost warning.
- The Clanker-Box launcher, health check and file guard now agree on the private scratch directory after a box moves or changes name.

## v6.0.0 — 2026-12-27

- Agent Code is now Clanker-Code. Run ccode for the terminal, ccode-app for the desktop and ccode-box for Clanker-Box. The installers, graphics, release packages and repository links use the new names. Older user data and provider IDs remain supported.
- /prompts offers Merge selected and Merge all. Retry current turn lets you try a queued separate turn again when the active Codex turn supports steering. Pauses and uncertain delivery remain protected.
- /worker-profiles adds a planned role tree, custom names, setup, mode, model, effort, per-role concurrency and idle cards. Launch enforcement depends on the harness. Right-click a local workflow card for its available instructions and file details.
- /features and /shortcuts have search and expandable explanations. /hints toggles shortcut labels. Ctrl+X displays the second-key choices. Ctrl+Shift+1 through 9 focuses numbered tabs. The active title follows the mode color.
- /spend separates thinking and elapsed times, identifies estimated measurements and keeps unassigned historical time outside provider charges. Worker logging reads asynchronously.

## v5.87.0 — 2026-12-27

- Create, register and open named workspaces with /box. The folder supplies the name, and a persistent ID links the box to its history after a move. Desktop launchers and the local web app use the shared registry.
- /usage compares Acode, individual boxes and connected machines on one time axis. Switch between stacked bars and lines, or grouped bars on web and phone. Source filters work with cumulative totals.
- /sync pairs trusted computers over HTTPS on a LAN. Both sides exchange usage in resumable batches after approval. Copy display settings separately with a preview.
- Workflow Timeline shows main-agent and subagent activity over 10, 30, 60 or a custom number of minutes. Scrub the bottom slider, expand branches and inspect individual tasks.
- /preferences now includes an optional Language order card. Press Ctrl+E on a technical preference to edit a local copy. Public packages keep the style library and exclude private examples.

## v5.86.0 — 2026-12-27

- Session Token Costs now ends with Usage so far and Recorded models. The local inventory, waiting prompts and active instructions come first. Totals and pricing are unchanged.
- Choose Record at the right of the variant row in the terminal or local web app. Play, seek and edit the transcript in the draft, then send it as a normal prompt. Recordings stay local and remain playable when you reopen the conversation.
- Open photos and evidence images full screen. Press 1 for source detail, + or − to zoom, arrows to pan and 0 to fit. Compatible terminals use native graphics. Other terminals resample the selected area of the original.
- Ctrl+X H or /prompt-history searches text prompts in the current terminal session and appends the selection to the draft. The new key binding is prompt.history.search.
- /export-json saves a structured snapshot with voice durations. Markdown and JSON exports guard against incomplete startup history and preserve earlier files.
- A draft warning estimates whether the next message crosses a context or pricing threshold. The forecast includes expanded pastes and text attachments.
- Long replies reuse existing transcript rows as new content arrives. Local diagnostics rotate at about 4 MiB and retain up to three previous logs.

## v5.85.0 — 2026-12-27

- Manual pauses now hold new prompts and attachments until Resume. Sending a prompt leaves timed breaks in place and does not trigger automatic model selection while paused.
- Blue local file links now open the containing directory on left click and the file on right click in the terminal and local desktop chat. Dragging to select text leaves the file closed.
- The Cumulative option in usage history adds running token and API cost totals in the terminal, browser and phone. Press G to switch in the terminal. Quota percentages remain point-in-time readings.
- VideoCreator uses REA-Animation when installed and enabled by the setup. Explicit off takes priority. Open /continuity to inspect motion, lighting and identity through cuts, overlaps and reframing.
- New /blood and /bloodshot menus support trusted compiler checks, editable starter projects, silent rendering, media inspection, comparison and packaging. External tools are installed separately.
- Local reports now open at the first line with expanded evidence images and a full-size offline reader. Personal screenshots stay on the host.

## v5.84.0 — 2026-12-26

- VideoCreator now starts with an empty style selection, C++23/Vulkan, a six-second study at 24 fps and 1080p, 16 final samples, stronger visual tests and silent output. The ordinary workflow stays unchanged.
- Choose camera and action speed independently under /animation. Preview motion, depth and object IDs, or compare the full guide and finish after one compile. With REA-Animation enabled the selected inspection also runs on the finished study.
- Studio can compile an explicitly trusted source with the optional C++ motion-guide kit. C++ plans include shots.json. Use take-review to check timestamps, holds and frames around cuts and contacts, with side-by-side picture sheets. [VideoCreator walkthrough](https://github.com/Gyerchak/agent-code/blob/main/app/docs/creator.md#videocreator-rehearsal).

## v5.83.1 — 2026-12-26

- Closing a busy tab defaults to Cancel. /reopen and Ctrl+Shift+T remember up to 20 recently closed chats per folder across restarts and live updates.
- Waiting prompts save immediately, including while a new chat connects. A failed model switch keeps the queue on the original tab. Reopening a dormant tab checks for prompts already delivered.
- A failed or empty Codex replay keeps the original chat available for /restart. When a missing thread can be recovered, Agent Code carries its local history into a linked session before sending waiting prompts.

## v5.83.0 — 2026-12-26

- REA-Animation sits below REA. Click to toggle, or open /rea-animation to inspect a local clip, select breakdown, timing or probe, change the timeout or choose a Python runtime.
- The JuneYaooo/rea-video integration saves private HTML and VIDEO.md reports with a storyboard. Use /setup-tools for missing dependencies. Video inspection has its own switch and workspace tool.

## v5.82.0 — 2026-12-26

- Reopen a closed chat with /reopen or Ctrl+Shift+T even after a live update. Empty tabs start fresh. Closing a working tab asks for confirmation, and waiting prompts are saved while a reply runs.
- Drag numbered selections in /mix to reorder active instruction sections, preferences and skills. Ctrl+Up and Ctrl+Down move a selection. Modes, setups and communication lists support the same controls.
- When REA is on, Acode checks supported source and schema reads through the normal permission flow. External agents receive the requirement on each ordinary prompt. Manual inspection stays local in /rea.
- Web Research now checks video evidence against timestamps and distinguishes pictures, captions and audio. Studio reference accepts --start and --seconds for close inspection of a specific interval.

## v5.81.0 — 2026-12-26

- Web Research traces technical claims, numbers and fictional continuity to versioned documentation, original data and primary sources. Choose it in Agents → Skills or use the Research and sources preset.
- TopQuality checks relevant AGENTS.md settings against their purpose and the delivered result. Its local instructions command lists candidate guidance for selected paths without rewriting settings.
- Open /references to collect selected chat attachments, draft files and named assets before a task. Prepare private copies, visual sheets and one missing list. Studio plans can reuse a verified manifest with --from. [Guide and examples](https://github.com/Gyerchak/agent-code/blob/main/app/docs/research.md).

## v5.80.0 — 2026-12-26

- Creative mode and Video Creator now open 3D & animation with /animation or /3d. Choose Blender for editable models, GLB exports, lit stills, turntables and keyframed video. Preview, cancel and inspect local jobs from the terminal.
- The Linux C++23 and Vulkan workflow renders procedural motion and saves editable C++ and shader sources. Try the included Meridian and Exchange exercises or bring your own trusted Blender scene.
- Run /render-check to test CPU Cycles, H.264 encoding, shader tools and the Vulkan driver with real temporary renders. The setup picker separates missing tools from configuration issues.
- Studio can render from a plan or session direction. Still and model reviews now check the delivered asset. See the [render guide](https://github.com/Gyerchak/agent-code/blob/main/app/docs/creator.md#3d-models-and-animation) for commands, example frames and troubleshooting.

## v5.79.0 — 2026-12-26

- New chats show /setup-tools when the local scan finds missing components. Compare Install and Set up, select only what you need, and preview or copy the generated prompt. Run prompt is a separate action. The scan does not sign in to providers or install software.
- Voice, Creative mode, Studio, REA, companions and the machine inventory link to the picker. It accounts for local hardware and required dependencies, checks GPU Unlock status without changing firmware, and rescans before sending.
- Anti-slop sits beside Creative mode. Right-click for six filters, five presets, three sensitivity levels, draft and reply review, copyable edits and a log compactor. Manual checks run locally. Automatic review starts off. Optional guidance and agent tool calls use normal model context.
- Studio adds four skills for editing, smaller code changes, evidence and interface review. Its setup-tools, anti-slop and compact-log commands work with local inputs.

## v5.78.0 — 2026-12-26

- Send now picks one queued, held or scheduled prompt. Compatible text can steer a running Codex turn. Other messages go next on their own, with attachments intact.
- Usage history filters by provider, harness and model. Select the filter name to search, or cycle with P, H and L. X clears activity filters without changing the date range.
- Workflow maps now have Full screen, Fit all and zoom controls. Dense branches wrap into rows. Plan opens the current request’s ordered steps and progress without asking the model for another answer.
- Break and Resume sit at the bottom of Session controls below Auto-resume. Testing offers All categories, Always, Default, comparisons, reproducibility, boundaries and regression checks.
- Copying a selection preserves the draft and open editor. Cut, paste, undo and redo handle Unicode and replaced selections. Copying merged prompts keeps repeated attachment labels paired with their own paths.
- Excluded routes stay blocked. Provider warnings are local and use no additional model calls.

## v5.77.0 — 2026-12-26

- Creative mode sits below Styles. Right-click Video Creator to configure the camera, performance, output, sound and review. Ordinary workflows start blank. Visual production starts silent.
- Studio can inspect reference footage, diagnose differences between takes and check a workflow's delivery evidence. The library adds 77 styles, 231 reproducible vector studies, a rigged courier exercise and 234 measured suggestions. The [creative guide](app/docs/creator.md) explains the evidence and its limits.
- REA offers optional local reports on supported artifacts, JavaScript and API descriptions. See the [installation guide](app/docs/rea.md).
- Set worker profiles from the workflow map or Orchestrator. Use a preset, inherit the current mix or match each task locally. Auto-learn keeps its notes separate from built-in profiles.
- Ctrl+click two waiting prompts to merge them. Ctrl+click an arrow to move to the beginning or end. Org groups ready prompts into one numbered message.
- Session Token Costs .md is under Harness settings. It separates recorded usage and worker costs from estimates for instructions, pending notes, tools, drafts and the queue.
- Model discovery and routing exclude unsupported providers and their identified aliases. Typing /model keeps /models visible.

## v5.76.0 — 2026-12-26

- Session details and controls are now on the left. The workspace is on the right, with **Discord Bot** and **App companion** directly below **Remote connect**. The browser also puts session controls on the left and chats and connections on the right.
- Left-click **Sidebars** to open or close the left panel. Right-click it for the right panel. Use `/sidebars` to hide or restore the layout, or `/sidebar-layout` to choose a combined panel.
- **Thinking** now sits under **Session controls**. Its **Collapsed / Expanded** setting changes how summaries appear and leaves reasoning effort and token use unchanged.

## v5.75.0 — 2026-12-26

- Click a right-sidebar usage bar to graph the account quota, or open **History** or `/usage` to compare tokens and estimated API value across Acode and Acode-box. Choose a preset or enter custom local times, move between periods, and select any named session for detail.
- A shared local SQLite log keeps dated usage records and short session labels across restarts. The terminal, browser and phone read it without sending model prompts. Account percentages stay separate from per-session activity. Gaps in provider reports stay visible.

## v5.74.0 — 2026-12-26

- Open `/map` and click **Show all** or press **A** to see completed, failed and running work on the same map. **Active only** returns to the live view. Opening the map starts with active work.
- The terminal, browser and phone keep tasks under their recorded owners. Only live branches animate. Larger maps support Home, End and Page Up/Down in the terminal. The browser and phone load older task summaries on demand.

## v5.73.0 — 2026-12-26

- Pick **Acode** in `/models` or open `/acode` to chat and work directly with local Ollama models and connected APIs. No separate agent CLI is required. Chat, Plan and Build support streaming, model variants, follow-ups and local history.
- Click **Refresh** or press **Ctrl+R** to check model lists without sending an inference prompt. Favorites follow newer versions on the same connection. Local sizes and tags stay distinct, and open conversations keep their original model.
- **Connect** now accepts custom OpenAI Chat, Responses and Anthropic Messages endpoints. API key entry is masked. Open **Other harnesses** to keep using your existing agents and sign-ins.

## v5.72.1 — 2026-12-26

- The **Session compacted** divider stays where compaction finished, even in the middle of a reply. New output and queued follow-ups appear below it. Folding older steps keeps the divider visible.
- Terminal, web and phone views restore recorded compaction markers when you reopen a conversation. Replaying a marker sends no extra prompt.

## v5.72.0 — 2026-12-26

- Open **Subagents** or `/workers` to see the harness, model and reasoning variant between a worker’s name and activity. Search by any of those fields. Narrow windows adapt the layout and show the selected task when its description is clipped.
- Finished workers keep their tool and token counts without repeating model details. Linked sessions retain the original harness. The terminal, web and phone views use recorded settings, mark missing values as unknown and spend no model tokens to show the list.

## v5.71.0 — 2026-12-26

- Open Follow-ups (`/queue`) and switch **Send queued together** to **Yes** for one combined message or **No** for separate turns. The same choice is available beside Follow-ups, in phone settings and through the web dialog.
- The switch works locally, including during an active turn. Changing it sends no prompt and leaves held notes alone. Ready prompts keep their order and attachments. Messages that become due together follow the same setting, while native commands run separately.

## v5.70.0 — 2026-12-26

- GitHub Releases now builds native terminal, browser and remote launchers for Linux, macOS and Windows on x64 and ARM64. Each portable archive includes Node.js, the renderer and prebuilt clients. Install your chosen coding harness separately.
- Linux users can install a Debian or Ubuntu package, a Fedora RPM or an Arch package. The optional Linux desktop window uses GTK and VTE. Container images include OpenCode and work with Linux containers on all three platforms.
- Added platform installation commands, checksum verification and an optional per-user Claude SDK directory. Release builds run against the public export, check all 14 files and publish SHA256SUMS.

## v5.69.0 — 2026-12-26

- **Sidebars** now splits Workspace controls on the left and session activity on the right. Both panels have equal widths and scroll separately. Right-click the tab strip’s Sidebars button or use `/sidebar-layout` to combine them on either side. Use `/sidebars`, `/sidebar` or **Ctrl+X B** to toggle visibility.
- At 80–109 columns the default layout combines the panels. Below 80 columns a dismissible overlay keeps chat usable. Resizing preserves drafts.
- The Alacritty launcher adds one original sidebar width and keeps the configured height. A 100 × 30 window becomes 136 × 30. The native Linux desktop app widens its initial window and fixes repeated growth when reopening a saved window.

## v5.68.0 — 2026-12-26

- Open **Discord Bot** or **App companion** below Remote server, or use `/discord` and `/companion`. Both start off. The draggable panel displays each worker's model, reasoning choice, status and last inference time.
- Configure chat, voice, app actions and public reports independently. Pick a personality, edit reference datasets and choose disabled, per-server or cross-server memory for each participant. Set up a bot token privately with `npm run bot:setup`.
- Try the local practice board, connect a cooperative app or install the optional Minecraft bridge. Right-click shared sync to set one identity and configure each direction. Changes that expand sharing require review. Discord listening and speaking are separate choices.
- Added Discord and interactive bot workflows to Studio and a reusable Agent Code Discord skill for Codex.

## v5.67.0 — 2026-12-26

- Choose and edit working modes with **Tab** and saved setups with **Shift+Tab**. Keep changes temporary, reset with **Alt+R** and preview the profile or its estimated context locally. Optional FULLAUTO matches prompts against an allowed pool.
- **Prompt queue** supports editing, dragging, removal, local timers and grouped delivery. Confirmed native settings can wait until the end of the current turn. A refused permission change holds later prompts.
- Added ACP support for Mistral Vibe, Oh My Pi, Hermes and Antigravity. The model picker recognizes a genuine Codex Sol-Instant entry when advertised. Active work stays with its original harness.
- Added selective delegation, flexible worker choices, separate skill and tool selection, testing by category and a local human review window. Auto-learn and thinking display have sidebar controls.
- Added dictionaries, expression sets, multilingual chat styles, named voice presets and optional delivery cues. Images open at original resolution in the terminal's external viewer and from the web and phone transcript.

## v5.66.0 — 2026-12-26

- Studio now keeps named characters, places and source media in private **own-** libraries. Use `npm run workspace` for direct access to projects and assets from a source checkout. Each box has its own library.
- Combine clips and sound, transfer a recorded performance to a Blender rig and refine a surface in a separate scene. The capture report identifies frames that need manual attention.
- Added a terrain workflow with a printable map, detail view, elevation profile and GIS layers.

## v5.65.1 — 2026-12-26

- Updated the bundled Claude Agent SDK to 0.3.358, the Model Context Protocol SDK to 1.32.3 and Solid to 1.9.21. Existing CLI installations and login profiles stay in place.

## v5.65.0 — 2026-12-20

- Added **ALWAYS** and **Always no matter what** under `/preferences` → **Preference strength** and in the sidebar’s right-click menu. Both apply every relevant preference. **ALWAYS** explains necessary fallbacks. **Always no matter what** asks before skipping or substituting.
- Studio accepts both levels in session directions without `--apply`. Existing selections, pause settings and the default **Be aware** level stay unchanged.

## v5.64.0 — 2026-12-20

- Each of the 390 creative styles now has a framing exercise, a single pose, a suggested color key, a motion direction and a specific correction. A reference notebook distinguishes observed details from interpretations.
- Use Studio `study` to rehearse one style. Visual plans separate the still prompt from the motion and generate an exposure sheet. Use `--pose` and `--adapt` to carry the visual treatment into your own scene.
- Studio `compare --motion` adds synchronized private video previews, slow playback, a shared scrubber and blind notes. The report checks consecutive frames, holds, camera movement, contrast and the distribution of fine detail.

## v5.63.2 — 2026-12-20

- The live workflow map shows the model and reasoning variant for the main session and each subagent, including nested workers. Task cards keep their compact layout.
- History keeps each worker’s own reported settings. Select a worker in the terminal or open History on the web or phone for longer names. Missing settings are marked Unknown.

## v5.63.1 — 2026-12-20

- Added two first-session prompts for setting up useful tools or refreshing the local inventory without downloads. The second asks before any upgrades.
- The singing example now works with a temporary synthetic voice bank. Narration guidance uses the languages and voices available on the current computer.

## v5.63.0 — 2026-12-20

- Added **Studio workflows** in Preferences, the sidebar and the paired phone client. Open `/studio` to browse 19 workflows, inspect local requirements and select methods per session. **Ctrl+T** on a technical preference shows related workflows.
- Added local tools for style studies, MIDI and stem exports, the FL Studio Piano roll, native audio effects, OpenUtau, narration and person replacement with selected media. The tools also cover documents, data, local model discovery, web checks and software projects.
- Added picture, music, voice and review guidance to style previews. The three newest game styles include framing and detail adjustments from visual studies. Projects keep their own brief, editable sources and review files.
- New boxes include a tools folder for private recipes and a shared launcher. Selecting a workflow never installs extensions or runs a production job. Optional external applications, models and plug-ins are separate.

## v5.62.0 — 2026-12-20

- Added Metin2 and Margonem to Role-playing games and Terraria to Sandbox games in `/styles`. Each preset includes a camera setup, an original scene and a visual check. Existing selections stay unchanged.

## v5.61.1 — 2026-12-20

- Codex windows and boxes sharing a login now measure usage together before calculating the rate per percentage point. Main and nested worker usage, including archived workers, contributes to the estimate. Separate windows reading one store count its confirmed work once.
- Preserved spending from workers that report a lagging integer percentage. Short-lived stream estimates retire when that thread reports usage. Provider corrections and reset windows remain separate from estimates.
- Search for **estimate** in `/harness` to see the Codex provider reading and the split between main and subagent tokens. Session-specific costs remain separate.
- Claude windows deduplicate repeated requests, share login-specific rates and exclude post-reading spend from calibration.

## v5.61.0 — 2026-12-20

- Added `acode --doctor` to check Node.js, npm, the build and harness commands without opening a chat. Source checkouts can use `npm run setup` and `npm run doctor`.
- Installers check for Node.js 26.4+, verify a staged build, recognize existing commands and reuse installed browsers. Set `ACODE_HARNESS` to install missing commands for a single chosen agent.
- Updated the first-session walkthrough, troubleshooting and upgrade instructions.

## v5.60.1 — 2026-12-20

- Shortened startup by loading OpenTUI function bindings on demand. Launchers check for changes to web, phone and build files alongside the terminal sources.
- Fixed file completion and paste editing after wide or combining characters. Editing a recalled prompt keeps the changes. Scrolling into earlier messages keeps the same reading position while new replies arrive.
- Reduced repeated work on long tool histories, browser and phone chat updates, screen mirroring and idle tabs. Remote cursors now update even when the text stays the same.
- Phone settings open the selected tab’s harness settings and controls in the full web client. Updated draft handling and dialog filtering across both layouts.

## v5.60.0 — 2026-12-20

- Added Harness settings below Access, on right-click of Access and at `/harness-settings`. The current harness can expose live choices alongside dedicated model, speed, mode and access controls.
- Added per-provider Claude SDK controls and an Agent Code override for Codex response verbosity. New defaults keep the previous behavior.
- Added a searchable native Codex skill manager at `/skills` with file-scoped enable and disable confirmation, details, refresh and draft insertion in the terminal and browser.

## v5.59.0 — 2026-12-20

- Refined 126 non-creative profile entries. Combined selections keep their order and use one preference-strength explanation. Added five optional entries for delivery, local models, performance, interaction and reproducibility.
- Added a working profile preview in `/preferences` and a searchable `/toolkit` for the current model, access settings and optional personal inventory. Only the summary's short opening paragraph and index path enter tool guidance.
- Shortened tool and memory guidance and clarified how delegated work should be checked. Existing selections, access settings and model choices are unchanged.

## v5.58.0 — 2026-12-20

- Added `/direction` to preview the current creative preferences and the order in which they apply.
- Workflows marked `production: video` now pass selected styles and their strength to local tools through a private file per conversation. Pausing preferences clears the entries when the profile is assembled again.
- Creative guidance now connects a requested visual treatment to framing, materials, lighting and performance.

## v5.57.0 — 2026-12-20

- Added 96 creative styles for games and Middle-earth adaptations. The 387 presets include separate Heroes III and V factions, labeled Horn of the Abyss fan towns and ten Fallout treatments.
- Search `/styles` by game title, faction or shorthand such as `HoMM5 Haven`, `GTA 6` and `TF2`. Existing selections stay unchanged.

## v5.56.0 — 2026-12-20

- Browse 291 creative styles across 26 categories in `/styles`. Search series, eras, techniques and regions. Ctrl+S selects just one style. Enter still builds an ordered mix. Ctrl+O previews a style without losing your search or cursor.
- Named Codex conversations remain available before the first prompt and keep their chosen title across updates.

## v5.55.0 — 2026-12-20

- Added seven optional CreativieStyle preferences for creative thinking, writing, design and video. Open `/styles`, `/preferences` or `/mix`. The first selection leads. Styles follow preference strength, pause and session scope. Preview individual styles or compare examples without sending a message.
- Profile previews now open in the browser. Closing a provider pipe during startup no longer disables web dialogs. Switching engines before the first prompt keeps a customized profile.

## v5.54.3 — 2026-12-20

- Usage meters show the local reset date and time directly below each sidebar bar, including during the last hour. The terminal footer shows the deadline when there is room, then falls back to a countdown or the percentage alone.

## v5.54.2 — 2026-12-20

- Saved chats reopen faster. The app builds the main and worker histories before displaying them, skips unrelated archives and shares startup work. Simultaneous launches coordinate without a fixed delay.
- Text updates, tool lists and large shell output do less work per frame. Up and Down follow wrapped lines, and incoming messages keep your reading position while you scroll through history. Active indicators share timers.
- Fixed `acode --version`. Help and version can run without opening a session.

## v5.54.1 — 2026-12-20

- Codex now follows weekly and five-hour windows by duration, even when either is the only meter. Windows and boxes follow a changed deadline together. Expired readings show a dash until Codex confirms fresh usage. The sidebar, browser and phone distinguish estimates from provider readings and flag observed window changes.

## v5.54.0 — 2026-12-19

- Workflow map now opens an animated tree of active agents and tasks. Inspect a node, follow branches with the arrow keys or pan and zoom on the web and phone. Completed calls remain available in History.

## v5.53.1 — 2026-12-19

- Cursor movement skips unrelated task and window scans. Scrolling up loads smaller pages and keeps the reading position. The browser reuses click handlers while responses stream.

## v5.53.0 — 2026-12-19

- Click **Map** beside Tasks or **Workflow map** in the sidebar. The process map shows live and recent tools and commands under the main session or the worker that ran them. Open a row to inspect its output. Use `/map` or `/workflow` on desktop, web and phone.
- The Codex sidebar now reports **tokens since last limit hit** separately for the rolling and weekly windows. Each count starts at a confirmed hit. A dash means no hit has been recorded.

## v5.52.0 — 2026-12-19

- **Follow-ups** above Auto-resume shows how Codex handles the next message. Queue is the default. Left-click to switch between Queue and Steer on supported adapters. Right-click or use `/queue` for all modes, including Hold.
- Windows sharing settings now follow the same delivery choice. Choosing Queue releases confirmed held notes on the selected tab. When the adapter declines mid-turn input, Agent Code queues the message in order. A lost acknowledgement stays marked uncertain.
- Recover unsent queued messages when a Codex adapter disconnects. The interrupted turn is never automatically repeated by this recovery.
- Tasks now includes tool calls from the main conversation and its workers. Search the full history or open older results in batches. Worker launches and terminal polling do not inflate the task count.

## v5.51.0 — 2026-12-19

- Open **Workflow** in the sidebar or type `/workflow` to see worker relationships, overlapping activity and peak concurrency. The monitor uses local events and sends no model prompts.
- Count foreground commands, background shells and commands inside workers. Opening a task shows available output. Polling a terminal does not count as another launch.
- Compare main and subagent tokens, API value and thinking time for the whole conversation and the active provider. Expand the session total for the full provider list.
- Codex queues one turn per follow-up by default. Choose Hold, Steer or Queue in `/queue`. You can explicitly release previously held notes. Unconfirmed injections stay local.
- The web and installable phone interfaces share the workflow and usage views, queue controls and task details. Remote QR codes open the phone sign-in page.
- The installers build before switching versions and now install `acode-connect` alongside the terminal and browser commands.

## v5.50.0 — 2026-12-19

- Click Subagents, Tasks or All below the prompt to browse work. Click the down arrow or press Down on an empty prompt to open a worker. Task rows open their available output. The same controls work across harnesses.
- Keep the sidebar schedule state visible on hover and show actions that fit the available space.
- Improve still images and video in text terminals with four samples per cell. Use native Kitty or Sixel graphics for stills when supported. Add image zoom, pan and open-original controls.
- Share confirmed usage readings between windows and boxes on the same login and reset window, including fractional updates and downward corrections. Show up to two decimals and mark local estimates with ~.

## v5.49.1 — 2026-12-19

- Subagents and Tasks now sit beside the usage limits below the prompt, in the terminal and on the web. Click either count to open its list. Narrow windows put the counts and limits on their own line so the cost and context stay visible.

## v5.49.0 — 2026-12-19

- Click to expand or collapse commands, file changes, other tools, Codex progress updates and thinking in terminal, web and phone chats. Low detail groups successful tools and leaves summaries separately accessible.
- Show a provider's reasoning summary when available. When Codex reports only reasoning usage, show an expandable count from the local turn record. These tokens are already part of output usage.
- Filter earlier releases of the same model family from /models and Orchestrator, including versions reintroduced by gateway catalogs, favorites and recent choices. Keep saved conversations and historical pricing intact.

## v5.48.0 — 2026-12-19

- Start and restore Codex, DeepSeek Harness and OpenCode without Claude Code or its SDK. Only the chosen adapter starts until you request the model list. Local Claude transcripts stay readable without the SDK.
- Match permission choices, login, plan details and compaction controls to the active harness. Native conversations skip Claude plan polling, automatic Haiku routing and Haiku voice summaries.
- Start new boxes with shared AGENTS.md instructions. Prepare Claude files on first use and preserve existing box settings. Import Claude Code and OpenCode MCP servers separately from /connect.

## v5.47.1 — 2026-12-19

- Keep saved drafts while a slow harness reconnects. Ignore the empty prompt event during startup and prevent delayed saves from overwriting a different conversation.

## v5.47.0 — 2026-12-19

- Click the footer context count or open /context-limit to choose a model default or a session override. Codex uses the full supported window by default, Claude follows Small sessions, and other ACP harnesses offer optional warnings.
- Open /spend for cumulative tokens and API value across linked sessions, with a breakdown by provider, model and subagent usage. The sidebar shows session totals. The footer keeps live context and current-provider value. Estimates use local records and mark missing data.
- Split running and total counts for subagents and background tasks above the prompt in the terminal and browser.
- Choose how Codex handles mid-turn messages in /queue. Hold keeps notes local until your next idle send. Steer can use tokens and never falls back to a new turn. Automatic next-turn delivery remains the default for new installs.
- Keep the unsent draft and held messages when a harness replaces an unavailable thread.

## v5.46.0 — 2026-12-19

- Show estimated Codex API value in the terminal and web app. Click the sidebar amount or open /harness for input, cache, output and worker totals. Estimates use standard API prices and include nested workers.
- Open the running count above the prompt, /tasks, the Work sidebar or the web task list to check worker status and activity. Match Codex live and saved worker IDs to avoid duplicates after a restart.
- Keep the terminal open when an unrelated harness closes its pipe during model discovery.

## v5.45.0 — 2026-12-19

- Show the latest listed version of each Codex model family in /models, the web picker and Orchestrator. Keep saved conversations and their original model IDs. Count only available models in the worker selection.
- Request the largest context window advertised for the chosen Codex model. Show the maximum and estimated usable capacity separately. Live readings replace estimates, including after a session resumes.
- Keep DeepSeek prompts in order when the previous turn is still finishing. Retry only an explicit busy refusal for up to one minute. Preserve queued messages through reconnects and respect pause and stop.

## v5.44.1 — 2026-12-19

- Dock the session sidebar automatically from 80 columns, including a 100×30 terminal. The sidebar grows with the window and reaches full width at 120 columns.
- Fit the prompt, file tree, command previews and usage bars to the available space. Compact the header and footer in short windows and allow scrolling to the controls below 24 rows.

## v5.44.0 — 2026-12-19

- Choose OpenAI models in Orchestrator settings. The Codex worker picker is also available from other tabs when Codex is installed. Each native harness keeps its own model selection, exclusions and task routes.
- Show the eligible worker models in /harness. Apply native routing requests on the next ordinary message without restarting a Codex, DeepSeek or opencode tab. Native tools decide which options they support.
- Stream Codex plan drafts into the transcript, show checklists on the web and keep queued native commands separate. Restore the working profile and open notes on the next message after native compaction.

## v5.43.0 — 2026-12-19

- Follow live Codex command output, tool progress, exit codes and worker activity in Agent Code and boxes. Other ACP harnesses share the same display when they send these events.
- Keep active steps and errors visible even at low transcript detail. The terminal, web and phone views respect the Thinking blocks switch for provider summaries.
- Count live summary time for both the main chat and background workers. Reopening a conversation restores the recorded totals without counting replayed events again.

## v5.42.0 — 2026-12-19

- Schedule recurring stops, resumes and overnight breaks by weekday. Left-click switches to toggle them and right-click for options.
- Show local Codex usage estimates to 0.01%, smooth the context counter and share aggregate meter readings across boxes. Confirmed Codex limits can trigger scheduled stops.
- Separate Codex permission presets from Plan mode and Agent Code access settings. Show native worker activity, saved Codex children and child failures in Tasks.

## v5.41.0 — 2026-12-19

- Click Preferences in the sidebar to pause or resume the selected entries. Right-click for five strength levels. The default treats entries as background information.
- Edit the selection with `/preferences` or change the default in `/mix`. Bundled preference files describe the user's tastes. One setting governs their strength across harnesses and generated Markdown.
- Pause memory for one conversation without losing its open notes. The terminal and web controls share both switches.

## v5.40.0 — 2026-12-19

- Share one Markdown library across models in each project. Preserve the original notes during import and keep every box separate.
- Use Ctrl+O in /memories to toggle notes for this conversation. Open notes follow model changes, resumes and compaction. Forks inherit their own copy of the selection.
- Use Ctrl+O in /sessions or Shift+click in web history to continue a saved chat with the current model. Agent Code keeps a local replay format and reads older DeepSeek, Codex and opencode records when needed.

## v5.39.1 — 2026-12-19

- Ctrl+A selects the entire terminal prompt, including multiline drafts. Ctrl+C copies selected text and keeps the draft intact. Ctrl+Shift+A still copies the whole chat.

## v5.39.0 — 2026-12-19

- Follow Codex weekly and rolling limits between whole percentage readings. Estimates use local token counts from this installation or box, including child threads, and show a ~ prefix. The sidebar shows tokens while the estimate is learning. Meter updates use no model calls.
- Refresh active Codex usage about every 250 ms and Claude transcript usage about every 350 ms. The web app follows the selected tab twice a second during work. Provider polling stays at its existing rate.
- Keep Codex in charge of its context window. Send /compact separately from queued chat and instructions, track native progress and restore open memories once on completion. Claude Code checks its small-session threshold after successful turns and skips paused sessions and background work.

## v5.38.0 — 2026-12-19

- Pick up completed local builds in each idle window. The engine can replace itself on supported systems while keeping the terminal, the window's tabs and their order. Startup prompts run only once.
- Use /live for update status and Settings → Live updates to opt out. Active turns, background tasks, drafts, open dialogs and connected remote devices defer the engine change.
- Apply web styles immediately and refresh changed web code when the page is idle and free of drafts. The browser reconnects to the same local server address.
- Build after a successful /update. Watch terminal and browser source files with npm run dev.

## v5.37.0 — 2026-12-19

- Add a native C++23 Linux desktop window with three appearance profiles, independent box preferences and full terminal access. Open it with `acode-app` or the box launcher's `app` action.
- Add a C++23 startup path, a background transcript reader for plan meters, cost history and effort statistics, and an index for rolling spend. The existing JavaScript UI, SDKs and portable fallback remain available.
- Redesign the JavaScript web client with a centered composer, light and dark themes, harness search, quick commands and keyboard navigation. Keep the terminal view for custom dialogs.
- Keep web drafts and attachments separate by tab, recover failed sends and refresh during continuous streaming. Display Go usage on Go tabs.
- Handle truncated transcripts, partial writes and older session cost snapshots.

## v5.36.1 — 2026-12-19

- Use the current OpenCode endpoints for models, Go meters, chat and subagents. Existing Zen and Go URLs and cached model lists keep working without editing settings.
- Show public chat models if OpenCode rejects a key. Keep key and Go access errors visible in `/connect`.
- Stop sending a trial prompt to identify the protocol for OpenCode Console models.

## v5.36.0 — 2026-12-19

- Inspect the active tab with `/harness` or `/codex`. Copy details, inspect memory location and read Codex thread and child token counts locally.
- See Codex quota updates and native subagent activity. Use `/fast` and whole-session `/fork` when the adapter supports them.
- Use Agent Code memory and planning tools with Codex, DeepSeek Harness and opencode. Codex models share project memory by default. Boxes use their own memory folder. Sharing configured external MCP servers with Codex or opencode is opt-in.
- Keep session settings and the correct harness on resume. Report rejected model changes and refresh model choices from the active harness.
- List OpenAI and Codex first, followed by Anthropic, opencode, other providers and local Ollama. Hide older Claude versions and hidden or deprecated models while preserving saved conversations.
- Show Fable fallback and return controls only in direct Claude tabs on Max or Ultra.
- Distinguish cached model availability from successful authentication in `/connect`. Handle terminal disconnects during shutdown.
