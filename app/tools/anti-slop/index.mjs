import { filters, rules } from "./rules.mjs"
export { filters }

const levels = ["light", "balanced", "strict"]
const maxLength = 1024 * 1024
const blank = value => " ".repeat(value.length)
const prose = new Set(["prose", "evidence", "structure"])
const extension = name => name.split(/[\\/]/).pop().split(".").pop().toLowerCase()

// Only explicitly tagged languages opt in. Never infer a language from a block's body.
function blockMode(info) {
  const language = info.trimStart().split(/\s/, 1)[0].toLowerCase()
  if (/^(?:[cm]?[jt]s|javascript|typescript|node|nodejs|jscript|es6)$/.test(language)) return "code"
  if (/^(?:html?|xhtml|jsx|tsx|javascriptreact|typescriptreact)$/.test(language)) return "ui"
  if (/^(?:css|scss|less|sass)$/.test(language)) return "css"
}

function format(filename, input) {
  const ext = extension(filename)
  if (/^(?:css|scss|less|sass)$/.test(ext)) return "css"
  if (/^(?:html?|jsx|tsx|vue|svelte|astro)$/.test(ext)) return "ui"
  if (/^(?:[cm]?[jt]s|cpp|cc|cxx|c|hpp|h|java|cs|rs|go|kt|swift|php)$/.test(ext)) return "code"
  if (/^(?:txt|md|markdown|mdx|rst|readme)$/.test(ext)) return "text"
  if (/^ {0,3}(?:`{3,}|~{3,})/m.test(input)) return "text"
  const sample = input.slice(0, 2048)
  if (/<(?:html|div|style|main|section|h1|button)\b/i.test(sample)) return "ui"
  if (/(?:^|[{;])\s*(?:outline|transition|animation|background-clip|backdrop-filter)\s*:/im.test(sample)) return "css"
  if (/^[ \t]*(?:const |let |var |function |interface |class |import |export |try\s*\{|catch\s*[({])/m.test(sample)) return "code"
  return filename ? "unknown" : "text"
}

// Preserve UTF-16 offsets when masking strings, comments and quoted prose.
function maskSource(line, state, css) {
  let out = "", start = 0
  for (let i = 0; i < line.length; i++) {
    if (state.quote) {
      if (state.quote !== "*/" && line[i] === "\\") { i++; continue }
      if (!line.startsWith(state.quote, i)) continue
      i += state.quote.length - 1
      state.quote = ""
      out += blank(line.slice(start, i + 1))
      start = i + 1
    } else if (!css && line.startsWith("//", i)) {
      return out + line.slice(start, i)
    } else if (line.startsWith("/*", i) || "'\"`".includes(line[i])) {
      out += line.slice(start, i)
      start = i
      state.quote = line[i] === "/" ? "*/" : line[i]
      if (state.quote === "*/") i++
    }
  }
  if (!state.quote) return out + line.slice(start)
  if (state.quote.length === 1 && state.quote !== "`" && !line.endsWith("\\")) state.quote = ""
  return out
}

// Limit each search to the next delimiter, including on malformed or unfinished comments.
function maskMarkup(line, state) {
  let start = 0, out = ""
  while (start < line.length) {
    if (state.htmlComment) {
      const close = line.indexOf("-->", start)
      if (close === -1) return out
      out += blank(line.slice(start, close + 3))
      start = close + 3
      state.htmlComment = false
    } else {
      const open = line.indexOf("<!--", start)
      if (open === -1) return out + line.slice(start)
      out += line.slice(start, open)
      start = open + 4
      out += "    "
      state.htmlComment = true
    }
  }
  return out
}

