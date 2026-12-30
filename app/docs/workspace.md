# Working modes, setups and waiting prompts

## Session studio

Choose **Game** above **Workflow map**, type `/game`, or press **G** in the terminal’s live map. On a Linux desktop, Clanker-Code opens a resizable C++23 game with a Vulkan renderer. The game asks to open to the left of the terminal. Talk uses the upper right. Exact placement depends on available space, terminal window information and the desktop compositor. A second launch focuses the same game window. You can keep working in the chat.

**Studio** puts the standing orchestrator at the center of each session’s first room. Look for the gold **LEAD** badge. Selecting a session walks you to that orchestrator. Subagents sit at their own computers. If nobody is running, it shows the most recently active workers instead. The number of worker seats follows the harness’s configured concurrent limit. With no limit, Studio shows all running workers or the last three when idle. An enabled **Talk** companion follows you separately.

Open **Factory** from the sidebar, the workflow map, `/factory` or `clanker --factory`. Each project has one hall. Running and paused workers keep their computers. Past workers sit at separate tables, with the most recent assignments first in each group. Click a worker’s name to walk to them or click the robot to inspect their record.

- **F** searches sessions in Studio and projects in Factory. **[** and **]** switch projects. **H** switches views. Select a Studio session first to visit its project.
- **WASD** or **arrows** move your character. Right-click a floor tile to walk there. In Studio, collect gold energy cells and press **R** to start another round.
- Click the lead or project computer to walk over and open the **Project PC** on arrival. **Esc** cancels the walk. **E** or **Space** inspects a nearby station.
- **Tab** cycles between Tasks, Messages and Work in a selected Studio session. Click a row for details. Use the wheel or Page Up and Page Down to scroll. **Esc** returns to the list.
- **C** asks your companion for a local tip. The character chosen under `/talk-settings` can follow you and read the tip aloud.
- **P** pauses play and opens the menu. Use **M** there for reduced motion. **Ctrl+Q** closes only the game. Your agents continue working. **F5** requests a fresh session list.

Run `clanker --game` from a project folder to browse saved sessions without starting an agent. The separate `clanker-game` executable is a practice floor with fictional sessions. Use `clanker-game --self-test` to check the game logic without opening a display.

### Project PC

Studio shows the selected conversation. Factory combines messages from matching project sessions and previews the newest capture automatically. Click the preview or press **G** in Factory to open the gallery. The PC lists media newest first and checks for changes every five seconds while the game is unpaused. Refreshing keeps your selection if the file is unchanged.

| Control inside the PC | Action |
| --- | --- |
| Left / Right | Browse media and follow the linked message. |
| Up / Down | Browse messages and show a linked file when available. |
| Enter or either mouse button on the preview | Toggle zoom. |
| Space / R | Stop or replay a video, animation or audio track with Space. R restarts it. |
| Mouse wheel | Turn PDF pages, rotate a model or scroll messages for other media. |
| E outside zoom | Switch between the project PC and orchestrator, or between a worker’s record and their own workstation. |
| Esc | Leave zoom first, then close the PC. |

The PC matches recorded file references first. A short filename works only if it identifies one file. Otherwise the PC can use a message without a file reference within two minutes of the file’s modification time. This timing match is an estimate. **No matching link** means the displayed message and file have no established connection.

Factory includes recorded worker launches beyond the recent task list, including nested Codex workers from archived parents and Claude launches from earlier branches. These extra records contribute workers only. The session picker and conversation history keep their normal scope. Workers without a clear project stay in a separate workspace hall. The roster depends on the records saved locally. Other engines may expose only the launches in the saved chat. The Tasks panel still shows up to 300 tasks from the last 500 transcript entries.

### Local media

Clanker-Code groups dated runs in `work/` with matching `Projekt/` folders using project names and recorded paths. When the main work directory is empty, the game can use a current or registered Clanker-Box, including the default Desktop box. Check **Work captures** for unmatched runs in a box. A session that references several conflicting projects stays unassigned.

For still images, use capture names or folders such as `checks/`, `verify/`, `tests/screenshots/`, `media/` or `showcase/`. Other supported media can also appear directly in a project or run. The gallery skips links, protected names and common source, dependency and cache folders. The Work list can still show filenames and sizes. The gallery has no fixed item count.

