# Local anti-slop review

For the integrated panel, presets and usage settings see [Anti-slop optimization](../../docs/quality.md).

Run these commands from the repository root with the project dependencies installed. The CLI reads UTF-8 files or stdin and never writes to the input. All checks run locally in JavaScript. No service, model, credentials or separate linter are required.

```sh
node tools/anti-slop/cli.mjs check --level balanced "docs/release notes.md"
node tools/anti-slop/cli.mjs check --code-blocks --only code,design,motion reply.md
node tools/anti-slop/cli.mjs check --level strict --only design,motion web/style.css
printf '%s\n' 'Certainly! In order to start, click Run.' | node tools/anti-slop/cli.mjs preview
node tools/anti-slop/cli.mjs check --json --filename snippet.ts < example.ts
node --test test/anti-slop.test.js
```

With no command the CLI runs `check`. Use `-` for stdin, `--` before names beginning with a dash, and `--filename` to give stdin a format hint. Quote paths containing spaces. The CLI accepts several paths and prints one object per input with `--json`. A successful run exits 0. Findings in check mode set exit 1. Input errors and incomplete scans set exit 2.

## Choosing checks

Use `--only` with comma-separated IDs. All six groups run by default. Light catches a small set of direct patterns. Balanced adds context-sensitive checks. Strict also raises questions about style and implementation choices that often have reasonable explanations.

| ID | Examples |
| --- | --- |
| prose | Stock introductions, long connective phrases, promotional language |
| evidence | Anonymous attributions, unqualified promises, comparisons missing a baseline |
| structure | Duplicate lines, heading gaps, repeated list openings, scripted contrasts |
| code | Empty catch handlers, double casts, JSON copies, filtering to test existence |
| design | Missing focus outlines, clipped text, repeated cards, heavy backdrop blur |
| motion | Broad transitions, infinite loops, reduced motion hints, generic scene and audio cues |

Treat each finding as a review prompt. Patterns cannot establish authorship, verify a source, inspect rendered pixels, judge audio quality or determine whether an abstraction is justified. Check surrounding lines, linked styles and runtime behavior. The scanner recognizes common English and some Polish wording. It uses line-based patterns with limited state for Markdown and source comments. Complex quoting, templating, multiline syntax and uncommon formats can produce misses or false positives.

## Reviewing Markdown code samples

By default, the standalone scanner skips fenced examples. Pass `--code-blocks` on the CLI or `codeBlocks: true` to `analyze` or `optimize` to check explicitly tagged source. Each block has independent comment and UI state. Findings use the enclosing document’s line numbers and share its filter settings, scan bounds and reporting limit. Preview never changes the fenced code.

Use backtick or tilde fences with up to three leading spaces. The first word of the info string selects the language, ignoring case. Supported tags include `javascript`, `js`, `mjs`, `cjs`, `typescript`, `ts`, `mts`, `cts`, `jsx`, `tsx`, `html`, `htm`, `css`, `scss`, `sass` and `less`. Untyped and unrecognized fences stay protected. The scanner handles ordinary top-level fences and skips Markdown blockquotes. It does not parse nested Markdown containers.

## Preview and API

`preview` prints a terminal-safe unified diff. Empty output means there are no suggested edits. JSON preview includes the proposed full text and individual changes with original positions. Only short local prose edits qualify, such as shortening “in order to” and trimming an introductory phrase before a clear subject. Review each edit for tone and meaning. The preview leaves evidence, code, UI, creative choices and structure to the author. It avoids common Markdown code blocks, quoted material, links, citations and lines with markup. Named files qualify for edits only in supported prose formats such as Markdown, plain text and reStructuredText. Without a filename the scanner infers the type from a short sample.

```js
import { analyze, optimize } from "./tools/anti-slop/index.mjs"

const options = { filename: "note.md", enabled: ["prose", "structure"], level: "balanced", limit: 30 }
const report = analyze("In order to begin, press Enter.", options)
const proposal = optimize("In order to begin, press Enter.", options)
console.log(report.findings, proposal.text)
```

Omit `enabled` for all filters. Pass `[]` to disable all. Locations use one-based lines and UTF-16 columns. Each rule reports at most once per line, even when several substitutions are possible. `counts` and `total` cover all matches in scanned lines. `limit` defaults to 30 and caps displayed findings at 500. A preview suggests up to 500 changes independently of that display limit. The scanner examines complete lines within the first 1,048,576 UTF-16 units, skipping lines longer than 8,192 units. The CLI caps each input at 4 MiB. Check `partial` for an unscanned tail, `skippedLines` for oversized lines and `truncated` for any incomplete scan or shortened report.

## Design references

The rules and edit logic are local implementations. The design review draws on [Impeccable](https://github.com/pbakaus/impeccable), [Hallmark](https://github.com/Nutlope/hallmark) and [anti-slop](https://github.com/miqdadbadjuber/anti-slop). The separation between phrasing, structure, evidence and careful editing reflects [Stop Slop](https://github.com/hardikpandya/stop-slop), [No AI Slop](https://github.com/petergyang/no-ai-slop) and [SlopMonster](https://github.com/ItsssssJack/SlopMonster). Focused diagnostics, short reports and questions about unnecessary layers draw on [Token-Saver](https://github.com/ppgranger/token-saver), [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop) and [Ponytail](https://github.com/DietrichGebert/ponytail).
