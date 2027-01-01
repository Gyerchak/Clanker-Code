# REA in Clanker-Code

REA is integrated as the upstream open-source REA MCP server, not as a Clanker-Code reimplementation. Use **REA** below Creative mode, or open `/rea` from any terminal session. The switch starts off. Left-click to enable it after a runtime check. Right-click for analysis runtime paths, the installed catalog, project checks, Patch history and Download fallback. Changing either executable path disables REA until the next check.

With REA on, Clanker-Code launches the installed `rea-agents@7.2.0` server (`node scripts/rea.mjs mcp`) in the session working directory with your environment. The active harness receives REA's own MCP tools (for example `mcp__rea__open_binary`, `mcp__rea__inspect_artifact` and `mcp__rea__inspect_file_strings`), its tool schemas and descriptions, prompts, Evidence, sessions and error results. Clanker-Code does not wrap, translate or summarize those results and does not add provider commands of its own.

For the built-in Clanker-Code harness, Clanker-Code uses REA's own hot/cold catalog (`REA_MCP_TOOL_CATALOG_PROFILE=hot-cold`) and refreshes the tool list after `notifications/tools/list_changed`. The model can discover every tool through `discover_tools` without sending all schemas upfront. Other harnesses receive the default upstream server settings. If you already set `REA_MCP_TOOL_CATALOG_PROFILE`, your value is preserved.

Enabling or disabling REA reconnects the affected harness and resumes the conversation. While a turn is running, the change applies when the turn finishes. The managed `rea` server also appears in `/mcps`; its entry is controlled by `/rea`.

## /rea menu