| Media | Recognized extensions | Local tools |
| --- | --- | --- |
| Still images | JPG, JPEG, PNG, BMP, WebP, AVIF, TIF, TIFF | FFmpeg |
| Animation and video | GIF, APNG, MP4, M4V, MOV, MKV, WebM, AVI | FFmpeg and ffprobe for video sound |
| Audio with waveform | WAV, OGA, OGG, Opus, MP3, M4A, AAC, FLAC | FFmpeg |
| Documents | PDF | Poppler’s `pdfinfo` and `pdftoppm` |
| 3D meshes | GLB, glTF, OBJ, STL, PLY, FBX, BLEND | Blender, Bubblewrap and `prlimit` |

For sound, install `mpv` or PipeWire’s `pw-play` and choose a working system audio output. FFmpeg needs the `fd` protocol and the relevant codecs. A missing player can leave video silent. A recognized file can still fail to preview if a decoder is missing or the file exceeds rendering limits.

The 3D preview uses neutral lighting and material. Use self-contained meshes with embedded geometry. External files, scene effects and animations are unavailable. The Linux helper expects `blender`, `bwrap` and `prlimit` in `/usr/bin`, with Bubblewrap support for `--ro-bind-fd`. Rendering has a 30-second timeout and a 6 GiB address-space limit.

The game receives display text, metadata and rendered frames over private pipes. It requests only catalogued items. Browsing leaves chats unchanged and makes no model calls. The local browser can request thumbnails. Paired clients cannot request the local gallery.

### Graphics and other clients

Linux x64 and arm64 packages include the game. A desktop session, Vulkan 1.1 driver and loader, SDL2, FreeType, Fontconfig and a system font such as DejaVu Sans are needed to play. Building from source also needs a C++23 compiler, their development headers, pkg-config, make and glslangValidator. Run `make -f native/Makefile game` from the directory with the app’s package.json.

On a local desktop, the web app can also open the native window. `/game-compact` keeps the map in the browser or opens the keyboard-friendly terminal grid. Remote clients, headless setups and systems without native game support keep these views. A paired viewer can explore only the session already visible on their device. The native window remains local. The app waits for it to close before a live update.

## Queued prompts

Click **Pause** beside one waiting prompt, or select it in the prompt queue and press **Alt+P**. It stays above the composer while other prompts continue. Use **Options** to edit or remove it. **Resume** sends it once if the chat is idle, or puts it back into the queue while the agent is busy. A scheduled prompt keeps its scheduled time. Paused prompts are excluded from bulk sends and merges.

This works independently of **Break** and **Hold for later**. A new message can release a held note. A paused message needs its own Resume. Text and file references survive restart. If a clipboard attachment cannot be recovered, reattach it before sending.

## Codex conversations

Each running Codex tab has its own adapter process, Codex app server and thread. Clanker-Code routes updates by thread ID. Two updated windows using the same state directory cannot both resume the same thread. Close the other tab first to move the thread. Explicitly resuming a saved chat continues its own history.

Separate tabs may still share the same files, account quota, profile defaults and project memory. Selected memory notes, project instructions and context explicitly passed to a worker can appear in another prompt. To keep project notes out of prompts, turn off Memory for the relevant setup. The status of one account or the timing of compaction is insufficient to identify a shared conversation.

## Daily usage and shared quotas

Choose **Usage history** under Workflow map or type `/usage`. Choose **90d** or **365d** to graph several months, **All** for the full archive, or **Custom** for specific dates. **Year** opens the separate calendar.

