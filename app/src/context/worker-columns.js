import { compactAgentModel, workerTitleParts } from "../../phone/tree.js"

// Measure only visible worker metadata, never transcript text or tool output.
// The host renders wide glyphs and clips the final cells at their real width.
export function workerColumns(width, rows) {
  const workers = rows.filter(row => row.worker)
  if (!workers.length) return
  const gap = width >= 84 ? 2 : 1
  const fit = (min, max, read) => workers.reduce((size, row) =>
    Math.min(max, Math.max(size, read(row)?.length || 0)), min)
  const harness = fit(7, width >= 94 ? 18 : 10, row => row.worker.harness)
  const model = fit(13, Math.min(30, Math.floor(width * 0.24)), row => row.worker.model)
  const variant = fit(7, width >= 94 ? 13 : 8, row => row.worker.variant)
  const free = width - 4 * gap - harness - model - variant
  if (free < 31) return { stacked:true }
  const name = Math.min(free - 15, fit(18, Math.floor(width * 0.25), row => workerName(row.title)))
  return { gap, name, harness, model, variant, detail:free - name }
}

export function workerName(title) {
  return workerTitleParts(title)[0].replace(/ Subagent$/, "")
}

export function workerFields(identity, grid) {
  const name = identity.harness || "Unknown"
  const short = {
    "DeepSeek Harness":"DeepSeek", "Google Antigravity":"Antigravity", "Mistral Vibe":"Vibe",
    "Nous Hermes Agent":"Hermes", "Claude Code":"Claude",
  }
  return {
    harness: name.length > grid.harness ? short[name] ?? name : name,
    model: compactAgentModel(identity.model, grid.model),
    variant: identity.variant,
  }
}

// Headings share the name column and the two cells used for the status icon.
export function workerHeading(category, grid) {
  const size = grid.name + 2
  // Use one heading style for every status, including the longer “finished”.
  const kind = category.split(" · ")[0]
  if (kind.length + " · finished".length <= size) return category
  const label = category.replace(" · ", " ")
  return kind.length + " finished".length <= size ? label :
    label.replace("Remote agents", "Remote").replace("Subagents", "Agents")
}

// When the counters fill the last column, show the selected task separately.
// Do not repeat identifiers or tool counts in this preview.
export function workerPreview(option, grid) {
  if (!option?.worker || !grid || grid.stacked) return
  const description = workerTitleParts(option.title)[1]
  const space = grid.detail - (option.footer ? option.footer.length + 1 : 0)
  return description.length > space ? description : undefined
}