const protectedText = /`+[^`]*`+|"[^"]*"|“[^”“„]*”|„[^”“„]*”|«[^«»]*»|(?<!\p{L})'[^']+'(?!\p{L})|‘[^‘’]*’|https?:\/\/\S+|\[[^\[\]]+\](?:\([^()]*\))?|<[^<>]+>/gu
const citation = /https?:\/\/|\[[^\[\]]+\]|\([^)]{0,80}(?:19|20)\d\d\)|\bdoi:/i
const baseline = /\b(?:than|compared (?:to|with)|versus|vs|niż|od|w porównaniu)(?!\p{L})/iu
// Limit preface removal to complete openings with a clear subject. Preserve modality
// and first-person qualifiers. The subject itself may be a proper name or acronym.
const preface = /^(?:in today['’]s fast[- ]paced world, )?(?:it(?:'s|’s| is) (?:important to note|worth noting) that |warto zauważyć, że )(the|we|you|our|my|this|these|ten|ta|to|nasz|nasza)(?= )/i
const repeatLead = /^(?:[-*+] |\d+[.)] )(\p{L}+[ \t]+\p{L}+)\b/u

function scan(text, { filename = "", enabled = filters.map(f => f.id), level = "balanced", limit = 30, codeBlocks = false } = {}, preview) {
  if (typeof text !== "string" || typeof filename !== "string") throw new TypeError("Expected text and filename strings")
  if (typeof codeBlocks !== "boolean") throw new TypeError("Expected boolean codeBlocks")
  if (!levels.includes(level)) throw new RangeError("Choose light, balanced or strict")
  if (!Array.isArray(enabled) || enabled.some(id => !filters.some(f => f.id === id))) throw new RangeError("Unknown anti-slop filter")
  if (!Number.isInteger(limit) || limit < 0) throw new RangeError("Expected a non-negative integer limit")
  const active = new Set(enabled)
  const rank = levels.indexOf(level)
  const selected = rules.filter(([id, threshold]) => active.has(id) && levels.indexOf(threshold) <= rank)
  const findings = [], changes = [], pieces = []
  const counts = Object.fromEntries(filters.map(({ id }) => [id, 0]))
  const partial = text.length > maxLength
  const input = partial ? text.slice(0, text.lastIndexOf("\n", maxLength - 1) + 1) : text
  const documentMode = format(filename, input)
  const markdown = documentMode === "text" || documentMode === "unknown"
  let state = { cards: 0 }
  let total = 0, skippedLines = 0, offset = 0, cursor = 0, line = 0
  let fence, frontMatter, heading = 0, previous, starter, run = 0, quoted
  function report(filter, id, index, message, fix, at = line) {
    counts[filter]++
    total++
    if (findings.length < Math.min(limit, 500)) findings.push({ id, filter, line: at, column: index + 1, message, fix })
  }
  function finishSource() {
    if (rank === 2 && state.firstMotion && !state.reduced && !state.skipped) {
      report("motion", "motion-preference", state.firstMotion.index, "No reduced-motion hint found in this input.", "Check shared styles and offer a static alternative for continuous movement.", state.firstMotion.line)
    }
  }
  for (const raw of input.split("\n")) {
    line++
    const start = offset
    offset += raw.length + 1
    const source = raw.replace(/\r$/, "")
    const oversized = source.length > 8192
    if (oversized) { skippedLines++; state.skipped = true }
    if (!source.length) { starter = undefined; run = 0; continue }
    if (markdown) {
      if (line === 1 && source.trim() === "---") { frontMatter = true; continue }
      if (frontMatter) { if (/^(?:---|\.\.\.)\s*$/.test(source)) frontMatter = false; continue }
      const marker = /^ {0,3}(`{3,}|~{3,})/.exec(source)
      if (fence) {
        if (marker && marker[1].startsWith(fence.marker) && source.trim() === marker[1]) {
          finishSource()
          fence = null
          state = { cards: 0 }
          continue
        }
        if (!fence.mode) continue
      } else if (marker && !quoted) {
        fence = { marker: marker[1], mode: codeBlocks && !oversized && blockMode(source.slice(marker[0].length)) }
        previous = starter = undefined
        state = { cards: 0 }
        continue
      }
    }
    if (oversized) continue
    const mode = fence ? fence.mode : documentMode
    const isText = markdown && !fence
    if (isText) {
      if (quoted) {
        if (source.includes(quoted)) quoted = null
        continue
      }
      const quote = /^\s*(["“„«])/.exec(source)?.[1]
      if (quote) {
        const close = quote === '"' ? '"' : quote === '«' ? '»' : '”'
        if (!source.slice(source.indexOf(quote) + 1).includes(close)) quoted = close
        continue
      }
      if (source.length < 2 || /^(?:\s*>| {4}|\t|\s*\||\s*\[[^\[\]]+\]:)/.test(source)) continue
    }
    const visible = mode === "ui" ? maskMarkup(source, state) : source
    const code = isText ? "" : maskSource(visible, state, mode === "css")
    const content = isText ? source.replace(protectedText, blank) : !fence && mode === "ui"
      ? visible.replace(/<[^<>]*>|\{[^{}]*\}/g, blank).replace(protectedText, blank) : ""
    const visual = mode === "ui" ? visible : mode === "css" ? code : ""
    const trimmed = content.trim()
    const edits = []
    if (!trimmed) { starter = undefined; run = 0 }
    if (active.has("structure") && isText && trimmed) {
      const depth = /^(#{1,6})\s/.exec(trimmed)?.[1].length
      if (depth) {
        if (heading && depth > heading + 1) report("structure", "heading-gap", content.indexOf("#"), "Heading skips a level.", "Nest the section one level below its parent.")
        heading = depth
      }
      if (trimmed.length >= 24 && trimmed === previous && content === source)
        report("structure", "duplicate-line", content.indexOf(trimmed), "This line repeats the previous point.", "Keep one copy unless the repetition is intentional.")
      previous = content === source ? trimmed : null
      const lead = repeatLead.exec(trimmed)?.[1]
      run = lead && lead === starter ? run + 1 : 1
      starter = lead
      if (rank && run === 3) report("structure", "list-rhythm", content.indexOf(lead), "Three bullets start with the same phrase.", "Move shared wording into a lead-in if it helps scanning.")
      if (rank && content.split("—").length > 3) report("structure", "dash-cluster", content.indexOf("—"), "Several interruptions compete in one line.", "Try a sentence break where the thought changes.")
    }
    if (active.has("design") && rank && visual) {
      for (const match of visual.matchAll(/\bclass(?:Name)?\s*=\s*["'][^"'<>]{0,240}\b(?:card|rounded-(?:xl|2xl|3xl))\b/gi)) {
        if (++state.cards === 3) report("design", "card-grid", match.index, "Several surfaces use the same card treatment.", "Check whether grouping with spacing would make the primary task clearer.")
      }
    }
    if (active.has("motion")) {
      if (visual && /prefers-reduced-motion|motion-(?:safe|reduce):/.test(visual)) state.reduced = true
      const brief = /\b(?:generic (?:upbeat |corporate )?(?:background music|soundtrack)|(?:just |only )?(?:pan and zoom|scale and fade) (?:every|each) (?:shot|scene|image))\b/i.exec(content)
      if (rank && brief) report("motion", "generic-cue", brief.index, "The cue gives little direction for the scene.", "Tie the sound or movement to a specific beat, action or change in mood.")
    }
    const editable = preview && !fence && mode === "text" && content === source
      && !citation.test(source) && !/[<>{}|`"“”„]|\b[a-z]+:\/\/|^[#$]/i.test(source)
    for (const [filter, , id, pattern, message, fix, replace] of selected) {
      const value = prose.has(filter) ? content : filter === "code" ? code : visual
      if (!value) continue
      if (filter === "evidence" && (citation.test(source) || (id === "missing-baseline" && baseline.test(value)))) continue
      const match = pattern.exec(value)
      if (!match) continue
      if (id === "loop") state.firstMotion ??= { line, index: match.index }
      report(filter, id, match.index, message, fix)
      if (!editable || changes.length === 500) continue
      if (id === "empty-preface") {
        const index = edits.find(e => e.id === "stock-opening")?.before.length ?? 0
        const hit = preface.exec(source.slice(index))
        if (hit) edits.push({ filter, id, line, column: index + 1, before: hit[0], after: hit[1][0].toUpperCase() + hit[1].slice(1) })
      }
      if (replace === undefined) continue
      for (const hit of value.matchAll(new RegExp(pattern.source, pattern.flags + "g"))) {
        const before = hit[0]
        let after = typeof replace === "function" ? replace(before) : replace
        if (/^\p{Lu}/u.test(before) && after) after = after[0].toUpperCase() + after.slice(1)
        edits.push({ filter, id, line, column: hit.index + 1, before, after })
      }
    }
    for (const edit of edits.sort((a, b) => a.column - b.column)) {
      const position = start + edit.column - 1
      if (position < cursor || changes.length === 500) continue
      pieces.push(text.slice(cursor, position), edit.after)
      changes.push(edit)
      cursor = position + edit.before.length
    }
  }
  if (!partial) finishSource()
  findings.sort((a, b) => a.line - b.line || a.column - b.column)
  const result = { findings, counts, total, skippedLines, partial, truncated: partial || skippedLines > 0 || total > findings.length }
  if (preview) return { ...result, changes, text: pieces.join("") + text.slice(cursor) }
  return result
}

export function analyze(text, options) { return scan(text, options, false) }
export function optimize(text, options) { return scan(text, options, true) }