- Token and cost graphs open by session. Quota views start by workspace. The bars use the same colours as their legend. Hover over a segment or hold it on touch screens to see the name, amount and share. Use **F** or **Shift+F** in the terminal to reach thin segments. In the browser use arrow keys.
- **Split by** (**D**) changes what each color represents. Choose workspace, session, provider, harness, model, machine, agent role, token type or a single **Total**. For example, select two workspaces and split by model to compare their combined model usage.
- **Interval** (**I**) groups activity by hour, day, week or month. **Auto** uses daily bars for periods over 30 days. Weeks start on Monday. Days and months follow the local calendar. Partial first and last bars stop at the range boundaries.
- Limit the visible bars with **I** in the terminal or **Bars** in the browser. Hover over the graph and scroll up for newer dates or down for older dates. **Home** goes to the oldest bars and **End** to the newest. On a phone, drag the timeline slider. If the selected period fits, scrolling moves by whole periods. Totals and session lists cover the selected period, including dates outside the visible bars.
- **Local scale** (**Z**) starts checked. The axis runs from zero to the highest visible stack. Uncheck it to compare with the peak across all recorded activity for that interval, regardless of the chosen dates or filters. For **Cumulative**, the global maximum is the archive total. For **Quota**, it is 100%.
- **Stacked** shows each group over time. **Cumulative** (**G**) adds up each group as time passes. **Compare** ranks groups by period total. Press **V** to switch views and use the arrow keys to inspect intervals. Use the arrows beside the time axis to move through a longer range.
- **Agent role** separates the main agent from all subagents. **Token type** switches to Tokens and separates uncached input, cached input, cache writes and output. Counts with missing or inconsistent category details appear under **Unclassified**. Choosing API value from this split returns to Workspace.

- Press **B** to switch quickly between Workspace and Session. The 12 largest sessions by token count are shown separately. Provider, model and harness charts also combine smaller groups beyond the first 12. Each workspace keeps its own **Other sessions** total. Select any session to see it individually.
- Open **Sessions** (**T**) to search, check multiple rows and apply with **Ctrl+S**. You can also click checkboxes or press **Space** to compare up to 80 sessions. Picking sessions switches the graph to **Session**. Equal titles include short IDs. Select a row by name to focus it, or use **Show all** to clear the selection. For multiple machines or boxes choose **Source → Choose workspaces** and apply your selection. On web and phone, open **Sessions** or **Workspaces**, select the rows and choose **Apply**.
- Select **Year** and choose the year. **Back to graph** or **Y** returns to the previous time range. Each square represents a local calendar day. Move to a square for its totals. Empty cells can mean there is no recorded data.

The quota graph shows account readings. **Split by** estimates each group’s contribution in **percentage points** from positive changes between comparable readings, weighted by local tokens recorded in that interval. Paired computers are excluded. Choose **Total** for the original account readings. Resets start a new window. A starting balance or usage without attributable activity stays unallocated. These numbers cannot predict an individual model’s exact cost against the shared limit.

## AiTrash

Open the bin beside **Usage history**, enter `/memoryclean` (alias `/aitrash`), or start with criteria such as `/memoryclean old rotated logs and temporary render files`. A separate window opens in the local browser. Keep the originating tab open. If you refresh the window or leave it idle for 30 minutes, reopen the command and use **Saved reports**.

1. Choose local Clanker-Code data, the active box when running inside one, all registered boxes, or individual drives. **All locations** selects every listed location. The system drive covers your home folder. Choose one or more file types. **Any time** includes recent files. **Between** includes both limits in whole days since last modification.
2. Enter your criteria or select **Use local rules**. **Review scan** shows the locations and settings. Only **Start scan** begins the search.
3. Review the saved inventory. Each file has a path, age, size, reason and checkbox. Search narrows the rows on screen. **Select shown** and **Clear shown** affect those rows only. Hidden selections still count and appear in the final list.
4. Choose **Review selection**. Check the full list and size. **Change selection** returns to the checkboxes. **Move to Trash** authorizes just that list for one submission. If five minutes pass, review the selection again.

### What gets sent and stored

Prompt review uses the selected model and may cost up to ten requests of 40 candidates each. It sends your instructions and metadata including filtered base names, type, age, size and confidence. Keep private details out of the prompt. File contents and directory paths stay local. The model recommends IDs. If the model or adapter cannot complete a review, all paths start unchecked.

**Use local rules** runs without a model. On Linux, rules suggest temporary and cache files in recognized scratch folders and rotated logs in log folders once they are at least seven days old. Other matches require manual selection. **Learn from confirmed choices** stores counts by location type, file type, extension and age group. This can suppress suggestions like files you kept. **Forget learned choices** clears the counts. Learning is optional and cannot authorize a move.

AiTrash stores the prompt, settings, complete candidate paths, file identities and suggestions in a private JSON report under the current Clanker-Code state directory in `aitrash/`. **Saved reports** shows up to 30 recent reports with copyable paths. A separate receipt records moves, skips and failures. Reopening a completed report shows its receipt.

