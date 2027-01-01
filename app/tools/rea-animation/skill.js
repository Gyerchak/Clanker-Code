import { readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { toolRoot } from "../catalog.mjs"

// The upstream skill is bundled verbatim with its references and license.
// Keep the same loader contract as portable workflow cards.
const dir = join(toolRoot, "../skills/rea-video")
let cached

export function reaVideoSkillDir() {
  return dir
}

export function reaVideoSkill() {
  const file = join(dir, "SKILL.md")
  try {
    const stat = statSync(file)
    if (!stat.isFile() || stat.size > 32768) return
    const key = stat.mtimeMs + ":" + stat.size
    if (cached?.key === key) return cached.value
    const raw = readFileSync(file, "utf8").replace(/\r\n?/g, "\n")
    const match = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]+)$/)
    if (!match || !match[1].split("\n").includes("name: rea-video")) return
    const value = { dir, file, method: match[2].trim() }
    cached = { key, value }
    return value
  } catch { return }
}