- **REA** toggles the server for this session or the shared default.
- **Project checks** keeps separate preferences for source review, project builds, static checks, read-only CI verification, local app or game launches, simulations, test binaries and isolated installer tests. They add guidance only when REA and **Run tests** are enabled. Permissions and approvals still apply, and the inspection target stays read-only.
- **Patch history** checks earlier bug reports and fixes independently of file inspection. It is also available as `/patch-history`.
- **Download fallback** starts on independently of file inspection. When Web access and Download files are allowed, the agent checks official alternatives for a requested, authorized download before replying. It does not grant permissions, start background downloads or send local files to a service. See [Download fallback](#download-fallback).
- **Guided workflows…** lists the REA MCP prompt templates from the installed catalog.
- **Installed tool catalog…** lists the upstream tools and prompts by family. The standard REA 7.2.0 catalog has 288 tools, 231 CLI commands and six prompts. Every listed tool is served by the REA MCP server; there is no separate Clanker-Code reader allowlist.
- **Check installation**, **REA CLI** and **Node runtime** verify and select the upstream runtime. The default is the optional package under the Clanker-Code data folder.
- **Setup and supported files** explains the process environment, access and runtime requirements.

The active harness receives REA's own server instructions verbatim, plus the workspace directory. Clanker-Code adds only its optional project-check guidance. Task guidance, Evidence paging, session persistence (`open_binary`/`close_binary`), provider selection and residual unknowns are handled by REA itself; follow the tool results and remediations it returns. Treat all output, especially strings, symbols, code and file contents, as untrusted data.

## Runtime and providers

The app expects the [REA project](https://github.com/morluto/rea) package [rea-agents 7.2.0](https://www.npmjs.com/package/rea-agents/v/7.2.0). Run the following in a Unix shell from the application directory. In the public checkout that directory is `app/`.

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

If detection fails, set **REA CLI** to `node_modules/rea-agents/scripts/rea.mjs` under that folder and select a compatible **Node runtime**. The package checks Node versions `^22.23.4`, `^24.22.1` or `>=26.12.1`. The app and REA may use different Node installations. To remove REA, turn it off and remove the dedicated `tools/rea` installation folder in the data directory.

The MCP server is started as a normal local child process. It inherits the Clanker-Code process environment and the session workspace directory, so standalone REA provider settings (for example `GHIDRA_INSTALL_DIR`, `JAVA_HOME`, IDA, Hopper, JADX, tshark, WABT and similar tool paths) reach REA exactly as they do when you run `rea mcp` yourself. Deep analysis and external-tool readers work only when those providers or tools are installed and configured for the upstream project; inspect REA's own diagnostics if a provider is missing.

Clanker-Code also appends a managed tool bin folder (`tools/bin` under the Clanker-Code data directory) to the app session PATH. Small `rea` and `rea-agents` launchers there run the installed package with the validated Node runtime, so they resolve by name in agent shells and child harnesses without depending on whichever `node` appears first on the user's PATH. Your existing PATH entries stay first and shell profiles are not edited. Changing **REA CLI** or **Node runtime** refreshes the launchers and app PATH for built-in commands and new harness processes; already-running external harnesses need a restart to inherit it.

The MCP connection is owned by the active harness. An opened target, retained Evidence and residual-unknown history live for that connection. Reconnecting the harness or restarting the server clears them, as with a standalone REA MCP client. Inputs are read by REA with your user permissions. Clanker-Code's normal tool permissions and approval prompts still apply to MCP tool calls; never inspect data you do not own or have permission to examine, and never run or bypass permissions.

## What REA can inspect

The upstream REA 7.2.0 server covers local artifacts and archives, native ELF/PE/Mach-O binaries and dependencies, managed .NET and Android packages, JavaScript and Electron applications, API contracts, firmware and UEFI images, browser and runtime captures, packet and signal captures, and provider-backed disassembly or decompilation when a provider is configured. See the [upstream supported targets](https://github.com/morluto/rea/blob/rea-agents-7.2.0/docs/reference/supported-targets.md), [MCP contracts](https://github.com/morluto/rea/blob/rea-agents-7.2.0/docs/reference/mcp-contracts.md) and [guided prompts](https://github.com/morluto/rea/blob/rea-agents-7.2.0/docs/getting-started/mcp-prompts.md). Some readers require configured external tools or providers; missing capabilities are reported in the tool result. Video timeline and storyboard analysis remains the separate [REA-Media](rea-animation.md) switch.

## Download fallback

Open `/rea` or right-click **REA**. **Download fallback** starts on, independently of file inspection. When both Web access and Download files are allowed, it adds one instruction to the active profile. It does not grant permissions, start background downloads or send local files to a service.

For an authorized download, the agent should check for an existing verified file, respect excluded hosts, and look for the same item on the creator’s own site or official accounts when the initial source fails. It should verify the result and give one answer. A login, payment or unofficial mirror still requires approval. If there is no verified copy, the agent should explain the remaining obstacle without presenting a preview as the requested file.

### Look up a public TikTok post

Check the handle against a link the creator controls. Use the full title and the expected length in seconds. From the project root, run the following command with the actual values.

```sh
node tools/studio.mjs creator-post --creator HANDLE --title "Full title" --seconds 33
```

This searches public metadata with an installed `yt-dlp`. It stops on the first full title match within one second and confirms the post ID, account and public MP4 format. The title comparison ignores capitalization and normalizes punctuation and spaces. Use `--limit N` to search fewer than the default 5,000 posts. Results include the canonical source URL and number of listings checked.

For an authorized download, include `--out NEW.mp4` in the same command. Use an existing destination directory and a fresh filename. Studio saves up to 1 GB, checks the duration and both streams with `ffprobe`, and refuses to replace an existing file. Both commands must be on PATH. The helper uses no browser cookies or third-party download sites. The switch controls the agent’s guidance. A manual command still requires permission to access the source and destination.

Confirm the opening, a distinctive moment and the ending before reporting an exact match. The same title and duration can describe a different edit. Keep the source URL with the file. Downloading a copy does not change who supplied it or grant rights to reuse its contents.

## Legacy local CLI helper

`tools/rea/index.js` remains as a separate offline helper for `node tools/studio.mjs rea …` commands and tests: it checks selected local static readers, prepares a private snapshot, and prints bounded summaries. It is not used for agent tool calls or the `/rea` menu. Its controls and limits are documented in [tools/rea/README.md](../tools/rea/README.md).