### Scan limits and safety

The scanner checks file metadata. It skips recognized software, package and install locations, repositories, credentials, conversation data, hidden entries, linked files and nested mounts. Recognition relies on names, directory markers and file attributes. Check unfamiliar files and generic archives yourself. Scans stop at 20,000 entries, 400 candidates or 48 nested levels. A partial report displays a warning. Narrow the scope before scanning again.

Only the local tool moves checked files. It verifies the report and rechecks locations, identities and age before moving each file. Linux also checks accessible open file descriptors. File use can change during a move. A refused Trash operation is reported as a failure. There is no permanent deletion fallback. Restore moved files from your system Trash or Recycle Bin.

## Review temporary files

- `/cleanprojekt` opens a picker for one folder, prioritizing matches from the active session.
- `/cleanprojekts` covers the project folders under this workspace’s `work/`. For a box that is the box’s own directory. Outside a box it is the Clanker-Code data directory. Neither command scans `Projekt/`.
- Select the age threshold, initially 30 days. Review old logs, temporary files and recognized intermediate files. The scan skips links, protected names, Git repositories, folders with `.keep`, and hard-linked files. It stops at 20,000 entries or 400 candidates. A partial result is labeled.
- Select individual entries or all listed candidates, then review the exact names before confirming. Files that change after the scan stay put. Trash uses the system’s `gio trash` command. On a system without that facility the operation fails closed. Restore files from the desktop Trash. Space is reclaimed when the Trash is emptied.
- **Draft AI review** is optional. Review up to 60 names and sizes in the draft before sending it to the active model. This uses tokens. The model proposes row numbers. After the answer, run the same command in the same chat to load the suggested selection. A confirmation is still required. The model cannot provide paths for the cleanup tool.

## Drop files into a prompt

Drag a file or several files onto the chat. The native Linux desktop accepts local file URIs. In a terminal, file drops depend on the terminal forwarding a paste. Use `clanker-window` for Alacritty on Wayland or `clanker-app` for the native desktop. Keep the receiving session open until conversion finishes. Check the chips before pressing Enter. On the web and phone, limits are 50 files, 20 MiB per file and 36 MiB combined.

## Choose a starting profile

A new profile starts with optional instructions and automatic follow-ups off. Your agent may still add its own instructions. Opening the picker, applying a preset or restoring built-ins works locally. Normal requests and added context can use model tokens.

Click **Use recommended settings** above **Tips** on Home or enter `/prebuild`. The aliases `/preset` and `/present` open the same picker. Choose **This conversation** for the current tab or **New conversations** to set a default. Other sessions keep their profiles. If your profile writes to a shared instructions file, switch to **System prompt** in `/mix` first.

Home shows `/prebuild`, `/box` and `/setup-tools` above **Tips**. If tools are missing, click the hint below the prompt to review the recommended setup instructions. Hold the pointer still over a supported control for nine seconds to see its explanation. Moving the pointer dismisses help.

