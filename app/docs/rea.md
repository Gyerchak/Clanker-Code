# REA in Clanker-Code

Use **REA** below Creative mode, or open `/rea` from any terminal session. The switch starts off. Left-click to enable the tool after a version check. Right-click for analysis choices, file selection, runtime paths and timeout. Changing either executable path disables the tool until the next check.

**Investigate one file** shows the report locally without a model request. Turn on REA to require `rea_inspect` for relevant supported workspace files. The agent sees each report it requests. Turning REA off cancels running inspections and blocks new calls through Clanker-Code.

## Choose analyses

Open **/rea → Analysis**. Search by check name or ID, then click a row or press Enter to toggle its checkbox. Use **Select all**, **Clear selections** or **Reset to defaults** to edit the draft. Choose **Apply** or press **Ctrl+S** to save. **Esc** cancels the draft. A saved empty list stays empty.

The three general checks preserve the previous automatic file routing. To add a SQLite inventory, for example, keep **Artifact** checked and select **SQLite schema** and **Byte distribution**. Choose **Investigate one file** and pick a local database. The report shows its container, schema counts and byte statistics. No table rows are requested.

- A selection is a list of eligible checks. Clanker-Code uses the file name and header to skip incompatible ones. All applicable readers share one private snapshot and one deadline. Readers may need a specific file variant or embedded metadata.
- Combined reports identify skipped checks by count, show failures separately and keep the results of successful checks. Treat a partial report as incomplete. A missing count does not prove that the file lacks that feature.
- Open **Installed tool catalog** to search the local REA inventory by family or name. **Integrated** means there is a Clanker-Code reader. **Upstream only** means the entry is for reference. Catalog entries cannot register commands. The standard REA 7.2.0 catalog lists 288 tools, 231 CLI commands and six prompts.
- **Inspect source folder** is a separate local action. Confirm a specific JavaScript or TypeScript project. Scanning stops at 128 sources, 4 MiB total, 4,096 directory entries or 16 nested levels. It skips linked entries, empty files, hidden folders, common dependency and build folders, and names indicating secrets or configuration. Source code can still contain private data. Only select a folder you can inspect.

For the agent tool, provide `file` alone to use the saved choices. Use `analysis` for one explicit check or `analyses` for a list of compatible checks. Files remain subject to workspace permissions. Agents cannot select a folder through this tool.

In the built-in Clanker-Code Plan and Build modes, a successful Read of a recognized source or contract can trigger a separate permission check for the applicable selections. This also covers Maven and Gradle metadata when selected. A repeated Read in the same turn keeps any denial visible. You can explicitly retry the inspection. An edit, a shell command or changes to inspection settings invalidate remembered checks. Chat mode has no tools.

### When an inspection cannot finish

- **Outside the workspace** means the file resolves beyond the current workspace, including through a link. In a box, use paths relative to its root. You can choose an external file yourself in `/rea` for a local report.
- **Approval denied** or an unavailable approval reviewer means the tool did not run. The app keeps that decision in place. Check the original approval message before trying again.
- **Unsupported format** means the installed analyzer could not identify the input. For valid PNG, JPEG, PPM, uncompressed WAVE and SPIR-V files, Clanker-Code can return a labeled structural report. It checks the container without rendering images, decoding audio or running shaders. Use `/rea-media` for video analysis.
- **Partial syntax results** flag a parse problem or limited coverage. In Auto mode, if the worker skips a file or hits its time or output limit, REA can try once more for syntax counts within the original deadline. A counts-only report omits the function list.
- **Unchanged file** means the same approved bytes already have a report in this app process. Each new inspection still checks scope, reads the current bytes and verifies the runtime. Only the last 96 sanitized reports are retained in memory. Rejected calls and syntax-only retries never populate this cache.

External agents receive the requirement on each ordinary prompt. Their tool calls depend on the adapter, model and permissions. Check the activity log for `rea_inspect` and its result. If the tool is unavailable, open `/rea` for the local check. The toggle does not restart a conversation or submit another prompt.

**Patch history** starts off. Open `/rea` to find its independent toggle, or use `/patch-history`.

For video timelines and storyboards use [REA-Media](rea-animation.md), the separate switch below REA. Open `/rea-media` or its alias `/rea-animation`.

## Project checks

Open **REA → Project checks**. Use **Select all**, **Clear selections**, or change one row. All eight choices start selected. Clanker-Code includes them in the instructions for the current harness and its workers when REA and **Run tests** are enabled.

- Review and edit source for the requested task, compile the project, make static checks and read CI results.
- Launch the local application or game, run simulations, run test binaries and test installers in isolation.

A check mark records a preference. A paused row keeps the choice for later. The harness must allow testing. Reading CI also needs web access and installer checks require installation access. The menu never starts a process, changes approval policy or grants permissions. Project work must be separately authorized. An inspection target stays read-only and cannot be launched by REA. Required inspections still apply when an optional project check is off.

## Report options

Use **REA → Report options**. The same choices apply to manual inspections and agent calls.

| Setting | Choices |
|---|---|
| Report detail | Summary gives totals. Standard adds format counts and up to 64 functions. Complete, the app default, adds up to 128 functions, semantic node and coverage counts, largest package member sizes by format, and declared API method or GraphQL type counts when available. |
| JavaScript analysis | Auto retries syntax counts once for a worker timeout, output overflow or skipped analysis. Semantic requires graph information. Structure-only asks for syntax statistics on the first attempt. |
| JavaScript node budget | 250, 500 or 1,000 per file. The worker keeps its existing 256 MiB memory and 10-second analysis limits. |
| Local format fallback | Enabled by default for recognized image, WAVE and SPIR-V files reported as unsupported by REA. |

