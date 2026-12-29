# REA local inspection adapter

For installation and the terminal interface see [REA setup](../../docs/rea.md). This standalone command uses the optional local `rea-agents@7.2.0` installation. It runs independently of the app toggle. Use only files you own or have permission to inspect.

```sh
node tools/rea/index.js status
node tools/rea/index.js list
node tools/rea/index.js catalog
node tools/rea/index.js run auto ./sample.sqlite
node tools/rea/index.js run artifact,sqlite,byte-entropy ./sample.sqlite
node tools/rea/index.js project ./src
node tools/rea/index.js run artifact ./clip.opus
node tools/rea/index.js run javascript ./main.js
node tools/rea/index.js run api ./schema.graphql
```

Set `CLANKER_REA_CLI` to an absolute path to the trusted npm package's `scripts/rea.mjs` and `CLANKER_REA_NODE` to a compatible Node executable to override detection. The command prints one JSON object. For an inspection, `output` holds a formatted JSON string and `truncated` flags a partial report.

Use `list` for the integrated reader IDs and `catalog` for the installed upstream inventory. A single ID requests that reader. A comma-separated list selects compatible checks. `auto` considers all supported readers, independently of your terminal choices. See [Choose analyses](../../docs/rea.md#choose-analyses) for routing and coverage.

| Inspection | Single input | Size limit | Report |
| --- | --- | ---: | --- |
| artifact | REA-supported package, executable or asset | 128 MiB | Format counts and selected metadata. Media support covers Ogg Opus, XMA2 in RIFF and Bink 2. |
| javascript | .js, .jsx, .mjs, .cjs, .ts, .tsx, .mts or .cts | 4 MiB | Parser counts and up to 64 function names with line numbers in standard mode or 128 in complete mode. Analysis is limited to 1,000 semantic nodes. |
| api | OpenAPI JSON or GraphQL SDL | 32 MiB | Declaration and diagnostic counts. |
| javascript | Electron ASAR | 128 MiB | Source statistics for a packed application |
| Other reader IDs | One compatible regular file | 128 MiB | Counts and selected format metadata |

The `project` command accepts a specific source folder. The same [folder exclusions and limits](../../docs/rea.md#choose-analyses) as the local dialog apply. The agent interface only accepts individual files.

One file inspection shares a private snapshot across its readers and removes it on exit. Each check has an independent cache entry when called from the app. A failed reader leaves the other results visible. A timeout ends the whole inspection. REA receives a minimal environment. The adapter rejects CLI output over 8 MiB and defaults to a 30-second timeout. In auto mode, a skipped JavaScript worker, timeout or output overflow permits one structure-only retry on the same snapshot with the same overall deadline. This result is explicitly partial. Unsupported artifacts can receive a separate Clanker-Code structure report for a recognized PNG, PPM, JPEG, uncompressed WAVE or SPIR-V container. Invalid input, a failed runtime check or a denied request cannot trigger a substitute report. Treat the runtime and package as trusted executable code. The temporary directory does not provide an operating system sandbox.

## Report controls

The standalone CLI uses standard detail. The [app settings](../../docs/rea.md#report-options) default to complete detail. Command-line options follow the file name. Use each option once.

- `--detail` accepts summary, standard or complete.
- `--semantic-analysis` accepts auto, semantic or structure-only.
- `--max-semantic-nodes` accepts 250, 500 or 1000.
- `--artifact-fallback` accepts true or false.
- `--timeout-ms` accepts 15000, 30000, 60000 or 120000.

```sh
node tools/studio.mjs rea run javascript src/main.js --detail complete --semantic-analysis auto --max-semantic-nodes 500
node tools/studio.mjs rea run api schema.graphql --detail complete
```
