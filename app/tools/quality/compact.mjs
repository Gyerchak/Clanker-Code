import { readFileSync } from "node:fs"
import { stripVTControlCharacters } from "node:util"

// Check diagnostics before progress. A build step can itself report a failure.
const failure = /\b(?:err(?:or)?s?|fail(?:ed|ure|ures)?|fatal|panic(?:ked)?|caused by|exception|denied|not found|cannot|undefined reference|unresolved|segmentation fault)\b|(?:Error|Exception):|^\s*E\s{2,}/i
const result = /\b(?:test result|build (?:successful|succeeded)|finished|exit (?:status|code)|\d+ (?:passed|failed|skipped|errors?|warnings?|tests?)|added \d+ packages|found \d+ vulnerabilities)\b/i
const location = /:\d+\b|\(\d+,\d+\)|\bline \d+\b|^\s*(?:-->|File "|Traceback|at )/
const warning = /\bwarn(?:ing)?s?\b/i
const excerpt = 32
const progress = /^\s*(?:Compiling |Checking |Downloading |Downloaded |Building \[|npm (?:http|timing|silly|verbose) |test .+ \.\.\. ok$|ok \d+ - |\[\s*\d+(?:%|\/\d+)\])|\[\s*\d+%\]\s*$/

function shorten(line, width) {
  if (line.length <= width) return line
  const head = Math.floor(width / 2)
  return (line.slice(0, head) + "…" + line.slice(line.length - (width - head - 1))).toWellFormed()
}

export function compactLog(text, { maxLines = 60, maxChars = 8000 } = {}) {
  for (const [key, value] of Object.entries({ maxLines, maxChars })) {
    if (!Number.isSafeInteger(value) || value < 1) throw new RangeError(key + " must be a positive integer")
  }
  const lines = stripVTControlCharacters(text).split(/\r\n?|\n/)
  if (!lines.at(-1)) lines.pop()
  const originalLines = lines.length
  const originalChars = text.length
  const rank = new Uint8Array(originalLines)
  let last = -1, diagnostics = 0, chars = 0, count = 0
  for (let i = 0; i < originalLines; i++) {
    const line = lines[i].trimEnd()
    lines[i] = line
    if (!line || line === lines[i - 1]) continue
    const level = failure.test(line) ? 6 : result.test(line) ? 5 : warning.test(line) || location.test(line) ? 4
      : progress.test(line) ? 0 : 1
    if (!level) continue
    rank[i] = level
    if (level >= 4) diagnostics++
    last = i
    count++
    chars += line.length + 1
  }
  // If the entire log looks like progress, still show its last update.
  if (!count) {
    last = lines.findLastIndex(Boolean)
    if (last >= 0) {
      count++
      chars += lines[last].length + 1
      rank[last] = 1
    }
  }
  if (count === originalLines && count <= maxLines && chars - 1 <= maxChars)
    return { text: lines.join("\n"), originalLines, originalChars, omittedLines: 0, omittedDiagnostics: 0, truncatedLines: 0 }

  // Rank nearby context above ordinary output. Preserve the final outcome when space permits.
  // A fixed number of passes keeps the cost linear even for very verbose builds.
  for (let i = 0; i < originalLines; i++) {
    if (rank[i] !== 1) continue
    if (rank[i - 1] >= 4 || rank[i + 1] >= 4) rank[i] = 3
    else if (rank[i - 2] >= 4 || rank[i + 2] >= 4) rank[i] = 2
  }
  const kept = []
  // The omitted count is inline so even a one-line budget can carry a diagnostic.
  const reserve = "[… " + originalLines + " omitted, " + diagnostics + " diagnostics] "
  const brief = maxChars < reserve.length + 2 * excerpt + 1
  let budget = maxChars - (brief ? 2 : reserve.length)
  function take(i) {
    // Budget a readable excerpt for each line before sharing space between long lines.
    const cost = Math.min(excerpt, lines[i].length)
    if (budget <= 0 || (kept.length && cost > budget)) return
    kept.push(i)
    budget -= cost + 1
  }
  for (let level = 6; level > 0 && kept.length < maxLines && budget > 0; level--) {
    for (let i = 0; i < originalLines && kept.length < maxLines && budget > 0; i++) {
      if (rank[i] !== level || (i === last && kept.includes(last))) continue
      take(i)
      if (kept.length === 1 && maxLines > 1 && i !== last) take(last)
    }
  }
  kept.sort((a, b) => a - b)
  const omittedLines = originalLines - kept.length
  const omittedDiagnostics = diagnostics - kept.filter(i => rank[i] >= 4).length
  const marker = !omittedLines ? "" : brief ? "…" :
    "[… " + omittedLines + " omitted" + (omittedDiagnostics ? ", " + omittedDiagnostics + " diagnostics" : "") + "]"
  let remaining = maxChars - marker.length - (marker ? 1 : 0) - (kept.length - 1)
  let truncatedLines = 0
  // Allocate short lines first so long diagnostics can use the entire remaining budget.
  const output = kept.map(i => lines[i])
  const byLength = output.map((_, i) => i).sort((a, b) => output[a].length - output[b].length)
  for (const [index, i] of byLength.entries()) {
    const width = Math.floor(remaining / (kept.length - index))
    if (output[i].length > width) {
      output[i] = shorten(output[i], width)
      truncatedLines++
    }
    remaining -= output[i].length
  }
  const compact = output.length ? (marker ? marker + " " : "") + output.join("\n") : shorten(marker, maxChars)
  return { text: compact, originalLines, originalChars, omittedLines, omittedDiagnostics, truncatedLines }
}

if (import.meta.main && import.meta.url.endsWith("/quality/compact.mjs")) {
  const [file, ...extra] = process.argv.slice(2)
  if (extra.length || file === "--help") {
    console.log("Usage: node tools/quality/compact.mjs [file|-]")
    if (extra.length) process.exitCode = 2
  } else {
    try {
      const { text } = compactLog(readFileSync(file && file !== "-" ? file : 0, "utf8"))
      if (text) console.log(text)
    } catch (error) {
      console.error(error.message)
      process.exitCode = 1
    }
  }
}
