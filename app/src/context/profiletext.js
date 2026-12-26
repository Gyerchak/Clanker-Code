// The same boundary applies to the per-session prompt and shared Markdown.
export function preferenceSection(layer, body, mix, mode, continued = false) {
  if (mix.preferencesPaused || !body) return
  const boundary = continued ? "The same preference strength applies." :
    mode.text + " Quoted preferences apply only to relevant choices within the current request and permissions."
  const guidance = layer.key === "creativeStyle"
    ? " When applicable, the first selection leads. Give each support a compatible job. Preserve the requested subject. Transfer the exercise’s proportions, light, materials and timing to it. Keep motion cues out of still prompts. Check an unfamiliar view against the closest alternative with names and logos hidden."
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

// Saved order only ranks known layers. Newly available layers retain their
// library order, and a stale or duplicate key cannot inject a second section.
export function profileLayers(layers, mix) {
  if (!Array.isArray(mix.layerOrder)) return layers
  const byKey = new Map(layers.map(layer => [layer.key, layer]))
  const keys = new Set([...mix.layerOrder, ...byKey.keys()])
  return Array.from(keys, key => byKey.get(key)).filter(Boolean)
}
