// The same boundary applies to the per-session prompt and shared Markdown.
export function preferenceSection(layer, body, mix, mode, continued = false) {
  if (mix.preferencesPaused || !body) return
  const boundary = continued ? "The same preference strength applies." :
    mode.text + " Quoted preferences apply only to relevant choices within the current request and permissions."
  const guidance = layer.key === "creativeStyle"
    ? " When applicable, the first selection leads. Give each support a compatible job. Translate the direction into original staging, light, materials and performance. Check the result against the request."
    : ""
  return `## ${layer.heading} · ${mode.title}\n\n${boundary}${guidance}\n\n${body.replace(/^/gm, "> ")}`
}

export function profileIntro(keys) {
  const lines = ["The current request takes precedence. Use relevant guidance within active permissions and access settings."]
  if (keys.some(key => ["role","logic","interpretation","workflow"].includes(key)))
    lines.push("Identify the intended result, constraints and evidence of success. Combine compatible methods into one proportionate approach. Check the result against the original goal.")
  if (keys.includes("knowledge"))
    lines.push("Treat reference notes as leads. Check changing facts against the current project or environment.")
  return lines.join(" ")
}

export function selectedSlugs(values, renamed) {
  return [...new Set((Array.isArray(values) ? values : []).map(slug => Object.hasOwn(renamed, slug) ? renamed[slug] : slug))]
}