A retry uses the original snapshot and deadline. It does not repair invalid encoding or establish semantic coverage. Changing the options separates cached results. Complete detail still limits output and omits raw code, archive member paths and network routes.

The [upstream REA project](https://github.com/morluto/rea) also has workflows for native analysis providers, recording running applications and inspecting browser or network activity. This integration handles local static inputs only. It has no unrestricted command dispatcher, process attachment, live capture or automatic credential access.

## Download fallback

Open `/rea` or right-click **REA**. **Download fallback** starts on, independently of local file inspection. When both Web access and Download files are allowed, it adds one instruction to the active profile. It does not grant permissions, start background downloads or send local files to a service.

For an authorized download, the agent should check for an existing verified file, respect excluded hosts, and look for the same item on the creator’s own site or official accounts when the initial source fails. It should verify the result and give one answer. A login, payment or unofficial mirror still requires approval. If there is no verified copy, the agent should explain the remaining obstacle without presenting a preview as the requested file.

### Look up a public TikTok post

Check the handle against a link the creator controls. Use the full title and the expected length in seconds. From the project root, run the following command with the actual values.

```sh
node tools/studio.mjs creator-post --creator HANDLE --title "Full title" --seconds 33
```

This searches public metadata with an installed `yt-dlp`. It stops on the first full title match within one second and confirms the post ID, account and public MP4 format. The title comparison ignores capitalization and normalizes punctuation and spaces. Use `--limit N` to search fewer than the default 5,000 posts. Results include the canonical source URL and number of listings checked.

For an authorized download, include `--out NEW.mp4` in the same command. Use an existing destination directory and a fresh filename. Studio saves up to 1 GB, checks the duration and both streams with `ffprobe`, and refuses to replace an existing file. Both commands must be on PATH. The helper uses no browser cookies or third-party download sites. The switch controls the agent’s guidance. A manual command still requires permission to access the source and destination.

Confirm the opening, a distinctive moment and the ending before reporting an exact match. The same title and duration can describe a different edit. Keep the source URL with the file. Downloading a copy does not change who supplied it or grant rights to reuse its contents.

## Install the optional runtime

The adapter uses the [REA project](https://github.com/morluto/rea) and expects the [rea-agents 7.2.0 package](https://www.npmjs.com/package/rea-agents/v/7.2.0). Run the following in a Unix shell from the application directory. In the public checkout that directory is `app/`.

```sh
tool="${XDG_DATA_HOME:-$HOME/.local/share}/clanker-code/tools/rea"
npm install --prefix "$tool" --ignore-scripts --omit=optional --no-audit --no-fund rea-agents@7.2.0
node tools/studio.mjs rea status
```

In Windows PowerShell use the corresponding directory under your home folder.

```powershell
$tool = Join-Path $HOME '.local/share/clanker-code/tools/rea'
npm install --prefix "$tool" --ignore-scripts --omit=optional --no-audit --no-fund rea-agents@7.2.0
node tools/studio.mjs rea status
```

If detection fails, set the **REA CLI** path to `node_modules/rea-agents/scripts/rea.mjs` under that folder and select a compatible **Node runtime**. The package checks Node versions `^22.23.4`, `^24.22.1` or `>=26.12.1`. The app and REA may use different Node installations. To remove REA, turn it off and remove the dedicated `tools/rea` installation folder in the data directory. Keep the application adapter.

## What the tool reads

| Analysis | Input | Local result |
| --- | --- | --- |
| Artifact | Supported local binary, package, image or audio file | Format counts or a labeled structural report |
| JavaScript and TypeScript | JS, JSX, MJS, CJS, TS, TSX, MTS, CTS or Electron ASAR | Syntax counts, declaration names and line numbers when available |
| API contracts | OpenAPI JSON and GraphQL SDL | Declaration and diagnostic counts |
| Files and packages | SQLite, wheels, NuGet, VSIX, Debian, Maven, Gradle, model files and saved Playwright traces | Schema and package counts, model totals, trace events and optional byte statistics |
| Languages and runtimes | Python bytecode, BEAM, V8, Electron, Go, Rust, UniFFI, IL2CPP, LabVIEW, GPU and EVM files | Build, module, object and interface counts |
| .NET and Android | Managed assemblies, BAML, APK, AAB and Flutter APKs | Member, resource, interop, manifest and signing metadata |
| Native files | ELF, PE, Mach-O, DWARF, kernel and firmware files, device trees | Structure, dependency, declaration and section totals |
| Windows and Apple | PE, shortcuts, event logs, crash reports and Foundation archives | Tables, event, thread and object counts. Additional Mach-O and property list readers require macOS. |

Use only material you own or have permission to inspect. Clanker-Code gives the trusted runtime a temporary copy. It never launches the input. The [upstream REA 7.2.0 catalog](https://github.com/morluto/rea/blob/rea-agents-7.2.0/docs/reference/mcp-contracts.md) also covers work that needs running applications, separate providers or device access. Those operations, arbitrary commands and network targets are outside this adapter. The Studio CLI runs independently of the terminal switch. See [limits and examples](../tools/rea/README.md).
