import { creatorState, creativeBrief, qualityOptions } from "../../tools/studio/creative.mjs"
import { allowedSources, generationInstruction } from "../../tools/studio/generation-policy.mjs"
import { mediumPreview } from "../../tools/studio/medium.mjs"
import { intervals, productionStudy } from "../../tools/studio/study.mjs"
import { createHash, randomUUID } from "node:crypto"
import { mkdirSync, readFileSync, renameSync, writeFileSync, rmSync } from "node:fs"
import path from "node:path"

// Export only the selected creative entries. Never serialize the profile,
// conversation, or project settings into a production file.
export function filmProfile(mix, choices, mode) {
  const paused = !!mix.preferencesPaused
  const bySlug = new Map(choices.map(c => [c.slug, c]))
  const picked = paused || mix.pausedGroups?.creativeStyle ? [] : [...new Set(mix.creativeStyle ?? [])]
  const profile = picked.flatMap(slug => {
    const item = bySlug.get(slug)
    if (!item) return []
    const { title, summary, category, body } = item
    const sha256 = createHash("sha256").update(body).digest("hex")
    return [{ slug, title, summary, category, body, sha256 }]
  })
  const creative = creatorState(mix)
  return { version: 1, paused, strength: mode.id, strengthText: mode.text,
    ...(creative.enabled && !paused ? { quality: qualityOptions(creative), video: creative.video,
      generation:{image:{allowed:allowedSources(creative,"image")},video:{allowed:allowedSources(creative,"video")}} } : {}),
    profile, missing: picked.filter(slug => !bySlug.has(slug)) }
}

export function saveFilmProfile(dir, id, data) {
  if (!id) return
  const key = createHash("sha256").update(id).digest("hex")
  const folder = path.join(dir, "film-profiles")
  const file = path.join(folder, key + ".json")
  const json = JSON.stringify(data, null, 2) + "\n"
  try {
    if (readFileSync(file, "utf8") === json) return file
  } catch (error) { if (error.code !== "ENOENT") throw error }
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  const tmp = file + "." + randomUUID() + ".tmp"
  try {
    writeFileSync(tmp, json, { flag: "wx", mode: 0o600 })
    renameSync(tmp, file)
  } finally { rmSync(tmp, { force: true }) }
  return file
}

export function directionPreview(data) {
  const lines = [data.paused ? "Preferences are paused." : data.strengthText]
  if (data.quality) lines.push(creativeBrief(data.quality))
  if (data.generation) lines.push(generationInstruction({enabled:true,generation:data.generation}))
  if (data.missing.length) lines.push("Unavailable styles · " + data.missing.join(", "))
  if (!data.profile.length) lines.push("Use the current brief alone.")
  for (const [i, style] of data.profile.entries())
    lines.push(`## ${i ? "Support " + i : "Lead"} · ${style.title}`, style.body, mediumPreview(style))
  if (["model","still"].includes(data.quality?.output)) {
    lines.push("## What to check in the asset",
      "Compare silhouette, contact, scale and surface response with the brief. Reopen the finished file and check material links, orientation and framing.")
    return lines.join("\n\n")
  }
  const lead = productionStudy(data.profile[0])
  if (lead) {
    const {seconds=3,fps=24} = data.quality ?? {}
    const { beats, check } = intervals(lead, seconds * fps, fps)
    lines.push("## Suggested rehearsal · " + seconds + " seconds at " + fps + " fps",
      beats.map(({ frame, phase }) => phase + " " + frame).join("  →  "), check,
      "Use the brief’s subject and timing. For a new shot use Studio plan with --pose and --adapt. Try compare --motion to review two takes together.")
  }
  lines.push("## What to check in the shot",
    "The current brief takes priority. Identify what the audience should notice first. Specify the composition, surfaces, light, movement, camera and sound that create that response. Give each supporting style one compatible job. Name one visible failure to check in the encoded take.")
  return lines.join("\n\n")
}
