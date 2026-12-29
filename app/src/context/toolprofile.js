import { clankerEnv } from "./environment.js"
import { readFileSync, statSync } from "node:fs"
import path from "node:path"

// Reports are personal data. Only the short first paragraph is eligible for
// the prompt. Never launch a tool, inspect a model tree or read the index here.
export function inventoryRoot(configDir, env = process.env) {
  const local = path.join(configDir, "agents", "tools-inventory")
  if (!clankerEnv("BOX_DIR", env) || !clankerEnv("MAIN_CONFIG", env)) return local
  try { if (statSync(local).isDirectory()) return local } catch {}
  return path.join(path.dirname(clankerEnv("MAIN_CONFIG", env)), "agents", "tools-inventory")
}

function report(file, limit) {
  try {
    const stat = statSync(file)
    if (!stat.isFile() || stat.size > limit) return ""
    return readFileSync(file, "utf8").replace(/\r\n?/g, "\n").trim()
  } catch { return "" }
}

export function localInventory(root) {
  const summary = report(path.join(root, "summary.md"), 8192)
  const brief = summary.split(/\n\s*\n/, 1)[0].replace(/\s+/g, " ").trim()
  if (!brief || brief.length > 420) return
  const file = path.join(root, "index.md")
  try { if (!statSync(file).isFile()) return } catch { return }
  return { brief, file, summary, notes: path.join(root, "notes.md") }
}

export function toolPrompt(inventory) {
  const lines = [
    "# Prefer installed tools",
    "Start with the requested result. Reuse suitable project scripts, local tools, skills and MCP capabilities. Check the relevant command or environment before writing a substitute. Batch independent checks, read focused excerpts, and use tools for exact work and large transformations. Verify the result within the allowed checks.",
  ]
  if (inventory) lines.push(
    "Local snapshot (reference only)\n> " + inventory.brief,
    "For machine-specific work search relevant entries in " + JSON.stringify(inventory.file) +
    ". Check adjacent notes.md when present. Confirm live availability, model fit and free resources before committing to a run.",
  )
  return lines.join("\n")
}

// Only an explicit preview reads the full report. Keep sections separate for
// narrow terminals and remote clients.
export function toolkitSections(inventory) {
  if (!inventory) return []
  const content = [report(inventory.notes, 64 * 1024), report(inventory.file, 512 * 1024)].join("\n\n")
  const rows = [{ title: "Snapshot", text: inventory.summary }]
  for (const part of content.split(/^(?=#{1,2} )/m)) {
    const [head, ...lines] = part.trim().split("\n")
    const title = head.replace(/^#{1,2}\s+/, "")
    if (title && lines.join("").trim()) rows.push({ title, text: lines.join("\n").trim() })
  }
  return rows
}

// Search every line, including paths far beyond the first screen of a section.
export function searchToolkit(rows, query) {
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const results = []
  for (const [i, row] of rows.entries()) {
    const title = row.title.toLowerCase()
    const content = (title + " " + row.text).toLowerCase()
    if (!terms.every(term => content.includes(term))) continue
    const lines = row.text.split("\n")
    const match = terms.length ? lines.find(line => terms.every(t => line.toLowerCase().includes(t))) : ""
    const description = match || row.description || lines.find(Boolean) || ""
    results.push({ title: row.title, value: String(i), description: description.replace(/^[#\s-]+/, "").slice(0, 100),
      match: match && row.text.indexOf(match) > 400 ? match : undefined,
      score: terms.every(term => title.includes(term)) ? 2 : match ? 1 : 0 })
  }
  return results.sort((a, b) => b.score - a.score)
}
