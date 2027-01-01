# REA local CLI helper

The `/rea` switch and agent tool calls use the upstream REA MCP server directly; see [REA setup](../../docs/rea.md). This standalone helper remains available for offline local summaries through `node tools/studio.mjs rea …` and is not the agent integration. It uses the optional local `rea-agents@7.2.0` installation and runs independently of the app toggle. Use only files you own or have permission to inspect.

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

Use `list` for the helper's reader IDs and `catalog` for the installed upstream inventory. A single ID requests that reader. A comma-separated list selects compatible checks. `auto` considers all supported readers, independently of your terminal choices.

| Inspection | Single input | Size limit | Report |
| --- | --- | ---: | --- |
| artifact | REA-supported package, executable or asset | 128 MiB | Format counts and selected metadata. Media support covers Ogg Opus, XMA2 in RIFF and Bink 2. |
| javascript | .js, .jsx, .mjs, .cjs, .ts, .tsx, .mts or .cts | 4 MiB | Parser counts and up to 64 function names with line numbers in standard mode or 128 in complete mode. The default node budget is 5,000 per file (choices: 250, 500, 1,000, 2,500, 5,000 or 10,000); folder reports share a total cap of 16× the selected budget up to 20,000. Unknown semantic coverage stays a coverage note and does not block caching. |
| api | OpenAPI JSON or GraphQL SDL | 32 MiB | Declaration and diagnostic counts. |
| javascript | Electron ASAR | 128 MiB | Source statistics for a packed application |
| file-strings, firmware-architecture | Any local file or firmware image | 128 MiB | Fixed counts and scan windows; complete detail adds up to 64 sanitized string samples or ranked firmware candidate facts. Raw locations and rationales are omitted. |
| release-exposure | Local executable or Electron ASAR | 128 MiB | Fixed check status and severity counts, exposed check IDs, coverage totals and per-check results at complete detail; observation samples are omitted. |
| native-toolchain, flutter-build, protobuf-descriptors | Native image, Flutter APK or managed PE | 128 MiB | Toolchain verdict, Flutter build counts, or protobuf descriptor and dependency counts. |
| esp-nvs, uefi-nvram | ESP NVS slice or UEFI firmware image | 128 MiB | Partition, page, namespace, entry and firmware variable-store counts. |
| Other reader IDs | One compatible regular file | 128 MiB | Counts and selected format metadata |

The `project` command accepts a specific JavaScript or TypeScript source folder with the exclusions and limits below.

One file inspection shares a private snapshot across its readers and removes it on exit. Each check has an independent cache entry when called from the app; failed, partial and syntax-only results are not retained. A failed reader leaves the other results visible. A timeout ends the whole inspection. REA receives a minimal environment. The adapter rejects CLI output over 8 MiB and defaults to a 30-second timeout. In auto mode, a skipped JavaScript worker, timeout or output overflow permits one structure-only retry on the same snapshot with the same overall deadline. This result is explicitly partial. Unsupported artifacts can receive a separate Clanker-Code structure report for a recognized PNG, PPM, JPEG, uncompressed WAVE or SPIR-V container. Invalid input, a failed runtime check or a denied request cannot trigger a substitute report. If the configured temporary directory is unusable, the adapter tries `/tmp` before returning a clear error. Treat the runtime and package as trusted executable code. The temporary directory does not provide an operating system sandbox.

Complete detail follows REA's evidence fields wherever practical while keeping delivery bounded: structural names, paths, dependency and import identifiers, API operations, SQLite tables and columns, release check results, firmware candidate facts, build metadata and decoded string samples are included after sanitizing control characters and clipping lengths. Per-list caps mark the report truncated when they omit items. Raw source code, SQL rows, extra string payloads, archive byte contents and recovered descriptor contents are never copied into the summary. The `/rea` agent integration does not use this reduction; it receives REA's own MCP results.

## Report controls

The standalone CLI uses standard detail. Command-line options follow the file name. Use each option once.

- `--detail` accepts summary, standard or complete.
- `--semantic-analysis` accepts auto, semantic or structure-only.
- `--max-semantic-nodes` accepts 250, 500, 1000, 2500, 5000 or 10000.
- `--artifact-fallback` accepts true or false.
- `--timeout-ms` accepts 15000, 30000, 60000 or 120000.

```sh
node tools/studio.mjs rea run javascript src/main.js --detail complete --semantic-analysis auto --max-semantic-nodes 500
node tools/studio.mjs rea run api schema.graphql --detail complete
```

`--max-semantic-nodes` applies per source file (default 5000). Source-folder inspections also cap the application total at 16× that value up to 20000.