| Preset | What it adds |
| --- | --- |
| Coding · Recommended | REA, light Anti-slop checks for code and evidence, language order and delivery quality. Creative mode stays off. |
| [VideoCreator](creator.md#videocreator-rehearsal) | Three styles, seven workflows, 17 Studio cards, 13 skills, strict review and a silent 1080p24 Vulkan study |
| GameDev | Language Order, seven Studio cards, strict Follow brief, Patch history and balanced Anti-slop. Creative mode starts off with video preferences retained. |
| Minimal | An empty profile with optional guidance, REA and Anti-slop off |
| Investigation | Systematic review, reproducibility guidance, REA and light evidence checks |

Use `/setups` and `/mix` to edit or hide bundled setups and preferences. `/restore` brings hidden entries back with your edits. `/restoreall` also returns edited built-ins to their original wording. Changes are backed up in `profile-recovery` under the Clanker-Code config folder. Both commands keep custom setups, account settings and unrelated Markdown files.

### Reset settings

At the bottom of `/prebuild` or `/settings`, choose the scope and confirm locally. **Cancel** is selected first.

- **Reset options** can clear just the current conversation's working profile. **Reset starter defaults** restores the starter switches and clears the default profile for new chats.
- **Factory reset Clanker-Code** resets the current user's settings. Inside a box, **Factory reset Clanker-Code Box** targets only that box. If the box shares settings, either reset switches it to a private copy and restarts it. Boxes that continue sharing follow changes to the main settings.

Both actions keep accounts, chats, projects and files. To undo a reset, open **Settings → Restore saved settings** and choose the dated `before-reset-` backup.

## Find a model

Open `/models` and type a provider, name, model ID or alias. Words can be in any order. Press **Ctrl+G** for Favorites, Recent and provider groups, or **Alt+Left** and **Alt+Right** to jump between groups. Check the context window and price when available. Choose effort with **Ctrl+E** on a supported model. **Ctrl+R** refreshes the catalog. In the web composer, use **Find** and the arrow keys to select a result.

## Choose a way to work

Click **Build**, **Plan** or **Chat** beside the prompt, or open `/agents`. Use Tab to cycle included modes. Open a row's settings to copy it, edit a custom mode or change the cycle. Review, Teach, Diagnose and Design are available without adding them to the initial rotation.

The second button is the setup. Open `/setups` or press Shift+Tab to cycle the selected profiles. Start with **Live**, **Clanker-Code** or **VideoCreator**. The folders also cover investigation, research, terrain, voice, source editing, retargeting and animation. **Live** returns to the working profile you had before choosing a saved setup. Use the system prompt target in `/mix` for independent tab profiles. A file target is shared.

| Action | Result |
| --- | --- |
| Ctrl+S on a picker row | Include or exclude it from the cycle |
| Ctrl+P on a picker row | Inspect its instructions and local token estimate |
| Save current as | Capture the working profile, test choices, auto-learn, delivery grouping, thinking display and transcript detail |
| New handwritten AGENTS.md | Save your Markdown as the complete profile section. Other active features and harness rules have their own sections. |
| New empty setup | Start with no selected layers |
| Right-click a custom profile | Edit, rename, move to a folder, remove or replace it with current settings |
| Alt+R | Reload the saved profile and discard temporary changes |

An asterisk means temporary edits. Change their lifetime to manual reload, leaving the tab or restarting Clanker-Code. Built-ins stay intact. While a setup is selected, editing covered sidebar controls changes this working copy. To update a custom template, use **Copy current settings to this setup**. Credentials, access grants, running services, schedules, model routing and pending prompts remain separate.

Each picker can expose **FULLAUTO**. It starts hidden. It matches words in ordinary prompts against the selected pool or all eligible entries locally. Choosing a mode supplies instructions within the existing access settings. For a strict planning session, select Plan yourself.

## Put active choices in order

In `/mix`, drag one numbered layer onto another to change the order in the working profile. Open a layer such as **Preferences** to move its selected entries the same way. **Ctrl+Up** and **Ctrl+Down** move the highlighted entry. You can also reorder active dictionaries and expression sets. The first creative style leads. Use **Preview composed prompt** to check the result before the next request.

The same controls in `/agents` and `/setups` change the Tab and Shift+Tab cycles. **Ctrl+S** still controls which entries belong to each cycle.

## Preference settings

Right-click **Preferences** in the sidebar or enter `/preference-settings`. Use `/preferences` to select cards. Use `/mix` to choose the current session, defaults for new sessions or a shared file. Rules are stored with that working profile, including when you save a setup.

**When to apply** sets how strongly the assistant should follow the selected guidance. The choices are **Be aware**, **When best**, **When necessary**, **Whenever possible**, **Only**, **ALWAYS** and **Always no matter what**. The sidebar shows the current setting. This controls how to use instructions the model receives. It does not schedule repeated messages.

**Apply everywhere** starts checked. To make one exception, choose **Technical preferences**, **Other parts** or **Harness options** and select an entry. You can also right-click a selected preference in the sidebar or use **Ctrl+W** on a card in the picker.

- A custom strength automatically unchecks **Apply everywhere**. Other entries still follow their shared setting. Unchecking the box yourself keeps each section at the current strength until you change it.
- **Exclude from context** keeps the selection and omits the corresponding text. A group exclusion covers its children. **Use shared setting** removes a single override. Checking **Apply everywhere** again clears all custom strengths and exclusions without changing your selections or reference detail.
- **Other parts** covers profile layers, selected entries and optional guidance such as communication, testing, memory and the checklist. Omitting guidance leaves tool permissions and mandatory checks in place. Earlier messages remain in the conversation.
- **Harness options** controls when the model should mention an available choice. This cannot enable the option, change a setting, share credentials or start a tool.

### In-context knowledge

This controls the reference section for choices you have not selected. The **Preference keywords** default lists the names of the other built-in technical preferences. **None** removes the reference. **All keywords** adds names of built-in settings, commands and library choices. **Full preferences** includes the other preference cards. **Full preferences and options** adds descriptions, keyboard shortcuts, choices and the complete built-in profile library.

Each of the three groups can independently use **None**, **Keywords** or **Full text**. To see the settings documentation without all the style text, choose **Full preferences and options** and set **Other profile choices** to **None**. The picker estimates how much context the reference will add. Full library text can exceed a model's context window. Check **Preview working profile** before sending.

The reference describes shipped options and how to find adapter-specific choices. It does not copy live configuration, saved credentials, conversations or custom profile libraries. Unselected choices are labeled as reference data. Pausing preferences hides the reference. Minimal and handwritten profiles start with no reference.

## Customize language preferences

In `/preferences`, choose **Language order** and press Enter to select it for the current scope. It is an optional Markdown card. Press Ctrl+E on it or another technical preference to edit your local copy and Ctrl+S to save. You can also edit `~/.config/clanker-code/agents/8-preferences/00-language-order.md` directly. Removing the override restores the shipped card. These choices do not change the compiler, the build system or other people's settings.

## Understand context

Open **Session Token Costs .md** on the right, one row below Harness settings, or use `/context-cost` or `/token-costs`. The report starts with the local inventory, waiting prompts and active instructions. **Usage so far** and **Recorded models** come last, including context occupancy, provider totals, cache reads and writes, worker usage and available API prices. A partial estimate indicates missing pricing or incomplete records. Worker tokens are included once in the total.

The local inventory estimates the size of active instructions, pending context, tools, expanded pastes, text attachments, the draft and waiting prompts. The estimate uses roughly four characters per token. These values overlap with context that an engine may already have and are displayed separately. Exact media, hidden instructions and provider-specific accounting can differ. Opening the preview makes no model request and never consumes a pending memory.

A footer warning such as **next ≈93%** appears if the draft crosses 90% of the window or reaches capacity. **next ≈limit** marks a configured threshold or a model price tier. The calculation uses current context plus draft text, active pastes and text attachments. It excludes media and hidden provider instructions. It leaves submission, compaction and accounting unchanged.

Auto-learn records project lessons in memory notes. Built-in modes, setups and creative defaults are fixed in the application source. A working profile is a separate copy. The memory tool rejects reserved settings names, directory traversal and redirected memory folders.

In `/mix`, **Skills** provides procedures and **Tools** adds independent tool references. Multiple skills using the same tool share one entry. Use [Testing](testing.md) for per-category checks or local human review. See [Communication](communication.md) for dictionaries, expressions and answer styles and [Voice](voice.md) for delivery cues and named voice presets. Auto-learn can be switched independently of retaining open memory notes.

In Orchestrator, **Selective** delegates independent work when parallel execution helps. **Any model · any reasoning level** includes the main agent's own combination. Available choices depend on the adapter, explicit exclusions and concurrency limits.

## Subagent profiles

Open **Profiles** on the map, the Orchestrator settings or `/worker-profiles`. The default is **Off**. **Same as orchestrator** follows the current session. **Live** uses the mix saved before selecting a preset. **Automatic** matches role and task keywords locally. Choose Clanker-Code, VideoCreator or a saved setup for a consistent personality. **Set by role** assigns individual exceptions. Changes apply to future assignments.

The map displays reported mode, personality, harness, model and variant where available. Opening it and matching a preset are local. Instructions actually sent to a worker use context. Claude workers receive them at dispatch. Native ACP workers require the adapter to expose and use the worker profile tool. Configuring a profile cannot add native delegation to an engine without that capability.

## Workflow map and current plan

Press **F** to fill the terminal or browser viewport. Use **Show all** to include completed work, **0** to fit the graph, **+** and **−** to zoom. **Esc** leaves full screen first. On very dense terminal maps a single cell can represent several nodes. Use the arrow keys to visit each node or switch to Details.

The **Plan** button below the map opens the latest plan from the main conversation. It follows native plan events, todo tools, explicit plan lists and Markdown checkboxes. Updates replace previous versions. A queued prompt does not retire the plan until delivery. A plan can reappear when reopening a conversation if the harness saved it in the transcript. Clanker-Code makes no extra request to generate checkboxes. The existing opt-in planning instructions are independent of this display.

## Editing text

Use Ctrl+A in an editor, Ctrl+C to copy and Ctrl+X to cut a selection. Pasting or typing over a selection takes one undo step. Ctrl+Z undoes and Ctrl+Y or Ctrl+Shift+Z redoes. Esc clears a selection first. An active selection takes precedence over clearing a draft or closing a dialog. Copies of prompt attachments use their original paths.

## Build and publish repositories

Click the destination above **Push** and **Release** or use `/git-remote` to choose an existing named remote. A GitHub remote displays **GitHub**. A workspace can have multiple destinations. After a selection, repositories without that remote appear as skipped. Review the branches and destinations in the preview. Only use these commands in projects whose build scripts you trust.

- **Push** (`/push-all`) previews a project repository or the repositories below a workspace folder. In a box it uses the box’s `Projekt` directory. From a home-directory session it targets the installed source checkout. It never searches your whole home directory.
- Check every branch, file list and build command. Edit **Commit message** if needed, then select **Build & push all**. The tool fast-forwards clean branches when possible, runs an npm build or Makefile where available, commits the reviewed changes and pushes the current branch. A project with no recognized build is marked in the preview.
- **Release** (`/release-all`) also bumps the patch version, updates the changelog and pushes an annotated version tag. GitHub projects use their tag release workflow when present or the GitHub CLI. Other Git hosts receive the tag. A separate public edition of Clanker-Code uses its filtered export.
- A changed file, unexpected branch, failed build or rejected push stops the job. Review the repository status before retrying. Each repository is pushed independently, so earlier changes or pushes may already be complete.

### Git Auto

With Auto off, Clanker-Code skips background remote discovery and waits until you open Files to fetch changed paths. If no reviewed checkouts remain, Auto stops. A temporarily conflicted checkout keeps its local approval while it recovers.

GitHub MCP access works independently of Auto. Saved servers connect at startup by default. To limit GitHub access to individual turns, open [MCP settings](mcp.md), choose GitHub and select **Allow on request**. Start a prompt with `@github` to ask about a repository even when the current folder has no Git checkout.

Right-click **Auto** beside **Break** or open `/git-settings`. Select **Commit locally**, **Build, commit & push** or **Build, push & release**. Click **Auto** or enter `/git-auto` even during a running turn. Review the repositories and select **Enable Auto**. A lit dot indicates Auto is on. Click again to stop it. A Git command in progress may finish.

**Commit locally** applies the open session’s choices to every tab and window in the same Clanker-Box. One window watches the reviewed checkouts under `Projekt/`. Closing the last window pauses monitoring. Reopening the box restores local Auto for matching checkouts. New repositories require a fresh review. Local commits need no remote and run no build. Editing the settings stops Auto until you approve the new choices.

For Push and Release, and for work outside a box, approval lasts for the current window. The workspace remembers your options.

| Trigger | What happens |
| --- | --- |
| After changes settle | Changes must settle for two checks, five seconds apart. Local commits include files edited since the review or restart. Editing a pending file includes that whole file. Untouched pending files stay out. |
| On a new version | A numeric package version increase or a new higher `vX.Y.Z` tag at HEAD triggers the action. Release uses that version. |
| On a timer | Choose 1–1,440 minutes. The first interval includes pending work. |

**Wait for idle** defaults to off. Switch it on to defer work until the monitoring window is idle. Each checkout settles independently. Local Auto waits for staged work and ongoing Git operations to finish in that checkout. If a file changes while the writer drafts a subject, Auto checks it again. Push and Release run the reviewed builds. Check **Last activity** for waiting states and errors.

**Commit writer** defaults to **GitHub Copilot · Auto** using your signed-in Copilot CLI. Choose **Subagent** to pick another model and effort level independently of the chat. Model requests include the action, file count and up to 24 filtered relative filenames and can count toward usage. **Local Git summary** avoids model calls and serves as the fallback when the writer is unavailable. Manual Push and Release keep your editable commit message.

## Manage delivery

Closing a working tab asks for confirmation. **Enter** cancels by default. **Close tabs to the right** skips tabs with pending work or drafts. Use **Ctrl+Shift+T** or `/reopen` to restore the most recently closed chat. Clanker-Code remembers up to 20 closed chats per folder across live updates and restarts. Use `/sessions` for older conversations.

Clanker-Code saves the queue as it changes, including while a new chat connects. Reopening can send ready prompts when the engine connects. Check the last reply before asking to continue interrupted work. The queue skips the request that was already in flight because it might have run tools. If an attachment was available only in memory, copy the saved text and attach the file again.

If the provider is temporarily unavailable or Codex returns empty history, the tab keeps its original session ID and waiting prompts. Use `/restart` in that tab to reconnect. If the provider reports a missing thread and Clanker-Code has a local conversation, it can open a linked replacement. It transfers waiting prompts after startup succeeds and includes recent history with the next ordinary prompt. Without recoverable context, waiting prompts stay on the original tab for review.

Open **Prompt queue** or `/prompts`. Drag a waiting row by its handle, or open it to edit, move, remove or schedule it. In chat, click **Edit** to change the prompt or **Remove** to confirm deletion. Ctrl+click **Remove** to discard that waiting prompt without confirmation. **⚙ Options** lists the available actions, including scheduling and merging. On web and phone, delivery can continue while you edit. If the prompt has changed or was sent, the editor keeps your draft for copying. Ctrl+S saves a multiline edit. In-flight requests and uncertain deliveries cannot be edited or silently resent.

- **Send now** is available on an individual queued, held or scheduled prompt. In the terminal use the row in chat, the message actions or the button in `/prompts`. On the web and phone, use the button on the message. Eligible Codex text can steer a running turn. Other messages are sent separately as soon as the engine is free. Active permissions, pauses and pending confirmations still apply.
- In Codex, open **Follow-ups** (`/queue`) and toggle **Send queued together**. Use **Yes** for one combined message, with blank lines between prompts, or **No** for a separate turn per prompt. Switch while a turn is running to change the next delivery. The same choice appears in phone Settings and beside Follow-ups in the terminal.
- Switch on **Organized** to number ready requests in queue order and send them as one message. This enables Together. Turning Together off clears Organized. Numbering is local and uses no extra model turn.
- Ctrl+click two waiting rows to merge them at the earlier position. Attachments and expanded pastes travel with the text. Prompts must have compatible delivery rules and times. Ctrl+click a move arrow to jump to the beginning or end, or choose **Move first** or **Move last** in the message actions.
- In `/prompts`, Ctrl+B changes this preference or restores the harness default. Codex and Claude default to one by one. Other ACP adapters default to grouping. Saved setups can override the default.
- Grouping is local. Changing the switch sends no request to a model and leaves held notes alone. Normal token usage applies when messages are sent. Native slash commands stay separate. Future scheduled prompts wait for their own time.
- Right-click a row to choose a local time. Ctrl+N or `/send-at` schedules a new prompt. Use `14:30` for the next occurrence or `2027-01-15 14:30` for a specific date.
- Keep the tab running. Held and scheduled prompts can be restored with the session. A missed timer becomes eligible when that session is active again. Pauses, authentication and permission holds can delay delivery. Moving a held or timed row leaves its eligibility unchanged.

## Connected sessions

In `/access`, **Native permissions** uses the connected Codex adapter's available presets. Confirming a change while busy queues it before subsequent work. Choose the active value to cancel the queued request. After a refused change, confirm the permissions again before sending. **New chat permissions** affects future Codex chats only. Full access can allow commands outside the project. See [Codex permissions](https://developers.openai.com/codex/agent-approvals-security/).

In **Session controls** on the left, **Thinking** shows or hides summaries supplied by the harness. **Collapsed / Expanded** sets their default display. These controls leave reasoning effort and context usage unchanged. Click a picture to open its original. On web and phone, file access and previews must both be enabled. An image copied from the clipboard can be cached in `$XDG_CACHE_HOME/clanker-code/image-originals` (normally under `~/.cache`). Clearing this folder removes those cached originals.
