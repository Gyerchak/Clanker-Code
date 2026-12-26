import { createReadStream } from "node:fs"
import { parseArgs, stripVTControlCharacters } from "node:util"
import { createTwoFilesPatch } from "diff"
import { analyze, filters, optimize } from "./index.mjs"

const usage = `node tools/anti-slop/cli.mjs [check|preview] [options] [--] [file ...]
Read stdin with - or no files. Preview prints a unified diff without writing files.
  --level light|balanced|strict   Default balanced
  --only id,id                   ${filters.map(f => f.id).join(", ")}
  --code-blocks                  Review typed Markdown code fences without editing them
  --filename name                Treat stdin as this file type
  --limit number                 Display up to 500 findings (default 30)
  --json                         Print one JSON object per input
  --help                         Show this help
Exit 0 for success, 1 for check findings, 2 for input errors.`

async function read(path) {
  const chunks = []
  let bytes = 0
  for await (const chunk of path === "-" ? process.stdin : createReadStream(path)) {
    bytes += chunk.length
    if (bytes > 4194304) throw new Error("Input exceeds 4 MiB")
    chunks.push(chunk)
  }
  const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks))
  if (text.includes("\0")) throw new Error("Expected UTF-8 text without NUL bytes")
  return text
}

const clean = value => stripVTControlCharacters(value).replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "")
async function main() {
  const args = process.argv.slice(2)
  const preview = args[0] === "preview"
  if (preview || args[0] === "check") args.shift()
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
    level: { type: "string" }, only: { type: "string" }, filename: { type: "string" },
    "code-blocks": { type: "boolean" },
    limit: { type: "string" }, json: { type: "boolean" }, help: { type: "boolean", short: "h" },
  } })
  if (values.help) return console.log(usage)
  const options = { codeBlocks: values["code-blocks"], level: values.level, enabled: values.only?.split(","), limit: Number(values.limit ?? 30) }
  analyze("", options)
  if (!positionals.length) positionals.push("-")
  if (positionals.filter(p => p === "-").length > 1) throw new Error("stdin may only be read once")
  for (const path of positionals) {
    const filename = path === "-" ? values.filename ?? "" : path
    const name = clean(filename || "<stdin>").replace(/\n/g, " ")
    const text = await read(path)
    const result = (preview ? optimize : analyze)(text, { ...options, filename })
    if (!preview && result.total) process.exitCode = 1
    if (result.partial || result.skippedLines) process.exitCode = 2
    if (values.json) console.log(JSON.stringify({ filename, ...result }))
    else {
      if (preview) {
        if (result.changes.length) {
          const patch = createTwoFilesPatch(name, name, text, result.text, "", "", { maxEditLength: 1000 })
          if (!patch) throw new Error("Diff is too large. Use --json for the proposed text.")
          process.stdout.write(clean(patch))
        }
      } else {
        for (const f of result.findings) console.log(`${name}:${f.line}:${f.column} [${f.filter}/${f.id}] ${f.message} ${f.fix}`)
        console.log(`${name} — ${result.total} findings, ${result.findings.length} shown`)
      }
      if (result.partial || result.skippedLines) console.error(`${name} — incomplete scan, ${result.skippedLines} long lines skipped`)
    }
    if (process.exitCode === 2) break
  }
}

main().catch(error => {
  console.error(clean(error.message))
  process.exitCode = 2
})
