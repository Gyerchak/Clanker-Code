# REA in Clanker-Code

Use **REA** below Creative mode, or open `/rea` from any terminal session. The switch starts off. Left-click to enable the tool after a version check. Right-click for analysis type, file selection, runtime paths and timeout. Changing either executable path disables the tool until the next check.

**Inspect a file** shows the report locally without a model request. Turn on REA to require `rea_inspect` for relevant supported workspace files. The agent sees each report it requests. Turning REA off cancels running inspections and blocks new calls through Clanker-Code.

In the built-in Clanker-Code Plan and Build modes, a successful Read of JavaScript, JSX, TypeScript, a GraphQL schema or an OpenAPI/Swagger-named JSON file triggers a separate permission check and inspection. A repeated Read in the same turn keeps any denial visible. You can explicitly retry the inspection. An edit or shell command invalidates the remembered decision for the affected files. Chat mode has no tools.

### When an inspection cannot finish

- **Outside the workspace** means the file resolves beyond the current workspace, including through a link. In a box, use paths relative to its root. You can choose an external file yourself in `/rea` for a local report.
- **Approval denied** or an unavailable approval reviewer means the tool did not run. The app keeps that decision in place. Check the original approval message before trying again.
- **Unsupported format** means the installed analyzer could not identify the input. For valid PNG, JPEG, PPM, uncompressed WAVE and SPIR-V files, Clanker-Code can return a labeled structural report. It checks the container without rendering images, decoding audio or running shaders. Use `/rea-animation` for video analysis.
- **Partial syntax results** flag a parse problem or limited coverage. If JavaScript analysis hits the worker time or output limit, REA can try once more for syntax counts within the original deadline. A counts-only report omits the function list.
- **Unchanged file** means the same approved bytes already have a report in this app process. Each new inspection still checks scope, reads the current bytes and verifies the runtime. Only the last 96 sanitized reports are retained in memory. Rejected calls and syntax-only retries never populate this cache.

External agents receive the requirement on each ordinary prompt. Their tool calls depend on the adapter, model and permissions. Check the activity log for `rea_inspect` and its result. If the tool is unavailable, open `/rea` for the local check. The toggle does not restart a conversation or submit another prompt.

For video timelines and storyboards use [REA-Animation](rea-animation.md), the separate switch below REA.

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
| JavaScript | One JS, JSX, MJS, CJS, TS, TSX, MTS or CTS file | Syntax counts, declaration names and line numbers |
| API | OpenAPI JSON or GraphQL SDL | Declaration and diagnostic counts |

Use only material you own or have permission to inspect. The adapter passes a private copy to the trusted runtime and never launches the input as a program. It offers these three read-only reports. Network targets and arbitrary REA commands are outside this integration. The standalone Studio command runs separately from the terminal switch. See [limits and examples](../tools/rea/README.md).
