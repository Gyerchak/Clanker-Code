function isLink(value) {
  return Array.isArray(value) && value.length === 2 &&
    typeof value[0] === "string" && Number.isInteger(value[1])
}

// Ignore parked branches when the graph declares image outputs.
function activeNodes(graph) {
  const outputs = Object.keys(graph).filter(id => ["SaveImage", "PreviewImage", "SaveVideo", "SaveAnimatedWEBP", "VHS_VideoCombine"].includes(graph[id]?.class_type))
  if (!outputs.length) return Object.keys(graph)
  const seen = new Set()
  while (outputs.length) {
    const id = outputs.pop()
    if (seen.has(id) || !Object.hasOwn(graph, id)) continue
    seen.add(id)
    for (const value of Object.values(graph[id]?.inputs ?? {})) {
      if (isLink(value)) outputs.push(value[0])
    }
  }
  return [...seen]
}

function merge(text, extra) {
  const current = text.trim()
  if (!current) return extra
  // Match a whole comma-delimited phrase, including multi-term additions.
  const terms = value => "," + value.replace(/\s*,\s*/g, ",") + ","
  if (terms(current).includes(terms(extra))) return text
  return text + ", " + extra
}

/** Transform a Comfy API graph. Each change identifies the effective negative encoder by ID. */
export function negativeGraph(graph, {image, video, cfg} = {}) {
  if (!graph || typeof graph !== "object" || Array.isArray(graph)) throw new TypeError("Expected a ComfyUI API graph")
  const prompts = {image, video}
  for (const [kind, value] of Object.entries(prompts)) {
    if (value != null && typeof value !== "string") throw new TypeError(`Expected ${kind} negative prompt text`)
    prompts[kind] = value?.trim()
  }
  if (cfg !== undefined && !(Number.isFinite(cfg) && cfg > 1 && cfg <= 30)) {
    throw new RangeError("--cfg must be a finite number greater than 1 and at most 30")
  }
  const result = {graph: structuredClone(graph), changes: []}
  if (!prompts.image && !prompts.video) return result
  const out = result.graph
  const uses = new Map()
  for (const node of Object.values(graph)) {
    for (const link of Object.values(node?.inputs ?? {})) {
      if (isLink(link)) uses.set(link[0], (uses.get(link[0]) ?? 0) + 1)
    }
  }

  const targets = new Map()
  for (const id of activeNodes(graph)) {
    const {class_type: type, inputs} = graph[id] ?? {}
    if (type !== "KSampler" && type !== "SamplerCustom") continue
    const animate = graph[inputs?.model?.[0]]?.class_type === "ADE_AnimateDiffLoaderGen1"
    const kind = animate || type === "SamplerCustom" ? "video" : "image"
    if (!prompts[kind]) continue
    if (targets.has(kind)) throw new Error(`Ambiguous graph with multiple ${kind} samplers`)
    targets.set(kind, id)
  }
  for (const kind of Object.keys(prompts)) {
    if (prompts[kind] && !targets.has(kind)) throw new Error(`Unsupported graph — no matching ${kind} sampler`)
  }

  for (const [kind, sampler] of targets) {
    const {class_type, inputs} = graph[sampler]
    const fail = detail => { throw new Error(`Unsupported ${kind} sampler ${sampler} — ${detail}`) }
    function source(link, slot, ...types) {
      const node = isLink(link) && Object.hasOwn(graph, link[0]) && graph[link[0]]
      if (!node?.inputs || link[1] !== slot || !types.includes(node.class_type)) {
        fail(`expected ${types.join(" or ")} output ${slot}, got ${node?.class_type ?? "invalid link"}`)
      }
      return link[0]
    }
    if (!inputs) fail("missing inputs")
    let owner = sampler
    if (class_type === "SamplerCustom") {
      // LTX passes both conditioning outputs together, with an optional image stage.
      const stage = source(inputs.positive, 0, "LTXVImgToVideo", "LTXVConditioning")
      const seeded = graph[stage].class_type === "LTXVImgToVideo"
      if (seeded) {
        if (source(inputs.negative, 1, "LTXVImgToVideo") !== stage ||
            source(inputs.latent_image, 2, "LTXVImgToVideo") !== stage ||
            uses.get(stage) !== 3) fail("split or shared LTXVImgToVideo")
      } else {
        source(inputs.latent_image, 0, "EmptyLTXVLatentVideo")
      }
      const pair = seeded ? graph[stage].inputs : inputs
      owner = source(pair.positive, 0, "LTXVConditioning")
      if (source(pair.negative, 1, "LTXVConditioning") !== owner || uses.get(owner) !== 2) {
        fail("split or shared LTXVConditioning")
      }
    } else if (inputs.model !== undefined) {
      source(inputs.model, 0, "CheckpointLoaderSimple", "UnetLoaderGGUF", "ADE_AnimateDiffLoaderGen1")
    }

    const pair = graph[owner].inputs
    const positive = source(pair.positive, 0, "CLIPTextEncode")
    const {clip} = graph[positive].inputs
    if (graph[clip?.[0]]?.class_type === "CheckpointLoaderSimple") source(clip, 1, "CheckpointLoaderSimple")
    else source(clip, 0, "CLIPLoader", "CLIPLoaderGGUF")
    let negative = source(pair.negative, 0, "CLIPTextEncode", "ConditioningZeroOut")
    const previous = graph[negative]
    const zero = previous.class_type === "ConditioningZeroOut"
    if (zero) {
      if (source(previous.inputs.conditioning, 0, "CLIPTextEncode") !== positive) fail("unrelated zero conditioning")
    } else {
      const old = previous.inputs
      if (positive === negative || typeof old.text !== "string" ||
          !isLink(old.clip) || old.clip[0] !== clip[0] || old.clip[1] !== clip[1]) {
        fail("negative must be separate literal text using the positive CLIP")
      }
    }
    const strength = cfg ?? inputs.cfg
    if (!Number.isFinite(strength) || strength <= 1) {
      throw new Error(`Inactive CFG on ${kind} sampler ${sampler}. Set an explicit --cfg value greater than 1 and at most 30`)
    }
    const text = zero ? prompts[kind] : merge(previous.inputs.text, prompts[kind])
    if (zero || text !== previous.inputs.text) {
      if (zero || uses.get(negative) > 1) {
        const base = `negative_${sampler}`
        negative = base
        for (let i = 2; Object.hasOwn(out, negative) || uses.has(negative); i++) negative = `${base}_${i}`
        out[negative] = zero
          ? {class_type: "CLIPTextEncode", inputs: {clip: [...clip], text}}
          : structuredClone(previous)
        out[owner].inputs.negative = [negative, 0]
      }
      out[negative].inputs.text = text
    } else if (strength === inputs.cfg) continue
    out[sampler].inputs.cfg = strength
    result.changes.push({kind, sampler, cfg: strength, negative})
  }
  return result
}
