# REA local inspection adapter

For installation and the terminal interface see [REA setup](../../docs/rea.md). This standalone command uses the optional local `rea-agents@7.2.0` installation. It runs independently of the app toggle. Use only files you own or have permission to inspect.

```sh
node tools/rea/index.js status
node tools/rea/index.js list
node tools/rea/index.js run artifact ./clip.opus
node tools/rea/index.js run javascript ./main.js
node tools/rea/index.js run api ./schema.graphql
```

Set `ACODE_REA_CLI` to an absolute path to the trusted npm package's `scripts/rea.mjs` and `ACODE_REA_NODE` to a compatible Node executable to override detection. The command prints one JSON object. For an inspection, `output` holds a formatted JSON string and `truncated` flags a partial report.

| Inspection | Single input | Size limit | Report |
| --- | --- | ---: | --- |
| artifact | REA-supported package, executable or asset | 128 MiB | Format counts and selected metadata. Media support covers Ogg Opus, XMA2 in RIFF and Bink 2. |
| javascript | .js, .mjs or .cjs | 4 MiB | Parser counts and up to 64 function names and line numbers. Analysis is limited to 1,000 semantic nodes. |
| api | OpenAPI JSON or GraphQL SDL | 32 MiB | Declaration and diagnostic counts. |

Each run copies one regular file into a fresh private directory and removes it on exit. REA receives a minimal environment. The adapter rejects CLI output over 8 MiB and defaults to a 30-second timeout. Large or complex files can exceed these limits even when the file size fits. Choose a smaller input if that happens. Treat the runtime and package as trusted executable code. The temporary directory does not provide an operating system sandbox.
