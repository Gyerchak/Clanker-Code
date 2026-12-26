# REA in Agent Code

Use **REA** below Creative mode, or open `/rea` from any terminal session. The switch starts off. Left-click to enable the tool after a version check. Right-click for analysis type, file selection, runtime paths and timeout. Changing either executable path disables the tool until the next check.

**Inspect a file** shows the report locally without a model request. The optional `rea_inspect` agent tool reads one workspace file when enabled and requested. An agent sees the returned report as part of its conversation. Turning REA off cancels running inspections and blocks new calls through Agent Code.

## Install the optional runtime

The adapter uses the [REA project](https://github.com/morluto/rea) and expects the [rea-agents 7.2.0 package](https://www.npmjs.com/package/rea-agents/v/7.2.0). Run the following in a Unix shell from the application directory. In the public checkout that directory is `app/`.

```sh
tool="${XDG_DATA_HOME:-$HOME/.local/share}/agent-code/tools/rea"
npm install --prefix "$tool" --ignore-scripts --omit=optional --no-audit --no-fund rea-agents@7.2.0
node tools/studio.mjs rea status
```

In Windows PowerShell use the corresponding directory under your home folder.

```powershell
$tool = Join-Path $HOME '.local/share/agent-code/tools/rea'
npm install --prefix "$tool" --ignore-scripts --omit=optional --no-audit --no-fund rea-agents@7.2.0
node tools/studio.mjs rea status
```

If detection fails, set the **REA CLI** path to `node_modules/rea-agents/scripts/rea.mjs` under that folder and select a compatible **Node runtime**. The package checks Node versions `^22.23.4`, `^24.22.1` or `>=26.12.1`. The app and REA may use different Node installations. To remove REA, turn it off and remove the dedicated `tools/rea` installation folder in the data directory. Keep the application adapter.

## What the tool reads

| Analysis | Input | Local result |
| --- | --- | --- |
| Artifact | Supported local binary or package | Format counts and selected metadata |
| JavaScript | One JS, MJS or CJS file | Syntax counts, declaration names and line numbers |
| API | OpenAPI JSON or GraphQL SDL | Declaration and diagnostic counts |

Use only material you own or have permission to inspect. The adapter passes a private copy to the trusted runtime and never launches the input as a program. It offers these three read-only reports. Network targets and arbitrary REA commands are outside this integration. The standalone Studio command runs separately from the terminal switch. See [limits and examples](../tools/rea/README.md).
