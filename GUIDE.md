# Clanker-Code guide

[Install](README.md#install) · [First prompt](README.md#first-prompt) · [Commands](#use) · [Remote access](#on-your-phone) · [Source build](#build-from-source)

## Session controls

- [Set up local tools](app/docs/local-tools.md) with **/setup-tools**. Review the missing-only prompt or copy it locally before sending.
- [Anti-slop](app/docs/quality.md) sits near Creative mode. Right-click to choose filters or open **/anti-slop**.

- [Discord Bot and Companion](app/docs/bots.md) · local practice, four independent model roles, optional speech and two-way app sync. Both services start off.
- [Modes and saved setups](app/docs/workspace.md) · Tab and Shift+Tab, custom profiles, local context estimates and scheduled prompts.
- [Additional agents](app/docs/harnesses.md) · Mistral Vibe, Oh My Pi, Hermes and Antigravity. Install an agent separately and use `/login` to configure it.
- [AiTrash](app/docs/workspace.md#aitrash) · choose the bin beside Usage history or enter `/memoryclean old rotated logs`. Confirm the scan, review each path, then confirm **Move to Trash**. **Use local rules** runs offline.
- [Testing and human review](app/docs/testing.md) · choose checks by category and collect answers in a local window.
- [Communication](app/docs/communication.md) and [voice presets](app/docs/voice.md) · dictionaries, answer languages, dictation and playback.
- [Studio tools](app/tools/README.md) · private media, Blender motion transfer and terrain maps.

## Binary releases

[Download a release](https://github.com/Gyerchak/Clanker-Code/releases/latest) or follow the [platform commands](README.md#install). Match the operating system and CPU, then verify the archive with `SHA256SUMS`. These are portable folders with native executables, Node, OpenTUI, themes and the prebuilt terminal and web clients. The Linux packages also include the GTK desktop client. Optional media, speech and bot tools have their own requirements. The OS or a browser may warn that a binary is unsigned.

- Run `clanker --version` and `clanker --doctor`. Clanker-Code is built in. Use `/clanker` to pick a connected model or `/login` to sign in to a separate harness. Provider CLIs may have their own runtime requirements. The container includes OpenCode.
- Upgrade by repeating the platform installation with a newer release. A package manager tracks local packages, but no repository is added. Reinstall optional integrations if needed. The Git-based `/update` command is for source checkouts.
- Remove Linux packages with `sudo pacman -R clanker-code`, `sudo apt remove clanker-code` or `sudo dnf remove clanker-code`. Remove portable builds by deleting their version folder and corresponding PATH entry or link. Settings and conversations are separate.
- On Linux, install `libgtk-3-0` and `libvte-2.91-0` on Debian/Ubuntu, `gtk3` and `vte291` on Fedora, or `gtk3` and `vte3` on Arch to use `clanker-app`.

### Optional Claude SDK

Binary releases keep the Claude Agent SDK separate. With Node and npm installed, add it to your account when using Claude. The source installers already include it when available.

**Linux and macOS**

```sh
npm install -g @anthropic-ai/claude-code
npm install --prefix "${XDG_DATA_HOME:-$HOME/.local/share}/clanker-code/claude-sdk" @anthropic-ai/claude-agent-sdk@0.3.358
claude auth login
```

**Windows PowerShell**

```powershell
npm install -g @anthropic-ai/claude-code
npm install --prefix "$HOME\.local\share\clanker-code\claude-sdk" @anthropic-ai/claude-agent-sdk@0.3.358
claude auth login
```

To remove the optional SDK, remove the `claude-sdk` directory created above. Keep the rest of the data directory intact.

## Installation options

Start with the [quick install](README.md#install). Installers use your current user account and build in a temporary directory before replacing the application. They leave existing settings and login data in place. You can run setup again after updating Node or adding a browser.

| Variable | Default | What it controls |
| --- | --- | --- |
| `CLANKER_HARNESS` | `none` | `codex`, `claude`, `opencode` or `dsh` installs missing global npm commands for that one agent. Sign-in remains separate. |
| `CLANKER_BROWSER` | `auto` | Detect an installed Chromium-based browser or Firefox. Choose `chromium`, `firefox` or `none` to skip the shortcut. No browser is installed. |
| `CLANKER_HOME` | `~/.local/share/clanker` or `%LOCALAPPDATA%\clanker` | Parent of the installer-managed `app` folder. Choose a dedicated directory. |
| `CLANKER_BIN` | `~/.local/bin` | Command directory on Linux and macOS. Windows uses `%CLANKER_HOME%\bin`. |

For a terminal-only install with OpenCode from an extracted ZIP on Linux or macOS, run this from the extracted folder.

```sh
CLANKER_BROWSER=none CLANKER_HARNESS=opencode sh install.sh
```

On Windows use PowerShell in the extracted folder. These settings last for the current shell.

```powershell
$env:CLANKER_BROWSER = "none"
$env:CLANKER_HARNESS = "opencode"
.\install.cmd /quiet
```

### Set up tools for this computer

Once you can chat, [choose a first prompt](README.md#first-prompt). The first adds useful tools for your workflows. The second refreshes the inventory without downloads and asks whether you want any upgrades. For an existing workstation, start with the second.

Run the inventory from the host. On Windows, `~` means your user home directory. The inventory lives under `clanker-code/agents/tools-inventory/` inside `XDG_CONFIG_HOME` or the default `~/.config` on all three platforms. The installer’s `CLANKER_HOME` contains the program itself. A box can use its own inventory if it has separate settings and a local inventory folder.

Open `/toolkit` and search for a tool you know is installed. If the report is missing, check that `index.md` exists and `summary.md` starts with a single short paragraph, followed by a blank line. Keep the summary under 8 KiB and its first paragraph under 420 characters. Keep `index.md` under 512 KiB and optional `notes.md` under 64 KiB.

### Verify and recover

Run `clanker --version` and `clanker --doctor`. The latter checks local files and commands without opening a session, contacting a provider or testing a login. You need one working harness. An unused harness can be missing. If Codex is incomplete, follow the suggested command for its missing component.

- **Command missing:** use the exact launcher path printed by setup. On Linux and macOS, add `export PATH="$HOME/.local/bin:$PATH"` to your shell profile for the default location. On Windows, reopen your terminal.
- **Old Node version:** use Node.js 26.4 or newer. Compare `node -v` in the same terminal you use to launch Clanker-Code. On Linux and macOS, `CLANKER_NODE` can point to an absolute Node executable.
- **npm permission error:** use a writable user npm prefix or a Node version manager. You can install Clanker-Code without adding any global agent packages.
- **Conflicting command or folder:** keep your existing copy and choose a different installation directory and command directory. On Windows, change only `CLANKER_HOME`.
- **Update:** rerun the installer for an installed copy. For a Git checkout, fast-forward the checkout and run `npm run setup` inside `app/`. Use `/live` to check an open window’s update status.
- **Remove:** close Clanker-Code, remove its installer-created commands and shortcuts, then remove the installer-managed `app` directory. Keep the [settings, state and conversation folders](#files) if you plan to reinstall. Harnesses installed separately remain available.

## Game and session tools

Open [Session studio](app/docs/workspace.md#session-studio) with `/game` on a Linux desktop, or use `/factory` for a hall with the project’s current and past workers. **F** searches and **H** switches views. Click the lead or project computer to walk over and open the PC. In Factory, **G** opens the gallery when media is available.

Use **Left/Right** to browse media, **Up/Down** to follow messages and **Enter** to zoom. **Space** stops or replays a clip. Scroll the wheel over a PDF to turn pages or over a model to rotate it. See [Local media](app/docs/workspace.md#local-media) for formats and playback tools. Run `clanker --game` or `clanker --factory` to browse saved work without launching an agent.

## Starting small

Fresh profiles start with automatic follow-ups and optional prompt guidance off. Click **Use recommended settings** above **Tips** or enter `/prebuild` (also `/preset` or `/present`). Apply **Coding · Recommended**, VideoCreator, GameDev, Minimal or Investigation to one conversation or future chats. Home keeps `/box` and `/setup-tools` visible above **Tips**.

**Reset options** clears a conversation's working profile or restores starter defaults. **Factory reset** applies to the current user or the active box. Both save a backup first. A shared box switches to private settings and restarts. To recover hidden built-ins, use `/restore`. To back up edits and restore the originals, use `/restoreall`. See [Profiles and resets](app/docs/workspace.md#choose-a-starting-profile).

In `/models`, combine provider and model terms in any order. Use **Ctrl+G** to choose a group, **Alt+Left** or **Alt+Right** to switch groups, **Ctrl+E** for effort and **Ctrl+R** to refresh. The web composer has a **Find** dialog.

Use [`/openutau`](app/docs/voice.md#offline-openutau-studio) for a local speech preview and an editable phrase project. Optional AI polish opens an editable draft and costs model tokens if you send it.

## Upgrading from Agent Code

Use `CLANKER_*` for new environment overrides. Existing `ACODE_*` and `CCODE_*` names still work. Model and MCP identifiers in saved sessions remain compatible. You can leave your existing profiles and voice libraries where they are.

The main command is now `clanker`. The built-in model picker opens with `/clanker`. The source tree keeps the earlier `ccode` and `acode` launchers as redirects. Use `clanker-app`, `clanker-web`, `clanker-box` and `clanker-connect` for the other launchers. Close older windows before upgrading. Existing XDG data folders move to `clanker-code` when the destination is empty. The upgrade keeps compatibility links where supported. If both directories already exist, neither is merged into the other. Existing provider IDs, extension IDs, protocol tokens and `ACODE_` settings remain valid.

Use `clanker-box --desktop "/path/to/box"` to refresh a desktop launcher. A legacy box may still use the old shell entry point. Keep the existing launchers available until you have verified your sessions.

## Running Clanker-Code

If a foreground terminal crashes with SIGSEGV, SIGBUS or SIGABRT, the native Linux and macOS launchers reset the terminal and reopen the same directory once. The replacement uses saved tabs and drafts. It never resends your command-line prompt. Check the last reply and any changes on disk before retrying interrupted work. Closing the terminal normally does not trigger a restart.

### Live updates

A completed local build automatically reaches open terminals, boxes and the engine inside the desktop app. Each window waits at least six quiet seconds. Use `/live` to see why it is waiting. Active turns, background tasks, drafts, permission prompts, paused work, voice activity, dialogs and remote connections can defer an update.

On Linux and other systems with Node's `process.execve`, the window stays open while the engine replaces itself. The terminal may briefly redraw. Tabs resume from their saved histories with the previous selection and order. The original command-line prompt is never replayed. Browser styles update in place. A page with new JavaScript or HTML reloads once it is idle and has no drafts. A change to the native desktop window itself takes effect the next time it opens.

Updates follow successful builds on this computer. Use `npm run dev` to build continuously while editing, or `npm run build` for one build. The `/update` command builds after a Git fast-forward. There is no periodic GitHub download. Turn off **Live updates** in Settings or start a window with `CLANKER_LIVE_UPDATE=0` for manual updates.

### Linux desktop and native processing

Run `clanker-app [folder]` for a native C++23 window. Use **Appearance** to customize the Standard, Compact and Reading profiles. Each profile saves font, zoom, cell spacing, padding, colors, cursor and bell settings. Press **F11** for full screen. **Ctrl+Shift+C/V** copies a terminal selection or pastes from the clipboard.

For a trusted box, launch `clanker-app --box /path/to/box` or run `box/scripts/clanker-box.sh app` inside the box. The app runs the box launcher in its own terminal, keeping the box's settings, session storage and memory. Each box has its own appearance file. The desktop client uses GTK 3 and VTE and needs no browser or network listener.

Build from the directory containing `package.json` (`app/` in the public repository). Run `npm run build` for the shared runtime and web assets. Run `npm run build:native` for the C++23 components, or select a target below. The Linux desktop launcher can build the desktop target on first use.

| Build command | Components | Required development files |
| --- | --- | --- |
| `make -f native/Makefile core` | Linux launcher, asynchronous transcript reader and rolling usage index | Node 26+ headers, yyjson |
| `make -f native/Makefile desktop` | Linux desktop window | GTK 3 and VTE 2.91 |

Both targets use Make, pkg-config and a C++23 compiler. Set `NODE_INCLUDE` if the Node headers are outside the runtime prefix. Build products stay in `dist/`. The terminal and web commands automatically use the native components when built. Set `CLANKER_NATIVE=0` to use the portable launcher and reader. Node still runs the OpenTUI and Solid interface, provider integrations, session logic and plugins.

### Web app (`clanker-web`)

Setup detects an existing browser. It can add a Linux app menu entry, a macOS shortcut in `~/Applications` or a Windows Start menu shortcut. The terminal command also works without a shortcut. Use `--no-window` to open the printed local URL yourself.

```sh
clanker-web                     # this folder, the saved engine
clanker-web ~/project --engine firefox
clanker-web --user work         # another user: a setup of its own (settings, keys, tabs, chats)
```

Use **Ctrl+B** for chat history and **Ctrl+.** for session controls, tasks and usage. Search by title, harness or session ID. **Ctrl+K** or **Ctrl+P** opens the command palette. Use the arrow keys and Enter to run a command. Settings links to the terminal settings, agents, providers, memory, MCP servers, mods and schedules. The live terminal view (**Ctrl + backtick**) handles custom dialogs. Drafts and attachments stay in memory per tab until you close the page. Closing a local web window ends that instance.

## Performance and diagnostics

Run `npm test` in the app source to exercise the reactive runtime used by the terminal.
The desktop, terminal, box and web server use the same startup entry. For a renderer compatibility check, set `CLANKER_EAGER_FFI=1` for one launch to prepare all OpenTUI bindings up front.
In the phone app, open Settings to reach the current tab’s harness settings or session controls in a separate full-client tab. The mobile draft stays on the phone page.

## Find commands and shortcuts

Type `/features` to search built-in commands and installed plugin features. Select a row to expand its explanation, or choose **Expand all** and **Collapse all**. Opening a guide entry never runs the command. `/shortcuts` lists the configured key combinations. Use `/hints` to hide or restore everyday shortcut labels and `/tips` to expand the starter guide. Use `/toggle-tips` to hide or show it on the home screen.

**Ctrl+X is a prefix.** Press it once, release it and press a second key within three seconds. The strip shows available choices. For example, Right moves to the next tab and L opens the session list. Esc cancels the prefix. When text is selected, Ctrl+X cuts the selection.

Press **Ctrl+Left** or **Ctrl+Right** to switch one tab at a time. From the first tab, Left wraps to the last. From the last, Right wraps to the first.

When you switch back to a tab, Clanker-Code reuses unchanged replies, task lists, plans and usage totals from memory. It keeps recent reading positions so a background reply can arrive without pulling you to the bottom. The terminal keeps up to four recent views. The browser checks the server for changes before restoring up to four inactive transcripts. Large replies, live output and interactive content can require a fresh render.

Token counts and costs follow new usage records. Active clocks keep ticking. Usage history reuses results for unchanged dates and filters until the underlying records change or a calendar boundary passes. None of these caches creates a new file. Closing a tab releases its view. Restarting clears the temporary caches and preserves your usual saved sessions and history.

Press **Ctrl+Shift+1** through **Ctrl+Shift+9** to focus a numbered session and continue typing. Some terminals reserve these combinations. Ctrl+X followed by a digit, Ctrl+digit and Alt+digit remain available. Tab colors follow the active working mode, with blue for Build and purple for Plan under the default theme.

## Configure a worker team

Open `/worker-profiles` → **Advanced worker settings**. Choose a default model for the harness, then use **Planned worker tree** to create and arrange roles. Select a role to set an exception. For example, pick an available Sol model as the default. Add a Reviewer, choose its mode and setup, then set **Concurrent limit** to **1**. Enable **Keep an idle seat visible** to show the role on the map without starting a worker or using tokens.

An idle card shows a plan. Running cards use the reported worker and its actual parent. The Claude launch hooks apply supported choices and caps within the current permissions. Other harnesses control native launches, so model, effort, concurrent limit and parent preferences depend on adapter support. A model excluded by a policy remains unavailable.

In the local terminal, right-click a card in `/map` for the configured instructions, assignment and available file details. The main card includes the working mode and a readable project `AGENTS.md` up to 512 KiB. Private text is hidden while Remote is running. Browser views show the public configuration summary.

## Manage waiting prompts

Use `/prompts` to inspect the queue. Ctrl+click compatible rows and press **Alt+M** to merge the selected prompts. **Alt+A** merges all compatible waiting prompts in their original order. Files, voice clips and pasted text stay attached. Commands and incompatible delivery rules stay separate. A pause stays in effect.

On a supported Codex adapter, **Send now** can inject a message into the current turn. **Next · separate turn** means it is still queued. Choose **Retry current turn** or use **Alt+R** on that row while the turn is still accepting input. If delivery is uncertain, check the chat before resending. A completed turn cannot accept more input.

Open `/spend` to compare thinking time and elapsed time for the main chat and its workers. Approximate measurements use ~. Parallel workers can overlap, so their summed elapsed time may exceed wall-clock time. Earlier timing data without reliable attribution stays separate from provider charges.

## Working across harnesses

Choose **Harness settings** below **Access**, right-click the Access row or use `/harness-settings`.
The menu follows the active provider. Left-click Access for permissions and Ctrl+click to copy them.
Use **Restart this engine** when idle for settings marked “next engine start”.

- **Codex** offers response verbosity for supported models, native permissions when reported, follow-ups and a searchable **Codex skills** picker. Verbosity applies to Clanker-Code's Codex tabs. Choose **Use native default** to clear that override.
- **Claude Code** lets you configure prompt suggestions, subagent summaries and thinking summaries separately for each provider hosted through the Claude Agent SDK.
- **OpenCode, DeepSeek Harness and Codex** can expose additional live settings through ACP. The menu shows supported choices and switches from the active adapter. Available settings vary by version, model and session.

In the terminal or local desktop chat, left-click a local file link to open its folder. Right-click to open the file. Links to directories open the directory. Selecting text leaves files closed. Remote viewers cannot launch files on the host.

Select **Cumulative** in usage history to see running token or API cost totals over the filtered time range. In the terminal press **G**. The graph keeps a running total for each group from the start of the selected range. Quota readings stay as percentages at each point in time.

Use **Agents → Skills** for [Web Research and TopQuality](app/docs/research.md). Open `/references` to prepare a set of supplied materials before starting a project.

In a Codex tab, open `/skills` to search by name, source or status. Enter opens details or inserts a `$skill` mention into the draft. Right-click a skill to confirm enabling or disabling that file. Ctrl+R refreshes the catalog. Codex stores these choices by path, so other clients and boxes sharing its configuration can see the change. Adapter-only entries have no verified configuration path. Existing tabs may need a restart. Some skills require separate tools, credentials or connectors. [OpenAI's skill guide](https://developers.openai.com/codex/skills/) covers installation.

Open `/harness` (alias `/codex`) to see the current tab's engine, session ID, model, memory folder and
agent settings. Select a row to copy it. On Codex, the local thread index also supplies token totals and
direct child threads when available. Reopen the dialog to refresh the snapshot. Inspection, copying and
manual memory edits send no prompt. Model inference and content sent with a future turn still consume tokens.

- Open **Clanker-Code** with `/clanker` or the Clanker-Code tab in `/models`. Choose **Local** for an installed Ollama model or a server on this machine. Clanker-Code runs the conversation itself. You can also start with `clanker --model clanker/ollama/qwen3:4b` if that exact tag is installed.
- Use **Connect** (`Ctrl+K`) for provider keys. **Add API endpoint** accepts a local or hosted OpenAI Chat, OpenAI Responses or Anthropic Messages URL. For example, enter `http://localhost:1234/v1` for a local OpenAI-compatible server. Choose its format and leave the key blank if it needs none. Add model IDs if the server cannot list them. Keys go into Clanker-Code’s local credentials file.
- **Import from opencode** copies missing provider settings, API keys and MCP configuration. Clanker-Code can use compatible API connections. Provider logins and app-only offers stay with their own harness. Select **Other harnesses** for OpenCode, Codex, Claude Code and other installed agents. Existing conversations retain their original route.
- **Refresh** (`Ctrl+R`) checks installed tags, provider catalogs and harness model lists. It sends no inference prompt and downloads no model weights. A matching newer version takes a favorite’s place on the same connection, keeping its variant choices. Local size and quantization tags must match. Open tabs and recent history keep their model. A failed connection can show cached choices but cannot upgrade a favorite.
- Clanker-Code **Chat** answers without tools. **Plan** can inspect the workspace. **Build** can also create and edit files and run commands. Use a tool-capable model for Plan and Build. Commands always ask for approval and run with your account’s privileges. Provider charges apply when you send messages, including any tool follow-ups. Clanker-Code saves its conversation locally and restores completed text turns on reopen. External MCP servers and native delegation remain features of their respective harnesses.
- **Subagents**, **Tasks** and **All** below the prompt show running and total counts or open the combined list.
  Click a row to inspect a worker or a process. The down arrow opens a worker directly. The keyboard shortcut
  leaves draft editing and history navigation alone.
- Click a photo or **Inspect image** to open the full-screen viewer. Press **1** to examine source detail, **+** or **−** to zoom, the arrow keys to pan, **0** to fit and **Esc** to close. Kitty and Sixel graphics depend on the terminal. The text fallback resamples the original region. **Open original** uses your desktop viewer for file-backed images.
- Select [Record](app/docs/voice.md#voice-messages) on the model row. Right-click for microphone, recorder and transcription settings. After **Stop**, review the transcript or your chosen WAV attachment. Sending audio can share the recording with the provider and uses tokens. Press Enter to send or **×** to discard.
- `/export` saves Markdown and `/export-json` saves a structured transcript in the session folder. Both wait for loaded history and preserve earlier exports with numbered filenames. JSON includes user text, file references, voice durations, replies, tool names and status, notices and shell output. Check the content before sharing.
- In the terminal, **Ctrl+X H** or `/prompt-history` searches submitted text from this session. Enter appends a result to the draft, preserving any attached files. Queued prompts, commands and turns with attachments or collapsed pastes are excluded. The key binding is `prompt.history.search`.
- Clanker-Code shares confirmed usage readings between windows and boxes using the same login and reset window.
  It keeps the precision supplied by the provider and displays up to two decimal places. A **~** marks a local estimate.
- Open **Connections** above MCP servers to see local sign-ins. The count shows active connections out of all listed entries. Green dots mark active connections. Click the count or right-click the heading to manage sign-ins. The list starts collapsed.
- Type `/devupdate` to check integrated harnesses and tools. **Manual** is the default. Choose **After every completed prompt** or **Auto** for ongoing checks. Auto-adjust requires separate confirmation and uses model tokens.
- The context footer shows **Cache** when the current provider has reported input usage. It divides cache reads by total input tokens for this chat. The calculation uses existing usage data and sends no request.
- In `/usage`, point at a coloured segment to see its session or category, amount and share. Hold on a touch screen. In the terminal, **F** and **Shift+F** move between contributions.
- Left-click **Chat answers** to pause or resume the saved choices. Right-click or use `/answers` to save and reorder multiple reply presets.
- Press **Enter** to send. **Shift+Enter** inserts a new line without sending. In terminals that treat the two keys alike, use **Ctrl+J** or type `/newline` and press **Enter**.
- Click **+** beside the command and thought counts to expand the group. **−** collapses it. Shell blocks show recent output with an earlier-line count. Open a row for the full recorded details. In Settings,
  **Transcript detail** cycles between low (group commands and available summaries), medium (list steps) and high
  (open details). Use `/thinking` to hide or show thinking rows. When Codex supplies reasoning usage
  without a summary, the row shows the reported count where it can be matched to the turn.
- `/fast` shows the speed tiers offered by the active adapter. Faster tiers can change usage.
  `/fork` opens a separate copy of the whole Codex conversation when the adapter supports fork, close and load.
  Message-specific forks still require a harness that supports them in Clanker-Code.
- Codex account meters use provider updates. The footer shows primary percentages when available.
  The sidebar also shows other percentage windows. An account without usage data has no plan bars.
- `/tasks` opens native child sessions when the adapter publishes them. Claude Code uses hooks for model
  routing and limits. Other harnesses receive delegation, effort and concurrency instructions. Their own
  tools determine what they can enforce.
- **Codex models** in `/models` and Orchestrator come from the same catalogue. Clanker-Code offers
  the newest listed version of each family. It requests the model's maximum context when starting
  Codex in Clanker-Code or a box. The token meter shows usable capacity. A **~** marks estimates
  until Codex supplies a reading. The standalone Codex configuration stays unchanged.
- **DeepSeek Harness** can briefly refuse a new prompt while the previous turn finishes. Clanker-Code
  waits and retries that refusal for up to a minute, keeping the files and message order. If it
  stays busy, messages marked **NOT SENT** go out before your next message.
- **Orchestrator mode** opens its settings on right-click. In a Codex tab, open **Choose models…**,
  click the OpenAI models to select them, then choose **Use only selected models**. Right-click a
  model to exclude it. From another tab, **Codex (OpenAI) models…** configures the Codex pool.
  If the strategy was limited to the session model, applying the selection enables model and
  reasoning choices for this harness. The global subagent and orchestration switches still apply.
  Use the **Subagent routing** tab to request models and effort by task. Check `/harness` for the
  eligible pool. Native tools decide which requests they support.
- **Live activity** shows running tools, command output and worker progress as the harness reports them.
  Click a command to expand long output. Clanker-Code retains the latest 65,536 characters of a streamed
  command. Web and phone views show shorter excerpts. Open a worker in the terminal for its transcript.
  In Settings, **Thinking blocks** shows provider summaries and **Transcript detail** controls folding.
  High detail opens summaries automatically in the terminal. Thinking time measures visible event
  intervals, including concurrent workers. A provider can work silently between updates.
- **Sidebars** puts the session on the left and the workspace on the right, both on Home and in a conversation. Left-click **Sidebars** to toggle the left panel. Right-click the same button to toggle the right panel. The remaining panel keeps its width.
- The left panel groups the model, usage, files, work and **Session controls**. **Thinking** shows or hides summaries and activity supplied by the harness. **Collapsed** and **Expanded** set how those summaries open. They only affect the display. They leave the model's reasoning effort, context and token use unchanged.
- The right panel groups setups, agents, memory, **Connections** and harness settings. Find **Discord Bot** and **App companion** directly below **Remote connect**.
- Use `/sidebars`, `/sidebar` or **Ctrl+X B** to hide or restore the current layout. **Settings → Sidebars** or `/sidebar-layout` offers both panels, either individual panel, both groups combined on either side, or hidden. At 80–109 columns the default combines the panels on the left. When only one side fits, clicking the other side switches directly to it. Below 80 columns, panels open as temporary drawers. **Esc** dismisses them.
- In the web client, **Sidebars** uses the same mouse buttons. **Ctrl+.** toggles the session panel and **Ctrl+B** toggles chats. Tap the chats button to open the right panel on touchscreens.
- On Linux, `clanker-window` reads explicit Alacritty TOML dimensions with Python 3.11+ and adds the
  old sidebar width. A 100 × 30 default opens at 136 × 30, leaving 64 columns for chat between
  two 36-column panels. `CLANKER_WINDOW_BASE=100x30` supplies the original size for Alacritty, Kitty,
  foot, WezTerm, GNOME Terminal, Xfce Terminal and xterm. Use `CLANKER_WINDOW_BASE=off` to
  skip widening. Existing terminals keep their size. The native Linux desktop app also adds a panel
  to its initial size and respects saved window dimensions.
- Left-click a switch to toggle it. Right-click for options or tap **⋯** on the web.
  Access and Remote connect open menus. Ctrl+click Access to copy Clanker-Code settings.
- **Schedules** opens with `/schedules`. Choose a weekly stop, resume or break, pick local times and
  weekdays, then save. An earlier end time means the following day. Left-click a saved rule to
  pause it, right-click to edit. Break toggles an immediate pause. Keep the tab open for events.
  Missed events older than two minutes are skipped. A recurring resume never delays a limit reset.
- **Codex usage** shows confirmed percentages and local estimates such as `~4.12%`. A tilde also
  marks approximate context counts between usage reports. Estimates require calibration and may
  change when the provider reports usage. Windows and boxes with the same login combine
  main and subagent usage by reset window before measuring how much work corresponds to
  one percentage point. An idle window can briefly trail a busy one. Open `/harness` and
  search for **estimate** to see the shared token breakdown. `/spend` stays specific to
  this conversation. Codex percentage stops use confirmed readings. Estimates use local
  records and short-lived streaming totals. Provider updates reflect account activity. Use `/sync` for direct machine comparisons.
- **Claude plan estimates** use confirmed main and worker requests from the shared Claude
  project store. Duplicate copies count once. The estimate adds only spending after the
  last provider reading. The billing formula remains an approximation.
- **Codex permissions** are under `/access` in a connected Codex thread. The adapter supplies the
  available sandbox and approval presets. Changes require confirmation and wait for an active turn to finish. Syncing Agent
  Code preferences leaves the native preset alone. Install, download, test and question settings
  guide the agent. They cannot guarantee that the harness asks before each action.
- Click a **Usage** bar in the left sidebar to graph the corresponding quota. Open **History** or `/usage` for activity across providers. On a phone, use **Map → Usage**. The graph reads local records without sending a model prompt.
  - Pick **1h**, **5h**, **24h**, **3d**, **7d**, **30d**, **90d**, **365d**, **All** or **Custom**. Choose **Year** for the calendar and **Back to graph** or **Y** to restore the previous period. Custom times use your local clock and exclude the end minute. Earlier and Later move by one full period. Hover over the chart or use the arrow keys to inspect an interval.
  - Above 30 days, **Auto** shows daily bars. **I** sets the interval and limits how many bars are visible. Scroll over the graph toward newer dates with wheel up and older dates with wheel down. **Home** and **End** jump to the earliest and latest bars. **Local scale** (**Z**) starts checked. Uncheck it to keep a common scale across dates and filters.
  - Press **T** to search and select sessions or check individual rows. Each selected session gets its own color. Use **D** to group those sessions by provider, harness or model. The browser and phone also have a timeline slider and checkboxes next to each session.
  - **Quota %** shows the last observed account reading in each interval. Gaps mean no reading. Changes of limit window are marked. The account may also include usage outside Clanker-Code. A plan selection narrows the activity list to the related provider and harness, which may have other billing arrangements.
  - Choose **Tokens** or **API $** to compare Clanker-Code and named boxes on a shared time axis. Each source has its own color and computer label. **Stacked** plots activity over time. **Compare** ranks totals for the period. **V** switches views and **G** toggles cumulative activity in Stacked. Use **D** for **Split by**, **I** for **Interval**, **B** to switch between workspace and session, or **S** to select workspaces. Group by workspace, session, provider, model, harness, machine, agent role or token type. Choose **Total** for a single series. Check rows with the mouse or Space to compare several sessions. Web and phone have **Workspaces** and **Sessions** selectors. Older box usage with no reliable match stays under **Earlier boxes**. Select a named session to focus its activity and inspect input, output, cached and subagent tokens. The API value is an estimate, including for subscriptions. Missing rates make a total partial. Cached and worker tokens are already included in the total.
  - Click **All providers**, **All harnesses** or **All models** to search and select a filter. In the terminal **P**, **H** and **L** cycle through those choices. Hold **Shift** with the shortcut to search. **X** clears the activity filters and keeps the selected time period.
  - Activity filters apply to the graph, totals and named sessions. A model filter hides account quota. With all models visible, the quota breakdown estimates shares of observed increases from local token counts.
  - Press **Tab** to change the metric, **M** for the meter, **S** for the source, **C** for custom dates and **[** or **]** to change period. Use **↑/↓** and **Enter** to select a session.
  - Clanker-Code stores time, usage, model, source and short session labels in `usage-history.sqlite` in the shared state folder (normally `~/.local/state/clanker-code`). A label can come from the first line of a chat. Paired clients can view the same history. The log does not store transcripts, attachments or tool output. History stays after a chat closes or is deleted.
  - Opening history imports dated records from supported saved sessions in that installation or box. Older records without source or time information cannot be placed on the chart. To clear the log, close all windows and boxes and remove the database and any adjacent `-wal` and `-shm` files. Retained native histories can populate the graph again.
- **Session total** in the sidebar accumulates tokens and API value across the linked conversation,
  with separate Main and Subagents columns for tokens, API value and thinking time. When the conversation spans multiple providers, the active provider appears underneath. Click the total for a breakdown. The footer shows current context and the active provider's value. Open
  `/spend` for the provider and model breakdown, including cache reads and writes. Worker tokens
  are already included in the total. Compaction can reduce context while cumulative usage grows.
  The totals come from available local usage records. A tilde marks estimates, including
  [OpenAI API equivalents](https://developers.openai.com/api/docs/pricing) on subscription plans.
  An asterisk marks partial results. A dash means pricing is unavailable. Actual charges can differ.
- **Context limit** in Settings or `/context-limit` lets you pick a preset or enter a custom value
  for this session or the model default. Right-click a model in `/models` or press Ctrl+O there.
  Codex applies a supported window on idle reconnect. The usable amount can be smaller.
  Claude Code uses an after-turn compaction threshold, which can consume tokens. Other ACP
  harnesses warn when reported usage reaches the threshold. They control their own compaction.
- **Session compacted** marks the point where the harness finished summarizing the conversation.
  The divider stays inside a long reply as new steps arrive. Reopening a chat restores each
  boundary recorded in its history.
- When tabs overflow, **<+3** on the left means three earlier tabs are hidden. **+2>** on the right means two later tabs are hidden. Click either count to show the nearest hidden tab on that side.
- **Break** pauses or resumes work. Click the Git destination above **Push** and **Release** to choose a remote. Review manual actions with `/push-all` or `/release-all`. Right-click **Auto** or use `/git-settings` to choose a trigger, action and commit writer. Auto starts off. The default writer is **GitHub Copilot · Auto** with a local summary fallback. Local commit approval applies across Clanker-Box sessions. Push and Release stay in the reviewed window. See [Git Auto](app/docs/workspace.md#git-auto).
- **Follow-ups** sits above **Auto-resume** in Codex sessions. Left-click to switch between **Queue** and **Steer** when supported. Right-click or type `/queue` to choose a mode. Phones have the same choices in Settings.
  - Click **Pause** on a queued prompt to keep it above the composer. Other prompts can still send. Click **Resume** to send it when idle or return it to the active queue. In the queue list, **Alt+P** toggles the selected prompt. A paused prompt stays paused across restarts. Reattach clipboard-only files after a restart.
  - **Queue** is the default. Selecting Queue releases confirmed held messages on this tab.
  - **Send queued together** in `/queue` or phone Settings switches between **Yes** (join ready prompts into one message in queue order) and **No** (a separate turn for each). The terminal also has a quick switch beside Follow-ups. Changing it is local and never releases a held note. Sent messages and replies count toward normal usage. Native commands keep their own turn.
  - **Organized** below Together numbers ready prompts in queue order. It runs locally. Turning Organized off restores ordinary grouping.
  - **Edit** opens the waiting prompt immediately. **Remove** opens confirmation. Ctrl+click **Remove** to discard that waiting prompt immediately. Use **⚙ Options** for delivery, scheduling, moving, copying and merging.
  - **Ctrl+click** two compatible waiting messages to merge them. Ctrl+click an up or down arrow to move to the first or last position. The message actions menu also has both moves.
  - **Send now** on a waiting message takes that item out of its group. Eligible Codex text can join an active turn. Otherwise the selected message goes next on its own. Attachments stay with it. An in-flight or uncertain delivery cannot be sent twice.
  - **Prompt queue** opens with `/prompts`. Edit and drag waiting messages, or right-click to schedule them. Use `/send-at` for a new timed prompt.
  - **Steer mid-turn** sends plain text to an active Codex turn. Files, unsupported input and confirmed refusals go into the queue. If delivery is uncertain, check the thread before resending.
  - **Hold for later** keeps input locally until you send a new idle message or choose **Queue held messages**. Only this option intentionally waits for another manual send.
  - Windows with shared settings follow the same mode. Switching in another window never sends saved notes by itself. Any text delivered to the model can use tokens.
- **Tools** in the Tasks list includes file operations, searches and MCP calls from the main conversation and its workers. Each call counts once. Select an entry to see its available output. Search covers older calls too, even when only the recent ones are displayed.
- Open **Workflow map** in the sidebar, **Map** beside Tasks, or type `/map` or `/workflow`.
  - Choose **Timeline** to see tasks and subagent branches for this session from left to right. Select **10**, **30**, **60** or **Custom** minutes. Drag the bottom slider to a time. In the terminal, use left and right to scrub, up and down to select, Space to expand a branch and Enter for details. Entries without timestamps remain available separately.
  - The map opens on active work. Click **Show all** or press **A** to include every recorded agent, task and tool call in this session, even after everything has finished. **Active only** or **A** switches back. Animated links lead to running work.
  - **Full screen** (**F**) uses the terminal or browser viewport. **−** and **+** zoom, **Fit all** (**0**) fits the entire graph, and **Esc** leaves full screen before closing the map. Dense branches wrap into connected rows.
  - **Plan** appears below the map button for the current request. Click it to see ordered steps, progress and the original proposal when available. Queued and held messages leave the plan in place until the next request starts. The display reads existing data locally.
  - Click a card for its transcript or output. Each agent shows its model and reasoning variant. **Default** means the model’s own setting. **Unknown** means the agent supplied no value. **History** opens a separate timeline.
  - In the terminal, use ↑/↓ to select, ←/→ to follow a branch, Enter to inspect, Tab for history, W for workers and T for all work. Use Home, End or Page Up/Down to move through a large map. In a browser or on your phone, drag to pan and use −, Fit and + to zoom. Viewing the map uses no inference tokens.
- **Codex usage** shows the windows Codex reports. A single weekly bar means no separate five-hour meter was reported. A tilde marks an estimate. A dash in the bar means the last reading expired. Clanker-Code requests updated status without starting a model turn. When usage drops and the deadline moves forward, **Window changed** shows when Clanker-Code first observed it.
- **Tokens since last limit hit** counts locally recorded Codex input and output tokens since the last confirmed hit for that meter. Rolling and weekly counts are independent and include matching boxes. A dash means there is no recorded hit. Activity on other machines and history outside the local records may be missing.
- **Subagents and Tasks** below the prompt show separate running and total counts. Click either
  group, use `/workers` or `/background-tasks`, or open `/tasks`, the Work tab or
  the web task list to see worker activity and open a transcript. Each subagent shows its
  harness, model and reasoning variant between its name and activity. Search by any of these
  fields. Missing values are marked **Unknown**. The list uses local records without prompting
  a model. Finished rows keep their tool and token counts. Codex live updates and local
  thread records are merged. When the live transcript is missing, Clanker-Code shows up to 128
  recent text and tool entries from the worker's local log. An open thread can be idle.
  Orchestrator limits are requests to native agents. Availability,
  model choice and the permissions inherited by workers depend on the adapter and parent session.
- Choose **Language order** in `/preferences` to add the optional C++23, C23, JavaScript, CSS and Python guidance. Press **Ctrl+E** on a technical preference to edit its local Markdown copy, then **Ctrl+S** to save. The local copy overrides the bundled card of the same name. Toggle the card with Enter.
- **Keep servers running** is on by default while Preferences is active. Right-click it in `/preferences` or press **Ctrl+O** to choose **Background**, **Persistent terminal**, or **Off**. A managed preview survives replies and tab changes until you stop it or quit its Clanker-Code window.
- Open `/workers` or `/servers`, right-click the preview and choose **Terminate process**. You can also show the output, hide the terminal, or restart a finished server. These controls work without a model call.
- **Preferences** in the sidebar switches all selected preferences off or on with a left click.
  Right-click it or use `/preference-settings` to choose **When to apply**. The sidebar shows the effective strength for each selected technical preference.
  **Be aware** is the default. You can also choose **When best**, **When necessary**,
  **Whenever possible**, **Only**, **ALWAYS** or **Always no matter what**.
  **ALWAYS** applies every relevant preference and explains any necessary fallback.
  **Always no matter what** asks before skipping or replacing a blocked preference.
  Independent steps can continue. Pausing keeps the selection and strength.
  **Apply everywhere** starts checked. Choosing an individual rule unchecks it. Check it again to clear custom rules and exclusions. Right-click a selected preference to change its strength or exclude its text while keeping the selection.
- **Preview working profile** in `/preferences` shows the selected mix and its approximate size.
  Optional preferences cover delivery quality, local model fit, measured performance,
  interaction quality and reproducibility. **In-context knowledge** lists other preference names by default. Choose **None** to omit them or select keywords or full text separately for preferences, harness options and built-in profile choices. Reference entries never activate settings. See [Preference settings](app/docs/workspace.md#preference-settings).
- Open **3D & animation** in Creative mode settings or with `/animation`. Choose Blender for editable 3D models and keyframes or C++23 with Vulkan for procedural animation on Linux. Use `/render-check` for a small local test.
- **Creative mode** starts off. Right-click it below Styles or use `/creative` for [Creative mode settings](app/docs/creator.md). Choose sources separately in `/image-sources` and `/video-sources`. Related Video Creator settings are at `/video-creator`. The same picker shows all sources and the settings for those enabled.
- **Download fallback** in [`/rea`](app/docs/rea.md#download-fallback) starts on. When a requested download fails, the agent checks official alternatives before replying. This preference requires web and download access. It works independently of REA tool access.
- [REA](app/docs/rea.md) connects the upstream REA MCP server, with its own tools, prompts, Evidence, sessions and providers, to the active harness. It has an independent **Patch history** toggle in `/rea`, also available with `/patch-history`. Below REA, [REA-Media](app/docs/rea-animation.md) enables the upstream `rea-video` CLI and bundled skill for local videos. Right-click or use `/rea-media` to check the runtime, choose Python or copy the installed command. `/rea-animation` remains an alias. **Follow my request** starts off and first enables at **Key details** in `/brief`.
  - **/rea** offers the upstream server with the session workspace directory and your environment, so standalone REA provider settings and tools reach it. The installed tool catalog lists all upstream tools and guided workflows. Enabling or disabling reconnects the harness; changes during a turn apply when it finishes. Use **Guided workflows** to review REA's MCP prompt templates and **Check installation** to verify the runtime. Managed `rea` and `rea-agents` launchers pinned to the validated Node runtime are appended to the session PATH.
  - **/rea → Project checks** starts with eight selected preferences. Change source review, compilation, static checks, CI, app launches, simulations, test binaries and installer tests separately. Session permissions still apply. The inspection input stays read-only.
  - **/rea-media** injects the upstream `rea-video` skill and installed command into tool-capable sessions. Agents run `rea-video` through normal shell permissions with the workspace, your environment, VLM/provider settings, preferences and model cache inherited as standalone. The interpreter's scripts folder is appended to the session PATH so `rea-video` and `videomd` resolve by name without shadowing existing Python commands. Check **Check installation** and **Python runtime**, copy the command with **CLI command**, or use **Set up missing tools** when the runtime or FFmpeg is missing. Optional OCR/ASR extras and model downloads follow upstream; no installation starts from the menu. Ask the agent to inspect `final/take.mp4` after a paired render.
- Open **Profiles** on the workflow map or use `/worker-profiles` to inherit the orchestrator's working instructions, match a task locally, or select a preset by role. Extra worker instructions start off.
- Select **Session Token Costs .md** below Harness settings or open `/token-costs`. Review the local inventory, waiting prompts and active instructions first. Scroll to the end for usage and the model breakdown. The footer estimates when draft text will cross 90% or 100% of the context window or a configured warning level.
- Click **Testing** to turn it on or off. Right-click it or use **/testing** to edit **All** categories or one type of work, even while off. Choose **Always** at the top for every revision. Other approaches cover reproducibility, comparison, state changes and risk. **Default** adds no testing instruction.
- Open **Studio workflows** in Preferences or type `/studio`. Search by tool or outcome.
  **Ctrl+O** shows a guide and local tools. **Enter** selects a workflow, **Ctrl+S** selects it
  alone and **Ctrl+E** opens styles. In technical preferences, **Ctrl+T** finds related workflows.
  The [Studio guide](app/tools/README.md) covers audio, voice banks, animation, local compositing,
  reference comparisons, documents, engineering and adding your own recipes.
- Open **Machine & tools** from `/preferences` or type `/toolkit`. Inspect the current model,
  access switches and tool prompt, or search for a tool or model in an optional local catalog.
  Place personal reports under `~/.config/clanker-code/agents/tools-inventory/` on Linux.
  Use `summary.md` for a short overview, `index.md` for the inventory and optionally `notes.md`
  for verified capabilities. Use level-two Markdown headings for searchable sections.
  **Prefer installed tools** includes the first paragraph of the summary (up to 420 characters)
  and the index path in the model prompt. Keep secrets out of the reports. The full catalog
  stays local unless a tool reads it. Pausing preferences and disabling tool context are
  separate controls. Reports are read as files, so opening the picker starts no scanner or model.
- Use `/direction` to preview this conversation’s creative direction and preference strength.
  For a personal workflow in `~/.config/clanker-code/agents/6-workflow/`, add `production: video`
  to its Markdown front matter to provide tools with a local JSON file on profile assembly.
  The prompt gives its path. It contains selected styles in order, content hashes, missing
  selections and preference strength. Paused profiles omit the entries. A request for a
  different treatment can override the selection for one take.
- Open **CreativieStyle** from `/preferences` or `/mix`, or type `/styles`. Browse a category
  or search across the whole library, including series, regions and eras. Try `SSO gen 1.5`,
  `Runeterra Zaun` or `JoJo season 4`. Search `HoMM3 Fortress` for the marsh town or `HoMM5 Fortress`
  for the mountain forge. Shortcuts include `GTA 6`, `TF2`, `LOTR`, `DDLC` and `NFS Carbon`.
  **Ctrl+O** or right-click previews an entry. **Ctrl+E** shows examples.
  **Ctrl+S** makes the highlighted style your only choice. **Enter** toggles an individual style
  for a blend, with your first choice leading. **Ctrl+L** clears styles in the current scope.
  Closing a preview preserves your search. Only selected styles contribute to your profile.
  Each bundled entry includes a shot exercise. Check the [reference notebook](app/docs/style-references.md)
  and [rehearse a new scene](app/tools/README.md#test-one-shot). For private synchronized playback,
  run [Studio compare](app/tools/visual/README.md) with `--motion`.
  No style is selected by default. These references guide original compositions, materials,
  performances and camera work. Entries for prospective releases are interpretations.
  Personal Markdown entries go under `~/.config/clanker-code/agents/10-creative-style/`.
  Set `title`, `summary` and an optional `category` in the front matter.
- In `/mix`, choose this session or the default for new sessions and preview the composed prompt.
  System prompt changes take effect on the next ordinary message. With a shared AGENTS.md or
  CLAUDE.md target, the same default profile applies to everyone reading that file.
- **Memory** in the sidebar pauses or resumes access to the open notes and memory tools for this
  conversation. Right-click for `/memories`. The selection survives a pause. A pause cannot retract
  text already delivered to the model. The global memory switch remains independent.
- `/memories` opens one Markdown library for the current project. **Ctrl+O** opens or closes the
  highlighted note for this conversation. Changing models, reopening the chat or compacting it restores
  open notes on the next ordinary message. Forks start with the same selection and can change it independently.
  Closing a note removes its pin. Automatic recall can still find it when a later prompt matches.
- Right-click **Memory** to configure relevance, recent entries, extractive summaries, the default
  4,096-token budget and possible conflicts. These start on. You can override the budget per chat.
  **Index in context** starts off. It adds names and descriptions to the instructions. Open notes,
  retrieval and memory tools work with the index off.
- **Archivise** hides unused, unpinned notes after nine completed compactions. **Check archive** can
  retrieve a matching passage for historical or otherwise unanswered requests. Both start on.
  Use the archive picker to restore notes. Files stay in place. Shared Box logs stay active.
  **Auto-forget** below **Auto-learn** starts off and closes an inactive selection in this chat
  after six compactions. Both thresholds are editable. Opening, saving or matching a note resets its
  inactivity. Replaying a chat does not count as compacting it.
- In `/sessions`, press **Enter** to reopen a chat with its saved model or **Ctrl+O** to continue with the
  current model. In web history, use **Shift+click**. A change of harness creates a linked native thread.
  The new model receives a text handoff of up to 60,000 characters, plus the open notes. Earlier messages
  remain in the local history. Sending this context uses the selected provider's input tokens.
- The main library lives in `~/.local/share/clanker-code/memory/<project hash>/shared/`. Clanker-Code imports
  the project's earlier Claude, Codex and per-model notes without modifying the originals. It can also
  import Codex thread memories from this installation when their working directory matches. External
  provider stores are not continuously synchronized. A Box keeps shared logs in `memory/`
  and project notes in `memory/projects/<project>/`. Automatic selection uses an existing `Projekt/`
  folder or an unambiguous project name. Pick a project or shared notes only in `/memories`.
- The session state directory holds conversation links and open note names in `conversations/` and local
  replay copies in `harness-chats/`. All models in one project can search that project's library when
  memory tools are enabled. Open notes also work on harnesses without tool support.
- Expand **MCP servers** below **Context** or use `/mcps` to see every server in this session. **Connected** confirms a connection. **Shared** means the adapter accepted the list without reporting individual connections.
- Saved, enabled servers connect by default when a harness starts. Right-click the heading or open [MCP settings](app/docs/mcp.md) with `/mcp-settings` to change startup defaults, choose individual exceptions or add a server. Sharing includes the server configuration and any credentials.
- **Google Gemini** · [Adrian (@Bl0tniaQus)](https://github.com/Bl0tniaQus) built the [original integration](https://github.com/Gyerchak/Clanker-Code/commit/1cf12a36d9aa4ccb788f27eb9b343072eeb44dc1). Use `/connect` for an API key and `/gemini` for thinking summaries, search grounding, media resolution, output limits, temperature and safety thresholds. The Web access switch still applies.
- Search for Gmail, Drive, fal, Replicate, X, Facebook or other integrations by name. Each requires its own setup. Existing **Off** and **Allow on request** choices are preserved. For a deferred connection, start a prompt with `@github`, `@google` or `@youtube`. Native servers follow their harness settings.

## Use

```sh
clanker --doctor        # check setup without starting any sessions
clanker                 # new session in the current folder (or the tabs you left open)
clanker ~/project       # open a folder
clanker -c              # continue the last session here
clanker -r [id]         # resume a session (no id: the session list)
clanker -m sonnet       # start with a model
clanker "fix the tests" # start with a prompt
```

| Key | Action |
| --- | --- |
| `ctrl+p` | command palette |
| `ctrl+x m` | models (`ctrl+f` favourite, `ctrl+d` remove from recent) |
| `ctrl+t` | reasoning level |
| `tab` | next mode (Build, Plan, your own) |
| `ctrl+tab` | modes |
| `ctrl+f` | find in the chat (newest first) |
| `ctrl+1`…`ctrl+9` | jump to a tab (drag tabs to reorder) |
| `ctrl+x n` / `ctrl+x l` | new session / sessions |
| `ctrl+x ←` / `ctrl+x →` | previous / next tab |
| `ctrl+x u` / `ctrl+x r` | undo / redo a message |
| `ctrl+x g` | timeline |
| `ctrl+x b` | toggle sidebars |
| `ctrl+a` / `ctrl+shift+a` | select the entire draft / copy the whole chat |
| `ctrl+c` | copy selected prompt text, clear an unselected draft, or exit from an empty prompt |
| `esc esc` | interrupt |
| `@` / `/` / `!` | mention a file / commands / shell mode |

`/login` runs each harness's own login (Claude Code, opencode, Codex) right inside Clanker-Code, `/find` searches your
chats, `/settings` holds the options (and can save, restore or reset them), `/connect` adds provider keys,
`/mods` manages Claude Code mods, `/update` updates a Git checkout. Rerun the installer for a downloaded copy.

## On your phone

1. On the computer, open `/remote` and enable the server for the window you want. Choose **Show the pairing code and QR**.
2. Scan the code or open the displayed server address with `/phone/` appended. Sign in on the phone. For the full web interface use the same address without `/phone/`.
3. Tap **Process map** for workers, commands and usage. Use **Add to Home Screen** if your browser offers it. Installation and offline app assets need a secure browser context. Live chats need a connection to the computer.

The computer runs the work. Switching windows can mean switching ports. Disconnect a device in Remote server settings. Desktop streaming requires a supported Linux desktop and its screen-sharing permission.

## Boxes that move with their folders

Open `/box` and choose **Create a box**. Enter a folder name such as `Studio`, then an existing parent directory. A blank location uses the current directory. The local web app offers the same fields under **Settings → Boxes**. On a system with the box launcher, the terminal equivalent is `clanker-box Studio --at "$HOME/Desktop"`.

The folder name is the display name. Each box has a random identity in `box/id`. The app and other boxes on the computer share a registry under the main state directory. A rename in the same parent can be rediscovered by matching the folder and ID. After moving a box elsewhere, open the launcher inside the moved folder, or choose **Register an existing box** and enter its new full path. The equivalent command is `clanker-box --desktop "/path/to/Studio"`. Clanker-Code never scans the whole disk. A copy gets a new identity when the original remains registered.

Open a registered box from `/box`. Its working files and local session state travel with the folder. Some external agents store transcripts outside it or bind a conversation to a path. Keep the original until you verify those agents can resume. Register each copy on the computer that owns it. LAN sync identifies the computer separately.

## Remote server and Remote connect

The Remote server lets you use a running Clanker-Code window from another device: a browser, a phone, or the terminal
of another computer. You see the same screen and your keys and clicks act in the window itself. Each window (the main
Clanker-Code, every clanker-box, every extra window of a folder) has its own server and its own port.

**Turn it on.** In the sidebar, click the Remote row with the left mouse button to switch it on or off. Right-click it
for the settings: where it listens, the port, HTTPS, how devices sign in, the devices that are signed in, and the
address to open. The window shows who is connected and when a remote device types.

**Three ways to sign in.**
- Pairing code: the settings show a short code (valid 10 minutes, one use). Enter it on the other device, or scan the QR code.
- User list: you write down the allowed names. The first time a name logs in, that device sets the password.
- One account: one name and one password, set on the server. A new login signs every other device out.

Signed-in devices can be removed in the settings. A device that was asked to be remembered stays signed in for 90 days.

**Phone.** Scan the QR code in the settings with the phone's camera. It opens the page in the browser; add it to the
home screen if you like.

**Another computer.** Run `clanker-connect <address>` (for example `clanker-connect 192.168.1.20:7787`) in a terminal.
It shows the window's screen in your terminal. Press `ctrl+]` to detach.

### Sync usage on a local network

Use two installations that can reach each other. Only one needs a listening port. No public address or router forwarding is required on a shared LAN.

1. On the host, open `/sync`, choose **Open Remote server**, enable **Local network** and HTTPS, then show its address and pairing code. Pair only trusted computers because a Remote login can also control that window.
2. On the second computer, open `/sync` → **Pair with a computer**. Enter the LAN address and port, check the certificate fingerprint against the host, enter the pairing code and confirm sync. For an existing remembered connection, choose **Sync with**. The terminal pairing command is `clanker-connect --pair ADDRESS`.
3. On the host, reopen `/sync` and select **Allow sync with** for that device. On the second computer choose **Sync now** or wait for the next automatic update. Choose the top row on each installation to give it a recognizable name.
4. Open `/usage` and select **All sources**. The two computers exchange dated usage, model, provider, harness, computer and box labels. Each direction resumes where it left off. Account quota readings stay on the original installation. Connect each pair directly to share their own activity.

Sync runs about once a minute while the applications can reach each other. **Copy display settings** previews the other computer’s theme, sidebar layout, details and scrollbar before applying them here. The history exchange excludes chat text, session titles, paths, recordings, working files, login secrets and permissions. Use **Remote connect** to work in a remote conversation. Stopping sync preserves existing imported history. Revoke a device under `/remote` to end its remote login too.

**Start with the computer.** In the Remote settings, switch on "Start in the background". Clanker-Code then runs
without a window (`clanker --background <folder>`) when you log in, with the Remote server on and your tabs restored.
On Linux this is a systemd user service (`clanker-code-remote.service`); to run it without logging in, run
`loginctl enable-linger <your user>` once. On macOS it is a launch agent, on Windows a file in the Startup folder.
You can also run `clanker --background [folder]` by hand; stop it with `SIGTERM` (`kill`).

**Network access.** Use a trusted network and verify the server identity before signing in. The server supports HTTPS with a self-signed certificate. The settings and terminal client show its fingerprint. A paired device can control the session and request commands. Keep the server off when you do not need it.

## Pause

Use **Break** or `Ctrl+X P` to pause a session. New prompts and attachments stay queued until you select **Resume** or use `/resume`. Sending a prompt cannot shorten a timed break. Claude can wait at a tool boundary. An adapter that only supports cancellation may interrupt and start another turn on resume. This can consume additional tokens. Configure weekly stops, breaks and resume times in `/schedules`.

## Files

| What | Where |
| --- | --- |
| Settings | `~/.config/clanker-code/config.json` |
| Provider keys | `~/.local/share/clanker-code/auth.json` (only on your machine) |
| State and logs | `~/.local/state/clanker-code/` |

Claude history stays in the Claude project store. Other native histories use `~/.local/share/clanker-code/harnesses/` or the box’s `sessions/harnesses/`. The open memory selection follows the conversation when you switch models.

## Build from source

```sh
git clone https://github.com/Gyerchak/Clanker-Code.git
cd clanker-code/app
npm run setup
npm run doctor
./bin/clanker          # Windows PowerShell uses .\bin\clanker.cmd
```

Run `npm test` for regression tests. Use `npm run dev` to rebuild while editing. A portable build requires Node.js 26.4+ and npm. The [Linux native targets](#linux-desktop-and-native-processing) are optional.

## Licence and credits

MIT — see [LICENSE](LICENSE). The TUI's look and components are adapted from
[opencode](https://github.com/anomalyco/opencode) (MIT, see [OPENCODE-LICENSE](OPENCODE-LICENSE)).
Clanker-Code is an independent project, not affiliated with Anthropic, OpenAI, DeepSeek or the opencode authors;
their names identify the tools Clanker-Code can run.
